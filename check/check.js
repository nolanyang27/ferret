/**
 * A second opinion on a Ferret proof. It shares no code with the app: it has its own till, its own refund desk and its own list of
 * every order, in plain JavaScript with nothing to install. It never trusts the file. It works everything out again and compares.
 *
 * A proof file holds the store, the promises, how big the baskets go, and what the prover says it counted.
 */

const FACTOR = 16777619;
const TOLERATED = 2; // cents an order may lose to rounding
const KNOWN = ['recheck', 'refund_must_cover', 'skip_gift_cards', 'no_combine', 'cap', 'points_settle', 'thanks_settle', 'thanks_wait', 'cards_cost_money', 'gift_cards_no_points', 'gift_cards_no_thanks', 'gift_cards_final', 'one_card_one_shopper'];

/** Shares `amount` out over `weights` so the parts add up exactly. */
function share(amount, weights) {
  const all = weights.reduce((a, b) => a + b, 0);
  const upTo = [];
  let sum = 0;
  for (const w of weights) { sum += w; upTo.push(all ? Math.round((amount * sum) / all) : 0); }
  return upTo.map((x, i) => x - (i ? upTo[i - 1] : 0));
}

/** The till. `basket` is a list of [product number, how many]. Gives back what each deal took off each line. */
function till(store, basket, codes) {
  const goods = basket.map(([p, n]) => ({ ...store.products[p], p, n, now: store.products[p].price * n, off: {} }));
  const applied = [];
  const guard = (type) => store.guards.filter((g) => g.type === type);
  let free = null;
  const turn = [...store.rules].sort((a, b) => Number(!!a.code) - Number(!!b.code));
  for (const rule of turn) {
    if (rule.code && !codes.includes(rule.code)) continue;
    if (guard('no_combine').some((g) => g.rules.includes(rule.id) && applied.some((id) => id !== rule.id && g.rules.includes(id)))) continue;
    const blind = guard('skip_gift_cards').some((g) => g.rule === rule.id);
    const fits = (g, what) => !(blind && g.giftCard) && (what.type === 'any' || (what.type === 'product' ? g.id === what.id : g.category === what.id));
    const ok = rule.when.every((c) => (c.type === 'buy'
      ? goods.filter((g) => fits(g, c.item)).reduce((n, g) => n + g.n, 0) >= c.qty
      : goods.filter((g) => fits(g, c.on)).reduce((n, g) => n + g.now, 0) >= c.min));
    if (!ok) continue;
    const deal = rule.then;
    let cut;
    if (deal.type === 'free_shipping') {
      if (store.shipping > 0 && goods.some((g) => !g.giftCard)) { free = rule.id; applied.push(rule.id); for (const g of goods) g.off[rule.id] = 0; }
      continue;
    } else if (deal.type === 'percent') cut = goods.map((g) => (fits(g, deal.on) ? Math.round((g.now * deal.off) / 100) : 0));
    else if (deal.type === 'amount') {
      const seen = goods.map((g) => (fits(g, { type: 'any' }) ? g.now : 0));
      cut = share(Math.min(deal.off, seen.reduce((a, b) => a + b, 0)), seen);
    } else if (deal.type === 'free') cut = gifts(rule, goods, fits).map((n, i) => Math.round((goods[i].now * n) / goods[i].n));
    else throw new Error(`This checker does not know the deal "${deal.type}".`);
    if (!cut.some((c) => c > 0)) continue;
    applied.push(rule.id);
    goods.forEach((g, i) => { g.off[rule.id] = cut[i]; g.now -= cut[i]; });
  }
  const [cap] = guard('cap');
  if (cap) {
    const real = goods.filter((g) => !g.giftCard);
    const full = real.reduce((n, g) => n + g.price * g.n, 0);
    let over = full - real.reduce((n, g) => n + g.now, 0) - Math.floor((full * cap.percent) / 100);
    for (const id of [...applied].reverse()) {
      if (over <= 0) break;
      const offs = goods.map((g) => (g.giftCard ? 0 : g.off[id]));
      const back = Math.min(over, offs.reduce((a, b) => a + b, 0));
      share(back, offs).forEach((c, i) => { goods[i].off[id] -= c; goods[i].now += c; });
      over -= back;
    }
  }
  return { goods, applied, free, total: goods.reduce((n, g) => n + g.now, 0), shipping: free || goods.every((g) => g.giftCard) ? 0 : store.shipping };
}

