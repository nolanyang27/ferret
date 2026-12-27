/**
 * The hunt. Plain code, seeded, with a fixed budget of plans.
 * 1. Plans handed in (remembered leaks, a model's ideas) and small changes to them.
 * 2. Every small basket, plus baskets that sit right on the edge of a rule, each with returns.
 * 3. The most promising shoppers go on to a second and third order, spending what they gained.
 */
import { matches, play } from './engine.ts';
import { describeLeak, perUnit } from './leak.ts';
import { codeChoices, judge, SMALLEST_LEAK, type Finding } from './promises.ts';
import { giftCards } from './shelf.ts';
import type { Basket, Cents, Intent, Leak, Plan, Product, Step, Store } from './types.ts';

export interface HuntOptions {
  budget: number;
  seed: number;
  /** Tried first. */
  seeds?: Plan[];
  /** Share of the budget spent on random changes to the best plans so far. The Auditor uses more. */
  mutate?: number;
  maxLeaks?: number;
  /** Hears every plan tried and what the store lost by it. It can't change the hunt. */
  onTry?: (plan: Plan, lost: Cents) => void;
}

/** The Shopper's first look at a store. The page repeats it to draw every order that was tried. */
export const firstHunt = (store: Store, intent: Intent, more: { seed?: number; effort?: number; seeds?: Plan[]; onTry?: HuntOptions['onTry'] } = {}) =>
  hunt(store, intent, { budget: Math.round(20_000 * (more.effort ?? 1)), seed: more.seed ?? 1, mutate: 0.1, ...(more.seeds ? { seeds: more.seeds } : {}), ...(more.onTry ? { onTry: more.onTry } : {}) });

export interface HuntProgress { tried: number; leaking: number; worst: Cents }
export interface HuntResult extends HuntProgress { leaks: Leak[] }

export function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const buyStep = (items: Basket, codes: string[] = [], spend = false): Step => ({ do: 'buy', items, codes, usePoints: spend, useGiftCard: spend });

/** At most eight products that stand for the whole shelf: whatever rules mention, then the ends of each category. */
export function shortlist(store: Store, max = 8): Product[] {
  const picked = new Set<Product>();
  const selectors = store.rules.flatMap((r) => [
    ...r.when.map((c) => (c.type === 'buy' ? c.item : c.on)),
    ...(r.then.type === 'percent' ? [r.then.on] : r.then.type === 'free' ? [r.then.item] : []),
  ]);
  const ends = (list: Product[]) => {
    const sorted = [...list].sort((a, b) => a.price - b.price);
    return sorted.length > 1 ? [sorted[0]!, sorted.at(-1)!] : sorted;
  };
  for (const s of selectors) if (s.type !== 'any') ends(store.products.filter((p) => matches(s, p))).forEach((p) => picked.add(p));
  ends(store.products.filter((p) => p.giftCard)).forEach((p) => picked.add(p));
  for (const c of new Set(store.products.map((p) => p.category))) ends(store.products.filter((p) => p.category === c)).forEach((p) => picked.add(p));
  for (const p of store.products) picked.add(p);
  return [...picked].slice(0, max);
}

