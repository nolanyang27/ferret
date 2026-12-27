/**
 * Ferret's own trained network. It looks at a half-finished plan and says how much could still be taken from here.
 * It reads the store's books as three sets (orders, rules, accounts) plus the totals, so it works for any number of each.
 * It only decides where to look next. Whether something is a theft is always for the engine to say.
 * Trained from scratch on made-up stores: see train/.
 */
import type { Look, Scene } from './heist.ts';
import type { Cents, Intent, Store } from './types.ts';

export const SIZES = { order: 14, rule: 15, account: 6, total: 28 } as const;

/** Weights by layer name, in row order: inputs down, outputs across. */
export interface Weights { [layer: string]: { in: number; out: number; w: Float32Array; b: Float32Array } }

export interface Sight { orders: number[][]; rules: number[][]; accounts: number[][]; total: number[] }

const yes = (x: unknown) => (x ? 1 : 0);

/** Everything the network is told, in units of the shopper's wallet. */
export function sight(store: Store, intent: Intent, scene: Scene, wallet: Cents, left: number): Sight {
  const { outcome: o, loss, plan } = scene;
  const cpp = store.points?.centsPerPoint ?? 0;
  const has = (type: string) => yes(store.guards.some((g) => g.type === type));
  const guarded = (type: string, rule: string) => yes(store.guards.some((g) => g.type === type && 'rule' in g && g.rule === rule));
  const limit = intent.promises.find((p) => p.type === 'max_off');
  const cap = store.guards.find((g) => g.type === 'cap');
  const numbers = new Map([...o.books.accounts].map(([n, a]) => [a, n]));

  const orders = o.books.orders.map((x, i) => {
    let kept = 0, bought = 0, cards = 0, items = 0;
    x.priced.lines.forEach((l, j) => {
      const k = x.kept[j]!;
      bought += l.list;
      if (l.product.giftCard) cards += l.product.price * k; else { kept += l.product.price * k; items += k; }
    });
    return [
      x.held / wallet, kept / wallet, cards / wallet, bought > 0 ? (kept + cards) / bought : 0, x.gift / wallet, x.pointsCents / wallet,
      (x.earnedLeft * cpp) / wallet, yes(x.invited), Math.min(3, numbers.get(x.account) ?? 0) / 3, (o.books.orders.length - i) / 8,
      x.priced.applied.length / 4, x.priced.shipping / wallet, items / 6, yes(kept + cards > 0),
    ];
  });

  const rules = store.rules.map((r) => {
    const buys = r.when.find((c) => c.type === 'buy');
    const spend = r.when.find((c) => c.type === 'spend');
    const t = r.then;
    const uses = o.books.orders.filter((x) => x.priced.applied.some((a) => a.id === r.id));
    return [
      yes(r.code), yes(r.oncePerShopper), spend?.type === 'spend' ? spend.min / wallet : 0, buys?.type === 'buy' ? buys.qty / 4 : 0,
      t.type === 'percent' ? t.off / 100 : 0, t.type === 'amount' ? t.off / wallet : 0, yes(t.type === 'free'), yes(t.type === 'free_shipping'),
      yes(t.type === 'percent' && t.on.type === 'any'), guarded('recheck', r.id), guarded('refund_must_cover', r.id), guarded('skip_gift_cards', r.id),
      yes(store.guards.some((g) => g.type === 'no_combine' && g.rules.includes(r.id))), uses.length / 4,
      uses.reduce((n, x) => n + x.priced.lines.reduce((m, l) => m + (l.off[x.priced.applied.findIndex((a) => a.id === r.id)] ?? 0), 0), 0) / wallet,
    ];
  });

  const accounts = [...o.books.accounts].map(([n, a]) => [
    a.spent / wallet, store.reward ? (a.spent % store.reward.every) / store.reward.every : 0, a.thanked / 5, (a.points * cpp) / wallet, a.orders / 8, Math.min(3, n) / 3,
  ]);

  const goods = store.products.filter((p) => !p.giftCard).map((p) => p.price);
  const listed = o.orders.reduce((n, x) => n + (x.after?.list ?? x.list), 0);
  const total = [
    o.cash / wallet, o.gift / wallet, (o.points * cpp) / wallet, o.net / wallet, loss / wallet, listed / wallet, o.shippingPaid / wallet, left / 8, plan.length / 8,
    store.reward ? store.reward.every / wallet : 0, store.reward ? store.reward.card / wallet : 0, yes(store.reward?.takenBackOnReturn),
    store.referral ? store.referral.min / wallet : 0, store.referral ? store.referral.card / wallet : 0, yes(store.referral?.takenBackOnReturn),
    ((store.points?.perDollar ?? 0) * cpp) / 100 * 5, yes(store.points?.takenBackOnReturn), store.shipping / wallet,
    yes(store.products.some((p) => p.giftCard)), yes(intent.promises.some((p) => p.type === 'one_each')), (limit?.type === 'max_off' ? limit.percent : 100) / 100, yes(cap),
    has('thanks_settle') + has('thanks_wait') * 0.5, has('one_card_one_shopper'), has('points_settle'), has('gift_cards_no_points') + has('gift_cards_no_thanks') * 0.5 + has('gift_cards_final') * 0.25,
    has('cards_cost_money'), goods.length ? Math.max(...goods) / wallet : 0,
  ];
  return { orders, rules, accounts, total };
}

