/** The four calls the page makes. Written once, with web Requests, and used by both the Vercel functions and server/node.ts. */
import { converse, Guarded, ModelBusy, type Model, type ToolSpec } from '../src/agents/model.ts';
import { readPolicy } from '../src/agents/policy.ts';
import { readerSystem, readerTask, SET_PROMISES } from '../src/agents/prompts.ts';
import { runFerret } from '../src/agents/run.ts';
import { parseStore } from '../src/core/language.ts';
import { play } from '../src/core/engine.ts';
import type { Intent, MemoryEntry, Promise_, Store } from '../src/core/types.ts';
import { chatModel, type ModelSettings } from './model.ts';

const MAX_BODY = 100_000;
const MAX_PRODUCTS = 40;
const MAX_RULES = 25;
const MAX_MEMORY = 200;
const MAX_POLICY = 6000;
const RUN_LIMIT_MS = 100_000;
/** How long the server leaves the model alone after it says its allowance is used up. */
const REST_MS = 60_000;
/** What a visitor can still do when the AI can't read a policy. */
const TYPE_THEM = 'Try the example, or type the rules yourself under “Use your own store”.';

export interface Settings { model: ModelSettings | null; modelCalls: number; modelSeconds: number; runs: number; runsPerDay: number; policiesPerDay: number; wishesPerDay: number; words: number }

/** Every setting comes from the environment. No key means no model, and everything else still works. */
export function readSettings(env: Record<string, string | undefined>): Settings {
  const number = (name: string, otherwise: number) => { const n = Number(env[name]); return Number.isInteger(n) && n > 0 ? n : otherwise; };
  const key = env.FERRET_MODEL_KEY?.trim();
  return {
    model: key ? { key, name: env.FERRET_MODEL?.trim() || 'gemini-3.5-flash-lite', url: env.FERRET_MODEL_URL?.trim() || 'https://generativelanguage.googleapis.com/v1beta/openai', effort: env.FERRET_MODEL_EFFORT?.trim() || (env.FERRET_MODEL ? undefined : 'medium') } : null,
    modelCalls: number('FERRET_MODEL_CALLS', 6),
    modelSeconds: number('FERRET_MODEL_SECONDS', 12),
    runs: number('FERRET_RUNS_PER_10_MINUTES', 20),
    // At 6 calls a run, 5 a policy and 3 a wish, these stay inside the 500 calls a day of a free Google key.
    runsPerDay: number('FERRET_RUNS_PER_DAY', 40),
    policiesPerDay: number('FERRET_POLICIES_PER_DAY', 40),
    wishesPerDay: number('FERRET_WISHES_PER_DAY', 10),
    words: 10,
  };
}

/** A visitor is watching the run, so it waits for the model only so long, all its answers together. Then Ferret's own search and Fixer carry on. */
function patient(model: Model, ms: number): Model {
  let left = ms;
  return {
    name: model.name,
    ask: async (messages, tools, signal) => {
      const limit = AbortSignal.timeout(Math.max(0, Math.round(left)));
      const began = performance.now();
      try {
        return await model.ask(messages, tools, signal ? AbortSignal.any([signal, limit]) : limit);
      } catch (e) {
        throw limit.aborted ? new ModelBusy('The model is slow right now.') : e;
      } finally {
        left -= performance.now() - began;
      }
    },
  };
}

class Refused extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function makeApi(settings: Settings) {
  const mayRun = perVisitor(settings.runs);
  const mayRead = perVisitor(settings.words);
  const mayRunToday = perDay(settings.runsPerDay, 'The AI has done all its free runs for today.');
  const mayReadPolicyToday = perDay(settings.policiesPerDay, `The AI has read all the free policies it can today. ${TYPE_THEM}`);
  const mayReadWishToday = perDay(settings.wishesPerDay, 'The AI has done all its free reading for today.');
  let restUntil = 0;
  /** With the model resting, a run gains nothing from the server, so the page is told at once and runs it itself. */
  const modelOrRefuse = (next = ''): Model | null => {
    if (!settings.model) return null;
    if (Date.now() < restUntil) throw new Refused(503, `The AI model’s free allowance is used up for now.${next && ` ${next}`}`);
    const model = chatModel(settings.model);
    return {
      name: model.name,
      ask: (...asked) => model.ask(...asked).catch((e: unknown) => {
        if (e instanceof ModelBusy) restUntil = Date.now() + REST_MS;
        throw e;
      }),
    };
  };

