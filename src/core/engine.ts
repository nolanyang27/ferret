/**
 * The store itself: prices a basket, takes a return, and plays a whole shopper plan.
 * Pure functions, whole cents, no clock and no randomness, so every result can be replayed.
 */
import { counted, inBasket } from './shelf.ts';
import type { Basket, Cents, Guard, Plan, ReceiptLine, Rule, Selector, Store, Product } from './types.ts';

/** When a refund is this much too small for what was already spent, the shopper pays the difference at the desk. Past it, more has to come back. */
const AT_THE_DESK: Cents = 100;

interface Line {
  product: Product;
  qty: number;
  list: Cents;
  /** Discount per rule, same order as Priced.applied. */
  off: Cents[];
}

export interface Priced {
  lines: Line[];
  applied: Rule[];
  goods: Cents;
  shipping: Cents;
  freeShippingBy: string | null;
}

export interface Order {
  priced: Priced;
  /** The codes that took something off. One that did nothing isn't used up, so it can't make what is kept cheaper after a return either. */
  codes: string[];
  usedBefore: Set<string>;
  account: Account;
  /** Set when this order earned someone a card for inviting. */
  invited: boolean;
  kept: number[];
  /** Money from this order the store is still holding. */
  held: Cents;
  gift: Cents;
  pointsCents: Cents;
  earned: number;
  earnedLeft: number;
  /** After a return: goods still with the shopper, and what the store holds for them. */
  after?: { list: Cents; paid: Cents };
}

/** What the store knows about one account. */
export interface Account {
  used: Set<string>;
  points: number;
  orders: number;
  /** Spent on goods over time, less what came back. */
  spent: Cents;
  /** Reward cards given out so far. */
  thanked: number;
}

export interface Outcome {
  /** Paid minus refunded. */
  cash: Cents;
  gift: Cents;
  points: number;
  /** Cash minus everything still spendable: what the kept goods really cost. */
  net: Cents;
  shippingPaid: Cents;
  kept: Basket;
  /** Goods in each order as first bought, gift cards left out. */
  orders: { list: Cents; paid: Cents; after?: { list: Cents; paid: Cents } }[];
  rulesUsed: string[];
  receipt: ReceiptLine[];
  /** Reward and invitation cards that the money kept by the store really earns. */
  thanks: Cents;
  /** Why the store said no. The plan stopped there. */
  refused: string | null;
  /** The store's own books at the end: every order, and every account by number. */
  books: { orders: Order[]; accounts: Map<number, Account> };
}

export const matches = (s: Selector, p: Product): boolean =>
  s.type === 'any' || (s.type === 'product' ? p.id === s.id : p.category === s.id);

const hasGuard = (g: Guard[], type: Guard['type'], rule?: string) =>
  g.some((x) => x.type === type && (rule === undefined || ('rule' in x && x.rule === rule)));

/** Split an amount across weights so the parts add up exactly. */
export function spread(amount: Cents, weights: number[]): Cents[] {
  const total = weights.reduce((a, b) => a + b, 0);
  let seen = 0;
  let given = 0;
  return weights.map((w) => {
    seen += w;
    const upTo = total === 0 ? 0 : Math.round((amount * seen) / total);
    const part = upTo - given;
    given = upTo;
    return part;
  });
}

const lineNet = (l: Line) => l.off.reduce((n, o) => n - o, l.list);

