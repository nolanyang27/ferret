/**
 * The person's signing key. The browser makes it, keeps it in its own database and never gives the private half to anyone, this page included.
 * Where the database is blocked, as in some private windows, the key lasts until the page closes.
 */
import { newKey, person, type Person } from '../agents/approvals.ts';

const DATABASE = 'ferret';
const STORE = 'keys';
let kept: Promise<CryptoKeyPair> | null = null;

const open = () => new Promise<IDBDatabase>((yes, no) => {
  const r = indexedDB.open(DATABASE, 1);
  r.onupgradeneeded = () => r.result.createObjectStore(STORE);
  r.onsuccess = () => yes(r.result);
  r.onerror = r.onblocked = () => no(r.error);
});
const ask = <T>(r: IDBRequest<T>) => new Promise<T>((yes, no) => { r.onsuccess = () => yes(r.result); r.onerror = () => no(r.error); });

async function find(): Promise<CryptoKeyPair> {
  try {
    const db = await open();
    const have = await ask<CryptoKeyPair | undefined>(db.transaction(STORE).objectStore(STORE).get('mine'));
    if (have) return have;
    const made = await newKey();
    await ask(db.transaction(STORE, 'readwrite').objectStore(STORE).put(made, 'mine'));
    return made;
  } catch {
    return newKey();
  }
}

export async function signer(name: string): Promise<Person> {
  kept ??= find();
  return person(name, await kept);
}
