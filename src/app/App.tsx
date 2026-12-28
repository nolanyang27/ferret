import { useCallback, useEffect, useRef, useState } from 'react';
import { check, decide, install, type Decision, type Signed } from '../agents/approvals.ts';
import { learn, replay } from '../agents/memory.ts';
import { AGENT_TOOLS, issue, Toolbelt } from '../agents/tools.ts';
import { hasLongGame } from '../core/heist.ts';
import { proofFile } from '../core/prove.ts';
import { formatGuard, formatRule, formatStore, parseRules } from '../core/language.ts';
import { samples } from '../core/samples.ts';
import type { Intent, Report, Rule, RunEvent, Store } from '../core/types.ts';
import { openInside } from '../inside/inside.ts';
import { checkProof } from '../proof/check.ts';
import { openProof } from '../proof/proof.ts';
import { NotFound, Screen, type ModelStatus, type PolicyReading } from '../screens/index.ts';
import { openWall } from '../wall/wall.ts';
import { fetchAhead, problemIn, startRun } from './runner.ts';
import real from './vendure-run.json' with { type: 'json' };
import type { Saved } from './saved.ts';
import { signer } from './signer.ts';
import { stopped } from './stopped.ts';
import { changed, load, OWN, ownStore, save, startOver, withoutRule } from './saved.ts';

/** Claude's viewer, where the one-file page is shown, blocks downloads. */
const CAN_DOWNLOAD = import.meta.env.MODE !== 'page';

function download(name: string, what: unknown) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([JSON.stringify(what, null, 2)], { type: 'application/json' }));
  link.download = name;
  link.click();
  URL.revokeObjectURL(link.href);
}

const today = () => new Date().toISOString().slice(0, 10);

export function App() {
  // The one-file page can sit at any address, so only the hosted app has wrong ones.
  if (import.meta.env.MODE !== 'page' && location.pathname !== '/' && location.pathname !== '/index.html') return <NotFound />;
  return <Ferret />;
}