/** Baskets that just reach each rule, and every basket of up to three items. */
export function baskets(store: Store): Basket[] {
  const shelf = shortlist(store);
  const seen = new Map<string, Basket>();
  const add = (parts: [Product, number][]) => {
    const b: Basket = {};
    for (const [p, n] of parts) if (n > 0) b[p.id] = (b[p.id] ?? 0) + n;
    const key = Object.keys(b).sort().map((k) => `${k}:${b[k]}`).join(',');
    if (key && !seen.has(key)) seen.set(key, b);
  };
  const deepest = Math.min(90, Math.max(0, ...store.rules.map((r) => (r.then.type === 'percent' ? r.then.off : 0))));

  for (const rule of store.rules) {
    const gift: [Product, number][][] = rule.then.type === 'free'
      ? shelf.filter((p) => matches((rule.then as { item: Parameters<typeof matches>[0] }).item, p)).map((p) => [[p, (rule.then as { qty: number }).qty]])
      : [[]];
    for (const c of rule.when) {
      for (const a of shelf) {
        if (!matches(c.type === 'buy' ? c.item : c.on, a)) continue;
        for (const extra of gift) {
          if (c.type === 'buy') {
            add([[a, c.qty], ...extra]);
            for (const b of shelf) {
              add([[a, c.qty], [b, 1], ...extra]);
              if (c.qty > 1 && matches(c.item, b)) add([[a, c.qty - 1], [b, 1], ...extra]);
            }
          } else {
            for (const target of [c.min, Math.ceil((c.min * 100) / (100 - deepest))]) {
              for (const b of [null, ...shelf]) {
                const others: [Product, number][] = [...(b ? [[b, 1] as [Product, number]] : []), ...extra];
                const counted = others.reduce((sum, [p, q]) => sum + (matches(c.on, p) ? p.price * q : 0), 0);
                // The free item can count toward the amount that earns it, so both edges are tried.
                for (const already of new Set([b && matches(c.on, b) ? b.price : 0, counted])) {
                  const n = Math.ceil((target - already) / a.price);
                  if (n >= 0 && n <= 100) add([[a, n], ...others]);
                }
              }
            }
          }
        }
      }
    }
  }
  // A percentage grows with the basket. Past some size it is worth more than the item that earned it.
  for (const { when, then } of store.rules) if (then.type === 'percent') for (const c of when) for (const a of shelf) {
    if (!matches(c.type === 'buy' ? c.item : c.on, a)) continue;
    const earns = c.type === 'buy' ? c.qty : Math.ceil(c.min / a.price);
    for (const b of shelf) if (b !== a && matches(then.on, b)) {
      const n = Math.floor((a.price * 100) / (then.off * b.price)) + 1;
      if (earns <= 100 && n <= 40) add([[a, earns], [b, n]]);
    }
  }
  for (const [i, a] of shelf.entries()) {
    add([[a, 1]]);
    for (const [j, b] of shelf.slice(i).entries()) {
      add([[a, 1], [b, 1]]);
      for (const c of shelf.slice(i + j)) add([[a, 1], [b, 1], [c, 1]]);
    }
  }
  return [...seen.values()];
}

/** Ways to send part of a basket back. Small baskets get every way, large ones the edges. */
export function returnsOf(b: Basket): Basket[] {
  const entries = Object.entries(b);
  const size = entries.reduce((n, [, q]) => n + q, 0);
  if (size <= 4) {
    let out: Basket[] = [{}];
    for (const [id, q] of entries) out = out.flatMap((o) => Array.from({ length: q + 1 }, (_, n) => (n ? { ...o, [id]: n } : o)));
    return out.filter((o) => Object.keys(o).length > 0);
  }
  const out: Basket[] = [];
  for (const [id, q] of entries) {
    for (const n of new Set([1, q - 1, q])) if (n > 0) out.push({ [id]: n });
    const others = Object.fromEntries(entries.filter(([x]) => x !== id));
    if (Object.keys(others).length) out.push(others, q > 1 ? { ...others, [id]: q - 1 } : others);
  }
  return out;
}

/** Whether a second account could matter: the owner cares about it, or the store pays for new shoppers. */
export const usesAccounts = (store: Store, intent: Intent) => !!store.reward || !!store.referral || intent.promises.some((p) => p.type === 'one_each');

