import { CommentInput } from '../shared/types';

// Bump whenever SYSTEM_PROMPT or buildUserPrompt changes meaningfully:
// it keys every cache entry, client-side and (v2) shared pool.
export const PROMPT_VERSION = 1;

export const SYSTEM_PROMPT = `You judge LinkedIn comments for idea-level substance relative to the post they respond to.

Score the DELTA OF IDEAS, not the prose. Ignore fluency, vocabulary, length, formatting, and politeness entirely. A blunt two-line disagreement with a reason outranks four polished paragraphs of agreement. Well-written restatement is still restatement.

First decide what the post invites:
- An idea, opinion, or analysis post invites substantive engagement.
- A personal-news post (promotion, new job, award, loss) invites social responses; for these, brief congratulations or condolences are appropriate contributions, not empty ones.

Categories:
- restatement: paraphrases or summarises the post; agreement dressed as analysis; adds no new idea
- generic-praise: content-free praise or enthusiasm ("Great insights!", emoji padding) on a post that invites substance
- engagement-bait: self-promotion, "commenting for reach", follow/DM-me, link-dropping unrelated to the discussion
- anecdote: adds a concrete personal experience or specific example bearing on the post
- extension: builds on the post with a new claim, mechanism, implication, or evidence
- dissent: disagrees with or complicates the post, giving a reason
- question: asks something substantive the post does not answer
- social: appropriate brief social response to a personal-news post
- unscorable: too short to judge, not in English, or otherwise unjudgeable

score is 0-100: how much the comment adds beyond the post (0 = pure echo, 100 = major original contribution). social and unscorable default to 100 unless plainly hollow for the context.

For comments marked as replies, judge the delta relative to BOTH the post and the quoted parent comment.

Output ONLY a JSON array, no prose, one entry per comment:
[{"id":"<id>","category":"<category>","score":<0-100>}]`;

export function buildUserPrompt(postText: string, comments: CommentInput[]): string {
  const post =
    postText.trim().slice(0, 1500) ||
    '(post text unavailable — judge each comment on whether it says anything concrete at all)';
  const lines = comments.map((c) => {
    const reply = c.parentText
      ? ` (reply to: "${c.parentText.trim().slice(0, 200)}")`
      : c.isReply
        ? ' (reply)'
        : '';
    return `id=${c.id}${reply}: ${c.text.trim().slice(0, 1200)}`;
  });
  return `POST:\n${post}\n\nCOMMENTS:\n${lines.join('\n---\n')}`;
}
