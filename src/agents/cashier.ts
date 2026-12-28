/**
 * Rings up normal customers before and after a change. They are simulated: every small basket and
 * every basket that just earns a deal, with each code, plus random shoppers who sometimes send
 * things back or come again. Anyone whose order breaks a promise is not a normal customer.
 */
import { play } from '../core/engine.ts';
import { cheaperWithCards, codeChoices, judge, withoutCards } from '../core/promises.ts';
import { baskets, buyStep, random } from '../core/search.ts';
import type { Basket, Intent, NormalOrder, Plan, Returns, Store } from '../core/types.ts';

/** Small mixed baskets, the way people shop. Now and then one holds a gift card. */
function anyBasket(store: Store, rnd: () => number, withCards = true): () => Basket {
  const goods = store.products.filter((p) => !p.giftCard);
  const cards = withCards || goods.length === 0 ? store.products.filter((p) => p.giftCard) : [];
  const pick = <T,>(xs: T[]): T => xs[Math.floor(rnd() * xs.length)]!;
  return () => {
    const b: Basket = {};
    for (let n = 1 + Math.floor(rnd() * rnd() * 5); n > 0; n--) {
      const p = cards.length && (goods.length === 0 || rnd() < 0.06) ? pick(cards) : pick(goods);
      b[p.id] = (b[p.id] ?? 0) + 1;
    }
    return b;
  };
}

/**
 * Shoppers with no trick in mind who send one item back. A deal they no longer earn is taken back from them too,
 * and an owner should know how many people that touches before saying yes.
 */
export function ordinaryReturns(before: Store, after: Store, seed: number, size = 2000): Returns {
  const rnd = random(seed);
  const someone = anyBasket(before, rnd, false);
  const codes = codeChoices(before);
  const out: Returns = { tried: 0, same: 0, less: 0, refused: 0, typicalLess: 0 };
  const lost: number[] = [];
  if (before.products.length === 0) return out;
  for (let i = 0; i < size; i++) {
    const items = someone();
    const ids = Object.keys(items);
    const typed = rnd() < 0.4 ? codes[Math.floor(rnd() * codes.length)]! : [];
    const plan: Plan = [buyStep(items, typed), { do: 'return', order: 0, items: { [ids[Math.floor(rnd() * ids.length)]!]: 1 } }];
    const a = play(before, plan);
    if (a.refused) continue;
    const b = play(after, plan);
    out.tried++;
    if (b.refused) out.refused++;
    // Net counts points and gift cards too, not only cash.
    else if (b.net > a.net) lost.push(b.net - a.net);
    else out.same++;
  }
  out.less = lost.length;
  out.typicalLess = lost.sort((x, y) => x - y)[Math.floor(lost.length / 2)] ?? 0;
  return out;
}

export interface NormalPlans {
  plans: Plan[];
  /** One plain order that is already past what the owner allows. A fix may move these. */
  overLimit: Plan[];
}

export function normalPlans(store: Store, intent: Intent, seed: number, size = { edges: 1200, random: 600 }): NormalPlans {
  const rnd = random(seed);
  const plans: Plan[] = [];
  const overLimit: Plan[] = [];
  const cards = new Set(store.products.filter((p) => p.giftCard).map((p) => p.id));
  const sort = (plan: Plan) => {
    // A return the store already turns down is not an order a fix could make dearer.
    if (play(store, plan).refused) return;
    // Part of a discount can land on a gift card, which hides that the goods alone are already past the limit.
    const card = cards.size > 0 && plan.some((s) => Object.keys(s.items).some((id) => cards.has(id)));
    const goods = card ? withoutCards(store, plan.filter((s) => s.do === 'buy')) : [];
    const past = goods.length > 0 && judge(store, { words: '', promises: intent.promises.filter((p) => p.type === 'max_off') }, goods, 1) !== null;
    // Someone who spends points badly can lose more than the gift card gave them. That still isn't a plain order.
    const helped = card && intent.promises.some((p) => p.type === 'no_free_money') && cheaperWithCards(store, plan);
    if (!past && !helped && !judge(store, intent, plan, 1)) plans.push(plan);
    else if (plan.length === 1) overLimit.push(plan);
  };

  const codes = codeChoices(store);
  const edges = baskets(store).flatMap((b) => codes.map((c) => [buyStep(b, c)]));
  const every = Math.max(1, edges.length / size.edges);
  for (let i = 0; i < edges.length; i += every) sort(edges[Math.floor(i)]!);

  const pick = <T,>(xs: T[]): T => xs[Math.floor(rnd() * xs.length)]!;
  const someone = anyBasket(store, rnd);
  for (let i = 0; i < size.random && store.products.length > 0; i++) {
    const first = someone();
    const plan: Plan = [buyStep(first, rnd() < 0.4 ? pick(codes) : [])];
    const mood = rnd();
    if (mood < 0.12) plan.push({ do: 'return', order: 0, items: first });
    else if (mood < 0.3) plan.push({ do: 'return', order: 0, items: { [pick(Object.keys(first))]: 1 } });
    else if (mood < 0.45) plan.push(buyStep(someone(), [], true));
    sort(plan);
  }
  return { plans, overLimit };
}

export interface Comparison { orders: number; same: number; more: number; less: number; changed: NormalOrder[]; sample: NormalOrder[] }

export function compareNormal(before: Store, after: Store, plans: Plan[]): Comparison {
  const rows = plans.map((plan, i) => {
    const a = play(before, plan);
    const b = play(after, plan);
    const same = a.cash === b.cash && a.net === b.net && b.refused === null;
    return { i, plan, before: a.cash, after: b.cash, same, more: !same && (b.refused !== null || b.net >= a.net) };
  });
  const show = (r: (typeof rows)[number]): NormalOrder => ({
    id: `n${r.i}`,
    text: play(before, r.plan, true).receipt.map((l) => l.text).join(', then '),
    before: r.before,
    after: r.after,
  });
  const moved = rows.filter((r) => !r.same).sort((x, y) => Number(y.more) - Number(x.more) || Math.abs(y.after - y.before) - Math.abs(x.after - x.before));
  const still = rows.filter((r) => r.same);
  // An order that went all the way back says little, so those come last.
  const telling = still.filter((r) => r.before > 0);
  const step = Math.max(1, Math.floor(telling.length / 60));
  const sample = [...moved, ...telling.filter((_, i) => i % step === 0), ...still.filter((r) => r.before <= 0)].slice(0, 60);
  return { orders: rows.length, same: still.length, more: moved.filter((r) => r.more).length, less: moved.filter((r) => !r.more).length, changed: moved.slice(0, 5).map(show), sample: sample.map(show) };
}
