/**
 * The Shopper's long game, played again so the page can show how it went. It hands heist() the same network, options and seed as
 * the run, and only listens in on `look`, so the search itself is the one in core/.
 */
import { heist, plainLook, type Scene } from '../core/heist.ts';
import { formatRule } from '../core/language.ts';
import { sight, smell, trainedLook, weightCount, type Sight, type Weights } from '../core/nose.ts';
import { random } from '../core/search.ts';
import { play } from '../core/engine.ts';
import { judge } from '../core/promises.ts';
import type { Cents, Intent, Plan, Step, Store } from '../core/types.ts';
import type { Clue, Ending, Layer, PlanStory } from '../screens/inside-types.ts';

export interface GameOptions { wallet: Cents; steps: number; tries: number; seed: number }
/** heist() goes on with this many plans unless told otherwise. */
const WIDTH = 24;

/** The network learned log(1 + 50 × share of the wallet). This turns its answer back into money. */
export const inMoney = (score: number, wallet: Cents): Cents => Math.max(0, Math.round((Math.expm1(score) / 50) * wallet));

export class Game {
  private readonly plans: Plan[][] = [];
  private readonly layers: Layer[] = [];
  private readonly store: Store;
  private readonly intent: Intent;
  private readonly net: Weights;
  private readonly o: GameOptions;

  constructor(store: Store, intent: Intent, net: Weights, o: GameOptions) {
    this.store = store;
    this.intent = intent;
    this.net = net;
    this.o = o;
  }

  /** Yields each step as soon as the search has finished it. */
  *run(): Generator<Layer, Ending> {
    const { store, intent, net } = this;
    const { wallet, steps, tries, seed } = this.o;
    const began = performance.now();
    const network = trainedLook(net, store, intent, wallet);
    const plain = plainLook(store);
    let place = new Map<Step, number>();
    let layer: Omit<Layer, 'tried'> | null = null;
    const look = (scenes: Scene[], left: number) => {
      const score = Array.from(network(scenes, left));
      const kept = score.map((s, i) => [s, i] as const).sort((a, b) => b[0] - a[0]).slice(0, WIDTH).map(([, i]) => i);
      layer = {
        step: this.plans.length + 1,
        guess: Float32Array.from(score, (s) => inMoney(s, wallet)),
        plain: Float32Array.from(plain(scenes, left)),
        taken: Uint32Array.from(scenes, (s) => s.loss),
        // Every step is its own object, so the last one tells which plan this grew from.
        from: Int32Array.from(scenes, (s) => (s.plan.length > 1 ? place.get(s.plan.at(-2)!) ?? -1 : -1)),
        kept: Int32Array.from(kept),
      };
      this.plans.push(scenes.map((s) => s.plan));
      place = new Map(kept.map((i) => [scenes[i]!.plan.at(-1)!, i]));
      return score;
    };
    const search = heist(store, intent, { wallet, steps, tries, look, width: WIDTH }, random(seed));
    for (;;) {
      const next = search.next();
      if (next.done) {
        const { best, tried } = next.value;
        const path: number[] = [];
        if (best) {
          let i = this.plans[best.plan.length - 1]!.indexOf(best.plan);
          for (let s = best.plan.length - 1; s >= 0 && i >= 0; s--) { path.unshift(i); i = this.layers[s]!.from[i]!; }
        }
        return { loss: best?.loss ?? 0, path, tried, width: WIDTH, weights: weightCount(net), ms: Math.round(performance.now() - began) };
      }
      if (layer) { const l: Layer = { ...(layer as Omit<Layer, 'tried'>), tried: next.value }; this.layers.push(l); layer = null; yield l; }
    }
  }

