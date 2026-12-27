/**
 * npm run bench:heist -- <first> <last>
 * The long game on stores nobody trained on: $500, eight steps, the same number of tries for everyone.
 *   chance    the same beam, keeping plans at random
 *   plain     money already taken, plus gift cards and points in hand
 *   careful   what would be left after sending each order back, tried for real (those tries count)
 *   network   Ferret's trained network
 * With DEEP=1, "best known" also counts two searches with fifteen times the tries. Without it, it is the most any of the four took.
 */
import { existsSync, readFileSync } from 'node:fs';
import { heist, holding, plainLook, playOut, type Look } from '../src/core/heist.ts';
import { trainedLook, unpack } from '../src/core/nose.ts';
import { judge } from '../src/core/promises.ts';
import { random } from '../src/core/search.ts';
import type { Intent, Store } from '../src/core/types.ts';
import { makeDeepStore } from './deep.ts';

const [from = 5001, to = 5012] = process.argv.slice(2, 4).map(Number);
const path = process.argv[4] ?? new URL('../src/core/nose-weights.json', import.meta.url).pathname;
const tries = Number(process.env.TRIES ?? 20_000);
const deep = process.env.DEEP === '1';
const wallet = 50_000;
const net = existsSync(path) ? unpack(JSON.parse(readFileSync(path, 'utf8'))) : null;

/** Looks one move ahead: sends each order back in full and sees what is left. Every such look is a try. */
function carefulLook(store: Store, intent: Intent, cost: { extra: number }): Look {
  const plain = plainLook(store);
  return (scenes, left) => {
    const base = plain(scenes, left);
    return scenes.map((s, i) => {
      let best = base[i]!;
      holding(s.plan).forEach((items, order) => {
        if (Object.keys(items).length === 0) return;
        cost.extra++;
        const f = judge(store, intent, [...s.plan, { do: 'return', order, items }]);
        if (f && f.amount * 0.9 > best) best = f.amount * 0.9;
      });
      return best;
    });
  };
}

const names = ['chance', 'plain', 'careful', ...(net ? ['network'] : [])] as const;
const total: Record<string, { share: number; wins: number; zero: number; ms: number }> = Object.fromEntries(names.map((n) => [n, { share: 0, wins: 0, zero: 0, ms: 0 }]));
let counted = 0;
for (let seed = from; seed <= to; seed++) {
  const { store, intent, id } = makeDeepStore(seed);
  const cost = { extra: 0 };
  const rnd = random(seed);
  const looks: Record<string, Look> = {
    chance: (s) => s.map(() => rnd()), plain: plainLook(store), careful: carefulLook(store, intent, cost),
    ...(net ? { network: trainedLook(net, store, intent, wallet) } : {}),
  };
  const got: Record<string, number> = {};
  for (const n of names) {
    const began = performance.now();
    const go = (most: number) => playOut(heist(store, intent, { tries: most, wallet, look: looks[n]! }, random(seed + 1)));
    // Looking ahead uses up tries too. A short game shows how many go on that, and the beam gets the rest.
    let most = tries;
    if (n === 'careful') { const small = go(tries / 4); most = Math.round((tries * small.tried) / (small.tried + cost.extra)); cost.extra = 0; }
    const r = go(most);
    total[n]!.ms += performance.now() - began;
    got[n] = r.best?.loss ?? 0;
  }
  const big = deep ? ['plain', net ? 'network' : 'careful'].map((n) => playOut(heist(store, intent, { tries: tries * 15, wallet, width: 200, look: looks[n]! }, random(seed + 2))).best?.loss ?? 0) : [];
  const best = Math.max(...Object.values(got), ...big);
  console.log(id.padEnd(20), names.map((n) => `${n} ${(got[n]! / 100).toFixed(2)}`).join('  '), ` best known ${(best / 100).toFixed(2)}`, `ahead ${cost.extra}`);
  if (best === 0) continue;
  counted++;
  const top = Math.max(...Object.values(got));
  for (const n of names) { total[n]!.share += got[n]! / best; if (got[n] === top) total[n]!.wins++; if (got[n] === 0) total[n]!.zero++; }
}
console.log(JSON.stringify({ stores: to - from + 1, withATheft: counted, tries, ...Object.fromEntries(names.map((n) => [n, { ofBestKnown: `${((100 * total[n]!.share) / counted).toFixed(1)}%`, mostOrTied: total[n]!.wins, tookNothing: total[n]!.zero, msEach: Math.round(total[n]!.ms / (to - from + 1)) }])) }));
