import { describe, expect, test } from 'vitest';
import { formatStore } from '../src/core/language.ts';
import { changed, fresh, ownStore, OWN, restore, startOver } from '../src/app/saved.ts';
import type { MemoryEntry } from '../src/core/types.ts';

const text = 'store "Corner Shop"\nproduct "Tea" $8 drinks\nproduct "Cup" $12 cups\nsale "Cup deal": buy 1 Cup, get 1 Tea free\n';
const note = (storeId: string, item = 'tea'): MemoryEntry => ({
  id: `${storeId}/x`, storeId, plan: [{ do: 'buy', items: { [item]: 1 }, codes: [], usePoints: false, useGiftCard: false }],
  promise: 'no_free_money', amount: 800, headline: 'x', firstSeen: '2026-12-27', closedBy: null,
});

describe('a store of your own', () => {
  test('is read from text, picked, and leaves the samples alone', () => {
    const start = fresh();
    const r = ownStore(start, text);
    if (!r.ok) throw new Error(r.error.message);
    expect(r.saved.current).toBe(OWN);
    expect(r.saved.stores[OWN]).toMatchObject({ id: OWN, name: 'Corner Shop' });
    expect(formatStore(r.saved.stores[OWN]!).trim()).toBe(text.trim());
    expect(r.saved.stores[start.current]).toBe(start.stores[start.current]);
    // It starts with the promises on screen, without another shop's words or exceptions.
    expect(r.saved.intents[OWN]!.words).toBe('');
    expect(r.saved.intents[OWN]!.promises.map((p) => p.type)).toEqual(start.intents[start.current]!.promises.map((p) => p.type));
  });
  test('says which line is wrong, and refuses a store with nothing to sell or far too much', () => {
    expect(ownStore(fresh(), 'store "A"\nproduct Tea')).toMatchObject({ ok: false, error: { line: 2 } });
    expect(ownStore(fresh(), 'store "A"')).toMatchObject({ ok: false, error: { message: expect.stringMatching(/no products/) } });
    const many = Array.from({ length: 41 }, (_, i) => `product "P${i}" $5 things`).join('\n');
    expect(ownStore(fresh(), many)).toMatchObject({ ok: false, error: { message: expect.stringMatching(/40 products/) } });
  });
  test('forgets tricks that need something it no longer sells', () => {
    const s = { ...fresh(), memory: [note(OWN), note(OWN, 'hat'), note('other', 'hat')] };
    const r = ownStore(s, text);
    expect(r.ok && r.saved.memory).toEqual([s.memory[0], s.memory[2]]);
  });
  test('comes back after a reload, and a broken one is left behind', () => {
    const r = ownStore(fresh(), text);
    if (!r.ok) throw new Error();
    expect(restore(JSON.stringify(r.saved))).toEqual(r.saved);
    expect(restore(JSON.stringify({ ...r.saved, stores: { ...r.saved.stores, [OWN]: { id: OWN } } })).current).toBe(fresh().current);
    expect(restore('nonsense')).toEqual(fresh());
  });
});

describe('starting over', () => {
  test('puts one sample back, with its limits and memory, and nothing else', () => {
    const s = fresh();
    const id = s.current;
    expect(changed(s)).toBe(false);
    const used = { ...s, stores: { ...s.stores, [id]: { ...s.stores[id]!, guards: [{ type: 'points_settle' as const }] } }, memory: [note(id), note('other')] };
    expect(changed(used)).toBe(true);
    expect(startOver(used)).toEqual({ ...s, memory: [used.memory[1]] });
  });
  test('takes your own store away and goes back to the first sample', () => {
    const r = ownStore(fresh(), text);
    if (!r.ok) throw new Error();
    expect(changed(r.saved)).toBe(true);
    expect(startOver(r.saved)).toEqual(fresh());
  });
});
