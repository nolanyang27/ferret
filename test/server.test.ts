import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeEach, describe, expect, test } from 'vitest';
import { formatStore } from '../src/core/language.ts';
import { samples } from '../src/core/samples.ts';
import type { RunEvent } from '../src/core/types.ts';
import { makeApi, readSettings } from '../server/api.ts';
import { chatModel } from '../server/model.ts';
import { TRY_PLAN } from '../src/agents/plans.ts';

/** A stand-in for the model company. It answers with whatever the test hands it, and keeps what it was sent. */
type Reply = { status?: number; body?: unknown; wait?: number };
let replies: Reply[] = [];
let sent: { headers: IncomingMessage['headers']; body: any }[] = [];
const fake: Server = createServer((req, res) => {
  let text = '';
  req.on('data', (d) => { text += d; });
  req.on('end', () => {
    sent.push({ headers: req.headers, body: JSON.parse(text) });
    const r = replies.shift() ?? { body: { choices: [{ message: { content: 'No more ideas.' } }] } };
    setTimeout(() => { res.writeHead(r.status ?? 200, { 'content-type': 'application/json' }); res.end(JSON.stringify(r.body ?? {})); }, r.wait ?? 0);
  });
});
await new Promise<void>((r) => fake.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${(fake.address() as AddressInfo).port}/v1`;
afterAll(() => { fake.close(); });
beforeEach(() => { replies = []; sent = []; });

const KEY = 'secret-key-for-tests';
const env = { FERRET_MODEL_KEY: KEY, FERRET_MODEL: 'test-model', FERRET_MODEL_URL: url };
const calls = (name: string, args: unknown, more: object = {}) => ({ body: { choices: [{ message: { content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name, arguments: JSON.stringify(args) }, ...more }] } }] } });
const post = (path: string, body: unknown, ip = '10.0.0.1') => [new Request(`http://ferret.test${path}`, { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) }), ip] as const;
const job = (over: object = {}) => ({ storeId: samples[0]!.store.id, store: formatStore(samples[0]!.store), intent: samples[0]!.intent, memory: [], seed: 1, ...over });
const events = async (r: Response) => (await r.text()).trim().split('\n').map((l) => JSON.parse(l) as RunEvent);

describe('the model connection', () => {
  const model = (over = {}) => chatModel({ key: KEY, name: 'test-model', url, timeoutMs: 1000, ...over });
  test('sends tools, reads tool calls, and hands back what came with them', async () => {
    const signature = { extra_content: { google: { thought_signature: 'abc' } } };
    replies = [calls('try_plan', { idea: 'x' }, signature), {}];
    const first = await model().ask([{ role: 'system', content: 's' }, { role: 'user', content: 'u' }], [TRY_PLAN]);
    expect(first.calls[0]).toMatchObject({ id: 'c1', name: 'try_plan', args: { idea: 'x' } });
    expect(sent[0]!.headers.authorization).toBe(`Bearer ${KEY}`);
    expect(sent[0]!.body).toMatchObject({ model: 'test-model', tools: [{ type: 'function', function: { name: 'try_plan' } }] });
    replies = [{ body: { choices: [{ message: { content: 'done' } }] } }];
    await model().ask([{ role: 'user', content: 'u' }, { role: 'assistant', content: '', calls: first.calls }, { role: 'tool', id: 'c1', name: 'try_plan', content: '{}' }], [TRY_PLAN]);
    expect(sent[1]!.body.messages[1].tool_calls[0]).toMatchObject({ id: 'c1', ...signature });
    expect(sent[1]!.body.messages[2]).toEqual({ role: 'tool', tool_call_id: 'c1', content: '{}' });
  });
  test.each([
    [{ status: 429 }, 'The model is busy.'],
    [{ status: 401, body: { error: `bad key ${KEY}` } }, 'The model key was refused.'],
    [{ status: 500 }, 'The model had a problem (500).'],
    [{ status: 503 }, 'The model is overloaded.'],
    [{ body: { nothing: true } }, 'The model sent an answer Ferret could not read.'],
    [{ wait: 400 }, 'The model took too long.'],
  ])('says plainly what went wrong, and never repeats the key: %j', async (reply, message) => {
    replies = [reply];
    await expect(model({ timeoutMs: 150 }).ask([{ role: 'user', content: 'u' }], [])).rejects.toThrow(message);
  });
  test('arguments that are not JSON reach the agent as nothing, so it can say what was wrong', async () => {
    replies = [{ body: { choices: [{ message: { tool_calls: [{ id: 'c1', function: { name: 'try_plan', arguments: '{oops' } }] } }] } }];
    expect((await model().ask([{ role: 'user', content: 'u' }], [])).calls[0]!.args).toBeNull();
  });
});

describe('the server', () => {
  test('with no key says so, and still runs', async () => {
    const api = makeApi(readSettings({}));
    expect(await (await api.health()).json()).toEqual({ model: null });
    const all = await events(await api.run(...post('/api/run', job())));
    expect(all[0]).toMatchObject({ type: 'run.started', model: null });
    expect(all.at(-1)).toMatchObject({ type: 'run.finished', report: { status: 'fixed', storeBefore: { id: samples[0]!.store.id }, model: { used: false } } });
    expect((await api.words(...post('/api/words', { words: 'hi', store: job().store }))).status).toBe(503);
  });
  test('a model idea is checked by the engine and labelled as the model’s', async () => {
    const api = makeApi(readSettings(env));
    expect(await (await api.health()).json()).toEqual({ model: 'test-model' });
    replies = [calls('try_plan', { idea: 'Send the boots back', steps: [{ do: 'buy', items: [{ product: 'Trail Boots', qty: 1 }, { product: 'Wool Socks', qty: 1 }] }, { do: 'return', order: 0, items: [{ product: 'Trail Boots', qty: 1 }] }] })];
    const all = await events(await api.run(...post('/api/run', job())));
    expect(all.find((e) => e.type === 'tool.called')).toMatchObject({ via: 'model', text: 'Send the boots back: the store loses $18.00' });
    expect(all.at(-1)).toMatchObject({ report: { status: 'fixed', model: { used: true, name: 'test-model' } } });
  });
  test('a busy model never stops the run', async () => {
    const api = makeApi(readSettings(env));
    replies = Array.from({ length: 50 }, () => ({ status: 429 }));
    const all = await events(await api.run(...post('/api/run', job())));
    expect(all.filter((e) => e.type === 'model.problem').length).toBeGreaterThan(0);
    expect(all.at(-1)).toMatchObject({ type: 'run.finished', report: { status: 'fixed' } });
    expect(sent.length).toBeLessThanOrEqual(2);
  });
  test('stays inside its budget of model calls', async () => {
    const api = makeApi(readSettings({ ...env, FERRET_MODEL_CALLS: '5' }));
    replies = Array.from({ length: 50 }, () => calls('propose_rule', { lines: ['nonsense'], why: '' }));
    await events(await api.run(...post('/api/run', job())));
    expect(sent.length).toBeLessThanOrEqual(5);
  });
  test('reads the owner’s words into promises', async () => {
    const api = makeApi(readSettings(env));
    replies = [calls('set_promises', { earned_after_return: true, except: ['Big basket'], no_free_money: false, max_percent_off: 40 })];
    const r = await api.words(...post('/api/words', { words: 'Never more than 40% off. They can keep the basket deal.', store: job().store }));
    expect(await r.json()).toEqual({ words: 'Never more than 40% off. They can keep the basket deal.', promises: [{ type: 'earned_after_return', except: ['big-basket'] }, { type: 'max_off', percent: 40 }] });
  });
  test('reads a limit on welcome offers', async () => {
    const api = makeApi(readSettings(env));
    replies = [calls('set_promises', { earned_after_return: false, no_free_money: false, one_each: true })];
    const r = await api.words(...post('/api/words', { words: 'One welcome gift per person.', store: job().store }));
    expect((await r.json()).promises).toEqual([{ type: 'one_each' }]);
  });
  test('reads a written policy into lines, each with the words it came from', async () => {
    const api = makeApi(readSettings(env));
    const policy = 'Every pair of Trail Boots comes with free Wool Socks, one pair. We also do repairs.';
    replies = [calls('write_policy', { deals: [{ name: 'Socks', needs_product: 'Trail Boots', needs_qty: 1, gives: 'free_item', free_product: 'Wool Socks', free_qty: 1, limit: 'none', quotes: ['Every pair of Trail Boots comes with free Wool Socks'] }], left_out: [{ quote: 'We also do repairs.', why: 'Not a price rule.' }] })];
    const r = await api.policy(...post('/api/policy', { policy, store: job().store }));
    expect(await r.json()).toEqual({ lines: [{ line: 'sale "Socks": buy 1 Trail Boots, get 1 Wool Socks free', quotes: ['Every pair of Trail Boots comes with free Wool Socks'] }], leftOut: [{ quote: 'We also do repairs.', why: 'Not a price rule.' }], refused: [] });
  });
  test('a policy needs a key, some text and a model that answers', async () => {
    const ask = async (e: object, policy: string) => { const r = await makeApi(readSettings(e as Record<string, string>)).policy(...post('/api/policy', { policy, store: job().store })); return [r.status, (await r.json()).error]; };
    expect(await ask({}, 'x')).toEqual([503, expect.stringMatching(/type the rules/)]);
    expect(await ask(env, '  ')).toEqual([400, expect.stringMatching(/Paste/)]);
    expect((await ask(env, 'x'.repeat(6001)))[0]).toBe(400);
    replies = [{ status: 429 }];
    expect(await ask(env, 'Ten percent off.')).toEqual([502, 'The model is busy. Try the example, or type the rules yourself under “Use your own store”.']);
    expect(sent).toHaveLength(1);
  });
  test('thinks first with the model it was built for, and leaves other models as they are', () => {
    expect(readSettings({ FERRET_MODEL_KEY: KEY }).model?.effort).toBe('medium');
    expect(readSettings(env).model?.effort).toBeUndefined();
    expect(readSettings({ ...env, FERRET_MODEL_EFFORT: 'low' }).model?.effort).toBe('low');
  });
  test('says so when the words hold no rule it can check', async () => {
    const api = makeApi(readSettings(env));
    replies = [calls('set_promises', { earned_after_return: false, no_free_money: false })];
    const r = await api.words(...post('/api/words', { words: 'I like cheese', store: job().store }));
    expect(r.status).toBe(422);
    expect((await r.json()).error).toMatch(/couldn’t find/);
  });
  test.each([
    ['not json', '{', 400, /could not be read/],
    ['a line it can’t read', job({ store: 'store "X"\nproduct "A" $5 a\nsale "Q": wat' }), 400, /Line 3/],
    ['no products', job({ store: 'store "X"' }), 400, /at least one product/],
    ['no promises', job({ intent: { words: '', promises: [] } }), 400, /what you want/],
    ['a promise it doesn’t know', job({ intent: { words: '', promises: [{ type: 'max_off', percent: 900 }] } }), 400, /what you want/],
    ['a huge store', 'x'.repeat(200_000), 413, /too big/],
    ['too many products', job({ store: `store "X"\n${Array.from({ length: 80 }, (_, i) => `product "P${i}" $5 a`).join('\n')}` }), 400, /at most/],
  ])('refuses %s with a sentence', async (_name, body, status, message) => {
    const r = await makeApi(readSettings({})).run(...post('/api/run', body));
    expect(r.status).toBe(status);
    expect((await r.json()).error).toMatch(message);
  });
  test('remembered tricks that don’t fit the store are left out', async () => {
    const memory = [{ id: 'x', storeId: samples[0]!.store.id, plan: [{ do: 'buy', items: { nope: 1 }, codes: [] }] }, 'junk', null];
    const all = await events(await makeApi(readSettings({})).run(...post('/api/run', job({ memory }))));
    expect(all.at(-1)!.type).toBe('run.finished');
  });
  test('slows down one visitor without stopping another', async () => {
    const api = makeApi(readSettings({ FERRET_RUNS_PER_10_MINUTES: '1' }));
    await (await api.run(...post('/api/run', job()))).text();
    const second = await api.run(...post('/api/run', job()));
    expect(second.status).toBe(429);
    expect((await second.json()).error).toMatch(/minute/);
    expect((await api.run(...post('/api/run', job(), '10.0.0.2'))).status).toBe(200);
  });
  test('closing the page stops the run', async () => {
    const r = await makeApi(readSettings({})).run(...post('/api/run', job()));
    const reader = r.body!.getReader();
    await reader.read();
    await expect(reader.cancel()).resolves.toBeUndefined();
  });
});

describe('free limits', () => {
  test('once the model says it is used up, the next run is refused at once, so the page runs it itself', async () => {
    const api = makeApi(readSettings(env));
    replies = [{ status: 429 }];
    const first = await events(await api.run(...post('/api/run', job())));
    expect(first.at(-1)).toMatchObject({ type: 'run.finished' });
    const calls = sent.length;
    const next = await api.run(...post('/api/run', job()));
    expect(next.status).toBe(503);
    expect(await next.json()).toEqual({ error: 'The AI model’s free allowance is used up for now.' });
    expect((await api.words(...post('/api/words', { words: 'hi', store: job().store }))).status).toBe(503);
    expect(sent.length).toBe(calls);
  });
  test('the server starts only so many runs in a day, whoever asks', async () => {
    const api = makeApi(readSettings({ ...env, FERRET_RUNS_PER_DAY: '1' }));
    const first = await api.run(...post('/api/run', job(), '10.0.0.1'));
    await first.body!.cancel();
    expect(first.status).toBe(200);
    expect((await api.run(...post('/api/run', job(), '10.0.0.2'))).status).toBe(429);
  });
  test('the server reads only so many policies and so many wishes in a day, whoever asks', async () => {
    const api = makeApi(readSettings({ ...env, FERRET_POLICIES_PER_DAY: '1', FERRET_WISHES_PER_DAY: '1' }));
    const ask = { policy: 'Hello.', words: 'I like cheese', store: job().store };
    replies = Array.from({ length: 12 }, () => calls('nothing', {}));
    for (const [path, call] of [['/api/policy', api.policy], ['/api/words', api.words]] as const) {
      expect((await call(...post(path, ask, '10.0.0.1'))).status).not.toBe(429);
      const before = sent.length;
      const second = await call(...post(path, ask, '10.0.0.2'));
      expect(second.status).toBe(429);
      expect((await second.json()).error).toMatch(/free .* today/);
      expect(sent.length).toBe(before);
    }
  });
  test('a slow model holds a run up only so long, all its answers together, and the run says so', async () => {
    replies = Array.from({ length: 12 }, () => ({ ...calls('nothing', {}), wait: 550 }));
    const all = await events(await makeApi(readSettings({ ...env, FERRET_MODEL_SECONDS: '1' })).run(...post('/api/run', job())));
    expect(sent.length).toBe(2);
    expect(all.filter((e) => e.type === 'model.problem').map((e) => e.text)).toEqual([expect.stringMatching(/^The model is slow right now\. The rest of this run/)]);
    expect(all.at(-1)).toMatchObject({ type: 'run.finished', report: { status: 'fixed', model: { calls: 2 } } });
  });
  test('the usual daily limits fit inside a free key’s 500 calls a day', () => {
    const s = readSettings(env);
    expect(s.runsPerDay * s.modelCalls + s.policiesPerDay * 5 + s.wishesPerDay * 3).toBeLessThanOrEqual(500);
  });
});
