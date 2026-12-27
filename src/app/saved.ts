/** What this browser remembers: each store as last edited, what its owner wants, and every trick found. */
import { samples } from '../core/samples.ts';
import type { Intent, MemoryEntry, Store } from '../core/types.ts';

export interface Saved {
  current: string;
  stores: Record<string, Store>;
  intents: Record<string, Intent>;
  memory: MemoryEntry[];
}

const KEY = 'ferret-1';

export const fresh = (): Saved => ({
  current: samples[0]!.store.id,
  stores: Object.fromEntries(samples.map((s) => [s.store.id, s.store])),
  intents: Object.fromEntries(samples.map((s) => [s.store.id, s.intent])),
  memory: [],
});

export function load(): Saved {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Saved | null;
    const start = fresh();
    if (!s || !Array.isArray(s.memory) || !start.stores[s.current]) return start;
    // Only sample stores are offered, so anything else in storage is left behind.
    const ids = Object.keys(start.stores);
    return {
      current: s.current,
      stores: Object.fromEntries(ids.map((id) => [id, s.stores?.[id]?.products ? s.stores[id]! : start.stores[id]!])),
      intents: Object.fromEntries(ids.map((id) => [id, s.intents?.[id]?.promises ? s.intents[id]! : start.intents[id]!])),
      memory: s.memory,
    };
  } catch {
    return fresh();
  }
}

export function save(s: Saved) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* Private windows may refuse. The page still works. */ }
}

/** Take a rule out, with any guard that names it. */
export function withoutRule(store: Store, id: string): Store {
  return {
    ...store,
    rules: store.rules.filter((r) => r.id !== id),
    guards: store.guards.filter((g) => !('rule' in g && g.rule === id) && !(g.type === 'no_combine' && g.rules.includes(id))),
  };
}