/** Which units a "buy this, get that" deal gives away: the dearest pay for the deal and the cheapest are free. */
function gifts(rule, goods, fits) {
  const free = goods.map(() => 0);
  const spare = goods.map((g) => g.n);
  const dear = goods.map((_, i) => i).sort((a, b) => goods[b].price - goods[a].price);
  const cheap = [...dear].reverse();
  const buy = rule.when.find((c) => c.type === 'buy');
  const pull = (order, what, want, note) => {
    let got = 0;
    for (const i of order) while (got < want && spare[i] > 0 && fits(goods[i], what)) { spare[i]--; got++; if (note) free[i]++; }
    return got;
  };
  for (;;) {
    if (buy && pull(dear, buy.item, buy.qty, false) < buy.qty) break;
    if (pull(cheap, rule.then.item, rule.then.qty, true) === 0) break;
    if (!buy || rule.oncePerOrder) break;
  }
  return free;
}

/** What has to be true of the store before "no single order" can stand for "no number of orders". */
function conditions(store, promises) {
  const on = (t) => store.guards.some((g) => g.type === t);
  const out = [];
  if (store.guards.some((g) => !KNOWN.includes(g.type))) out.push('The store has a safeguard this checker does not know.');
  if (store.rules.some((r) => r.oncePerShopper && !r.code)) out.push('A once per shopper deal has no code.');
  if (store.points && store.points.centsPerPoint % 1 !== 0) out.push('A point is worth a fraction of a cent.');
  if (store.points && !on('points_settle')) out.push('Spent points are not taken out of a refund.');
  if ((store.reward || (store.referral && !on('one_card_one_shopper'))) && !on('thanks_settle')) out.push('Spent reward cards are not taken out of a refund.');
  if (promises.some((p) => p.type === 'one_each') && (store.referral || store.rules.some((r) => r.oncePerShopper)) && !on('one_card_one_shopper')) out.push('A second account counts as a second person.');
  if (promises.some((p) => p.type === 'earned_after_return' && p.except.length) && on('refund_must_cover')) out.push('Kept deals and refused returns together are not covered.');
  return out;
}

/** Every basket: up to `items` things of any kind, then any two products in any amount up to `pair` cents of each. */
function* baskets(products, { items, pair }) {
  function* small(from, room, so) {
    if (so.length) yield so;
    for (let p = from; p < products.length; p++) for (let n = 1; n <= room; n++) yield* small(p + 1, room - n, [...so, [p, n]]);
  }
  yield* small(0, items, []);
  const most = products.map((p) => Math.floor(pair / Math.max(1, p.price)));
  for (let a = 0; a < products.length; a++) {
    for (let n = items + 1; n <= most[a]; n++) yield [[a, n]];
    for (let b = a + 1; b < products.length; b++) for (let n = 1; n <= most[a]; n++) for (let m = 1; m <= most[b]; m++) if (n + m > items) yield [[a, n], [b, m]];
  }
}