/** What a basket costs. `used` holds once-per-shopper rules already spent. */
export function priceBasket(store: Store, items: Basket, codes: string[], used: Set<string>): Priced {
  const lines: Line[] = [];
  for (const product of inBasket(store, items)) {
    const qty = items[product.id]!;
    lines.push({ product, qty, list: product.price * qty, off: [] });
  }
  const applied: Rule[] = [];
  let freeShippingBy: string | null = null;
  const ordered = [...store.rules.filter((r) => !r.code), ...store.rules.filter((r) => r.code)];

  for (const rule of ordered) {
    if (rule.code && !codes.includes(rule.code)) continue;
    if (rule.oncePerShopper && used.has(rule.id)) continue;
    const blocked = store.guards.some(
      (g) => g.type === 'no_combine' && g.rules.includes(rule.id) && applied.some((a) => a.id !== rule.id && g.rules.includes(a.id)),
    );
    if (blocked) continue;
    const skipCards = hasGuard(store.guards, 'skip_gift_cards', rule.id);
    const sees = (l: Line, s: Selector) => matches(s, l.product) && !(skipCards && l.product.giftCard);

    const met = rule.when.every((c) =>
      c.type === 'buy'
        ? lines.reduce((n, l) => n + (sees(l, c.item) ? l.qty : 0), 0) >= c.qty
        : lines.reduce((n, l) => n + (sees(l, c.on) ? lineNet(l) : 0), 0) >= c.min,
    );
    if (!met) continue;

    const off = discountFor(rule, lines, sees);
    if (rule.then.type === 'free_shipping') {
      if (store.shipping > 0 && lines.some((l) => !l.product.giftCard)) {
        freeShippingBy = rule.id;
        applied.push(rule);
        lines.forEach((l) => l.off.push(0));
      }
    } else if (off.some((o) => o > 0)) {
      applied.push(rule);
      lines.forEach((l, i) => l.off.push(off[i]!));
    }
  }

  const cap = store.guards.find((g) => g.type === 'cap');
  if (cap) applyCap(lines, applied.length, cap.percent);

  return {
    lines,
    applied,
    goods: lines.reduce((n, l) => n + lineNet(l), 0),
    shipping: freeShippingBy || !lines.some((l) => !l.product.giftCard) ? 0 : store.shipping,
    freeShippingBy,
  };
}

function discountFor(rule: Rule, lines: Line[], sees: (l: Line, s: Selector) => boolean): Cents[] {
  const effect = rule.then;
  const net = lines.map(lineNet);
  switch (effect.type) {
    case 'percent':
      return lines.map((l, i) => (sees(l, effect.on) ? Math.round((net[i]! * effect.off) / 100) : 0));
    case 'amount': {
      const weights = lines.map((l, i) => (sees(l, { type: 'any' }) ? net[i]! : 0));
      return spread(Math.min(effect.off, weights.reduce((a, b) => a + b, 0)), weights);
    }
    case 'free': {
      const free = countFree(rule, lines, sees);
      return lines.map((l, i) => Math.round((net[i]! * free[i]!) / l.qty));
    }
    case 'free_shipping':
      return lines.map(() => 0);
  }
}

/** Dearest matching items earn the deal, cheapest ones are given away, and no item does both. */
function countFree(rule: Rule, lines: Line[], sees: (l: Line, s: Selector) => boolean): number[] {
  const free = lines.map(() => 0);
  if (rule.then.type !== 'free') return free;
  const { item, qty } = rule.then;
  const trigger = rule.when.find((c) => c.type === 'buy');
  const left = lines.map((l) => l.qty);
  const byPrice = lines.map((_, i) => i).sort((a, b) => lines[b]!.product.price - lines[a]!.product.price);
  const take = (order: number[], s: Selector, want: number, into?: number[]) => {
    let need = want;
    for (const i of order) {
      if (need === 0) break;
      if (!sees(lines[i]!, s)) continue;
      const n = Math.min(left[i]!, need);
      left[i]! -= n;
      if (into) into[i]! += n;
      need -= n;
    }
    return want - need;
  };
  const cheapFirst = [...byPrice].reverse();
  do {
    if (trigger && take(byPrice, trigger.item, trigger.qty) < trigger.qty) break;
    if (take(cheapFirst, item, qty, free) === 0) break;
  } while (trigger && !rule.oncePerOrder);
  return free;
}

