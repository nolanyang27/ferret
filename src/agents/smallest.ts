/**
 * The fewest rules that work. Every known trick and every normal order is replayed against sets of safeguards, one rule first,
 * then two, then three, until a set stops all the tricks and costs no normal customer anything.
 * Because it goes in order of size, the answer comes with a proof: each smaller set was tried, and here is what it let through.
 */
import { play } from '../core/engine.ts';
import { judge } from '../core/promises.ts';
import type { Guard, Intent, Plan, Store } from '../core/types.ts';
import { everySafeguard } from './fixer.ts';

export interface Trick { plan: Plan; intent?: Intent }

export interface Question {
  store: Store;
  intent: Intent;
  /** Plans that must stop working. One can come with its own list of promises, when the owner still has to settle the others. */
  tricks: Trick[];
  /** Plans that must cost what they cost now. */
  normal: Plan[];
  /** Safeguards to choose from. */
  choices: Guard[];
  /** The most sets to try before giving up on an exact answer. */
  most?: number;
}

export interface Answer {
  guards: Guard[] | null;
  /** Safeguards there were to choose from. */
  choices: number;
  /** Needed even with all the others in place, because a known trick gets through without them. */
  needed: number;
  /** Sets with fewer rules than the answer. Each lacks a needed one, lets a trick through, or costs a normal customer more. */
  smaller: number;
  /** True when every set with fewer rules was accounted for. If not, the answer still works, but a smaller one may exist. */
  complete: boolean;
}

/** Safeguards that can matter here, in two groups: those that leave every sale alone, and those that can change one. */
export function choicesFor(store: Store, intent: Intent, tricks: Plan[]): { gentle: Guard[]; firm: Guard[] } {
  const used = new Set(tricks.flatMap((p) => play(store, p).rulesUsed));
  const has = new Set(store.guards.map((g) => JSON.stringify(g)));
  const fresh = (gs: Guard[]) => gs.filter((g) => !has.has(JSON.stringify(g)));
  const ids = store.rules.map((r) => r.id).filter((id) => used.has(id));
  return {
    gentle: fresh(everySafeguard(store, intent).filter((g) => !('rule' in g) || used.has(g.rule))),
    firm: fresh([
      ...(store.reward || store.referral ? [{ type: 'thanks_wait' as const }] : []),
      ...(store.products.some((p) => p.giftCard) ? [{ type: 'gift_cards_final' as const }] : []),
      ...ids.flatMap((a, i) => ids.slice(i + 1).map((b) => ({ type: 'no_combine' as const, rules: [a, b] as [string, string] }))),
    ]),
  };
}

/** Sets of `size` out of `n`, in order. */
function* sets(n: number, size: number): Generator<number[]> {
  const at = Array.from({ length: size }, (_, i) => i);
  if (size > n) return;
  for (;;) {
    yield at;
    let i = size - 1;
    while (i >= 0 && at[i] === n - size + i) i--;
    if (i < 0) return;
    at[i]!++;
    for (let j = i + 1; j < size; j++) at[j] = at[j - 1]! + 1;
  }
}

const choose = (n: number, k: number): number => { let r = 1; for (let i = 0; i < k; i++) r = (r * (n - i)) / (i + 1); return Math.round(r); };

/** Runs in steps so the page can breathe. Yields the number of sets tried so far. */
export function* smallestSet({ store, intent, tricks, normal, choices, most = 60_000 }: Question): Generator<number, Answer> {
  const answer: Answer = { guards: null, choices: choices.length, needed: 0, smaller: 0, complete: true };
  const with_ = (guards: Guard[]): Store => ({ ...store, guards: [...store.guards, ...guards] });
  const through = (guards: Guard[]) => { const after = with_(guards); return suspects.findIndex((t) => judge(after, t.intent ?? intent, t.plan) !== null); };
  // Whatever caught the last set is asked first, because it usually catches the next one too.
  const suspects = [...tricks];
  const customers = normal.map((plan) => ({ plan, was: play(store, plan) }));
  const front = <T,>(xs: T[], i: number) => { if (i > 0) xs.unshift(...xs.splice(i, 1)); };
  const dearer = (after: Store) => customers.findIndex(({ plan, was }) => {
    const now = play(after, plan);
    return now.refused !== null || now.net > was.net || (now.net === was.net && now.cash !== was.cash);
  });

  /** Too many sets to go through: start from everything and take away what isn't missed. It works, but a smaller one may exist. */
  const workDown = (): Guard[] | null => {
    if (through(choices) >= 0) return null;
    const costly = (g: Guard) => (dearer(with_([g])) >= 0 ? 0 : 1);
    let kept = choices;
    for (const g of choices.map((g) => ({ g, first: costly(g) })).sort((a, b) => a.first - b.first).map((x) => x.g)) {
      const less = kept.filter((x) => x !== g);
      if (through(less) < 0) kept = less;
    }
    return dearer(with_(kept)) < 0 ? kept : null;
  };

  // With everything in place and one safeguard taken out, a trick that comes back needs exactly that one.
  const needed = through(choices) >= 0 ? [] : choices.filter((g) => through(choices.filter((x) => x !== g)) >= 0);
  const open = choices.filter((g) => !needed.includes(g));
  answer.needed = needed.length;
  let tried = 0;
  for (let size = 0; size <= choices.length; size++) {
    if (size > 0) answer.smaller += choose(choices.length, size - 1);
    if (size < needed.length) continue;
    for (const at of sets(open.length, size - needed.length)) {
      if (tried++ >= most) return { ...answer, guards: workDown(), complete: false };
      if (tried % 200 === 0) yield tried;
      const guards = [...needed, ...at.map((i) => open[i]!)];
      const loose = through(guards);
      if (loose >= 0) { front(suspects, loose); continue; }
      const hurt = dearer(with_(guards));
      if (hurt >= 0) { front(customers, hurt); continue; }
      answer.guards = guards;
      return answer;
    }
  }
  return answer;
}