/** The check itself, in steps so a page can stay alive. Yields the number of orders so far. */
export function* steps(proof) {
  const began = performance.now();
  const { store, promises, bound, claim } = proof;
  const reasons = conditions(store, promises);
  const done = (orders, count, digest) => ({ ok: reasons.length === 0, orders, baskets: count, reasons, digest, ms: Math.round(performance.now() - began) });
  if (reasons.length) return done(0, 0, 0);

  const promise = (t) => promises.find((p) => p.type === t);
  const keep = promise('earned_after_return'), free = promise('no_free_money'), limit = promise('max_off');
  const guards = [...store.guards, ...(keep?.except ?? []).map((rule) => ({ type: 'recheck', rule }))];
  const shop = { ...store, guards };
  const on = (t) => guards.some((g) => g.type === t);
  const cpp = store.points?.centsPerPoint ?? 0;
  const cardsEarn = !on('gift_cards_no_points'), cardsCount = !on('gift_cards_no_thanks'), noCardBack = on('gift_cards_final');
  const cap = guards.find((g) => g.type === 'cap');
  const codes = [...new Set(store.rules.map((r) => r.code).filter(Boolean))];
  const sets = codes.reduce((all, c) => [...all, ...all.map((s) => [...s, c])], [[]]);
  /** What reward cards an amount of spending is worth, counting part of a card as part of its value. */
  const thanks = (spent) => (store.reward ? (spent * store.reward.card) / store.reward.every : 0) + (store.referral && !on('one_card_one_shopper') && spent >= store.referral.min ? store.referral.card : 0);

  // Every basket at the till, at every set of codes.
  const name = store.products.map((_, i) => 1 + Math.floor((Math.sqrt(4 * i * i + 4 * i + 3) * 1e4) % 1 * 2 ** 42) + i);
  const number = (b) => b.reduce((n, [p, k]) => n + name[p] * k, 0);
  const book = new Map();
  let count = 0;
  for (const b of baskets(store.products, bound)) {
    const face = b.reduce((n, [p, k]) => n + (store.products[p].giftCard ? store.products[p].price * k : 0), 0);
    const at = sets.map((s) => {
      const sale = till(shop, b, s);
      const base = sale.goods.reduce((n, g) => n + (g.giftCard && !cardsEarn ? 0 : g.now), 0);
      const points = store.points && sale.total > 0 ? Math.floor((base * store.points.perDollar) / 100) : 0;
      return { sale, base, points, cost: sale.total + sale.shipping - face - points * cpp };
    });
    // Nobody has to type a code, so the fair price at a set of codes is the best over its subsets.
    const fair = sets.map((s) => Math.min(...sets.flatMap((x, i) => (x.every((c) => s.includes(c)) ? [at[i].cost] : []))));
    const n = number(b);
    if (book.has(n)) throw new Error('Two baskets got the same number.');
    book.set(n, { b, at, fair });
    if (++count % 400 === 0) yield 0;
  }

  let orders = 0, digest = 0, rounding = 0;
  const said = new Set();
  const lose = (what, cents, b, s) => {
    if (cents <= 0) return;
    if (cents <= TOLERATED) { rounding = Math.max(rounding, cents); return; }
    if (!said.has(what)) { said.add(what); reasons.push(`${what}: ${b.map(([p, n]) => `${n} ${store.products[p].name}`).join(', ')}${s.length ? ` with ${s.join(', ')}` : ''} loses ${cents} cents.`); }
  };

  for (const { b, at } of book.values()) for (const [c, codesTyped] of sets.entries()) {
    const { sale, base, points } = at[c];
    if (codesTyped.some((code) => !store.rules.some((r) => r.code === code && sale.applied.includes(r.id)))) continue;
    const g = sale.goods;
    const start = sale.total + sale.shipping;
    const size = b.reduce((n, [, k]) => n * (k + 1), 1);
    orders += size;
    const deals = guards.filter((x) => (x.type === 'recheck' || x.type === 'refund_must_cover') && sale.applied.includes(x.rule));
    const offs = g.map((l) => sale.applied.map((id) => l.off[id]));
    const names = g.map((l) => name[l.p]);

    // Each leftover is a number: how many of the first thing, plus (n + 1) times how many of the second, and so on.
    const owed = new Float64Array(size), needs = new Float64Array(size).fill(-Infinity), pts = new Float64Array(size), fair = new Float64Array(size);
    const price = new Float64Array(size), aside = new Float64Array(size), face = new Float64Array(size), spent = new Float64Array(size);
    const has = g.map(() => 0);
    let owedAll = 0, fairAll = 0, ptsAll = 0;
    for (let k = 0; k < size; k++) {
      let real = 0, cards = 0, id = 0;
      for (let i = 0; i < g.length; i++) {
        const n = has[i];
        if (!n) continue;
        id += names[i] * n;
        let left = g[i].price * n;
        for (const o of offs[i]) left -= Math.round((o * n) / g[i].n);
        if (g[i].giftCard) { cards += left; face[k] += g[i].price * n; } else { real += left; price[k] += g[i].price * n; }
      }
      const paid = real + cards;
      const again = k ? book.get(id) : null;
      const now = again?.at[c];
      let gone = 0, goneShip = 0, must = 0;
      if (now) for (const d of deals) {
        let was = 0;
        for (let i = 0; i < g.length; i++) was += Math.round((g[i].off[d.rule] * has[i]) / g[i].n);
        let still = 0;
        if (now.sale.applied.includes(d.rule)) for (const l of now.sale.goods) still += l.off[d.rule];
        const ship = sale.free === d.rule ? now.sale.shipping : 0;
        const lost = Math.max(0, was - still);
        if (d.type === 'recheck') { gone += lost; goneShip += ship; } else must = Math.max(must, lost + ship);
      }
      gone = now ? Math.min(gone, Math.max(0, now.sale.total - paid)) : 0;
      const low = cap ? Math.max(0, price[k] - Math.floor((price[k] * cap.percent) / 100) - real) : 0;
      const ship = price[k] > 0 ? sale.shipping + goneShip : 0;
      const more = Math.max(gone, low);
      owed[k] = paid + more + ship;
      if (must > 0) needs[k] = paid + (price[k] > 0 ? sale.shipping : 0) + Math.max(must, gone + goneShip);
      aside[k] = cards + ship;
      spent[k] = real + (cardsCount ? cards : 0);
      fair[k] = again ? again.fair[c] : 0;
      let p = points;
      if (store.points) {
        p = base > 0 ? Math.floor((points * (real + (cardsEarn ? cards : 0))) / base) : 0;
        if (!store.points.takenBackOnReturn && cpp > 0) {
          // Points earned on money that is taken back later go with it, unless the store kept more than the goods now cost.
          const extra = Math.max(0, paid + more - (now ? now.sale.total : 0));
          if (extra > 0 && base > 0) p = Math.min(p, Math.floor((points * (now ? now.base : 0)) / base));
          p += Math.floor(extra / cpp);
        }
      }
      pts[k] = Math.min(points, p);
      owedAll += owed[k]; fairAll += fair[k]; ptsAll += pts[k];
      for (let i = 0; i < g.length; i++) { if (++has[i] <= g[i].n) break; has[i] = 0; }
    }
    let mark = 2166136261;
    for (const x of [sale.total, sale.shipping, points, owedAll, fairAll, ptsAll]) mark = Math.imul(mark ^ (x % 4294967296), FACTOR);
    digest = (digest + (mark >>> 0)) % 4294967296;

    /** The most that is lost if the shopper ends up with leftover k while the store holds `held`. */
    const profit = (k, held, p) => (free ? Math.floor(thanks(spent[k]) - (held - face[k] - p * cpp)) : 0);
    const excess = (k, held) => (limit ? Math.ceil((price[k] * (100 - limit.percent)) / 100) - (held - aside[k]) : 0);
    const gain = (k, held, p) => (keep && k < size - 1 ? fair[k] - (held - face[k] - p * cpp) : 0);
    const worst = (k, held, p) => {
      lose('Money for nothing', profit(k, held, p), b, codesTyped);
      lose('Past the limit', excess(k, held), b, codesTyped);
      lose('Better off after a return', gain(k, held, p), b, codesTyped);
    };
    worst(size - 1, start, points);

    // Taking gift cards out of the basket must not make the goods dearer, and the cards must not count toward a reward.
    if (free && face[size - 1] > 0) {
      const rest = b.filter(([p]) => !store.products[p].giftCard);
      const alone = rest.length ? book.get(number(rest)) : null;
      let least = Infinity;
      sets.forEach((s, x) => {
        if (!s.every((code) => codesTyped.includes(code))) return;
        const o = alone?.at[x];
        const more = store.reward || (store.referral && !on('one_card_one_shopper')) ? Math.max(0, spent[size - 1] - (o ? o.sale.total : 0)) : 0;
        least = Math.min(least, (o ? o.cost : 0) - at[c].cost + (more > 0 ? Math.max(TOLERATED + 1, Math.ceil(thanks(more))) : 0));
      });
      lose('Gift cards make the goods cheaper', least, b, codesTyped);
    }

    // Two returns reach everything: the first brings what the store holds down as far as it goes, the second ends at k.
    const may = (k) => start >= needs[k] && !(noCardBack && face[k] < face[size - 1]);
    const steps_ = [];
    g.reduce((n, l) => { steps_.push(n); return n * (l.n + 1); }, 1);
    const count_ = (k, i) => Math.floor(k / steps_[i]) % (g[i].n + 1);
    const least = new Float64Array(size).fill(start);
    for (let k = 0; k < size - 1; k++) if (may(k)) least[k] = Math.min(start, owed[k]);
    g.forEach((l, i) => { for (let k = size - 1; k >= 0; k--) if (count_(k, i) < l.n) least[k] = Math.min(least[k], least[k + steps_[i]]); });
    for (let k = 0; k < size - 1; k++) {
      if (!may(k)) continue;
      if (least[k] >= needs[k] || needs[k] === -Infinity) { worst(k, least[k], pts[k]); continue; }
      // The store turns some of the ways down. Whatever way is left, it holds at least this much.
      const sure = Math.min(owed[k], needs[k]);
      if (profit(k, sure, pts[k]) <= 0 && excess(k, sure) <= 0 && gain(k, sure, pts[k]) <= 0) continue;
      for (let t = k; t < size; t++) {
        if (t !== k && t !== size - 1 && !may(t)) continue;
        const held = t === k ? start : Math.min(start, t === size - 1 ? start : owed[t]);
        if (held < needs[k] || !g.every((_, i) => count_(t, i) >= count_(k, i))) continue;
        worst(k, Math.min(held, owed[k]), Math.min(pts[k], t === k ? points : pts[t]));
      }
    }
    if (orders % 97 < size) yield orders;
  }

  if (claim) {
    if (claim.baskets !== count) reasons.push(`The proof says ${claim.baskets} baskets. There are ${count}.`);
    if (claim.orders !== orders) reasons.push(`The proof says ${claim.orders} outcomes. There are ${orders}.`);
    if (claim.digest !== digest) reasons.push('The two programs do not agree on every price.');
    if (claim.rounding !== rounding) reasons.push(`The proof says rounding gives away ${claim.rounding} cents at most. It is ${rounding}.`);
  }
  return done(orders, count, digest);
}

export function check(proof) {
  const it = steps(proof);
  for (;;) { const n = it.next(); if (n.done) return n.value; }
}
