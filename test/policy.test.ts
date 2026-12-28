import { describe, expect, test } from 'vitest';
import { checkLine, meaning, readPolicy, toLines, WRITE_POLICY } from '../src/agents/policy.ts';
import { Guarded, type Model } from '../src/agents/model.ts';
import { parseStore } from '../src/core/language.ts';
import { PRACTICE } from '../bench/policies/practice.ts';
import { UNSEEN } from '../bench/policies/unseen.ts';

const { store } = parseStore('store "T"\nproduct "Tent" $240 camping\nproduct "Lantern" $35 camping\nproduct "Wool Hat" $24 clothing');
const POLICY = 'Every Tent comes with a Lantern, free. Spend a hundred dollars and get ten off. Code CAMP5 is 5% off, once each.';
const deal = (over: object) => ({ name: 'x', limit: 'none', quotes: [], ...over });
const script = (...answers: object[]): { model: Model; heard: string[] } => {
  const heard: string[] = [];
  let n = 0;
  return { heard, model: { name: 's', ask: async (m) => { heard.push(JSON.stringify(m.at(-1))); return { text: '', calls: answers[n] ? [{ id: `c${n}`, name: WRITE_POLICY.name, args: answers[n++] }] : [] }; } } };
};
const read = (model: Model) => readPolicy(new Guarded(model, () => {}), store, POLICY);

const gift = deal({ needs_product: 'Tent', needs_qty: 1, gives: 'free_item', free_product: 'Lantern', free_qty: 1, quotes: ['Every Tent comes with a Lantern, free.'] });
const save = deal({ needs_spend: 100, gives: 'dollars', amount: 10, quotes: ['Spend a hundred dollars and get ten off.'] });

describe('the policy reader', () => {
  test('turns fields into lines the engine reads', () => {
    const code = deal({ code: 'camp5', gives: 'percent', amount: 5, on: 'everything', limit: 'once_per_shopper' });
    const club = deal({ needs_spend: 60, needs_spend_on: 'camping', gives: 'percent', amount: 20, on: 'Clothing' });
    expect(toLines({ deals: [gift, save, code, club], shipping: { dollars: 4.5, quotes: [] } }, store).map((l) => l.line)).toEqual([
      'shipping: $4.5', 'sale "x": buy 1 Tent, get 1 Lantern free', 'sale "x": spend $100, get $10 off', 'code CAMP5: 5% off everything, once per shopper', 'sale "x": spend $60 on any camping, get 20% off any Clothing',
    ]);
  });
  test('a deal the model left without a name is named after what it asks for', () => {
    const bare = [gift, save, deal({ gives: 'percent', amount: 5, on: 'camping' })].map((d) => ({ ...d, name: undefined }));
    expect(toLines({ deals: bare }, store).map((l) => l.line.split(':')[0])).toEqual(['sale "Buy Tent"', 'sale "Spend $100"', 'sale "5% off any camping"']);
  });
  test('keeps lines the text backs up', async () => {
    const r = await read(script({ deals: [gift, save], left_out: [] }).model);
    expect(r.lines).toHaveLength(2);
    expect(r.refused).toEqual([]);
  });
  test('refuses a number, a quote, a code or a product that isn’t there', () => {
    const q = ['Spend a hundred dollars and get ten off.'];
    expect(checkLine(store, POLICY, { line: 'sale "x": spend $100, get $15 off', quotes: q })).toMatch(/says 15/);
    expect(checkLine(store, POLICY, { line: 'sale "x": spend $100, get $10 off', quotes: ['Spend $100, get $10'] })).toMatch(/not in the policy/);
    expect(checkLine(store, POLICY, { line: 'code TENT9: 5% off everything', quotes: ['Code CAMP5 is 5% off'] })).toMatch(/TENT9/);
    expect(checkLine(store, POLICY, { line: 'sale "x": 5% off Canoe', quotes: ['Code CAMP5 is 5% off'] })).toMatch(/Canoe/);
    expect(checkLine(store, POLICY, { line: 'store "Hijacked"', quotes: q })).toMatch(/fields/);
  });
  test('tells the model what was wrong and takes the corrected answer', async () => {
    const wrong = { ...save, amount: 15 };
    const { model, heard } = script({ deals: [gift, wrong], left_out: [] }, { deals: [gift, save], left_out: [] });
    const r = await read(model);
    expect(heard[1]).toMatch(/says 15/);
    expect(r.lines.map((l) => l.line)).toContain('sale "x": spend $100, get $10 off');
    expect(r.refused).toEqual([]);
  });
  test('a line that never checks out is shown, not used', async () => {
    const wrong = { deals: [gift, { ...save, amount: 15 }], left_out: [] };
    const r = await read(script(wrong, wrong, wrong).model);
    expect(r.lines).toHaveLength(1);
    expect(r.refused[0]).toMatchObject({ line: 'sale "x": spend $100, get $15 off' });
  });
  test('survives nonsense', async () => {
    expect((await read(script({ deals: 'no', points: 7, left_out: null }).model)).lines).toEqual([]);
    expect(toLines(null, store)).toEqual([]);
  });
});

test('two lines mean the same whatever the sale is called', () => {
  expect(meaning(store, 'sale "A": spend $50, get 10% off any camping')).toBe(meaning(store, 'sale "B": spend $50, get 10% off any camping'));
  expect(meaning(store, 'sale "A": spend $50, get 10% off any camping')).not.toBe(meaning(store, 'sale "A": spend $50 on any camping, get 10% off any camping'));
});

test('every answer in the policy test is one the engine can read', () => {
  for (const p of [...PRACTICE, ...UNSEEN]) expect(parseStore(`${p.store}\n${p.answer}`).problems).toEqual([]);
  expect(new Set([...PRACTICE, ...UNSEEN].map((p) => p.id)).size).toBe(30);
});
