/** Every trick that ever worked stays here and is tried again after each change. Plain data, so a page or a file can hold it. */
import { judge } from '../core/promises.ts';
import type { Cents, Intent, MemoryEntry, Report, Store } from '../core/types.ts';

/** Add a run's leaks. `approved` means a person installed the patch, so it closed them. */
export function learn(memory: MemoryEntry[], report: Report, approved: boolean, date: string): MemoryEntry[] {
  const next = new Map(memory.map((m) => [m.id, m]));
  for (const l of report.leaks) {
    const id = `${report.storeBefore.id}/${l.id}`;
    const old = next.get(id);
    const closed = approved && report.patch !== null && judge(report.storeAfter, report.intent, l.plan) === null;
    next.set(id, {
      id,
      storeId: report.storeBefore.id,
      plan: l.plan,
      promise: l.promise,
      amount: Math.max(l.amount, old?.amount ?? 0),
      headline: l.headline,
      firstSeen: old?.firstSeen ?? date,
      closedBy: closed ? report.patch!.text : approved ? null : old?.closedBy ?? null,
    });
  }
  return [...next.values()];
}

export interface Replayed { entry: MemoryEntry; loses: Cents }

export function replay(memory: MemoryEntry[], store: Store, intent: Intent): Replayed[] {
  const sold = new Set(store.products.map((p) => p.id));
  return memory
    .filter((m) => m.storeId === store.id)
    .map((entry) => ({
      entry,
      loses: entry.plan.every((s) => Object.keys(s.items).every((id) => sold.has(id))) ? judge(store, intent, entry.plan)?.amount ?? 0 : 0,
    }));
}