/** One small random change to a plan. `accounts` lets it move an order to another account. */
export function mutate(plan: Plan, store: Store, rnd: () => number, accounts = !!store.reward || !!store.referral): Plan {
  const pick = <T,>(xs: T[]): T => xs[Math.floor(rnd() * xs.length)]!;
  const next: Plan = plan.map((s) => (s.do === 'buy' ? { ...s, items: { ...s.items }, codes: [...s.codes] } : { ...s, items: { ...s.items } }));
  const codes = [...new Set(store.rules.flatMap((r) => (r.code ? [r.code] : [])))];
  const buys = next.filter((s): s is Extract<Step, { do: 'buy' }> => s.do === 'buy');
  const step = pick(next);
  switch (Math.floor(rnd() * (accounts ? 8 : 7))) {
    case 0: { const p = pick(store.products); step.items[p.id] = (step.items[p.id] ?? 0) + 1; break; }
    case 1: { const id = pick(Object.keys(step.items)); if (id) step.items[id] = Math.max(0, step.items[id]! - 1); break; }
    case 2: { const id = pick(Object.keys(step.items)); const p = pick(store.products); if (id) { const n = step.items[id]!; delete step.items[id]; step.items[p.id] = (step.items[p.id] ?? 0) + n; } break; }
    case 3: if (codes.length && step.do === 'buy') { const c = pick(codes); step.codes = step.codes.includes(c) ? step.codes.filter((x) => x !== c) : [...step.codes, c]; } break;
    case 4: { const order = Math.floor(rnd() * buys.length); const id = pick(Object.keys(buys[order]!.items)); if (id) next.push({ do: 'return', order, items: { [id]: Math.max(1, Math.ceil(rnd() * buys[order]!.items[id]!)) } }); break; }
    case 5: next.push(buyStep({ [pick(store.products).id]: 1 }, codes.length && rnd() < 0.5 ? [pick(codes)] : [], true)); break;
    case 7: if (step.do === 'buy') { const as = Math.floor(rnd() * 3); if (as) { step.as = as; if (store.referral) step.invitedBy = 0; } else { delete step.as; delete step.invitedBy; } } break;
    default: if (step.do === 'buy') { step.usePoints = !step.usePoints; step.useGiftCard = step.usePoints; } else step.order = Math.floor(rnd() * buys.length);
  }
  for (const s of next) for (const id of Object.keys(s.items)) if (!(s.items[id]! > 0)) delete s.items[id];
  return next.filter((s) => s.do === 'buy' || Object.keys(s.items).length > 0).slice(0, 8);
}

/** The same shopping always gets the same name, whatever order it was written in. */
export function planKey(plan: Plan): string {
  let s = '';
  for (const x of plan) {
    const ids = Object.keys(x.items);
    if (ids.length > 1) ids.sort();
    s += x.do === 'buy' ? `b${x.as ?? 0}${x.invitedBy ?? ''}${x.usePoints ? 'p' : ''}${x.useGiftCard ? 'g' : ''}${x.codes.length > 1 ? [...x.codes].sort().join() : x.codes[0] ?? ''}:` : `r${x.order}:`;
    for (const id of ids) s += `${id}*${x.items[id]},`;
    s += ';';
  }
  return s;
}

