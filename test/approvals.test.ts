import { describe, expect, test } from 'vitest';
import { check, decide, install, newKey, person, type Signed } from '../src/agents/approvals.ts';
import { runFerret } from '../src/agents/run.ts';
import { AGENT_TOOLS, brokenLine, issue, Ledger, Toolbelt } from '../src/agents/tools.ts';
import type { Report } from '../src/core/types.ts';
import { bootsSocks, store, wants } from './fixtures.ts';

const s = store({ rules: [bootsSocks] });
const at = '2026-12-28T18:00:00.000Z';
const run = async (): Promise<Report> => {
  for await (const e of runFerret({ store: s, intent: wants, seed: 3, effort: 0.3 })) if (e.type === 'run.finished') return e.report;
  throw new Error('no report');
};

describe('a signed approval', () => {
  test('installs the change it names, on the store it names', async () => {
    const report = await run();
    const ana = await person('Ana', await newKey());
    const yes = await decide([], ana, 'approved', { rules: report.patch!.text, store: s, change: report.patch!.hash }, at);
    const done = await install(s, report, yes);
    expect(done.ok && done.store.guards.length).toBe(report.patch!.guards.length);
    expect((await install({ ...s, shipping: 500 }, report, yes)).ok).toBe(false);
    expect((await install(s, report, { ...yes, change: 'f'.repeat(64) })).ok).toBe(false);
  });
  test('is worth nothing without a real signature', async () => {
    const report = await run();
    const about = { rules: report.patch!.text, store: s, change: report.patch!.hash };
    const ana = await person('Ana', await newKey());
    const mallory = await person('Ana', await newKey());
    const yes = await decide([], ana, 'approved', about, at);
    const forged = await decide([], mallory, 'approved', about, at);
    expect((await install(s, report, { ...forged, publicKey: yes.publicKey, who: yes.who })).ok).toBe(false);
    expect((await install(s, report, { ...yes, signature: '' })).ok).toBe(false);
    expect((await install(s, report, await decide([], ana, 'turned down', about, at))).ok).toBe(false);
  });
  test('needs a name, and the private key cannot be taken out', async () => {
    const pair = await newKey();
    await expect(crypto.subtle.exportKey('pkcs8', pair.privateKey)).rejects.toThrow();
    await expect(decide([], await person('  ', pair), 'approved', { rules: [], store: s, change: '' }, at)).rejects.toThrow('name');
  });
});

describe('the record', () => {
  const three = async () => {
    const [ana, ben] = [await person('Ana', await newKey()), await person('Ben', await newKey())];
    const record: Signed[] = [];
    for (const [who, did] of [[ana, 'approved'], [ben, 'undone'], [ana, 'turned down']] as const) record.push(await decide(record, who, did, { rules: ['a rule'], store: s, change: 'x' }, at));
    return record;
  };
  test('is sound as written', async () => expect(await check(await three())).toEqual({ ok: true, lines: [null, null, null] }));
  test('shows a changed name, a missing line and a new order', async () => {
    const r = await three();
    expect((await check([r[0]!, { ...r[1]!, who: { ...r[1]!.who, name: 'Ana' } }, r[2]!])).lines[1]).toContain('changed');
    expect((await check([r[0]!, r[2]!])).lines[1]).toContain('missing');
    expect((await check([r[1]!, r[0]!, r[2]!])).ok).toBe(false);
  });
});

describe('what agents may do', () => {
  test('a pass has to be issued, and cannot be widened', () => {
    const pass = issue('shopper');
    expect(() => (pass.tools as string[]).push('install')).toThrow();
    expect(() => new Toolbelt({ agent: 'shopper', tools: ['install'] }, s, wants, () => {})).toThrow('not issued');
    for (const tools of Object.values(AGENT_TOOLS)) expect(tools).not.toContain('install');
  });
  test('every request is written down, and the log shows if it was changed', async () => {
    const ledger = new Ledger();
    const belt = new Toolbelt(issue('cashier'), s, wants, () => {}, undefined, ledger);
    belt.ringUp(3, () => 1);
    expect(belt.may('propose_rule', 'a cheaper boot')).toBe(false);
    const log = await ledger.close();
    expect(log.map((l) => [l.agent, l.tool, l.allowed])).toEqual([['cashier', 'ring_up', true], ['cashier', 'propose_rule', false]]);
    expect(await brokenLine(log)).toBeNull();
    expect(await brokenLine([log[0]!, { ...log[1]!, allowed: true }])).toBe(2);
    expect(await brokenLine([log[1]!])).toBe(1);
  });
  test('a whole run leaves a log in which no agent stepped outside its job', async () => {
    const { log } = await run();
    expect(await brokenLine(log)).toBeNull();
    expect(new Set(log.map((l) => l.agent))).toEqual(new Set(['shopper', 'fixer', 'auditor', 'cashier']));
    expect(log.every((l) => l.allowed && AGENT_TOOLS[l.agent].includes(l.tool))).toBe(true);
  });
});