  return {
    health: async () => json({ model: settings.model?.name ?? null }),

    run: (req: Request, visitor: string) => answer(async () => {
      const job = await readBody(req);
      const store = readStore(job);
      const intent = readIntent(job.intent, store);
      const memory = readMemory(job.memory, store);
      const model = modelOrRefuse();
      mayRun(visitor);
      mayRunToday();
      const stop = new AbortController();
      const signal = AbortSignal.any([req.signal, stop.signal, AbortSignal.timeout(RUN_LIMIT_MS)]);
      const events = runFerret({ store, intent, memory, seed: Number.isInteger(job.seed) ? Number(job.seed) : 1, signal, model: model && patient(model, settings.modelSeconds * 1000), modelCalls: settings.modelCalls });
      const lines = new TextEncoder();
      return new Response(new ReadableStream({
        async pull(to) {
          try {
            const next = await events.next();
            if (next.done) to.close();
            else to.enqueue(lines.encode(`${JSON.stringify(next.value)}\n`));
          } catch (e) {
            console.error('A run failed:', e instanceof Error ? e.message : e);
            to.error(e);
          }
        },
        cancel: () => stop.abort(),
      }), { headers: { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store', 'x-accel-buffering': 'no' } });
    }),

    words: (req: Request, visitor: string) => answer(async () => {
      if (!settings.model) throw new Refused(503, 'No AI model is connected, so plain words can’t be read.');
      const job = await readBody(req);
      const store = readStore(job);
      const words = typeof job.words === 'string' ? job.words.trim() : '';
      if (!words || words.length > 600) throw new Refused(400, 'Write one to three sentences.');
      const model = modelOrRefuse()!;
      mayRead(visitor);
      mayReadWishToday();
      let problem = '';
      let promises: Promise_[] = [];
      const guarded = new Guarded(model, (text) => { problem = text.split('. ')[0]!.replace(/\.?$/, '.'); }, 3);
      await converse(guarded, readerSystem, readerTask(store, words), [SET_PROMISES as ToolSpec], async (call) => {
        if (call.name !== SET_PROMISES.name) return { reply: 'Use set_promises.' };
        promises = toPromises(call.args, store);
        return { reply: 'Thank you.', done: true };
      }, 2, req.signal);
      if (promises.length) return json({ words, promises } satisfies Intent);
      throw problem ? new Refused(502, problem) : new Refused(422, 'Ferret couldn’t find a limit it can check in that.');
    }),

    /** A written policy in, rule lines out, each with the words it came from. Nothing is added to the store until a person says so. */
    policy: (req: Request, visitor: string) => answer(async () => {
      if (!settings.model) throw new Refused(503, 'No AI model is connected, so a written policy can’t be read. You can still type the rules.');
      const job = await readBody(req);
      const store = readStore(job);
      const policy = typeof job.policy === 'string' ? job.policy.trim() : '';
      if (!policy || policy.length > MAX_POLICY) throw new Refused(400, `Paste a policy of up to ${MAX_POLICY.toLocaleString('en-US')} characters.`);
      const model = modelOrRefuse(TYPE_THEM)!;
      mayRead(visitor);
      mayReadPolicyToday();
      let problem = '';
      const reading = await readPolicy(new Guarded(model, (text) => { problem = text.split('. ')[0]!.replace(/\.?$/, '.'); }, 5), store, policy, req.signal);
      if (reading.lines.length + reading.leftOut.length + reading.refused.length > 0) return json(reading);
      throw problem ? new Refused(502, `${problem} ${TYPE_THEM}`) : new Refused(422, 'Ferret couldn’t find any rules in that.');
    }),
  };
}

export type Api = ReturnType<typeof makeApi>;

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });

async function answer(work: () => Promise<Response>): Promise<Response> {
  try {
    return await work();
  } catch (e) {
    if (e instanceof Refused) return json({ error: e.message }, e.status);
    console.error('A request failed:', e instanceof Error ? e.message : e);
    return json({ error: 'Something went wrong on the server.' }, 500);
  }
}

async function readBody(req: Request): Promise<Record<string, unknown>> {
  if (Number(req.headers.get('content-length') ?? 0) > MAX_BODY) throw new Refused(413, 'That store is too big for this demo.');
  const text = await req.text();
  if (text.length > MAX_BODY) throw new Refused(413, 'That store is too big for this demo.');
  try {
    const body: unknown = JSON.parse(text);
    if (body && typeof body === 'object' && !Array.isArray(body)) return body as Record<string, unknown>;
  } catch { /* Same answer as any other unreadable request. */ }
  throw new Refused(400, 'That request could not be read.');
}

/** Stores travel as text and go through the same reader as typed rules, so nothing the language can't say gets in. */
function readStore(job: Record<string, unknown>): Store {
  const { store, problems } = parseStore(typeof job.store === 'string' ? job.store : '');
  if (problems[0]) throw new Refused(400, `Line ${problems[0].line}: ${problems[0].message}`);
  if (store.products.length === 0) throw new Refused(400, 'A store needs at least one product.');
  if (store.products.length > MAX_PRODUCTS || store.rules.length > MAX_RULES) throw new Refused(400, `This demo takes at most ${MAX_PRODUCTS} products and ${MAX_RULES} rules.`);
  return typeof job.storeId === 'string' && /^[a-z0-9-]{1,80}$/.test(job.storeId) ? { ...store, id: job.storeId } : store;
}

function readIntent(raw: unknown, store: Store): Intent {
  const { words, promises } = (raw ?? {}) as { words?: unknown; promises?: unknown };
  const read = (Array.isArray(promises) ? promises : []).map((p): Promise_ | null => {
    if (p?.type === 'earned_after_return') return { type: p.type, except: store.rules.map((r) => r.id).filter((id) => Array.isArray(p.except) && p.except.includes(id)) };
    if (p?.type === 'no_free_money' || p?.type === 'one_each') return { type: p.type };
    if (p?.type === 'max_off' && Number.isFinite(p.percent) && p.percent >= 1 && p.percent <= 100) return { type: p.type, percent: p.percent };
    return null;
  });
  if (read.length === 0 || read.length > 4 || read.includes(null)) throw new Refused(400, 'Say what you want for the store first.');
  return { words: typeof words === 'string' ? words.slice(0, 600) : '', promises: read as Promise_[] };
}

/** A visitor's saved tricks are only hints for the search. One that can't be played in this store is left out. */
function readMemory(raw: unknown, store: Store): MemoryEntry[] {
  return (Array.isArray(raw) ? raw.slice(0, MAX_MEMORY) : []).filter((m): m is MemoryEntry => {
    try {
      const small = m.plan.length <= 8 && m.plan.every((s: { items: object; as?: unknown; invitedBy?: unknown }) => [s.as ?? 0, s.invitedBy ?? 0].every((n) => n === 0 || n === 1 || n === 2) && Object.entries(s.items).every(([id, n]) => store.products.some((p) => p.id === id) && Number.isInteger(n) && n > 0 && n <= 100));
      return m.storeId === store.id && small && play(store, m.plan).refused === null;
    } catch {
      return false;
    }
  });
}

function toPromises(args: unknown, store: Store): Promise_[] {
  const a = (args ?? {}) as { earned_after_return?: unknown; except?: unknown; no_free_money?: unknown; one_each?: unknown; max_percent_off?: unknown };
  const except = Array.isArray(a.except) ? a.except.map((n) => String(n).trim().toLowerCase()) : [];
  const percent = Math.round(Number(a.max_percent_off));
  return [
    ...(a.earned_after_return === true ? [{ type: 'earned_after_return' as const, except: store.rules.filter((r) => except.includes(r.name.toLowerCase())).map((r) => r.id) }] : []),
    ...(a.no_free_money === true ? [{ type: 'no_free_money' as const }] : []),
    ...(a.one_each === true ? [{ type: 'one_each' as const }] : []),
    ...(percent >= 1 && percent <= 100 ? [{ type: 'max_off' as const, percent }] : []),
  ];
}

/** A small limit for each visitor over ten minutes. It lives in one server's memory, so it slows abuse down and isn't a guarantee. */
function perVisitor(most: number) {
  const seen = new Map<string, number[]>();
  return (visitor: string) => {
    const now = Date.now();
    const recent = (seen.get(visitor) ?? []).filter((t) => now - t < 600_000);
    if (recent.length >= most) throw new Refused(429, 'That is a lot of runs. Wait a few minutes and try again.');
    if (seen.size > 5000) seen.clear();
    seen.set(visitor, [...recent, now]);
  };
}

/** The most of one kind of work this server does in a day. The day turns at midnight in California, when a free Google key's does. */
function perDay(most: number, spent: string) {
  let day = '';
  let started = 0;
  return () => {
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' });
    if (today !== day) { day = today; started = 0; }
    if (started >= most) throw new Refused(429, spent);
    started++;
  };
}
