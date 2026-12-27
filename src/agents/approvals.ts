/**
 * Who said yes. A person has a signing key that never leaves their browser. Each decision is signed with it and carries the hash
 * of the decision before, so a changed, missing or reordered line shows up when the record is checked.
 * Agents have no key. That, and not a promise in a prompt, is why none of them can install a rule.
 */
import type { Report, Store } from '../core/types.ts';
import { approve, patchHash, type Approval } from './approve.ts';

export type Decision = 'approved' | 'turned down' | 'undone';

export interface Signed {
  n: number;
  at: string;
  who: { name: string; key: string };
  did: Decision;
  /** The rules it was about, in plain words. */
  rules: string[];
  /** Hash of the store it was decided for, and of the change itself. */
  store: string;
  change: string;
  /** Public half of the key, so anyone can check the signature. */
  publicKey: string;
  /** Hash of the line before. Empty for the first. */
  prev: string;
  signature: string;
  hash: string;
}

export interface Person { name: string; key: string; publicKey: string; sign: (text: string) => Promise<string> }

const CURVE = { name: 'ECDSA', namedCurve: 'P-256' } as const;
const SIGNING = { name: 'ECDSA', hash: 'SHA-256' } as const;
const text = (s: string) => new TextEncoder().encode(s);
const b64 = (b: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(b)));
const bytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export async function sha(s: string | Uint8Array<ArrayBuffer>): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', typeof s === 'string' ? text(s) : s);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** The browser keeps the private half and will not hand it out, not even to this page. */
export const newKey = (): Promise<CryptoKeyPair> => crypto.subtle.generateKey(CURVE, false, ['sign', 'verify']);

export async function person(name: string, pair: CryptoKeyPair): Promise<Person> {
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  return {
    name: name.trim().slice(0, 60),
    key: (await sha(raw)).slice(0, 12),
    publicKey: b64(raw.buffer),
    sign: async (s) => b64(await crypto.subtle.sign(SIGNING, pair.privateKey, text(s))),
  };
}

/** What gets signed: every field but the signature and the hash made from it, in a fixed order. */
const said = (r: Omit<Signed, 'signature' | 'hash'>) =>
  JSON.stringify([r.n, r.at, r.who.name, r.who.key, r.did, r.rules, r.store, r.change, r.publicKey, r.prev]);

export async function decide(record: Signed[], who: Person, did: Decision, about: { rules: string[]; store: Store; change: string }, at: string): Promise<Signed> {
  if (!who.name) throw new Error('A decision needs a name.');
  const line = {
    n: record.length + 1, at, who: { name: who.name, key: who.key }, did, rules: about.rules, store: await patchHash(about.store, []), change: about.change,
    publicKey: who.publicKey, prev: record.at(-1)?.hash ?? '',
  };
  const signature = await who.sign(said(line));
  return { ...line, signature, hash: await sha(said(line) + signature) };
}

/** Null when the line is sound, otherwise what is wrong with it. */
async function problem(line: Signed, i: number, before: Signed | undefined): Promise<string | null> {
  try {
    if (line.n !== i + 1 || line.prev !== (before?.hash ?? '')) return 'A line before this one is missing or was changed.';
    if (line.hash !== await sha(said(line) + line.signature)) return 'This line was changed after it was signed.';
    const raw = bytes(line.publicKey);
    if ((await sha(raw)).slice(0, 12) !== line.who.key) return 'The key does not belong to this name.';
    const key = await crypto.subtle.importKey('raw', raw, CURVE, false, ['verify']);
    return await crypto.subtle.verify(SIGNING, key, bytes(line.signature), text(said(line))) ? null : 'The signature does not match.';
  } catch {
    return 'This line can’t be read.';
  }
}

export interface Checked { ok: boolean; lines: (string | null)[] }

export async function check(record: Signed[]): Promise<Checked> {
  const lines = await Promise.all(record.map((r, i) => problem(r, i, record[i - 1])));
  return { ok: lines.every((l) => l === null), lines };
}

/** The only way a rule gets into the store: a signed yes, for this store and this change, that checks out. */
export async function install(store: Store, report: Report, yes: Signed): Promise<Approval> {
  if (await alone(yes) !== null || yes.did !== 'approved') return { ok: false, reason: 'There is no valid signature on this approval.' };
  if (yes.store !== await patchHash(store, [])) return { ok: false, reason: 'The store or the change is different from what was checked. Run Ferret again.' };
  return approve(store, report, yes.change);
}

/** One line by itself, wherever it stands in the record. */
const alone = (line: Signed) => problem(line, line.n - 1, line.prev ? ({ hash: line.prev } as Signed) : undefined);
