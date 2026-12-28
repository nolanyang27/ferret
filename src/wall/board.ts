/**
 * The orders behind the wall: every order the Shopper tried in its first hunt, and every normal order the Cashier rings up.
 * `ring` plays all of them again with some rules added, so the screen can show what a rule really does.
 * Nothing here changes a store.
 */
import { play } from '../core/engine.ts';
import { formatGuard } from '../core/language.ts';
import { judge } from '../core/promises.ts';
import { firstHunt } from '../core/search.ts';
import type { Guard, Intent, Plan, Store } from '../core/types.ts';
import { normalPlans } from '../agents/cashier.ts';
import { everySafeguard } from '../agents/fixer.ts';
import type { Glance, OrderStory, Ring, Wall } from '../screens/wall-types.ts';

/** The page always starts a run with this seed. */
export const SEED = 1;
const MOST_ROWS = 7;

/** The order to show somebody first: a big loss in few steps with few things in the bag. Null when nothing loses money. */
function clearest(tries: Plan[], lost: number[]): number | null {
  const worst = lost.reduce((a, b) => Math.max(a, b), 0);
  if (worst === 0) return null;
  const things = (plan: Plan) => plan.reduce((n, step) => n + Object.values(step.items).reduce((a, b) => a + b, 0) + (step.do === 'buy' ? step.codes.length : 0), 0);
  for (const [steps, most] of [[2, 3], [2, 5], [3, 6], [4, 10], [Infinity, Infinity]] as const) {
    let best: number | null = null;
    tries.forEach((plan, i) => {
      if (plan.length > steps || things(plan) > most || lost[i]! < worst / 10) return;
      if (best === null || lost[i]! > lost[best]! || (lost[i] === lost[best] && things(plan) < things(tries[best]!))) best = i;
    });
    if (best !== null) return best;
  }
  return null;
}

export class Board {
  private readonly tries: Plan[] = [];
  private readonly normal: Plan[];
  private readonly paid: { cash: number; net: number }[];
  readonly wall: Wall;
  private readonly store: Store;
  private readonly intent: Intent;

  constructor(store: Store, intent: Intent, seeds: Plan[] = []) {
    this.store = store;
    this.intent = intent;
    const lost: number[] = [];
    const search = firstHunt(store, intent, { seed: SEED, seeds, onTry: (plan, amount) => { this.tries.push(plan); lost.push(amount); } });
    while (!search.next().done);
    if (this.tries.length === 0) throw new Error('The hunt reported no orders, so there is no wall. Does it call onTry?');

    // One row for each mix of deals an order used.
    const mixes = new Map<string, { rules: string[]; tries: number[] }>();
    this.tries.forEach((plan, i) => {
      const rules = [...play(store, plan).rulesUsed].sort((a, b) => place(store, a) - place(store, b));
      const mix = mixes.get(rules.join()) ?? { rules, tries: [] };
      mix.tries.push(i);
      mixes.set(rules.join(), mix);
    });
    const all = [...mixes.values()].sort((a, b) => b.tries.length - a.tries.length);
    const kept = all.length > MOST_ROWS ? all.slice(0, MOST_ROWS - 1) : all;
    kept.sort((a, b) => a.rules.length - b.rules.length || a.tries.length - b.tries.length);
    const rest = all.slice(kept.length === all.length ? all.length : MOST_ROWS - 1).flatMap((m) => m.tries);
    const row = new Uint8Array(this.tries.length);
    kept.forEach((m, r) => { for (const i of m.tries) row[i] = r; });
    for (const i of rest) row[i] = kept.length;

    this.normal = normalPlans(store, intent, SEED).plans;
    this.paid = this.normal.map((p) => play(store, p));
    const name = (id: string) => store.rules.find((r) => r.id === id)?.name ?? id;
    this.wall = {
      rows: [...kept.map((m) => m.rules.map(name)), ...(rest.length ? [null] : [])],
      row,
      lost: Uint32Array.from(lost),
      clearest: clearest(this.tries, lost),
      normal: this.normal.length,
      safeguards: offered(store, intent).map((guard) => ({ guard, text: formatGuard(guard, store) })),
    };
  }

  private with(guards: Guard[]): Store {
    return { ...this.store, guards: [...this.store.guards, ...guards] };
  }

  /** Same test as the Cashier's: a normal order is dearer when it is refused or leaves the shopper no better off. */
  ring(guards: Guard[]): Ring {
    const began = performance.now();
    const store = this.with(guards);
    const lost = Uint32Array.from(this.tries, (p) => judge(store, this.intent, p)?.amount ?? 0);
    const dearer: number[] = [];
    this.normal.forEach((p, i) => {
      const a = this.paid[i]!;
      const b = play(store, p);
      if ((a.cash !== b.cash || a.net !== b.net || b.refused !== null) && (b.refused !== null || b.net >= a.net)) dearer.push(i);
    });
    return { lost, dearer: Uint16Array.from(dearer), ms: Math.round(performance.now() - began) };
  }

  /** What each of these orders ends with: the goods kept, the money paid and what the store loses. */
  glances(which: number[], guards: Guard[]): Glance[] {
    const store = this.with(guards);
    return which.map((i) => {
      const plan = this.tries[i]!;
      const o = play(store, plan);
      return { kept: o.kept, paid: o.cash, lost: judge(store, this.intent, plan)?.amount ?? 0, refused: o.refused !== null };
    });
  }

  order(which: 'tried' | 'normal', i: number, guards: Guard[]): OrderStory | null {
    const plan = (which === 'tried' ? this.tries : this.normal)[i];
    if (!plan) return null;
    const store = this.with(guards);
    const o = play(store, plan, true);
    const f = which === 'tried' ? judge(store, this.intent, plan) : null;
    return { steps: o.receipt.map((l) => ({ text: l.text, cash: l.cash })), refused: o.refused, paid: o.cash, ...(which === 'normal' ? { before: this.paid[i]!.cash } : {}), ...(f && f.netPaid === o.cash ? { should: f.shouldPay } : {}), lost: f?.amount ?? 0 };
  }
}

const place = (store: Store, id: string) => store.rules.findIndex((r) => r.id === id);

/** Every safeguard the Fixer knows for this store, then each pair of deals that could be kept apart. */
function offered(store: Store, intent: Intent): Guard[] {
  const has = new Set(store.guards.map((g) => JSON.stringify(g)));
  const pairs = store.rules.flatMap((a, i) => store.rules.slice(i + 1).map((b): Guard => ({ type: 'no_combine', rules: [a.id, b.id] })));
  return [...everySafeguard(store, intent), ...pairs].filter((g) => !has.has(JSON.stringify(g))).slice(0, 14);
}