  /** The same search with the rule of thumb doing the picking. */
  *race(): Generator<number, { loss: Cents; tried: number }> {
    const { wallet, steps, tries, seed } = this.o;
    const search = heist(this.store, this.intent, { wallet, steps, tries, look: plainLook(this.store), width: WIDTH }, random(seed));
    for (;;) { const next = search.next(); if (next.done) return { loss: next.value.best?.loss ?? 0, tried: next.value.tried }; yield next.value; }
  }

  story(step: number, i: number): PlanStory | null {
    const layer = this.layers[step - 1];
    const plan = this.plans[step - 1]?.[i];
    if (!layer || !plan) return null;
    const { store, intent, net } = this;
    const { wallet, steps } = this.o;
    const outcome = play(store, plan, true);
    const seen = sight(store, intent, { plan, outcome, loss: judge(store, intent, plan)?.amount ?? 0 }, wallet, steps - step);
    const score = smell(net);
    const { cells, answer } = fire(net, seen);
    const place = (of: Float32Array) => { let n = 1; for (const x of of) if (x > of[i]!) n++; return n; };
    const drop = (kind: keyof Omit<Sight, 'total'>, k: number) => inMoney(score({ ...seen, [kind]: seen[kind].filter((_, j) => j !== k) }), wallet);
    const buys = plan.flatMap((s, k) => (s.do === 'buy' ? [k + 1] : []));
    const clues: Clue[] = [
      ...seen.orders.map((_, k): Clue => ({ kind: 'order', name: `Step ${buys[k] ?? k + 1}’s order`, without: drop('orders', k) })),
      ...seen.rules.map((_, k): Clue => ({ kind: 'rule', name: store.rules[k]?.name ?? formatRule(store.rules[k]!, store), without: drop('rules', k) })),
      ...(seen.accounts.length > 1 ? seen.accounts.map((_, k): Clue => ({ kind: 'account', name: `Account ${k + 1}`, without: drop('accounts', k) })) : []),
    ];
    const guess = inMoney(answer, wallet);
    return {
      steps: outcome.receipt.map((l) => ({ text: l.text, cash: l.cash })),
      taken: layer.taken[i]!, guess,
      place: { network: place(layer.guess), plain: place(layer.plain), of: layer.guess.length },
      went: layer.kept.includes(i),
      clues: clues.sort((a, b) => Math.abs(b.without - guess) - Math.abs(a.without - guess)).slice(0, 6),
      cells,
    };
  }
}

const relu = (l: Weights[string], x: ArrayLike<number>, last = false): Float32Array => {
  const y = Float32Array.from(l.b);
  for (let i = 0; i < l.in; i++) { const v = x[i]!; if (v) for (let j = 0; j < l.out; j++) y[j]! += v * l.w[i * l.out + j]!; }
  return last ? y : y.map((v) => (v > 0 ? v : 0));
};

/** The network's own sums once more, keeping what every cell said along the way. */
export function fire(net: Weights, s: Sight): { answer: number; cells: { name: string; fired: number[] }[] } {
  const lit = (name: string, v: Float32Array | number[]) => { const top = Math.max(1e-6, ...v.map(Math.abs)); return { name, fired: Array.from(v, (x) => Math.round((Math.abs(x) / top) * 100) / 100) }; };
  const sum: number[] = [...s.total];
  const cells = [];
  for (const [name, label, items] of [['order', 'Orders', s.orders], ['rule', 'Deals', s.rules], ['account', 'Accounts', s.accounts]] as const) {
    const size = net[`${name}2`]!.out;
    const added = new Float32Array(size), most = new Float32Array(size);
    for (const it of items) relu(net[`${name}2`]!, relu(net[`${name}1`]!, it)).forEach((v, j) => { added[j]! += v; if (v > most[j]!) most[j] = v; });
    sum.push(...added, ...most);
    cells.push(lit(label, added));
  }
  const h1 = relu(net.head1!, sum), h2 = relu(net.head2!, h1);
  cells.push(lit('Put together', h1), lit('Weighed up', h2));
  return { answer: relu(net.head3!, h2, true)[0]!, cells };
}