function applyCap(lines: Line[], rules: number, percent: number) {
  const { list, paid } = goodsOf(lines);
  let excess = list - paid - Math.floor((list * percent) / 100);
  for (let r = rules - 1; r >= 0 && excess > 0; r--) {
    const offs = lines.map((l) => (l.product.giftCard ? 0 : l.off[r]!));
    const cut = Math.min(excess, offs.reduce((a, b) => a + b, 0));
    spread(cut, offs).forEach((c, i) => (lines[i]!.off[r]! -= c));
    excess -= cut;
  }
}

/** How far what is kept has slipped below the cap. */
function underCap(store: Store, lines: Line[], kept: number[]): Cents {
  const cap = store.guards.find((g) => g.type === 'cap');
  if (!cap) return 0;
  let list = 0;
  let paid = 0;
  lines.forEach((l, i) => {
    if (l.product.giftCard) return;
    list += l.product.price * kept[i]!;
    paid += keptNet(l, kept[i]!);
  });
  return Math.max(0, list - Math.floor((list * cap.percent) / 100) - paid);
}

const keptOff = (l: Line, r: number, kept: number) => Math.round((l.off[r]! * kept) / l.qty);
const keptNet = (l: Line, kept: number) => l.off.reduce((n, _, r) => n - keptOff(l, r, kept), l.product.price * kept);

/** How much of each guarded deal is no longer earned by what is left in the order. */
function lostDeals(store: Store, order: Order, kept: number[]): { goods: Cents; shipping: Cents; guarded: { rule: string; lost: Cents }[] } {
  const { priced } = order;
  const relevant = store.guards.filter((g) => g.type === 'recheck' || g.type === 'refund_must_cover').filter((g) => priced.applied.some((r) => r.id === g.rule));
  if (relevant.length === 0 || !kept.some((k) => k > 0)) return { goods: 0, shipping: 0, guarded: [] };

  const items: Basket = {};
  priced.lines.forEach((l, i) => (items[l.product.id] = kept[i]!));
  const again = priceBasket(store, items, order.codes, order.usedBefore);
  let short = 0;
  let shipping = 0;
  const guarded: { rule: string; lost: Cents }[] = [];
  for (const g of relevant) {
    const was = priced.applied.findIndex((r) => r.id === g.rule);
    const now = again.applied.findIndex((r) => r.id === g.rule);
    const before = priced.lines.reduce((n, l, i) => n + keptOff(l, was, kept[i]!), 0);
    const after = now < 0 ? 0 : again.lines.reduce((n, l) => n + l.off[now]!, 0);
    const lostShipping = priced.freeShippingBy === g.rule ? again.shipping : 0;
    if (g.type === 'refund_must_cover') {
      guarded.push({ rule: g.rule, lost: Math.max(0, before - after) + lostShipping });
    } else {
      short += Math.max(0, before - after);
      shipping += lostShipping;
    }
  }
  const paid = priced.lines.reduce((n, l, i) => n + keptNet(l, kept[i]!), 0);
  return { goods: Math.min(short, Math.max(0, again.goods - paid)), shipping, guarded };
}

const list = (items: Basket, store: Store) =>
  inBasket(store, items).map((p) => counted(items[p.id]!, p.name)).join(', ');

