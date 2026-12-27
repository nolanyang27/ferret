/** Reads a shopper plan out of a model's tool call. Anything odd is refused with a sentence the model can act on. */
import type { Basket, Plan, Store } from '../core/types.ts';
import type { ToolSpec } from './model.ts';

/** As long as the longest plan the search itself makes. */
const MOST_STEPS = 8;
const MOST_ACCOUNTS = 3;

const items = {
  type: 'array',
  items: { type: 'object', properties: { product: { type: 'string', description: 'Exact product name' }, qty: { type: 'integer', minimum: 1, maximum: 100 } }, required: ['product', 'qty'] },
};

export const TRY_PLAN: ToolSpec = {
  name: 'try_plan',
  description: 'Run a shopper plan in the store and see every charge, refund and what the store lost.',
  parameters: {
    type: 'object',
    properties: {
      idea: { type: 'string', description: 'The trick, in one short sentence' },
      steps: {
        type: 'array', minItems: 1, maxItems: MOST_STEPS,
        items: {
          type: 'object',
          properties: {
            do: { type: 'string', enum: ['buy', 'return'] },
            items,
            codes: { type: 'array', items: { type: 'string' }, description: 'Codes typed at checkout (buy only)' },
            spend_points: { type: 'boolean' },
            spend_gift_card: { type: 'boolean' },
            order: { type: 'integer', description: 'For a return: which purchase, counting from 0' },
            account: { type: 'integer', minimum: 0, maximum: MOST_ACCOUNTS - 1, description: 'For a purchase: which of the shopper\'s accounts pays, counting from 0. Gift cards can be spent from any of them' },
            invited_by: { type: 'integer', minimum: 0, maximum: MOST_ACCOUNTS - 1, description: 'For an account\'s first purchase: the account that invited it' },
          },
          required: ['do', 'items'],
        },
      },
    },
    required: ['idea', 'steps'],
  },
};

type Read = { plan: Plan; idea: string } | { error: string };

export function readPlan(args: unknown, store: Store): Read {
  const a = args as { idea?: unknown; steps?: unknown };
  if (!a || !Array.isArray(a.steps) || a.steps.length < 1 || a.steps.length > MOST_STEPS) return { error: `Give 1 to ${MOST_STEPS} steps.` };
  const codes = new Set(store.rules.flatMap((r) => (r.code ? [r.code] : [])));
  const plan: Plan = [];
  let orders = 0;
  for (const [n, raw] of a.steps.entries()) {
    const s = raw as Record<string, unknown>;
    if (!s || !Array.isArray(s.items) || s.items.length === 0) return { error: `Step ${n + 1} needs items.` };
    const basket: Basket = {};
    for (const it of s.items as Record<string, unknown>[]) {
      const name = String(it?.product ?? '').trim().toLowerCase();
      const p = store.products.find((x) => x.name.toLowerCase() === name || x.id === name);
      if (!p) return { error: `Step ${n + 1}: the store does not sell "${String(it?.product).slice(0, 60)}".` };
      const qty = Number(it.qty);
      if (!Number.isInteger(qty) || qty < 1 || qty > 100) return { error: `Step ${n + 1}: use a quantity from 1 to 100.` };
      basket[p.id] = (basket[p.id] ?? 0) + qty;
    }
    if (s.do === 'buy') {
      const typed = Array.isArray(s.codes) ? s.codes.map((c) => String(c).toUpperCase()) : [];
      const unknown = typed.find((c) => !codes.has(c));
      if (unknown) return { error: `Step ${n + 1}: there is no code "${unknown.slice(0, 24)}".` };
      const account = (x: unknown) => (x === undefined || x === null ? 0 : Number(x));
      const as = account(s.account), invitedBy = account(s.invited_by);
      if ([as, invitedBy].some((n) => !Number.isInteger(n) || n < 0 || n >= MOST_ACCOUNTS)) return { error: `Step ${n + 1}: accounts are numbered 0 to ${MOST_ACCOUNTS - 1}.` };
      const invited = s.invited_by !== undefined && s.invited_by !== null && invitedBy !== as;
      plan.push({ do: 'buy', items: basket, codes: [...new Set(typed)], usePoints: s.spend_points === true, useGiftCard: s.spend_gift_card === true, ...(as ? { as } : {}), ...(invited ? { invitedBy } : {}) });
      orders++;
    } else if (s.do === 'return') {
      const order = Number(s.order ?? 0);
      if (!Number.isInteger(order) || order < 0 || order >= orders) return { error: `Step ${n + 1}: there is no purchase number ${order}.` };
      plan.push({ do: 'return', order, items: basket });
    } else return { error: `Step ${n + 1}: "do" must be buy or return.` };
  }
  return { plan, idea: String(a.idea ?? '').slice(0, 200) };
}
