/** The only way a rule gets into the store. The approval is tied to one store and one offer by hash: the patch, or a choice put to the owner. */
import { formatGuard, formatStore } from '../core/language.ts';
import type { Guard, Report, Store } from '../core/types.ts';

export async function patchHash(store: Store, guards: Guard[]): Promise<string> {
  const text = `${formatStore(store)}---\n${guards.map((g) => formatGuard(g, store)).join('\n')}`;
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export type Approval = { ok: true; store: Store } | { ok: false; reason: string };

export async function approve(store: Store, report: Report, hash: string): Promise<Approval> {
  const offers = [report.patch, ...(report.choice?.options ?? []).map((o) => (o.pick?.kind === 'guards' ? o.pick : null))].filter((o) => o !== null);
  if (offers.length === 0) return { ok: false, reason: 'There is no change to approve.' };
  const picked = offers.find((o) => o.hash === hash);
  if (!picked || await patchHash(store, picked.guards) !== hash) {
    return { ok: false, reason: 'The store or the change is different from what was checked. Run Ferret again.' };
  }
  return { ok: true, store: { ...store, guards: [...store.guards, ...picked.guards] } };
}
