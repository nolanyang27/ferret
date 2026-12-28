/**
 * npm run bench:policy                 the ten practice policies, patterns only
 * npm run bench:policy -- unseen       the twenty policies kept for the end
 * With FERRET_MODEL_KEY set it also asks the model. Every answer is saved at once, so a stopped test carries on where it was.
 * A line is right when the engine reads exactly the same thing in it as in the answer. Names of sales don't count.
 */
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { checkLine, meaning, readPolicy, type PolicyLine } from '../src/agents/policy.ts';
import { Guarded } from '../src/agents/model.ts';
import { parseStore } from '../src/core/language.ts';
import type { Store } from '../src/core/types.ts';
import { readSettings } from '../server/api.ts';
import { chatModel } from '../server/model.ts';
import { paced } from './model.ts';
import { readWithPatterns } from './policies/keywords.ts';
import { PRACTICE } from './policies/practice.ts';
import type { Policy } from './policies/types.ts';
import { UNSEEN } from './policies/unseen.ts';

export interface Score { right: number; missed: string[]; madeUp: string[] }

export function score(store: Store, answer: string[], got: string[]): Score {
  const want = new Map(answer.map((l) => [meaning(store, l), l]));
  // A line the engine can't read can't be used, so it is neither right nor made up.
  const usable = new Map(got.filter((l) => parseStore(`${lines(store)}\n${l}`).problems.length === 0).map((l) => [meaning(store, l), l]));
  return { right: [...want.keys()].filter((k) => usable.has(k)).length, missed: [...want].filter(([k]) => !usable.has(k)).map(([, l]) => l), madeUp: [...usable].filter(([k]) => !want.has(k)).map(([, l]) => l) };
}
const lines = (s: Store) => s.products.map((p) => `product "${p.name}" $${p.price / 100} ${p.giftCard ? 'gift card' : p.category}`).join('\n');

interface Row { id: string; facts: number; patterns: Score; model?: { first: Score; checked: Score; calls: number; refused: number; leftOut: number; ms: number; problems: string[] } }

export function total(rows: Row[], pick: (r: Row) => Score | undefined) {
  const s = rows.flatMap((r) => { const x = pick(r); return x ? [{ x, r }] : []; });
  return { facts: s.reduce((n, { r }) => n + r.facts, 0), right: s.reduce((n, { x }) => n + x.right, 0), wrongOrMadeUp: s.reduce((n, { x }) => n + x.madeUp.length, 0), policiesAllRight: s.filter(({ x }) => x.missed.length + x.madeUp.length === 0).length, policies: s.length };
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').at(-1)!)) {
  const unseen = process.argv[2] === 'unseen';
  const set: Policy[] = unseen ? UNSEEN : PRACTICE;
  const settings = readSettings(process.env);
  const model = settings.model ? paced(chatModel(settings.model), Number(process.env.FERRET_MODEL_PER_MINUTE) || 10) : null;
  const name = `policy-${unseen ? 'unseen' : 'practice'}${settings.model ? `-${settings.model.name.replace(/[^a-z0-9.-]+/gi, '-')}` : ''}`;
  const log = new URL(`./${name}.jsonl`, import.meta.url);
  const rows: Row[] = existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as Row) : [];
  for (const p of set) {
    if (rows.some((r) => r.id === p.id)) continue;
    const { store } = parseStore(p.store);
    const answer = p.answer.split('\n');
    const row: Row = { id: p.id, facts: answer.length, patterns: score(store, answer, readWithPatterns(store, p.policy)) };
    if (model) {
      let first: PolicyLine[] | null = null;
      const problems: string[] = [];
      const began = Date.now();
      const guarded = new Guarded(model, (t) => problems.push(t), 4);
      const read = await readPolicy(guarded, store, p.policy, undefined, (l) => { first ??= l; });
      const raw = (first ?? []) as PolicyLine[];
      row.model = { first: score(store, answer, raw.map((l) => l.line)), checked: score(store, answer, read.lines.map((l) => l.line)), calls: guarded.calls, refused: raw.filter((l) => checkLine(store, p.policy, l) !== null).length, leftOut: read.leftOut.length, ms: Date.now() - began, problems };
    }
    rows.push(row);
    appendFileSync(log, `${JSON.stringify(row)}\n`);
    console.log(p.id, `patterns ${row.patterns.right}/${row.facts} +${row.patterns.madeUp.length}`, row.model ? `model ${row.model.checked.right}/${row.facts} +${row.model.checked.madeUp.length} (first answer ${row.model.first.right}, +${row.model.first.madeUp.length}, ${row.model.calls} calls)` : '');
    if (!unseen) for (const [who, s] of [['patterns', row.patterns], ['model', row.model?.checked]] as const) if (s) for (const [what, ls] of [['missed', s.missed], ['made up', s.madeUp]] as const) for (const l of ls) console.log(`   ${who} ${what}: ${l}`);
  }
  const result = { model: settings.model?.name ?? null, date: new Date().toISOString().slice(0, 10), patterns: total(rows, (r) => r.patterns), ...(model ? { modelFirstAnswer: total(rows, (r) => r.model?.first), modelChecked: total(rows, (r) => r.model?.checked), calls: rows.reduce((n, r) => n + (r.model?.calls ?? 0), 0), problems: rows.flatMap((r) => r.model?.problems ?? []) } : {}) };
  writeFileSync(new URL(`./${name}.json`, import.meta.url), `${JSON.stringify(result, null, 2)}\n`);
  console.log(JSON.stringify(result, null, 2));
}
