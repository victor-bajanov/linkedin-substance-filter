import { describe, expect, it } from 'vitest';
import {
  clearCorrections,
  correctionId,
  exportCorrections,
  loadCorrections,
  onCorrectionsChanged,
  putCorrection,
  removeCorrection,
} from './corrections';
import { Correction } from './types';
import { sha256Hex } from './hash';

function make(id: string, overrides: Partial<Correction> = {}): Correction {
  return {
    id,
    postText: 'post body',
    commentText: 'comment body',
    author: 'Alice Example',
    urn: 'replaceableComment_urn:li:comment:1',
    original: { id: 'k1', category: 'restatement', score: 10 },
    corrected: 'question',
    updatedAt: '2026-06-12T00:00:00.000Z',
    ...overrides,
  };
}

describe('correctionId', () => {
  it('is the sha256 of postText + newline + commentText', async () => {
    expect(await correctionId('post', 'comment')).toBe(await sha256Hex('post\ncomment'));
  });

  it('is deterministic and context-sensitive', async () => {
    expect(await correctionId('p', 'c')).toBe(await correctionId('p', 'c'));
    expect(await correctionId('p', 'c')).not.toBe(await correctionId('p2', 'c'));
    expect(await correctionId('p', 'c')).not.toBe(await correctionId('p', 'c2'));
  });
});

describe('corrections store', () => {
  it('starts empty', async () => {
    expect(await loadCorrections()).toEqual({});
  });

  it('round-trips a correction', async () => {
    const c = make('id1');
    await putCorrection(c);
    expect(await loadCorrections()).toEqual({ id1: c });
  });

  it('overwrites by id — consecutive actions replace the previous', async () => {
    await putCorrection(make('id1', { corrected: 'question' }));
    await putCorrection(make('id1', { corrected: null }));
    const all = await loadCorrections();
    expect(Object.keys(all)).toEqual(['id1']);
    expect(all.id1.corrected).toBeNull();
  });

  it('removeCorrection deletes one entry and tolerates unknown ids', async () => {
    await putCorrection(make('id1'));
    await putCorrection(make('id2'));
    await removeCorrection('id1');
    await removeCorrection('missing');
    expect(Object.keys(await loadCorrections())).toEqual(['id2']);
  });

  it('concurrent writes are serialized — neither is lost', async () => {
    await Promise.all([putCorrection(make('id1')), putCorrection(make('id2'))]);
    expect(Object.keys(await loadCorrections()).sort()).toEqual(['id1', 'id2']);
  });

  it('clearCorrections wipes the store', async () => {
    await putCorrection(make('id1'));
    await clearCorrections();
    expect(await loadCorrections()).toEqual({});
  });

  it('notifies listeners with the new map', async () => {
    let seen: Record<string, Correction> | undefined;
    onCorrectionsChanged((c) => {
      seen = c;
    });
    await putCorrection(make('id1'));
    expect(seen && Object.keys(seen)).toEqual(['id1']);
  });

  it('exportCorrections wraps entries in a versioned envelope', async () => {
    const c = make('id1');
    await putCorrection(c);
    const out = await exportCorrections();
    expect(out.version).toBe(1);
    expect(typeof out.exportedAt).toBe('string');
    expect(out.corrections).toEqual([c]);
  });

  it('exports an empty array when nothing is stored', async () => {
    expect((await exportCorrections()).corrections).toEqual([]);
  });
});
