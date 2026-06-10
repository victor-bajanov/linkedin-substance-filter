import { afterEach, describe, expect, it, vi } from 'vitest';
import { ANTHROPIC_MODEL, ApiError, callClaude } from './anthropic';

function mockFetchOnce(status: number, body: unknown): ReturnType<typeof vi.fn> {
  const fn = vi.fn().mockResolvedValue(
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }),
  );
  vi.stubGlobal('fetch', fn);
  return fn;
}

afterEach(() => vi.unstubAllGlobals());

describe('callClaude', () => {
  it('sends key, version, browser-access header, model, system and user content', async () => {
    const fn = mockFetchOnce(200, {
      content: [{ type: 'text', text: '[]' }],
      usage: { input_tokens: 100, output_tokens: 20 },
    });
    await callClaude('sk-test', 'SYS', 'USER');
    const [url, init] = fn.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.anthropic.com/v1/messages');
    const headers = init.headers as Record<string, string>;
    expect(headers['x-api-key']).toBe('sk-test');
    expect(headers['anthropic-version']).toBe('2023-06-01');
    expect(headers['anthropic-dangerous-direct-browser-access']).toBe('true');
    const body = JSON.parse(init.body as string);
    expect(body.model).toBe(ANTHROPIC_MODEL);
    expect(body.max_tokens).toBe(2000);
    expect(body.system).toBe('SYS');
    expect(body.messages).toEqual([{ role: 'user', content: 'USER' }]);
  });

  it('passes a custom max_tokens through', async () => {
    mockFetchOnce(200, { content: [{ type: 'text', text: '[]' }], usage: { input_tokens: 1, output_tokens: 1 } });
    await callClaude('k', 's', 'u', 5000);
    const body = JSON.parse((vi.mocked(fetch).mock.calls[0] as [string, RequestInit])[1].body as string);
    expect(body.max_tokens).toBe(5000);
  });

  it('returns joined text blocks and token usage', async () => {
    mockFetchOnce(200, {
      content: [
        { type: 'text', text: '[{"id":' },
        { type: 'text', text: '"c1"}]' },
      ],
      usage: { input_tokens: 42, output_tokens: 7 },
    });
    const r = await callClaude('k', 's', 'u');
    expect(r.text).toBe('[{"id":"c1"}]');
    expect(r.inputTokens).toBe(42);
    expect(r.outputTokens).toBe(7);
  });

  it('throws ApiError with status on non-2xx', async () => {
    mockFetchOnce(401, { error: { message: 'invalid key' } });
    const err = await callClaude('bad', 's', 'u').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).status).toBe(401);
  });
});