/** Play a plan from the first purchase to the last return. */
export function play(store: Store, plan: Plan, withReceipt = false): Outcome {
  const orders: Order[] = [];
  const accounts = new Map<number, Account>();
  const linked = hasGuard(store.guards, 'one_card_one_shopper');
  const waits = hasGuard(store.guards, 'thanks_wait');
  const settles = hasGuard(store.guards, 'thanks_settle');
  const cardsCostMoney = hasGuard(store.guards, 'cards_cost_money');
  const noCardThanks = hasGuard(store.guards, 'gift_cards_no_thanks');
  const account = (n: number): Account => {
    let a = accounts.get(n);
    if (!a) accounts.set(n, a = { used: new Set(), points: 0, orders: 0, spent: 0, thanked: 0 });
    return a;
  };
  /** Gift cards earned as thanks that can't be spent yet. */
  let waiting = 0;
  const thank = (card: Cents) => { if (waits) waiting += card; else gift += card; };
  const rulesUsed = new Set<string>();
  const receipt: ReceiptLine[] = [];
  let cash = 0;
  let gift = 0;
  let shippingPaid = 0;
  let refused: string | null = null;
  const cpp = store.points?.centsPerPoint ?? 0;

  for (const [index, step] of plan.entries()) {
    const cashBefore = cash;
    let text = '';
    let discounts: ReceiptLine['discounts'] = [];

    if (step.do === 'buy') {
      const who = linked && !step.friend ? 0 : step.as ?? 0;
      const mine = account(who);
      const usedBefore = new Set(mine.used);
      const priced = priceBasket(store, step.items, step.codes, mine.used);
      if (priced.lines.length === 0) {
        refused = 'The basket is empty.';
        break;
      }
      for (const r of priced.applied) {
        rulesUsed.add(r.id);
        if (r.oncePerShopper) mine.used.add(r.id);
      }
      const total = priced.goods + priced.shipping;
      const moneyOnly = cardsCostMoney ? priced.lines.reduce((n, l) => n + (l.product.giftCard ? lineNet(l) : 0), 0) : 0;
      const pts = step.usePoints && cpp > 0 ? Math.min(mine.points, Math.floor((total - moneyOnly) / cpp)) : 0;
      const pointsCents = Math.floor(pts * cpp);
      const fromCard = step.useGiftCard ? Math.min(gift, total - moneyOnly - pointsCents) : 0;
      mine.points -= pts;
      gift -= fromCard;
      cash += total - pointsCents - fromCard;
      shippingPaid += priced.shipping;
      for (const l of priced.lines) if (l.product.giftCard) gift += l.list;

      const base = earningBase(store, priced.lines, priced.lines.map((l) => l.qty));
      const earned = store.points && priced.goods > 0
        ? Math.floor((Math.max(0, base - pointsCents) * store.points.perDollar) / 100)
        : 0;
      mine.points += earned;
      const counts = thanksBase(priced.lines, priced.lines.map((l) => l.qty));
      if (store.reward) {
        mine.spent += counts;
        const due = Math.floor(mine.spent / store.reward.every);
        if (due > mine.thanked) { thank((due - mine.thanked) * store.reward.card); mine.thanked = due; }
      }
      const host = linked && !step.friend ? 0 : step.invitedBy;
      const invited = !!store.referral && step.invitedBy !== undefined && host !== who && mine.orders === 0 && counts >= store.referral.min;
      if (invited) thank(store.referral!.card);
      mine.orders++;
      orders.push({ priced, codes: step.codes.filter((c) => priced.applied.some((r) => r.code === c)), usedBefore, account: mine, invited, kept: priced.lines.map((l) => l.qty), held: total, gift: fromCard, pointsCents, earned, earnedLeft: earned });
      if (withReceipt) {
        const with_ = [
          ...step.codes.map((c) => `code ${c}`),
          ...(fromCard > 0 ? ['gift card'] : []),
          ...(pts > 0 ? ['points'] : []),
        ];
        const from = !step.as ? '' : step.friend ? 'A friend buys' : invited || step.invitedBy !== undefined ? `Open account ${step.as + 1} on an invitation and buy` : step.as === 1 ? 'From a second account, buy' : `From account ${step.as + 1}, buy`;
        text = `${from || 'Buy'} ${list(step.items, store)}${with_.length ? ` with ${with_.join(', ')}` : ''}`;
        discounts = priced.applied.map((r, i) => ({
          rule: r.id,
          name: r.name,
          amount: r.then.type === 'free_shipping' ? store.shipping : priced.lines.reduce((n, l) => n + l.off[i]!, 0),
        }));
      }
    } else {
      const order = orders[step.order];
      refused = order ? null : 'There is no such order.';
      if (!order) break;
      refused = takeBack(order, step.items);
      if (refused) break;
      if (withReceipt) text = `Return ${list(step.items, store)}`;
    }
    if (withReceipt) {
      receipt.push({ step: index, text, cash: cash - cashBefore, cashTotal: cash, discounts, giftCardBalance: gift + waiting, points: allPoints() });
    }
  }

  function allPoints() {
    let n = 0;
    for (const a of accounts.values()) n += a.points;
    return n;
  }

  /** Goods that count toward a reward or an invitation. */
  function thanksBase(lines: Line[], kept: number[]): Cents {
    return lines.reduce((n, l, i) => n + (noCardThanks && l.product.giftCard ? 0 : keptNet(l, kept[i]!)), 0);
  }

  function takeBack(order: Order, items: Basket): string | null {
    const { lines } = order.priced;
    const kept = [...order.kept];
    let cards = 0;
    let any = false;
    for (const [id, qty] of Object.entries(items)) {
      if (qty <= 0) continue;
      const i = lines.findIndex((l) => l.product.id === id);
      if (i < 0 || kept[i]! < qty) return 'That was not bought in this order.';
      if (lines[i]!.product.giftCard) {
        if (hasGuard(store.guards, 'gift_cards_final')) return 'Gift cards cannot be returned.';
        cards += lines[i]!.product.price * qty;
      }
      kept[i]! -= qty;
      any = true;
    }
    if (!any) return 'Nothing to return.';
    if (cards > gift) return 'That gift card has already been spent.';

    const lost = lostDeals(store, order, kept);
    const nothingLeft = kept.every((k, i) => k === 0 || lines[i]!.product.giftCard);
    const owed = lines.reduce((n, l, i) => n + keptNet(l, kept[i]!), 0) + Math.max(lost.goods, underCap(store, lines, kept)) + (nothingLeft ? 0 : order.priced.shipping + lost.shipping);
    const back = Math.max(0, order.held - owed);
    const refund = order.held - lines.reduce((n, l, i) => n + keptNet(l, kept[i]!), 0) - (nothingLeft ? 0 : order.priced.shipping);
    // One return can break several deals at once, so the refund has to cover all of them together.
    const short = lost.guarded.find((g) => g.lost > 0 && (g.lost > refund || lost.goods + lost.shipping > refund));
    if (short) return `This breaks "${store.rules.find((r) => r.id === short.rule)?.name}", and the refund can't cover it. Send the rest back too.`;
    gift -= cards;

    let settle = 0;
    const mustSettle = hasGuard(store.guards, 'points_settle');
    if (store.points && (store.points.takenBackOnReturn || mustSettle)) {
      const full = earningBase(store, lines, lines.map((l) => l.qty));
      let keep = full > 0 ? Math.floor((order.earned * earningBase(store, lines, kept)) / full) : 0;
      if (!store.points.takenBackOnReturn && cpp > 0) {
        // The store lets points stay, so the new rule only takes back what would leave the shopper ahead of buying just this.
        const items: Basket = {};
        lines.forEach((l, i) => (items[l.product.id] = kept[i]!));
        const alone = priceBasket(store, items, order.codes, order.usedBefore);
        const over = Math.max(0, owed - (nothingLeft ? 0 : order.priced.shipping + lost.shipping) - alone.goods);
        // Paying more than the price of just this doesn't also earn more points than just this.
        if (over > 0 && full > 0) keep = Math.min(keep, Math.floor((order.earned * earningBase(store, alone.lines, alone.lines.map((l) => l.qty))) / full));
        keep = Math.min(order.earnedLeft, keep + Math.floor(over / cpp));
      }
      order.account.points -= order.earnedLeft - keep;
      order.earnedLeft = keep;
      if (order.account.points < 0) {
        if (mustSettle) settle = Math.ceil(-order.account.points * cpp);
        order.account.points = 0;
      }
    }

    // Cards given as thanks for spending that is now coming back.
    let unearned = 0;
    const counted = thanksBase(lines, kept);
    if (store.reward) {
      const mine = order.account;
      mine.spent -= thanksBase(lines, order.kept) - counted;
      if (store.reward.takenBackOnReturn || settles) {
        const due = Math.max(0, Math.floor(mine.spent / store.reward.every));
        if (due < mine.thanked) { unearned += (mine.thanked - due) * store.reward.card; mine.thanked = due; }
      }
    }
    if (order.invited && counted < store.referral!.min && (store.referral!.takenBackOnReturn || settles)) {
      unearned += store.referral!.card;
      order.invited = false;
    }
    if (unearned > 0) {
      const held = Math.min(waiting, unearned);
      waiting -= held;
      const left = unearned - held;
      const fromBalance = Math.min(gift, left);
      gift -= fromBalance;
      if (settles) settle += left - fromBalance;
    }
    // Whatever was already spent comes out of this refund. If it is a little too small, the shopper pays the rest there and then.
    if (settle > back) {
      if (settle - back >= AT_THE_DESK) return 'The points or reward cards from this order are already spent, and the refund can\'t cover them. Send more back.';
      cash += settle - back;
      settle = back;
    }

    // Money goes back the way it came, in proportion, until each part is used up.
    const toCard = order.held > 0 ? Math.round((back * order.gift) / order.held) : 0;
    const toPoints = order.held > 0 && cpp > 0 ? Math.round((back * order.pointsCents) / order.held / cpp) : 0;
    const pointsBack = Math.floor(toPoints * cpp);
    const toCash = back - toCard - pointsBack;
    const fromCash = Math.min(settle, Math.max(0, toCash));
    order.gift -= toCard;
    order.pointsCents -= pointsBack;
    order.held -= back;
    order.kept = kept;
    const held = { list: 0, paid: order.held - (nothingLeft ? 0 : order.priced.shipping + lost.shipping) };
    lines.forEach((l, i) => {
      if (l.product.giftCard) held.paid -= keptNet(l, kept[i]!);
      else held.list += l.product.price * kept[i]!;
    });
    order.after = held;
    order.account.points += toPoints;
    gift += toCard - (settle - fromCash);
    cash -= toCash - fromCash;
    if (nothingLeft) shippingPaid -= order.priced.shipping;
    else shippingPaid += Math.min(lost.shipping, order.held);
    return null;
  }

  const kept: Basket = {};
  for (const o of orders) {
    o.priced.lines.forEach((l, i) => {
      const k = o.kept[i]!;
      if (k === 0) return;
      kept[l.product.id] = (kept[l.product.id] ?? 0) + k;
    });
  }
  gift += waiting;
  let thanks = 0;
  if (store.reward) for (const a of accounts.values()) thanks += Math.max(0, Math.floor(a.spent / store.reward.every)) * store.reward.card;
  if (store.referral) for (const o of orders) if (o.invited && thanksBase(o.priced.lines, o.kept) >= store.referral.min) thanks += store.referral.card;
  const points = allPoints();
  return { cash, gift, points, net: cash - gift - Math.floor(points * cpp), shippingPaid, kept, orders: orders.map((o) => ({ ...goodsOf(o.priced.lines), ...(o.after && { after: o.after }) })), rulesUsed: [...rulesUsed], receipt, refused, thanks, books: { orders, accounts } };
}

function goodsOf(lines: Line[]) {
  const goods = lines.filter((l) => !l.product.giftCard);
  return { list: goods.reduce((n, l) => n + l.list, 0), paid: goods.reduce((n, l) => n + lineNet(l), 0) };
}

function earningBase(store: Store, lines: Line[], kept: number[]): Cents {
  const noCards = hasGuard(store.guards, 'gift_cards_no_points');
  return lines.reduce((n, l, i) => n + (noCards && l.product.giftCard ? 0 : keptNet(l, kept[i]!)), 0);
}