type Layer = Weights[string];

/** Inputs that are zero are skipped, and the rest go four at a time, which is about twice as fast as one by one. */
const at4 = new Int32Array(512);
function dense(l: Layer, x: ArrayLike<number>, into: Float32Array, relu: boolean) {
  const { w, b, out } = l;
  let used = 0;
  for (let i = 0; i < l.in; i++) if (x[i] !== 0) at4[used++] = i;
  into.set(b);
  let k = 0;
  for (; k + 3 < used; k += 4) {
    const i0 = at4[k]!, i1 = at4[k + 1]!, i2 = at4[k + 2]!, i3 = at4[k + 3]!;
    const v0 = x[i0]!, v1 = x[i1]!, v2 = x[i2]!, v3 = x[i3]!;
    const r0 = i0 * out, r1 = i1 * out, r2 = i2 * out, r3 = i3 * out;
    for (let j = 0; j < out; j++) into[j]! += v0 * w[r0 + j]! + v1 * w[r1 + j]! + v2 * w[r2 + j]! + v3 * w[r3 + j]!;
  }
  for (; k < used; k++) {
    const i = at4[k]!, v = x[i]!, row = i * out;
    for (let j = 0; j < out; j++) into[j]! += v * w[row + j]!;
  }
  if (relu) for (let j = 0; j < out; j++) if (into[j]! < 0) into[j] = 0;
}

/** How much of the wallet could still be taken, as the network sees it. */
export function smell(net: Weights): (s: Sight) => number {
  const sets = (['order', 'rule', 'account'] as const).map((name) => ({ a: net[`${name}1`]!, b: net[`${name}2`]! }));
  const room = sets.map(({ a, b }) => ({ h: new Float32Array(a.out), z: new Float32Array(b.out) }));
  const wide = SIZES.total + sets.reduce((n, { b }) => n + b.out * 2, 0);
  const x = new Float32Array(wide);
  const h1 = new Float32Array(net.head1!.out), h2 = new Float32Array(net.head2!.out), y = new Float32Array(1);
  return ({ orders, rules, accounts, total }) => {
    x.fill(0);
    x.set(total);
    let at: number = SIZES.total;
    [orders, rules, accounts].forEach((items, k) => {
      const { a, b } = sets[k]!;
      const { h, z } = room[k]!;
      for (const it of items) {
        dense(a, it, h, true);
        dense(b, h, z, true);
        // Each set is summed up twice: added together, and the strongest of each signal.
        for (let j = 0; j < b.out; j++) { x[at + j]! += z[j]!; if (z[j]! > x[at + b.out + j]!) x[at + b.out + j] = z[j]!; }
      }
      at += b.out * 2;
    });
    dense(net.head1!, x, h1, true);
    dense(net.head2!, h1, h2, true);
    dense(net.head3!, h2, y, false);
    return y[0]!;
  };
}

export const trainedLook = (net: Weights, store: Store, intent: Intent, wallet: Cents): Look => {
  const score = smell(net);
  return (scenes, left) => scenes.map((s) => score(sight(store, intent, s, wallet, left)));
};

/** Weights travel as one string of 16-bit floats, layer by layer. Half the size of the usual ones, and the answers don't change. */
export function unpack({ layers, data }: { layers: [string, number, number][]; data: string }): Weights {
  const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
  const half = new Uint16Array(bytes.buffer);
  const all = Float32Array.from(half, (h) => {
    const size = (h >> 10) & 31, rest = h & 1023;
    return (h >> 15 ? -1 : 1) * (size === 0 ? rest * 2 ** -24 : (1 + rest / 1024) * 2 ** (size - 15));
  });
  const net: Weights = {};
  let at = 0;
  for (const [name, n, out] of layers) {
    net[name] = { in: n, out, w: all.subarray(at, at + n * out), b: all.subarray(at + n * out, at + n * out + out) };
    at += n * out + out;
  }
  return net;
}

export const weightCount = (net: Weights) => Object.values(net).reduce((n, l) => n + l.w.length + l.b.length, 0);
