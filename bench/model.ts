/**
 * npm run bench:model                12 stores, about 170 calls to the model
 * npm run bench:model -- 4           fewer stores
 * What a language model adds, measured with one command once FERRET_MODEL_KEY is set.
 *   1. Reading: 20 sentences an owner might write, each with a known right answer.
 *   2. The run: the same stores with and without the model. Which of its plans were playable, which tricks only it found,
 *      how many of its rules passed all three checks, and what one shopper can still take at the end.
 * Free keys allow a few calls a minute and a few hundred a day, so calls are spaced out (FERRET_MODEL_PER_MINUTE, 10 unless set),
 * every finished part is saved at once, and running the command again carries on where it stopped.
 */
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { runFerret } from '../src/agents/run.ts';
import { formatStore, parseStore } from '../src/core/language.ts';
import type { Model } from '../src/agents/model.ts';
import type { Intent, Promise_, Report, RunEvent } from '../src/core/types.ts';
import { makeApi, readSettings, type Settings } from '../server/api.ts';
import { chatModel } from '../server/model.ts';
import { makeDeepStore } from './deep.ts';

/** Stores no other test uses. */
const FIRST = 6001;

const SHOP = parseStore('store "Exam Shop"\nproduct "Coat" $90 clothing\nproduct "Scarf" $20 clothing\nsale "Winter pair": buy 1 Coat, get 1 Scarf free\ncode HELLO: 10% off everything, once per shopper').store;
const kept = { type: 'earned_after_return' as const, except: [] as string[] };
const cash = { type: 'no_free_money' as const };
const each = { type: 'one_each' as const };
const off = (percent: number) => ({ type: 'max_off' as const, percent });
/** What the owner writes, and what Ferret should take from it. */
export const EXAM: [string, Promise_[]][] = [
  ['Nobody gets more than 40% off.', [off(40)]],
  ['Never sell anything below half price.', [off(50)]],
  ['Customers should always pay at least 70 percent of the list price.', [off(30)]],
  ['If they send things back they lose the discount those things earned.', [kept]],
  ['A deal has to still be earned after a return.', [kept]],
  ['No one should walk out with more money than they came in with.', [cash]],
  ['Gift cards and points can never be worth more than what was paid for them.', [cash]],
  ['One welcome gift per person, even if they sign up twice.', [each]],
  ['I don’t want people opening second accounts to get HELLO again.', [each]],
  ['No free money, and 35% off is the most I can live with.', [cash, off(35)]],
  ['Return something and you lose the deal, but I don’t mind if they keep the Winter pair scarf.', [{ ...kept, except: ['winter-pair'] }]],
  ['Max 25% off. Discounts go back when the goods go back.', [kept, off(25)]],
  ['Stacking is fine up to sixty percent off.', [off(60)]],
  ['Each shopper gets the welcome code once, and nobody goes past 45% off.', [each, off(45)]],
  ['People must not make a profit from my shop.', [cash]],
  ['A discount must be earned after returns, nobody profits, and nothing goes past 50% off.', [kept, cash, off(50)]],
  ['Half off is the floor. Also no double sign-ups for the welcome code.', [each, off(50)]],
  ['If the coat comes back, the free scarf has to be paid for.', [kept]],
  ['The most anyone can save is a third, so call it 33%.', [off(33)]],
  ['No profit from gift cards, and one welcome for each person.', [cash, each]],
];
const same = (a: Promise_[], b: Promise_[]) => { const t = (ps: Promise_[]) => ps.map((p) => JSON.stringify(p)).sort().join(); return t(a) === t(b); };

export type Part =
  | { part: string; kind: 'read'; right: boolean; got: Promise_[] | string }
  | { part: string; kind: 'run'; plain: End; model: End & { calls: number; plans: number; playable: number; leaking: number; onlyModel: number; rules: number; passed: number; problems: number } };
interface End { status: Report['status']; leaks: number; worst: number; heist: number; left: number; rules: number }

const end = (r: Report): End => ({ status: r.status, leaks: r.leaks.length, worst: r.worstBefore, heist: r.heist?.before.loss ?? 0, left: r.worstAfter, rules: r.patch?.guards.length ?? 0 });

async function play(seed: number, model: Model | null, modelCalls: number): Promise<{ report: Report; events: RunEvent[] }> {
  const { store, intent } = makeDeepStore(seed);
  const events: RunEvent[] = [];
  for await (const e of runFerret({ store, intent, seed: 1, model, modelCalls })) { events.push(e); if (e.type === 'run.finished') return { report: e.report, events }; }
  throw new Error('no report');
}

export async function compare(seed: number, model: Model, modelCalls: number): Promise<Extract<Part, { kind: 'run' }>> {
  const plain = await play(seed, null, 0);
  const { report, events } = await play(seed, model, modelCalls);
  const tried = events.flatMap((e) => (e.type === 'tool.called' && e.via === 'model' && e.tool === 'try_plan' ? [e.text] : []));
  const ids = new Set(plain.report.leaks.map((l) => l.id));
  const rules = report.fixes.filter((f) => f.via === 'model');
  return {
    part: `run ${seed}`, kind: 'run', plain: end(plain.report),
    model: {
      ...end(report), calls: report.model.calls, plans: tried.length, playable: tried.filter((t) => !t.includes(': refused.')).length, leaking: tried.filter((t) => t.includes('the store loses')).length,
      onlyModel: report.leaks.filter((l) => l.foundBy === 'model' && !ids.has(l.id)).length, rules: rules.length, passed: rules.filter((f) => f.status === 'passed').length,
      problems: events.filter((e) => e.type === 'model.problem').length,
    },
  };
}

