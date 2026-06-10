export const CATEGORIES = [
  'restatement',
  'generic-praise',
  'engagement-bait',
  'anecdote',
  'extension',
  'dissent',
  'question',
  'social',
  'unscorable',
] as const;

export type Category = (typeof CATEGORIES)[number];

export const FLAGGED_DEFAULT: Category[] = ['restatement', 'generic-praise', 'engagement-bait'];

export interface CommentInput {
  id: string;
  text: string;
  isReply: boolean;
  parentText?: string;
}

export interface ScoreResult {
  id: string;
  category: Category;
  score: number; // 0-100; higher = more substance
}

export interface Settings {
  apiKey: string;
  mode: 'mark' | 'suppress';
  threshold: number; // flag when category is flagged AND score < threshold
  flaggedCategories: Category[];
  allowlist: string[]; // author display names, case-insensitive match
  paused: boolean;
  dailyBudgetTokens: number; // input+output tokens per calendar day
}

export const DEFAULT_SETTINGS: Settings = {
  apiKey: '',
  mode: 'mark',
  threshold: 40,
  flaggedCategories: FLAGGED_DEFAULT,
  allowlist: [],
  paused: false,
  dailyBudgetTokens: 500_000,
};

export interface ScoreRequest {
  kind: 'score';
  postText: string;
  comments: CommentInput[];
}

export type ScoreError = 'no-key' | 'budget' | 'circuit-open' | 'api-error';

export type ScoreResponse =
  | { ok: true; results: ScoreResult[] }
  | { ok: false; error: ScoreError };
