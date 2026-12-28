import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { decide, newKey, person } from '../src/agents/approvals.ts';
import { parseStore } from '../src/core/language.ts';

const run = (...args: string[]) => new Promise<{ code: number; out: string }>((done) => {
  execFile(process.execPath, ['cli/ferret.ts', ...args], (e, out, err) => done({ code: e ? Number(e.code) : 0, out: out + err }));
});
const file = (text: string) => {
  const path = join(mkdtempSync(join(tmpdir(), 'ferret-')), 'shop.ferret');
  writeFileSync(path, text);
  return path;
};
const leaky = 'store "Shop"\nproduct "Boots" $120 shoes\nproduct "Socks" $18 basics\nsale "Pair": buy 1 Boots, get 1 Socks free\n';

describe('command line', () => {
  test('fails the build when a store leaks, passes when it does not', async () => {
    const path = file(leaky);
    const [bad, good] = await Promise.all([run('check', path), run('check', file(leaky.replace(/sale.*/, '')))]);
    expect(bad.code).toBe(1);
    expect(bad.out).toMatch(/Keep 1 Socks for \$0\.00/);
    expect(good.code).toBe(0);
    expect(readFileSync(path, 'utf8')).toBe(leaky);
  }, 20000);
  test('writes the approved guards into a new file, never over the old one', async () => {
    const path = file(leaky);
    const out = path.replace('shop', 'fixed');
    const proof = `${path}.proof.json`;
    const r = await run('fix', path, '--out', out, '--proof', proof);
    // The new file is safe, so npm and scripts should see a success.
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/Nothing in .* changed/);
    expect(readFileSync(path, 'utf8')).toBe(leaky);
    expect(readFileSync(out, 'utf8')).toMatch(/guard: on return, take back "Pair"/);
    expect((await run('check', out)).code).toBe(0);
    // The proof stands on its own: the second program reads the file and needs nothing else.
    expect(r.out).toMatch(/Proven in Ferret's model of this store, for every basket of up to 4 items/);
    const second = await new Promise<string>((done) => { execFile(process.execPath, ['check/run.js', proof], (_, out) => done(out)); });
    expect(second).toMatch(/the proof holds/);
  }, 20000);
  test('explains a line it cannot read and exits 2', async () => {
    const r = await run('check', file('store "Shop"\nproduct "Boots" $120 shoes\nsale "x": buy 1 Rocket, get $5 off'));
    expect(r.code).toBe(2);
    expect(r.out).toMatch(/Line 3: This store doesn't sell "Rocket"/);
  }, 20000);
  test('checks a downloaded approval record and spots a changed line', async () => {
    const { store } = parseStore(leaky);
    const who = await person('Sam', await newKey());
    const line = await decide([], who, 'approved', { rules: ['a rule'], store, change: 'x' }, '2026-12-27T00:00:00.000Z');
    const [good, bad] = await Promise.all([run('record', file(JSON.stringify([line]))), run('record', file(JSON.stringify([{ ...line, did: 'turned down' }])))]);
    expect(good.code).toBe(0);
    expect(good.out).toMatch(/Sam approved: a rule/);
    expect(bad.code).toBe(1);
    expect(bad.out).toMatch(/changed after it was signed/);
  }, 20000);
});
