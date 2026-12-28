/** Every trick that ever worked stays here and is tried again after each change. Plain data, so a page or a file can hold it. */
import { terms } from '../core/leak.ts';
import { judge } from '../core/promises.ts';
import type { Cents, Intent, Leak, MemoryEntry, Report, Store } from '../core/types.ts';

/** Add a run's leaks. `approved` means a person installed the patch, so it closed them. */
export function learn(memory: MemoryEntry[], report: Report, approved: boolean, date: string): MemoryEntry[] {
  const next = new Map(memory.map((m) => [m.id, m]));
  for (const l of report.leaks) {
    const id = `${report.storeBefore.id}/${l.id}`;
    const old = next.get(id);
    const closed = approved && report.patch !== null && judge(report.storeAfter, terms(report.intent, l), l.plan) === null;
    next.set(id, {
      id,
      storeId: report.storeBefore.id,
      plan: l.plan,
      promise: l.promise,
      amount: Math.max(l.amount, old?.amount ?? 0),
      headline: l.headline,
      firstSeen: old?.firstSeen ?? date,
      closedBy: closed ? closers(report, l) : approved ? null : old?.closedBy ?? null,
    });
  }
  return [...next.values()];
}

/** Only the guards this trick needs: the ones that let it back in when taken away. */
function closers(report: Report, leak: Leak): string[] {
  const { storeAfter, intent } = report;
  const { guards, text } = report.patch!;
  const needed = text.filter((_, i) => judge({ ...storeAfter, guards: storeAfter.guards.filter((g) => g !== guards[i]) }, terms(intent, leak), leak.plan) !== null);
  return needed.length ? needed : text;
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
