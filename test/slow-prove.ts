/** The same question as core/prove.ts, asked the slow way: every order and every string of returns is really played in the store. */
import { play, type Outcome } from '../src/core/engine.ts';
import { everyBasket } from '../src/core/prove.ts';
import { withoutCards } from '../src/core/promises.ts';
import type { Basket, Guard, Hole, Intent, Plan, Step, Store } from '../src/core/types.ts';

const subsets = <T,>(xs: T[]): T[][] => xs.reduce<T[][]>((all, x) => [...all, ...all.map((s) => [...s, x])], [[]]);

/** The most lost in each way, over every basket of up to `items` things. Stores with rewards or invitations are left to other tests. */
export function slowProve(store: Store, intent: Intent, items: number): Record<Hole['kind'], number> {
  const worst = { return: 0, free: 0, cards: 0, limit: 0 };
  const see = (kind: Hole['kind'], lost: number) => { if (lost > 2) worst[kind] = Math.max(worst[kind], lost); };
  const codes = [...new Set(store.rules.flatMap((r) => (r.code ? [r.code] : [])))];
  const keep = intent.promises.find((p) => p.type === 'earned_after_return');
  const free = intent.promises.some((p) => p.type === 'no_free_money');
  const limit = intent.promises.find((p) => p.type === 'max_off')?.percent;
  const extra: Guard[] = keep?.type === 'earned_after_return' ? keep.except.map((rule) => ({ type: 'recheck', rule })) : [];
  const shop: Store = { ...store, guards: [...store.guards, ...extra] };
  const buy = (basket: Basket, typed: string[]): Step => ({ do: 'buy', items: basket, codes: typed, usePoints: false, useGiftCard: false });
  const alone = (basket: Basket, typed: string[]) => Math.min(...subsets(typed).map((c) => play(shop, [buy(basket, c)]).net));
  const cards = store.products.some((p) => p.giftCard);

  for (const counts of everyBasket(store, { items, pair: 0 })) for (const typed of subsets(codes)) {
    const basket = Object.fromEntries(counts.flatMap((n, i) => (n ? [[store.products[i]!.id, n] as const] : [])));
    const first: Plan = [buy(basket, typed)];
    const start = play(shop, first);
    const look = (plan: Plan, o: Outcome) => {
      if (free) see('free', -o.net);
      const [order] = o.orders;
      const now = order!.after ?? order!;
      if (limit !== undefined) see('limit', Math.ceil((now.list * (100 - limit)) / 100) - now.paid);
      if (keep && plan.length > 1) see('return', (Object.keys(o.kept).length ? alone(o.kept, typed) : 0) - o.net);
      if (free && cards && plan.length === 1 && Object.keys(basket).some((id) => store.products.find((p) => p.id === id)!.giftCard)) {
        const [bare] = withoutCards(shop, plan);
        see('cards', (bare ? alone(bare.items, typed) : 0) - o.net);
      }
    };
    look(first, start);
    const open: { plan: Plan; o: Outcome }[] = [{ plan: first, o: start }];
    while (open.length) {
      const at = open.pop()!;
      const ways = Object.entries(at.o.kept).reduce<Basket[]>((all, [id, n]) => all.flatMap((w) => Array.from({ length: n + 1 }, (_, k) => (k ? { ...w, [id]: k } : w))), [{}]);
      for (const w of ways) if (Object.keys(w).length) {
        const plan: Plan = [...at.plan, { do: 'return', order: 0, items: w }];
        const o = play(shop, plan);
        if (o.refused) continue;
        look(plan, o);
        open.push({ plan, o });
      }
    }
  }
  return worst;
}
