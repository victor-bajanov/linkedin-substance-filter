import { CATEGORIES, Category, ScoreResult } from '../shared/types';

// Fail-open parser: anything unparseable becomes unscorable/100 (never flagged).
export function parseScores(raw: string, expectedIds: string[]): ScoreResult[] {
  let entries: unknown = [];
  const match = raw.match(/\[[\s\S]*\]/);
  if (match) {
    try {
      entries = JSON.parse(match[0]);
    } catch {
      entries = [];
    }
  }

  const byId = new Map<string, ScoreResult>();
  if (Array.isArray(entries)) {
    for (const e of entries) {
      if (!e || typeof e !== 'object') continue;
      const { id, category, score } = e as Record<string, unknown>;
      if (typeof id !== 'string') continue;
      const known = (CATEGORIES as readonly string[]).includes(category as string);
      const cat: Category = known ? (category as Category) : 'unscorable';
      const num =
        typeof score === 'number' && Number.isFinite(score)
          ? Math.min(100, Math.max(0, Math.round(score)))
          : 100;
      byId.set(id, { id, category: cat, score: cat === 'unscorable' ? 100 : num });
    }
  }

  return expectedIds.map((id) => byId.get(id) ?? { id, category: 'unscorable', score: 100 });
}
