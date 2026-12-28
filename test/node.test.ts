import { mkdtempSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, test } from 'vitest';
import { serve } from '../server/node.ts';
import { formatStore } from '../src/core/language.ts';
import { samples } from '../src/core/samples.ts';

const root = `${mkdtempSync(join(tmpdir(), 'ferret-'))}/`;
writeFileSync(join(root, 'index.html'), '<title>Ferret</title>');
const server = serve({}, root);
await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
const at = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
afterAll(() => { server.close(); });

test('serves the page, and a 404 page for anything else', async () => {
  expect(await (await fetch(at)).text()).toContain('Ferret');
  const lost = await fetch(`${at}/nowhere`);
  expect(lost.status).toBe(404);
  expect(await lost.text()).toContain('Ferret');
});
test.each(['/../package.json', '/%2e%2e/%2e%2e/etc/passwd', '/..%2f..%2fetc%2fpasswd', '/%'])('never serves a file outside its folder: %s', async (path) => {
  const text = await (await fetch(at + path)).text();
  expect(text === '' || text.includes('<title>Ferret</title>')).toBe(true);
});
test('streams a whole run over the wire', async () => {
  const s = samples.find((x) => x.id === 'plainfield')!;
  const r = await fetch(`${at}/api/run`, { method: 'POST', body: JSON.stringify({ store: formatStore(s.store), storeId: s.store.id, intent: s.intent }) });
  const lines = (await r.text()).trim().split('\n').map((l) => JSON.parse(l));
  expect(lines[0].type).toBe('run.started');
  expect(lines.at(-1).report.status).toBe('no_leak');
  expect((await fetch(`${at}/api/run`)).status).toBe(405);
  expect((await (await fetch(`${at}/api/health`)).json())).toEqual({ model: null });
});
