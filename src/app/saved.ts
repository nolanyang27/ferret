/** What this browser remembers: each store as last edited, what its owner wants, every trick found, and who approved what. */
import type { Signed } from '../agents/approvals.ts';
import { parseStore } from '../core/language.ts';
import { samples } from '../core/samples.ts';
import type { Intent, MemoryEntry, Store } from '../core/types.ts';

export interface Saved {
  current: string;
  stores: Record<string, Store>;
  intents: Record<string, Intent>;
  memory: MemoryEntry[];
  /** Signed decisions, oldest first. Starting a store over doesn't erase them: that is what a record is for. */
  record: Signed[];
  /** The name used last time. */
  name: string;
}

const KEY = 'ferret-1';
/** The one store a visitor can type in. The samples stay as they are beside it. */
export const OWN = 'your-own-store';
/** The same limits the server has, so a store that opens here also runs with a model. */
const MOST = { products: 40, rules: 25 };

export const fresh = (): Saved => ({
  current: samples[0]!.store.id,
  stores: Object.fromEntries(samples.map((s) => [s.store.id, s.store])),
  intents: Object.fromEntries(samples.map((s) => [s.store.id, s.intent])),
  memory: [],
  record: [],
  name: '',
});

export function restore(text: string | null): Saved {
  const start = fresh();
  try {
    const s = JSON.parse(text ?? 'null') as Saved | null;
    if (!s || !Array.isArray(s.memory)) return start;
    const usable = (id: string) => Array.isArray(s.stores?.[id]?.products) && Array.isArray(s.stores[id]!.rules) && Array.isArray(s.stores[id]!.guards);
    const wanted = (id: string) => Array.isArray(s.intents?.[id]?.promises);
    // Only the samples and the visitor's own store are offered, so anything else in storage is left behind.
    const ids = [...Object.keys(start.stores), ...(usable(OWN) && wanted(OWN) ? [OWN] : [])];
    return {
      current: ids.includes(s.current) ? s.current : start.current,
      stores: Object.fromEntries(ids.map((id) => [id, usable(id) ? s.stores[id]! : start.stores[id]!])),
      intents: Object.fromEntries(ids.map((id) => [id, wanted(id) ? s.intents[id]! : start.intents[id]!])),
      memory: s.memory,
      record: Array.isArray(s.record) ? s.record : [],
      name: typeof s.name === 'string' ? s.name : '',
    };
  } catch {
    return start;
  }
}

export function load(): Saved {
  try { return restore(localStorage.getItem(KEY)); } catch { return fresh(); }
}

export function save(s: Saved) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* Private windows may refuse. The page still works. */ }
}

export type OwnStore = { ok: true; saved: Saved } | { ok: false; error: { line: number; message: string } };

/** Read a whole store from text and switch to it. */
export function ownStore(s: Saved, text: string): OwnStore {
  const { store: read, problems } = parseStore(text);
  if (problems[0]) return { ok: false, error: problems[0] };
  const lines = text.split('\n').length;
  if (read.products.length === 0) return { ok: false, error: { line: lines, message: 'The store has no products. Add a line like  product "Trail Boots" $120 shoes' } };
  if (read.products.length > MOST.products) return { ok: false, error: { line: lines, message: `Use up to ${MOST.products} products. This has ${read.products.length}.` } };
  if (read.rules.length > MOST.rules) return { ok: false, error: { line: lines, message: `Use up to ${MOST.rules} sales and codes. This has ${read.rules.length}.` } };
  const store: Store = { ...read, id: OWN };
  const sold = new Set(store.products.map((p) => p.id));
  const has = new Set(store.rules.map((r) => r.id));
  // The promises on screen carry over. Another shop's words, and exceptions for rules this one doesn't have, do not.
  const now = s.intents[s.current]!;
  const intent: Intent = {
    words: s.current === OWN ? now.words : '',
    promises: now.promises.map((p) => (p.type === 'earned_after_return' ? { ...p, except: p.except.filter((id) => has.has(id)) } : p)),
  };
  return {
    ok: true,
    saved: {
      ...s,
      current: OWN,
      stores: { ...s.stores, [OWN]: store },
      intents: { ...s.intents, [OWN]: intent },
      memory: s.memory.filter((m) => m.storeId !== OWN || m.plan.every((step) => Object.keys(step.items).every((id) => sold.has(id)))),
    },
  };
}

/** True when there is something for "start over" to put back. */
export function changed(s: Saved): boolean {
  if (s.current === OWN) return true;
  const start = fresh();
  return s.memory.some((m) => m.storeId === s.current)
    || JSON.stringify(s.stores[s.current]) !== JSON.stringify(start.stores[s.current])
    || JSON.stringify(s.intents[s.current]) !== JSON.stringify(start.intents[s.current]);
}

/** Put the store on screen back to how it came, with its limits and its memory. Your own store is taken away. */
export function startOver(s: Saved): Saved {
  const start = fresh();
  const id = s.current;
  const memory = s.memory.filter((m) => m.storeId !== id);
  if (id !== OWN) return { ...s, stores: { ...s.stores, [id]: start.stores[id]! }, intents: { ...s.intents, [id]: start.intents[id]! }, memory };
  const { [OWN]: _store, ...stores } = s.stores;
  const { [OWN]: _intent, ...intents } = s.intents;
  return { ...s, current: start.current, stores, intents, memory };
}

/** Take a rule out, with any guard that names it. */
export function withoutRule(store: Store, id: string): Store {
  return {
    ...store,
    rules: store.rules.filter((r) => r.id !== id),
    guards: store.guards.filter((g) => !('rule' in g && g.rule === id) && !(g.type === 'no_combine' && g.rules.includes(id))),
  };
}