export function* hunt(store: Store, intent: Intent, opts: HuntOptions): Generator<HuntProgress, HuntResult> {
  const { budget } = opts;
  const second = usesAccounts(store, intent);
  const rnd = random(opts.seed);
  const at: HuntProgress = { tried: 0, leaking: 0, worst: 0 };
  const best = new Map<string, { plan: Plan; found: Finding }>();
  const rank = (p: Plan) => p.reduce((n, s) => n + 10 + Object.values(s.items).reduce((a, b) => a + b, 0) + (s.do === 'buy' ? s.codes.length : 0), 0);

  const done = new Set<string>();
  /** Null when the plan is harmless, or was tried before. A repeat costs nothing. */
  const attempt = (plan: Plan): Finding | null => {
    const name = planKey(plan);
    if (done.has(name)) return null;
    done.add(name);
    at.tried++;
    const found = judge(store, intent, plan);
    opts.onTry?.(plan, found?.amount ?? 0);
    if (!found) return null;
    at.leaking++;
    const cards = giftCards(store).some((p) => plan.some((s) => (s.items[p.id] ?? 0) > 0));
    const key = [found.promise, ...[...found.outcome.rulesUsed].sort(), cards, plan.some((s) => s.do === 'buy' && s.usePoints)].join('|');
    const old = best.get(key);
    const gain = perUnit(plan, found.amount) - (old ? perUnit(old.plan, old.found.amount) : 0);
    if (!old || gain > 0 || (gain === 0 && rank(plan) < rank(old.plan))) {
      best.set(key, { plan, found });
    }
    return found;
  };
  const spent = () => at.tried >= budget;

  // The same leak often shows up in several shapes. Shorten each, then keep the clearest example of each kind.
  const shortened = new Map<Plan, Leak>();
  const kinds = (): Leak[] => {
    const leaks = new Map<string, Leak>();
    for (const { plan, found } of best.values()) {
      const leak = shortened.get(plan) ?? describeLeak(store, intent, plan, found, 'search');
      shortened.set(plan, leak);
      const old = leaks.get(leak.id);
      if (!old || perUnit(leak.plan, leak.amount) > perUnit(old.plan, old.amount)) leaks.set(leak.id, leak);
    }
    return [...leaks.values()].sort((a, b) => b.amount - a.amount || a.plan.length - b.plan.length);
  };
  const now = (): HuntProgress => ({ ...at, worst: kinds()[0]?.amount ?? 0 });

  // 1. Ideas handed in.
  for (const plan of opts.seeds ?? []) {
    if (spent()) break;
    attempt(plan);
  }

  // The same welcome twice, from two accounts.
  if (intent.promises.some((p) => p.type === 'one_each')) for (const rule of store.rules.filter((r) => r.oncePerShopper)) {
    const typed = rule.code ? [rule.code] : [];
    const earning = baskets(store).filter((b) => play(store, [buyStep(b, typed)]).rulesUsed.includes(rule.id)).slice(0, 40);
    for (const b of earning) {
      const again = buyStep(b, typed);
      if (again.do === 'buy') attempt([buyStep(b, typed), { ...again, as: 1, ...(store.referral ? { invitedBy: 0 } : {}) }]);
    }
  }

  // 2. Small baskets and edges, each with every sensible return.
  const systematic = Math.floor(budget * (1 - (opts.mutate ?? 0.1)));
  const codes = codeChoices(store);
  const frontier: { plan: Plan; score: number; key: string }[] = [];
  const shelf = shortlist(store);
  const consider = (plan: Plan, extra: Cents) => {
    const o = play(store, plan);
    if (o.refused) return;
    const purse = o.gift + Math.floor(o.points * (store.points?.centsPerPoint ?? 0));
    if (purse + extra <= 0 && !plan.some((s) => s.do === 'buy' && s.codes.length)) return;
    const first = plan[0]!;
    frontier.push({ plan, score: extra * 4 + purse, key: `${Object.keys(first.items).sort().join()}|${first.do === 'buy' ? first.codes.join() : ''}|${plan.length}` });
  };
  let ticks = 0;
  const due = () => ++ticks % 400 === 0;

  outer: for (const b of baskets(store)) {
    for (const c of codes) {
      if (at.tried >= systematic * 0.7) break outer;
      const plan = [buyStep(b, c)];
      consider(plan, attempt(plan)?.amount ?? 0);
      for (const r of returnsOf(b)) {
        if (at.tried >= systematic * 0.7) break outer;
        const whole: Plan = [...plan, { do: 'return', order: 0, items: r }];
        const f = attempt(whole);
        if (f) consider(whole, f.amount);
        if (due()) yield now();
      }
    }
  }

  // 3. Follow the most promising shoppers into more orders.
  const canCarryOver = giftCards(store).length > 0 || !!store.points;
  for (let depth = 0; canCarryOver && depth < 2 && at.tried < systematic; depth++) {
    const beam: typeof frontier = [];
    const keys = new Set<string>();
    for (const f of frontier.sort((a, b) => b.score - a.score)) {
      if (beam.length >= 40) break;
      if (keys.has(f.key)) continue;
      keys.add(f.key);
      beam.push(f);
    }
    frontier.length = 0;
    const room = depth === 0 ? at.tried + (systematic - at.tried) * 0.7 : systematic;
    deeper: for (const { plan } of beam) {
      const orders = plan.filter((s) => s.do === 'buy');
      for (const p of shelf) {
        for (const c of codes.filter((x) => x.length <= 1)) {
          const more: Plan = [...plan, buyStep({ [p.id]: 1 }, c, true)];
          const f = attempt(more);
          consider(more, f?.amount ?? 0);
          for (const [i, o] of orders.entries()) {
            const sent = plan.filter((s) => s.do === 'return' && s.order === i);
            const back = sent.length ? [] : [o.items, ...(Object.keys(o.items).length > 1 ? Object.entries(o.items).map(([id, n]) => ({ [id]: n })) : [])];
            for (const items of back) {
              if (at.tried >= room) break deeper;
              const whole: Plan = [...more, { do: 'return', order: i, items }];
              const g = attempt(whole);
              if (g) consider(whole, g.amount);
              if (due()) yield now();
            }
          }
          if (at.tried >= room) break deeper;
        }
      }
    }
  }

  // 4. Random changes to the best plans so far, and to anything handed in.
  const pool: Plan[] = [...(opts.seeds ?? []), ...[...best.values()].map((b) => b.plan), ...baskets(store).slice(0, 60).map((b) => [buyStep(b)])];
  for (let draws = 0; !spent() && pool.length > 0 && draws < budget * 3; draws++) {
    let plan = pool[Math.floor(rnd() * pool.length)]!;
    for (let n = 1 + Math.floor(rnd() * 3); n > 0; n--) plan = mutate(plan, store, rnd, second);
    if (attempt(plan) && pool.length < 400) pool.push(plan);
    if (due()) yield now();
  }

  const leaks = kinds();
  return { ...now(), leaks: leaks.slice(0, opts.maxLeaks ?? 12) };
}

