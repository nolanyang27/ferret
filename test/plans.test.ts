import { describe, expect, test } from 'vitest';
import { readPlan } from '../src/agents/plans.ts';
import { store } from './fixtures.ts';

const step = (over: object) => ({ do: 'buy', items: [{ product: 'Steel Flask', qty: 1 }], ...over });
const read = (...steps: object[]) => readPlan({ idea: 'x', steps }, store());

describe('reading a model’s plan', () => {
  test('several accounts, and who invited whom', () => {
    expect(read(step({}), step({ account: 1, invited_by: 0, spend_gift_card: true }))).toMatchObject({
      plan: [{ do: 'buy', items: { flask: 1 } }, { as: 1, invitedBy: 0, useGiftCard: true }],
    });
  });
  test('nobody can invite themselves', () => {
    const r = read(step({ account: 1, invited_by: 1 }));
    expect('plan' in r && r.plan[0]).not.toHaveProperty('invitedBy');
  });
  test('eight steps are fine and nine are not', () => {
    expect(read(...Array.from({ length: 8 }, () => step({})))).toHaveProperty('plan');
    expect(read(...Array.from({ length: 9 }, () => step({})))).toEqual({ error: 'Give 1 to 8 steps.' });
  });
  test.each([[{ account: 3 }], [{ account: -1 }], [{ account: 'two' }], [{ invited_by: 0.5 }]])('refuses %j', (over) => {
    expect(read(step(over))).toHaveProperty('error');
  });
});
