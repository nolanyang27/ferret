/** The only way a rule gets into the store. The approval is tied to one store and one patch by hash. */
import { formatGuard, formatStore } from '../core/language.ts';
import type { Guard, Report, Store } from '../core/types.ts';

export async function patchHash(store: Store, guards: Guard[]): Promise<string> {
  const text = `${formatStore(store)}---\n${guards.map((g) => formatGuard(g, store)).join('\n')}`;
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export type Approval = { ok: true; store: Store } | { ok: false; reason: string };

export async function approve(store: Store, report: Report, hash: string): Promise<Approval> {
  if (!report.patch) return { ok: false, reason: 'There is no change to approve.' };
  const real = await patchHash(store, report.patch.guards);
  if (hash !== report.patch.hash || real !== hash) {
    return { ok: false, reason: 'The store or the change is different from what was checked. Run Ferret again.' };
  }
  return { ok: true, store: { ...store, guards: [...store.guards, ...report.patch.guards] } };
}