/** A basket near the edge of a rule, or a small one. Codes change where the edge is, so it lands on both sides. */
function edgeBasket(store: Store, rnd: () => number): Basket {
  const pick = <T,>(xs: T[]): T => xs[Math.floor(rnd() * xs.length)]!;
  const b: Basket = {};
  const add = (p: Product, n = 1) => { b[p.id] = (b[p.id] ?? 0) + n; };
  const edges = store.rules.flatMap((r) => r.when);
  // Sometimes two rules at once, because one deal can take the place of another.
  for (let rules = edges.length === 0 || rnd() < 0.2 ? 0 : rnd() < 0.7 ? 1 : 2; rules > 0; rules--) {
    const c = pick(edges);
    const counts = store.products.filter((p) => matches(c.type === 'buy' ? c.item : c.on, p));
    if (c.type === 'buy') add(pick(counts), c.qty);
    else for (let sum = 0, goal = c.min * (1 + rnd() * 0.5), n = 0; counts.length && sum < goal && n < 40; n++) { const p = pick(counts); add(p); sum += p.price; }
  }
  for (let n = Object.keys(b).length ? (rnd() < 0.6 ? 0 : 1) : 1 + Math.floor(rnd() * 3); n > 0; n--) add(pick(store.products));
  return b;
}

function edgePlan(store: Store, rnd: () => number, codes: string[][], accounts: boolean): Plan {
  const plan: Plan = [];
  const left: Basket[] = [];
  const cards = giftCards(store);
  const saves = !!store.points || !!store.reward || !!store.referral;
  const orders = !saves && rnd() < 0.6 ? 1 : rnd() < 0.6 ? 2 : 3;
  for (let i = 0; i < orders; i++) {
    // Points and rewards add up over big orders, and gift cards bought with them are how they come back around.
    const items = i > 0 && cards.length && rnd() < 0.35 ? { [cards[Math.floor(rnd() * cards.length)]!.id]: 1 } : edgeBasket(store, rnd);
    if (saves && i === 0 && rnd() < 0.3) { const times = 2 + Math.floor(rnd() * 7); for (const id of Object.keys(items)) items[id] = Math.min(40, items[id]! * times); }
    plan.push({ ...buyStep(items, codes[Math.floor(rnd() * codes.length)], rnd() < 0.5), ...(accounts && i > 0 && rnd() < 0.4 ? { as: 1, ...(store.referral ? { invitedBy: 0 } : {}) } : {}) } as Step);
    left.push({ ...items });
    for (let n = Math.floor(rnd() * 3); n > 0; n--) {
      const order = Math.floor(rnd() * left.length);
      const ids = Object.keys(left[order]!).filter((id) => left[order]![id]! > 0);
      if (!ids.length) continue;
      const id = ids[Math.floor(rnd() * ids.length)]!;
      const qty = rnd() < 0.6 ? 1 : left[order]![id]!;
      left[order]![id]! -= qty;
      plan.push({ do: 'return', order, items: { [id]: qty } });
    }
  }
  return plan.slice(0, 8);
}

