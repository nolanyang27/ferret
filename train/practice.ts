/**
 * Makes practice for the network. Plays the long game in thousands of made-up stores and writes down, for each half-finished plan
 * that was followed further, the most that was taken in the end.
 *   node train/practice.ts <out folder> <first store> <last store> [weights.json]
 * Practice stores start at 100000, far from every store used for testing.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { makeDeepStore } from '../bench/deep.ts';
import { makeStore } from '../bench/stores.ts';
import { everySafeguard } from '../src/agents/fixer.ts';
import { heist, plainLook, playOut, type Look, type Scene } from '../src/core/heist.ts';
import { sight, SIZES, trainedLook, unpack, type Weights } from '../src/core/nose.ts';
import { random } from '../src/core/search.ts';
import type { Intent, Store } from '../src/core/types.ts';

export const FIRST_PRACTICE = 100_000;
/** Room for this many of each kind in one row. Anything past it is left out of practice, not of play. */
export const ROOM = { orders: 8, rules: 5, accounts: 3 } as const;
export const ROW = ROOM.orders * SIZES.order + ROOM.rules * SIZES.rule + ROOM.accounts * SIZES.account + SIZES.total + 1;

export function practiceStore(seed: number): { store: Store; intent: Intent; wallet: number } {
  const rnd = random(seed * 31 + 5);
  const { store, intent } = rnd() < 0.85 ? makeDeepStore(seed) : makeStore(seed);
  // Real stores come with some safeguards and not others, and so does a store Ferret has half repaired.
  const guards = [...store.guards];
  for (const g of everySafeguard(store, intent)) if (!guards.some((x) => JSON.stringify(x) === JSON.stringify(g)) && rnd() < 0.2) guards.push(g);
  if ((store.reward || store.referral) && rnd() < 0.1) guards.push({ type: 'thanks_wait' });
  if (store.reward && rnd() < 0.2) store.reward = { ...store.reward, takenBackOnReturn: false };
  if (store.referral && rnd() < 0.2) store.referral = { ...store.referral, takenBackOnReturn: false };
  return { store: { ...store, guards }, intent, wallet: [20000, 30000, 50000, 50000, 80000][Math.floor(rnd() * 5)]! };
}

const [out, from, to, weights] = process.argv.slice(2);
if (out && from && to) {
  const net: Weights | null = weights && existsSync(weights) ? unpack(JSON.parse(readFileSync(weights, 'utf8'))) : null;
  const rows: number[] = [];
  for (let seed = Number(from); seed <= Number(to); seed++) {
    const { store, intent, wallet } = practiceStore(seed);
    const rnd = random(seed);
    const guess: Look = net ? trainedLook(net, store, intent, wallet) : plainLook(store);
    /** Every plan that made it into a beam, by its text, with the best end seen beneath it. */
    const followed = new Map<string, { scene: Scene; left: number; best: number }>();
    // Half the beam is chosen by judgment and half by chance, so the network also learns what bad ideas look like.
    const half: Look = (scenes, left) => {
      const s = guess(scenes, left);
      const top = [...scenes.keys()].sort((a, b) => s[b]! - s[a]!);
      const score = new Float64Array(scenes.length);
      top.forEach((i, r) => (score[i] = r < 20 ? 2e6 - r : rnd() * 1e6));
      return score;
    };
    const chosen: Look = (scenes, left) => {
      const score = half(scenes, left);
      const order = [...scenes.keys()].sort((a, b) => score[b]! - score[a]!).slice(0, 40);
      for (const i of order) followed.set(JSON.stringify(scenes[i]!.plan), { scene: scenes[i]!, left, best: scenes[i]!.loss });
      // A plan's worth is passed up to every plan it grew from.
      for (const s of scenes) if (s.loss > 0) for (let n = s.plan.length - 1; n > 0; n--) {
        const up = followed.get(JSON.stringify(s.plan.slice(0, n)));
        if (!up || up.best >= s.loss) break;
        up.best = s.loss;
      }
      return score;
    };
    playOut(heist(store, intent, { tries: 30000, wallet, width: 40, look: chosen }, rnd));
    for (const { scene, left, best } of followed.values()) {
      const s = sight(store, intent, scene, wallet, left);
      const pad = (items: number[][], room: number, size: number) => { for (let i = 0; i < room; i++) rows.push(...(items[i] ?? new Array<number>(size).fill(0))); };
      pad(s.orders, ROOM.orders, SIZES.order);
      pad(s.rules, ROOM.rules, SIZES.rule);
      pad(s.accounts, ROOM.accounts, SIZES.account);
      rows.push(...s.total, best / wallet);
    }
  }
  writeFileSync(`${out}/${from}.bin`, new Uint8Array(new Float32Array(rows).buffer));
  console.log(`${rows.length / ROW} plans from stores ${from} to ${to}`);
}