export class UsedUp extends Error {}

/** Spaces calls out. A busy model gets three more chances, and then the whole test stops instead of filling up with half answers. */
export function paced(model: Model, perMinute: number, rest = (ms: number) => new Promise<void>((r) => setTimeout(r, ms)), onUsedUp: () => void = () => {}): Model {
  let free = 0;
  return {
    name: model.name,
    async ask(...args) {
      for (let again = 0; ; again++) {
        const wait = free - Date.now();
        if (wait > 0) await rest(wait);
        free = Date.now() + 60_000 / perMinute;
        try {
          return await model.ask(...args);
        } catch (e) {
          if (!(e instanceof Error && /busy/.test(e.message))) throw e;
          if (again === 3) { onUsedUp(); throw new UsedUp('The model stays busy.'); }
          await rest(20_000 * (again + 1));
        }
      }
    },
  };
}

async function read(settings: Settings, i: number): Promise<Extract<Part, { kind: 'read' }>> {
  const [words, right] = EXAM[i]!;
  const req = new Request('http://localhost/api/words', { method: 'POST', body: JSON.stringify({ words, store: formatStore(SHOP) }) });
  // Every sentence is a visitor of its own, so the page's limit for one visitor doesn't get in the way.
  const res = await makeApi(settings).words(req, `exam ${i}`);
  const body = await res.json() as Intent & { error?: string };
  if (body.error && /busy/.test(body.error)) throw new UsedUp(body.error);
  return { part: `read ${i + 1}`, kind: 'read', right: res.ok && same(body.promises, right), got: body.error ?? body.promises };
}

export function summary(parts: Part[], name: string) {
  const reads = parts.filter((p) => p.kind === 'read');
  const runs = parts.filter((p) => p.kind === 'run');
  const sum = (f: (p: (typeof runs)[number]) => number) => runs.reduce((n, p) => n + f(p), 0);
  return {
    model: name,
    reading: { sentences: reads.length, right: reads.filter((r) => r.right).length },
    runs: {
      stores: runs.length, calls: sum((r) => r.model.calls), modelProblems: sum((r) => r.model.problems),
      plansFromTheModel: sum((r) => r.model.plans), playable: sum((r) => r.model.playable), thatLeak: sum((r) => r.model.leaking), tricksOnlyTheModelFound: sum((r) => r.model.onlyModel),
      rulesFromTheModel: sum((r) => r.model.rules), thatPassedAllChecks: sum((r) => r.model.passed),
      withoutModel: { fixed: runs.filter((r) => r.plain.status === 'fixed').length, leaks: sum((r) => r.plain.leaks), rules: sum((r) => r.plain.rules) },
      withModel: { fixed: runs.filter((r) => r.model.status === 'fixed').length, leaks: sum((r) => r.model.leaks), rules: sum((r) => r.model.rules) },
    },
  };
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').at(-1)!)) {
  const settings = readSettings(process.env);
  if (!settings.model) {
    console.log('No model is connected, so there is nothing to measure. Set FERRET_MODEL_KEY and run this again. Until then every number about a model stays "not yet measured".');
    process.exit(1);
  }
  const stores = Number(process.argv[2] ?? 12);
  const perMinute = Number(process.env.FERRET_MODEL_PER_MINUTE) || 10;
  const slug = settings.model.name.replace(/[^a-z0-9.-]+/gi, '-');
  const log = new URL(`./model-${slug}.jsonl`, import.meta.url);
  const parts: Part[] = existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as Part) : [];
  const done = new Set(parts.map((p) => p.part));
  const keep = (p: Part) => { parts.push(p); appendFileSync(log, `${JSON.stringify(p)}\n`); console.log(p.part, p.kind === 'read' ? (p.right ? 'right' : `wrong: ${JSON.stringify(p.got)}`) : JSON.stringify(p.model)); };
  let usedUp = false;
  const model = paced(chatModel(settings.model), perMinute, undefined, () => { usedUp = true; });
  try {
    for (let i = 0; i < EXAM.length; i++) if (!done.has(`read ${i + 1}`)) { keep(await read(settings, i)); await new Promise((r) => setTimeout(r, 60_000 / perMinute)); }
    for (let s = FIRST; s < FIRST + stores; s++) if (!done.has(`run ${s}`)) {
      const p = await compare(s, model, settings.modelCalls);
      if (usedUp) throw new UsedUp('The model stays busy.');
      keep(p);
    }
  } catch (e) {
    if (!(e instanceof UsedUp)) throw e;
    console.log(`${e.message} The day's allowance may be used up. ${parts.length} parts are saved. Run the same command later and it carries on.`);
    process.exitCode = 2;
  }
  const result = { ...summary(parts, settings.model.name), complete: parts.length >= EXAM.length + stores };
  writeFileSync(new URL(`./model-${slug}.json`, import.meta.url), `${JSON.stringify(result, null, 2)}\n`);
  console.log(JSON.stringify(result, null, 2));
}