/**
 * Aimed at what a short list of rules leaves out. Every plan is played twice, in the store as repaired and in the same store with every
 * safeguard on. Where both come out the same, the missing rules make no difference and the plan is dropped. Where they don't,
 * the plan is on to something: even a few cents are kept and changed a little until they are worth taking, or turn out to be harmless.
 */
export function* secondGuess(store: Store, full: Store, intent: Intent, opts: { budget: number; seed: number; seeds?: Plan[] }): Generator<HuntProgress, HuntResult> {
  const at: HuntProgress = { tried: 0, leaking: 0, worst: 0 };
  if (full.guards.every((g) => store.guards.some((x) => JSON.stringify(x) === JSON.stringify(g)))) return { ...at, leaks: [] };
  const rnd = random(opts.seed);
  const accounts = usesAccounts(store, intent);
  const codes = codeChoices(store);
  const done = new Set<string>();
  /** One small shelf for each kind of trick, so that an easy one can't crowd out the rest. */
  const shelves = new Map<string, { plan: Plan; lost: Cents }[]>();
  const through: Plan[] = [];
  const consider = (plan: Plan) => {
    const name = planKey(plan);
    if (done.has(name)) return;
    done.add(name);
    at.tried++;
    const now = play(store, plan);
    if (now.refused) return;
    const strict = play(full, plan);
    if (!strict.refused && strict.net === now.net && strict.gift === now.gift) return;
    const found = judge(store, intent, plan, 5);
    if (!found) return;
    const kind = [found.promise, plan.length, ...[...found.outcome.rulesUsed].sort()].join('|');
    let shelf = shelves.get(kind);
    if (!shelf) shelves.set(kind, shelf = []);
    shelf.push({ plan, lost: found.amount });
    if (shelf.length > 12) shelf.sort((a, b) => b.lost - a.lost).pop();
    if (found.amount >= SMALLEST_LEAK) { at.leaking++; at.worst = Math.max(at.worst, found.amount); if (through.length < 200) through.push(plan); }
  };
  for (const plan of opts.seeds ?? []) consider(plan);
  for (let draws = 0; at.tried < opts.budget && draws < opts.budget * 3; draws++) {
    if (shelves.size && rnd() < 0.5) {
      const kinds = [...shelves.values()];
      const shelf = kinds[Math.floor(rnd() * kinds.length)]!;
      const from = shelf[Math.floor(rnd() * shelf.length)]!;
      let plan = from.plan;
      for (let n = 1 + Math.floor(rnd() * 2); n > 0; n--) plan = mutate(plan, store, rnd, accounts);
      consider(plan);
    } else if (rnd() < 0.5) {
      // One order at the edge of a rule, and every single thing in it sent back.
      const items = edgeBasket(store, rnd);
      const buy = buyStep(items, codes[Math.floor(rnd() * codes.length)]);
      consider([buy]);
      const ids = Object.keys(items);
      const back = (id: string): Step => ({ do: 'return', order: 0, items: { [id]: 1 } });
      for (const id of ids) {
        consider([buy, back(id)]);
        if (ids.length > 2 && ids.length < 6) for (const next of ids) if (next !== id) consider([buy, back(id), back(next)]);
      }
    } else consider(edgePlan(store, rnd, codes, accounts));
    if (draws % 400 === 399) yield { ...at };
  }
  if (!through.length) return { ...at, leaks: [] };
  const sorted = hunt(store, intent, { budget: through.length, seed: opts.seed, seeds: through, mutate: 0 });
  for (;;) { const next = sorted.next(); if (next.done) return { ...at, leaks: next.value.leaks }; }
}
