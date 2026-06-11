# LinkedIn Substance Filter — Design

*Status: draft for review — 2026-06-09 (rev 2: Q2 resolved to BYOK after ToS/legal research, see §5)*
*Produced via an unattended brainstorming run; all major decision points are collated in the **Decisions for your review** section at the end. Defaults marked there are what this design assumes unless you override them.*

## 1. Problem statement

A growing share of LinkedIn comments are well-written but conceptually empty: a couple of fluent paragraphs that restate the post, affirm it, and add nothing. The underlying insight (Adam Green via Derek Thompson's *Plain English*) is that AI has severed the historical link between lexical variety and conceptual originality — text can *read* as polished and even "creative" while carrying no original idea. Style-based AI detectors therefore chase the wrong signal (em-dashes, "not X, but Y" parallelism). The durable signal is at the **idea level**: does this comment contribute anything beyond the post it sits under?

This project is a browser extension that activates on LinkedIn, evaluates comments **for idea-level substance relative to their parent post**, and either visually marks or suppresses low-substance comments (user setting). It explicitly does **not** try to detect whether a comment was written by AI — a human-written "Great post! This really resonates…" is just as empty, and an AI-assisted comment with a genuine counterexample is fine.

## 2. Goals and non-goals

**Goals**

- On the LinkedIn feed and post-detail pages, score each visible comment for *informational delta relative to the post* (and, where relevant, the comment thread).
- Let the user choose between **mark** (badge + dim, still readable) and **suppress** (collapse behind a one-click reveal). Never hard-delete from the DOM.
- Keep per-day LLM cost trivially small via batching, caching, and lazy evaluation (only comments actually scrolled into view).
- Degrade gracefully: if the LLM API is down, rate-limited, or LinkedIn changes its DOM, the page behaves exactly as vanilla LinkedIn.

**Non-goals (v1)**

- Detecting AI authorship or writing style.
- Scoring the *posts* themselves (v2 candidate).
- Cross-comment homogenisation clustering ("80% of these comments express the same idea") — interesting and closest to Green's actual research, but it needs embeddings and per-post aggregation; deferred to v2 (Decision Q6).
- Coverage beyond Chrome/Chromium and beyond feed + post pages (no Sales Navigator, articles, DMs, company pages).
- Drafting assistance / checking the user's own comments before posting (v2 candidate, Decision Q9).

## 3. Detection approach

### Approaches considered

**A. LLM judge with a contribution rubric (recommended for v1).** Send the post text plus a batch of comments to a cheap, fast model (Claude Haiku) with a rubric that classifies each comment's *relationship to the post*, not its prose quality. Simple, directly encodes the "idea delta" framing, easy to iterate on by editing one prompt. Cost is the main concern, handled by batching + caching.

**B. Embedding similarity.** Embed post and comments; flag comments whose embedding is very close to the post (restatement) or to the centroid of other comments (homogenisation). Cheap and fast, and closest to Green's methodology — but cosine similarity conflates "on-topic and substantive" with "restates the post", so precision on the thing we care about is poor without a judge on top.

**C. Hybrid.** Local heuristics (length, generic-phrase list) + embeddings as a cheap pre-filter, LLM only for borderline cases. The right end-state for cost at scale, but premature for a single-user tool; adds two systems to tune before we know the LLM rubric even works.

**Chosen: A**, with C as the explicit cost-optimisation path if usage grows (the interfaces below are designed so a pre-filter can slot in front of the LLM call without changing anything else).

### The rubric

The model receives the post text (truncated to ~1,500 chars), the comment author's relationship context if cheaply available (e.g. "replying to another comment" vs top-level), and a batch of comments. For each comment it returns a category and a substance score 0–100:

| Category | Description | Default treatment |
|---|---|---|
| `restatement` | Paraphrases or summarises the post; agreement dressed as analysis | flag |
| `generic-praise` | "Great insights!", congratulations, emoji-padding | flag |
| `engagement-bait` | Self-promotional, "commenting for reach", DM-me | flag |
| `anecdote` | Adds a concrete personal experience or example | keep |
| `extension` | Builds on the post with a new claim, mechanism, or implication | keep |
| `dissent` | Disagrees or complicates with a reason | keep |
| `question` | Asks something substantive the post didn't answer | keep |
| `social` | Short genuine social content (congrats on a friend's promotion thread, condolences) | keep — see below |
| `unscorable` | Too short / non-English / image-only / parsing failure | keep (fail open) |

Two principles baked into the prompt:

1. **Score the delta, not the prose.** A two-line blunt disagreement outranks four polished paragraphs of agreement. The prompt explicitly instructs the model to ignore fluency, vocabulary richness, and formatting — this is the core of the podcast thesis and the main way this differs from "AI detector" tools.
2. **Context-sensitivity for social posts.** On a "I got promoted!" post, "Congratulations Sarah, well deserved!" is the *appropriate* contribution; flagging it would make the tool obnoxious. The rubric scores substance *relative to what the post invites*. Post type (idea/opinion post vs personal-news post) is classified in the same call.

The numeric score lets the user set a strictness threshold; the category powers the badge label ("restates the post", "generic praise") so the user can see *why* something was flagged — important for trust and for tuning the prompt.

## 4. Architecture

```mermaid
flowchart TB
    subgraph chrome["Chrome extension (MV3)"]
        subgraph cs["Content script (linkedin.com)"]
            dom["DOM adapter<br/>(selectors, extraction)"]
            sched["Scheduler<br/>(visibility, batching)"]
            render["Renderer<br/>(badges, collapse)"]
        end
        subgraph sw["Service worker (background)"]
            api["API client<br/>(BYO Anthropic key,<br/>prompt + rubric)"]
            cache["Result cache + token budget<br/>(chrome.storage.local, LRU)"]
        end
        opts["Options page<br/>API key, mode (mark/suppress), threshold,<br/>category toggles, allowlist, pause"]
    end

    llm["Anthropic API<br/>(Haiku)"]
    pool["v2, opt-in: shared cache pool<br/>(Cloudflare Worker + KV)<br/>hashes and scores only —<br/>never raw text, never API keys"]

    dom --> sched
    sched <-- "messages" --> api
    api --> cache
    api -- "scores" --> render
    opts -. "settings" .-> cs
    api -- "HTTPS" --> llm
    api -. "optional" .-> pool
```

There is deliberately **no server in the v1 data path**. The extension calls the Anthropic API directly with a key the user pastes into the options page (BYOK). Besides simplifying v1, this is a legal-posture decision: a central backend receiving LinkedIn post/comment text from users' sessions is the fact pattern LinkedIn litigates against (centralised collection of its data, as in *hiQ*), whereas a tool whose operator never touches LinkedIn content has no such surface. See §5 and Decision Q2.

### Components

**DOM adapter** — the *only* module that knows LinkedIn's markup. Exposes `findPosts(root): PostHandle[]` and `PostHandle.comments(): CommentHandle[]` with stable extracted fields (`postText`, `commentText`, `authorName`, `isReply`, element refs). All selectors live in one versioned table so LinkedIn markup changes mean editing one file. A self-check on page load verifies a few sentinel selectors still match; if they don't, the extension logs once and goes dormant rather than mis-rendering (fail open).

**Scheduler** — an `IntersectionObserver` + `MutationObserver` pipeline. Comments are queued only when they enter (or approach) the viewport, debounced ~700 ms, and grouped **per post** so one API call scores a post's whole visible comment batch. This is the main cost lever: one LLM call per post-with-comments actually read, not per comment.

**Renderer** — applies results. *Mark* mode: dim the comment to ~55% opacity and add a small badge (`≈ restates post`); hovering/clicking the badge restores full opacity. *Suppress* mode: collapse to a one-line stub — `1 low-substance comment hidden — show` — mirroring LinkedIn's own "see more" affordance. All rendering is additive CSS classes; removing the extension's stylesheet restores vanilla LinkedIn exactly.

**API client + cache (service worker)** — holds the user's Anthropic key (from the options page, stored in `chrome.storage.local`), the rubric prompt, and a `promptVersion`. Hashes `(postTextHash, commentTextHash, promptVersion)` and checks the local cache before calling the API; entries expire after 14 days or by LRU at ~5 MB. Calls `api.anthropic.com` directly from the MV3 service worker (with the `anthropic-dangerous-direct-browser-access` header), validates responses against the result schema, and tracks a local daily token budget — when exceeded, scoring pauses until midnight and the toolbar icon shows the paused state. Handles retry-with-backoff and a circuit breaker (after 3 consecutive API failures, stop trying for 10 minutes — page stays vanilla).

**Shared cache pool (v2, opt-in)** — a small Cloudflare Worker + KV service (same stack as `spotify-transcript-worker`) that lets installs share scoring results without sharing content: clients `GET` by `(postTextHash, commentTextHash, promptVersion)` and `PUT` `(hash, category, score)` for results they computed with their own key. The server never receives raw text or API keys — auditable from the request payloads alone — so it adds no LinkedIn-data-collection surface (§5). v1 ships without it.

### Data flow (happy path)

1. User scrolls; a post's comments enter the viewport.
2. Scheduler extracts post + visible comments via the DOM adapter, sends one message to the service worker.
3. Service worker answers cached comments instantly; uncached ones go to the Anthropic API in one batched request with the rubric prompt.
4. Categories + scores come back, are validated against the schema, and populate the local cache.
5. Renderer badges/collapses comments scoring below the user's threshold whose category is in the user's flag set; everything else is untouched.
6. New comments appearing later (LinkedIn lazy-loads them) are caught by the MutationObserver and go through the same path.

### Error handling

| Failure | Behaviour |
|---|---|
| Anthropic API unreachable / 5xx / 429 | Circuit breaker; comments render vanilla; small toolbar-icon state change, no in-page nagging |
| LLM returns malformed output | Client validates against schema; unparseable items become `unscorable`, treated as keep |
| Invalid/expired API key (401) | Scoring stops; toolbar icon shows key-error state linking to options page |
| LinkedIn DOM changed | Sentinel self-check fails → extension dormant for the session, one console warning |
| Post text unavailable (e.g. shared-post wrapper) | Score comment standalone with a degraded rubric ("does this say anything concrete?") and lower confidence |
| Daily token budget exceeded | Local budget tracker pauses scoring until midnight; "paused (budget)" state on the icon |

**Failure philosophy: always fail open.** A broken filter must never hide comments it didn't actually score.

## 5. Privacy, ToS, and legal posture

*(Researched 2026-06; not legal advice.)*

**Is this a ToS violation? Yes, strictly.** LinkedIn's [prohibited software and extensions policy](https://www.linkedin.com/help/linkedin/answer/a1341387) bans third-party software that "scrape[s], modif[ies] the appearance of, or automate[s] activity on" LinkedIn, and User Agreement §8.2 separately prohibits (a) overlaying/modifying the Services' appearance (inserting, removing, covering, or obscuring elements) and (b) using any means to "scrape or copy" data from the Services. Dimming/collapsing comments and inserting badges falls under (a); transmitting comment text to an LLM API arguably falls under (b). These clauses are not dead letters: *hiQ Labs v. LinkedIn* ended in 2022 with the court holding the User Agreement's anti-scraping terms **enforceable as contract**, a $500k judgment against hiQ, and a permanent injunction.

**Enforcement reality is category-dependent.** LinkedIn's documented enforcement — account restrictions for users, cease-and-desists for developers (Browserflow, Sell Hack, the blacklisted-plugins lists) — overwhelmingly targets **automation and bulk scraping**. Passive appearance-only filters (LinkOff, LinkedIn Feed Blocker, no-noise-linkedin) have sat on the Chrome Web Store for years without documented user bans. A passive extension also makes no extra requests to LinkedIn's servers, so server-side detection is essentially nil; the realistic detection vector is client-side fingerprinting of a *popular* extension's DOM mutations. The cautionary precedent for UI-only tools is Meta, not LinkedIn: Meta permanently banned the developer of "Unfollow Everything" (a passive feed tool) and sent a C&D; the follow-on *Zuckerman v. Meta* attempt to pre-clear such a tool was dismissed as unripe. Conclusion: **personal use → very low risk; public release under your name → moderate risk of a developer C&D if it gains visibility.**

**Australian angle.** Australian members contract with LinkedIn's US entity under foreign governing law, but the Australian Consumer Law applies to Australian consumers regardless of a foreign choice-of-law clause (*ACCC v Valve*, 2016). Under the unfair-contract-terms regime (strengthened Nov 2023), a blanket no-appearance-modification term is *arguably* unfair (significant imbalance; the ad-blocker analogy), and an unfair term is void. However: it is untested for this clause; LinkedIn has a credible "legitimate interest" defence at least for the anti-scraping term; and the UCT regime does not practically prevent LinkedIn from restricting an account — it only gives a cause of action afterwards. Critically, it protects you as a *consumer*; it offers essentially nothing to you as a *developer distributing a tool*, where LinkedIn's enforcement (C&D, Chrome Web Store takedown pressure, worst-case US litigation) operates outside Australian consumer law. Treat the ACL as a theoretical backstop, not a shield.

**The surveillance cuts both ways: LinkedIn's own extension fingerprinting (added 2026-06).** Observed live during development: on every Chromium pageview, LinkedIn runs hidden JavaScript (a component named `AbuseFeaturesCollectionCoordinator`) that probes a hardcoded list of ~6,222 Chrome extension IDs by attempting to fetch each one's web-accessible resources. Successful fetches confirm which extensions you have installed; the misses are what produces the flood of `GET chrome-extension://invalid/ net::ERR_FAILED` errors visible in DevTools. Per the April 2026 US class-action complaints (*Ganan v. LinkedIn*, *Farrell v. LinkedIn*, N.D. Cal.), the extension inventory is bundled with ~48 device characteristics (CPU, memory, screen, battery, timezone, etc.) and transmitted to LinkedIn's servers, attached to subsequent API requests. The probe is Chromium-gated (a `navigator.userAgent` check), so Firefox users never see it. The US suits plead the ECPA, California's CDAFA, constitutional privacy, and intrusion upon seclusion; LinkedIn calls the practice disclosed anti-abuse telemetry.

Mapped to Australian law (APPs + the Dec-2024 amendments; NPPs were retired in 2014). The Act reaches LinkedIn — s 5B extraterritoriality now turns on "carrying on business in Australia" alone (the 2022 amendment dropped the "collect from a source in Australia" limb), and the California choice-of-law clause is irrelevant to a statute, same as the ACL point above. The strongest hook is **APP 3.5 (collection by lawful and *fair* means)**: *Clearview AI* and *7-Eleven* establish that covert collection is unfair, and a scan discoverable only via DevTools, gated to Chromium, run from a component whose name shows intent while publicly downplayed as a bug, is squarely covert — a buried policy line about "browser and add-ons" doesn't cure it. Supporting counts: **APP 3** necessity/proportionality (a dragnet over every Chromium user on every pageview, with no security carve-out to necessity), **APP 5** notice (generic policy ≠ notice of this specific collection), **APP 3.3 sensitive information** (an extension list can reveal health/religion/sexuality, and inferred sensitive info is treated as sensitive — requiring consent), plus **APP 6/8/11** downstream (secondary use, US-server disclosure under s 16C accountability, and security/retention of a fingerprint dataset). The direct Australian analogue to the US tort claim is the **statutory tort for serious invasions of privacy** (Sch 2, commenced 10 June 2025): intrusion upon seclusion or misuse of private information, reasonable expectation of privacy, intentional/reckless, serious, public interest in privacy outweighing countervailing interests — no proof of damage, 1 year from awareness (3 from the act). The 6,222-entry list makes "intentional" trivial; the live contests are *seriousness* and the *public-interest balance* (LinkedIn runs its anti-scraping/security justification hard there). Forward-looking: from **10 December 2026** the new automated-decision transparency rules require privacy policies to disclose the kinds of personal information fed into programs making decisions that significantly affect individuals — if this fingerprint feeds automated account restrictions (its evident purpose), LinkedIn must say so in writing. Penalties post-Dec-2024 reach the greater of $50M / 3× benefit / 30% adjusted turnover for serious interference. What's still missing until tranche 2 (unintroduced as of June 2026) is an individual *direct right of action* for APP breaches — so an Australian's routes today are an OAIC complaint (representative complaints available) or the tort. *(Issue-mapping, not legal advice.)*

Relevance to this project: it doesn't change our posture, but it (a) confirms LinkedIn invests real engineering in detecting exactly this class of extension, reinforcing the personal-use-only, no-central-server stance, and (b) means discovery in the US class actions may surface what enforcement the fingerprint data actually feeds — the live unknown in our risk model. LSF is invisible to this particular probe for two independent reasons: it is an unpacked extension whose ID is in nobody's hardcoded list, and its manifest declares **no `web_accessible_resources`** — there is nothing to fetch even if the ID were known. **Invariant: never add `web_accessible_resources` to this manifest.**

**Architectural consequence (drives Q2).** The single biggest avoidable risk amplifier for any public release is operating a central server that receives LinkedIn content from many users' sessions — that is the *hiQ*-shaped fact pattern of centralised data collection, and it makes the operator (you) the target rather than the tool. Hence the BYOK design: no server ever touches LinkedIn content or user keys, and the optional v2 cache pool exchanges only content hashes and scores, verifiable from its request payloads.

**Privacy.** Comment and post text (other people's public content) goes only from the user's browser to the Anthropic API under the user's own key. Nothing is persisted beyond `(hash → category/score)` cache entries; raw text is never stored at rest; no author names are sent to the LLM (Decision Q7).

**Mitigations regardless of release decision:** read-only forever (no automated likes/comments/follows/connects — this is the line LinkedIn actually polices), viewport-lazy evaluation only of content actually viewed, throttled, no bulk collection, and a one-click pause. If released publicly: Chrome Web Store data-use disclosures and a privacy policy required; consider not branding it primarily as a "LinkedIn tool" in store metadata.

## 6. Cost model (defaults)

Assume a heavy-browsing day: 80 posts with comments actually viewed, average 6 scored comments each, ~250 tokens/comment + ~400 tokens/post context ≈ 150 k input tokens/day, a few k output. On Haiku-class pricing that is **on the order of a few cents per day**, before caching (which should cut repeat views substantially, since LinkedIn re-shows the same engagement-farmed posts). The client-side daily budget defaults to ~$0.50/day equivalent in tokens, adjustable in options.

## 7. Testing

- **Rubric quality (the part that matters most):** a fixture file of ~60 real (anonymised) post+comment pairs labelled by hand — restatements, genuine anecdotes, polite dissent, congrats-on-promotion social comments, engagement bait. A scoring script runs the prompt against fixtures and reports precision/recall per category. This is the regression suite for every prompt change (`promptVersion` bump).
- **DOM adapter:** unit tests against saved LinkedIn HTML snapshots (feed post, detail page, nested replies, "load more comments" state). Snapshots refreshed when selectors break.
- **Service worker logic:** cache hit/miss, budget enforcement, circuit breaker, malformed-LLM-output handling — plain vitest with a mocked Anthropic client.
- **End-to-end:** manual checklist on a real session (mark mode, suppress mode, threshold change, allowlist, kill switch), since LinkedIn login can't sensibly run in CI.

## 8. Build order (v1)

1. Rubric prompt + fixture scoring harness (local script hitting the Anthropic API) — validate the classifier offline before any extension code exists.
2. DOM adapter + snapshot tests.
3. Scheduler + service worker API client + cache + budget tracking.
4. Renderer (mark mode first), options page (API key, threshold, mode, pause).
5. Suppress mode, allowlist, circuit breaker polish.

v2 candidates, in rough priority: cross-comment homogenisation clustering (Q6), opt-in hash-only shared cache pool (Q2), scoring posts themselves, "check my own draft before posting", Firefox port.

---

## 9. Decisions for your review

Each item shows the **default this design assumes** (marked ✦) and the alternatives. Overriding any of these is fine; only Q6 would meaningfully reshape the design (Q2 is now resolved — see below).

**Q1. Default treatment of flagged comments?**
- ✦ **Mark (dim + reason badge), with suppress available in settings.** Builds trust first; you see what it *would* hide and can judge the rubric before letting it hide things.
- Suppress by default — cleaner feed immediately, but misclassifications are invisible.

**Q2. Backend shape? — RESOLVED: BYOK, no server in v1.**
Originally a hosted Cloudflare Worker vs BYOK choice, conditional on the public-release question. The legal research (§5) resolved it: a central server receiving LinkedIn content from users' sessions is the *hiQ*-shaped fact pattern and the main avoidable risk if this is ever released, while for personal use BYOK is simply fewer moving parts (the key sitting in your own browser's extension storage is a non-issue). So **the extension calls the Anthropic API directly with a user-supplied key in both branches** of the release decision; budget enforcement and caching move client-side. The shared-cache benefit returns in v2 as an opt-in pool that exchanges only `(content hash → category/score)` — never raw text, never keys — which keeps the operator out of the data path and is auditable from the request payloads themselves.

**Q3. Model?**
- ✦ **Claude Haiku (claude-haiku-4-5)** — this is a classification task with a tight rubric; cheap and fast matters more than depth.
- Sonnet for borderline-case quality, at several× the cost. Could also be a per-request escalation later (Haiku first, Sonnet when Haiku reports low confidence).

**Q4. Strictness model?**
- ✦ **Category flags + a single 0–100 threshold slider (default 40), categories `restatement` / `generic-praise` / `engagement-bait` flagged out of the box.** One knob plus visible reasons.
- Simpler binary (flag/keep, no slider) — fewer settings but no way to tune without prompt edits.
- Three presets (lenient/balanced/strict) mapping to threshold values — could be layered on later regardless.

**Q5. What gets scored?**
- ✦ **Top-level comments and replies, feed + post-detail pages, lazily (viewport only).** Replies are scored against post + parent comment.
- Top-level comments only — cheaper and simpler, but reply chains are where a lot of the affirmation slop lives.

**Q6. Include cross-comment homogenisation ("idea clustering") in v1?**
- ✦ **No — v2.** It's the most faithful rendering of Green's thesis (many comments expressing the *same* idea), but it needs embeddings, per-post aggregation, and a different UI ("12 comments make this same point — show one"). v1's per-comment delta scoring already catches most of the same content.
- Yes, in v1 — adds roughly an embeddings pipeline and a grouping UI to the initial scope.

**Q7. Send author names/headlines to the LLM?**
- ✦ **No — text only.** Slightly weaker signal (can't use "this commenter always posts this") but cleaner privacy posture and the rubric doesn't need identity.
- Yes — marginal accuracy gain for engagement-bait detection (headline like "Helping founders 10x their reach" is a strong prior), at the cost of sending third-party PII to the API.

**Q8. Your own comments and your connections?**
- ✦ **Score everyone uniformly; per-author allowlist in settings for people you never want dimmed.** No special-casing of 1st-degree connections.
- Auto-exempt 1st-degree connections — friendlier, but they're not exempt from posting slop, and degree detection adds DOM fragility.

**Q9. Include "check my own draft before posting" in v1?**
- ✦ **No — v2.** Different UX surface (composer intercept) and a different prompt; keeps v1 read-only, which also matters for the ToS posture in Q10.
- Yes — it's arguably the highest-personal-value feature (avoid contributing to the problem), if you'd rather have it early.

**Q10. Release posture (supersedes the original ToS-acknowledgement question).**
The research in §5 settles the facts: strict ToS violation either way; personal use very low risk; public release a genuine but moderate risk (developer C&D à la Browserflow/Unfollow Everything if it gains visibility; the ACL is no shield for a developer). The BYOK architecture (Q2) is correct under every option, so this decision **doesn't block implementation** — it only affects v2 polish (store listing, privacy policy, cache pool).
- ✦ **Build for personal use now; defer the release decision until the tool proves itself.** Nothing in v1 forecloses any option.
- Personal only, permanently — lowest risk, simplest.
- Public from the start (GitHub source + Chrome Web Store) — accept the C&D risk, add store disclosures/privacy policy to scope.
- Public but low-profile — GitHub source only, unpacked install, no store listing, no LinkedIn branding; most of the reach-conscious middle ground.

**Q11. Extension name?** Working name `linkedin-substance-filter` (folder/repo name). Candidates for the user-facing name: **Substance**, **Signal**, **Delta**, **Earnest**. Cosmetic — pick at any point.