function Ferret() {
  const [saved, setSaved] = useState(load);
  const [run, setRun] = useState({ key: 0, events: [] as RunEvent[], problem: null as string | null });
  const [ending, setEnding] = useState<{ approved: boolean; declined: boolean; stale: boolean; before: Pick<Saved, 'stores' | 'memory'> | null }>({ approved: false, declined: false, stale: false, before: null });
  const [modelName, setModelName] = useState<string | null>(null);
  const [useModel, setUseModel] = useState(true);
  const [textError, setTextError] = useState<{ line: number; message: string } | null>(null);
  const [storeError, setStoreError] = useState<{ line: number; message: string } | null>(null);
  const [reading, setReading] = useState({ busy: false, error: null as string | null });
  const [replayResult, setReplayResult] = useState<{ total: number; stillWork: number }>();
  /** The orders in the picture. They are tried as soon as a store opens, and a run on the same store keeps them. */
  const [wall, setWall] = useState<{ on: Store; wants: Intent; source: ReturnType<typeof openWall> }>();
  const stop = useRef<() => void>(() => {});
  const runs = useRef(0);

  const store = saved.stores[saved.current]!;
  const intent = saved.intents[saved.current]!;
  const last = run.events.at(-1);
  const report: Report | null = last?.type === 'run.finished' ? last.report : null;

  useEffect(() => save(saved), [saved]);
  useEffect(() => {
    if (import.meta.env.MODE === 'page') return;
    fetch('/api/health').then((r) => (r.ok ? r.json() : null)).then((h: { model?: string | null } | null) => setModelName(h?.model ?? null)).catch(() => setModelName(null));
  }, []);
  useEffect(() => () => stop.current(), []);
  useEffect(fetchAhead, []);
  useEffect(() => () => wall?.source.close(), [wall]);
  const hang = (on: Store, wants: Intent) => setWall((w) => (w && w.on === on && w.wants === wants ? w
    : { on, wants, source: openWall(on, wants, saved.memory.filter((m) => m.storeId === on.id).map((m) => m.plan)) }));
  // Only what the store is matters here: a run learns new tricks, and those wait for the next change.
  useEffect(() => { if (!run.events.length) hang(store, intent); }, [store, intent, run.key]); // eslint-disable-line react-hooks/exhaustive-deps

  const clear = () => {
    stop.current();
    runs.current++;
    setRun({ key: runs.current, events: [], problem: null });
    setEnding({ approved: false, declined: false, stale: false, before: null });
    setReplayResult(undefined);
  };
  const setStore = (next: Store) => setSaved((s) => ({ ...s, stores: { ...s.stores, [next.id]: next } }));

  const begin = (on: Store, wants: Intent = intent) => {
    clear();
    const mine = runs.current;
    const add = (e: RunEvent) => {
      if (mine !== runs.current) return;
      setRun((r) => ({ ...r, events: [...r.events, e] }));
      if (e.type === 'run.finished') setSaved((s) => ({ ...s, memory: learn(s.memory, e.report, false, today()) }));
    };
    const trouble = (problem: string) => { if (mine === runs.current) setRun((r) => ({ ...r, problem })); };
    hang(on, wants);
    stop.current = startRun({ store: on, intent: wants, memory: saved.memory, seed: 1 }, modelName !== null && useModel, add, trouble);
  };

  const addRules = (rules: Rule[]) => {
    const next = { ...store, rules: [...store.rules, ...rules] };
    setStore(next);
    begin(next);
  };
  /** Both ways in go through the same reader, so a form can't make a rule the language can't say. */
  const readRules = (text: string) => {
    const { rules, problems } = parseRules(text, store);
    const error = problems[0] ?? (rules.length ? null : { line: 1, message: 'Type a rule first.' });
    setTextError(error);
    if (error) return false;
    addRules(rules);
    return true;
  };

  /** Every answer is signed by whoever gave it and joins the record. */
  const sign = async (did: Decision, name: string, about: { rules: string[]; change: string; on?: Store }): Promise<Signed> => {
    const line = await decide(saved.record, await signer(name), did, { store: about.on ?? store, ...about }, new Date().toISOString());
    setSaved((s) => ({ ...s, name, record: [...s.record, line] }));
    return line;
  };
  /** A yes only counts once its signature checks out against this store and this change. */
  const putIn = async (hash: string, rules: string[], name: string): Promise<Store | null> => {
    const yes = await sign('approved', name, { rules, change: hash });
    const r = await install(store, report!, yes);
    if (r.ok) return r.store;
    setEnding((e) => ({ ...e, stale: true }));
    return null;
  };

  const onApprove = async (hash: string, name = '') => {
    if (!report?.patch) return;
    const next = await putIn(hash, report.patch.text, name);
    if (!next) return;
    setStore(next);
    setSaved((s) => ({ ...s, memory: learn(s.memory, report, true, today()) }));
    setEnding({ approved: true, declined: false, stale: false, before: { stores: saved.stores, memory: saved.memory } });
  };

  /** The person settles what Ferret asked. Either change is attacked again at once. */
  const onChoose = async (index: number, name = '') => {
    const pick = report?.choice?.options[index]?.pick;
    if (!report || !pick) return;
    if (pick.kind === 'leave') return setEnding((e) => ({ ...e, declined: true }));
    if (pick.kind === 'limit') {
      // The owner's old words no longer say what they want, so they go.
      const next: Intent = { words: '', promises: intent.promises.map((p) => (p.type === 'max_off' ? { ...p, percent: pick.percent } : p)) };
      setSaved((s) => ({ ...s, intents: { ...s.intents, [s.current]: next } }));
      return begin(store, next);
    }
    const next = await putIn(pick.hash, pick.text, name);
    if (!next) return;
    setStore(next);
    begin(next);
  };

  const onStoreText = (text: string) => {
    const r = ownStore(saved, text);
    setStoreError(r.ok ? null : r.error);
    if (!r.ok) return false;
    clear();
    setSaved(r.saved);
    return true;
  };

  /** Rules a person ticked after the AI read a policy. They make a store of their own, and it is robbed at once. */
  const onUsePolicy = (text: string, promises?: Intent['promises']): string | null => {
    const r = ownStore(saved, text);
    if (!r.ok) return r.error.message;
    const wants: Intent = promises ? { words: '', promises } : r.saved.intents[OWN]!;
    setSaved({ ...r.saved, intents: { ...r.saved.intents, [OWN]: wants } });
    begin(r.saved.stores[OWN]!, wants);
    return null;
  };
  const readPolicy = async (policy: string, on: string): Promise<PolicyReading> => {
    const res = await fetch('/api/policy', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ policy, store: on }) });
    if (!res.ok) throw new Error(await problemIn(res));
    return await res.json() as PolicyReading;
  };

  const onReadWords = useCallback(async (words: string) => {
    setReading({ busy: true, error: null });
    try {
      const res = await fetch('/api/words', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ words, store: formatStore(store) }) });
      if (!res.ok) throw new Error(await problemIn(res));
      const read = await res.json() as Intent;
      setSaved((s) => ({ ...s, intents: { ...s.intents, [s.current]: read } }));
      setReading({ busy: false, error: null });
    } catch (e) {
      setReading({ busy: false, error: `${e instanceof Error ? e.message : 'That failed.'} Use the switches below.` });
    }
  }, [store]);

  const long = report?.heist?.before;
  const proven = report?.guarantee;
  const file = report && proven ? proofFile(report.storeAfter, report.intent, proven) : null;

  const model: ModelStatus = modelName === null ? { kind: 'none' }
    : !useModel ? { kind: 'off' }
    : run.problem ? { kind: 'problem', text: run.problem }
    : { kind: 'ready', name: modelName };

  return (
    <Screen
      stores={[...samples.map((s) => ({ id: s.store.id, name: s.title })), ...(saved.stores[OWN] ? [{ id: OWN, name: saved.stores[OWN].name }] : [])]}
      store={store} intent={intent} events={run.events} runKey={String(run.key)} model={model}
      loadError={modelName === null ? run.problem : null}
      memory={saved.memory.filter((m) => m.storeId === store.id)} replayResult={replayResult}
      approved={ending.approved} declined={ending.declined} stale={ending.stale} approvedText={ending.approved ? report?.patch?.text : undefined}
      textError={textError} readingWords={reading.busy} readError={reading.error}
      onRetryLoad={clear}
      onPickStore={(id) => { clear(); setSaved((s) => ({ ...s, current: id })); }}
      onAddRule={(r) => readRules(formatRule({ ...r, name: r.name.replace(/"/g, '').slice(0, 60) || 'New sale' }, store))}
      onRuleText={readRules}
      onRemoveRule={(id) => { clear(); setStore(withoutRule(store, id)); }}
      onIntent={(i) => { clear(); setSaved((s) => ({ ...s, intents: { ...s.intents, [s.current]: i } })); }}
      onReadWords={onReadWords}
      onRun={() => begin(store)}
      onStop={() => { stop.current(); runs.current++; setRun((r) => ({ ...r, events: stopped(r.events, store, intent) })); }}
      onApprove={onApprove}
      onDecline={async (name = '') => {
        if (report?.patch) await sign('turned down', name, { rules: report.patch.text, change: report.patch.hash });
        setEnding((e) => ({ ...e, declined: true }));
      }}
      onUndo={async (name = '') => {
        const { before } = ending;
        if (before && report?.patch) await sign('undone', name, { rules: report.patch.text, change: report.patch.hash });
        if (before) setSaved((s) => ({ ...s, ...before }));
        clear();
      }}
      wall={wall?.source} heist={report?.heist} network={hasLongGame(store)} proof={report?.proof} log={report?.log}
      inside={report && long ? () => openInside(report.storeBefore, report.intent, long) : undefined}
      guarantee={report && proven ? {
        result: proven,
        open: () => openProof(report.storeBefore, report.storeAfter, report.intent, file ? checkProof(file) : undefined),
        ...(file && CAN_DOWNLOAD ? { onDownload: () => download('ferret-proof.json', file) } : {}),
      } : undefined}
      tools={AGENT_TOOLS} onAskGate={(agent, tool) => ({ allowed: new Toolbelt(issue(agent), store, intent, () => {}).may(tool) })}
      approvals={saved.record} signer={saved.name} onCheckApprovals={check} onDownloadApprovals={CAN_DOWNLOAD ? () => download('ferret-approvals.json', saved.record) : undefined}
      onReplayMemory={() => { const r = replay(saved.memory, store, intent); setReplayResult({ total: r.length, stillWork: r.filter((x) => x.loses > 0).length }); }}
      onUseModel={setUseModel}
      guardText={store.guards.map((g) => formatGuard(g, store))}
      storeText={formatStore(store)} storeError={storeError} onStoreText={onStoreText}
      canReset={changed(saved)} onReset={() => { clear(); setSaved(startOver); }}
      onChoose={onChoose}
      real={real}
      policy={{ onUse: onUsePolicy, ...(saved.stores[OWN] ? { replaces: saved.stores[OWN].name } : {}), ...(modelName !== null && useModel ? { read: readPolicy, model: modelName } : {}) }}
    />
  );
}
