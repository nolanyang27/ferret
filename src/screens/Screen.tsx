import { useState } from 'react';
import type { Intent, MemoryEntry, Rule, RunEvent, Store } from './core-types';
import { Approvals, SignDialog, type Answer } from './Approvals';
import { Mark } from './art';
import type { InsideSource } from './inside-types';
import { Guarantee } from './Guarantee';
import type { Guarantee as Proven, GuaranteeSource } from './guarantee-types';
import { Heist } from './Heist';
import { Dialog, IntentDialog, RuleDialog, StoreDialog } from './Dialogs';
import { Memory } from './Memory';
import { Nose } from './Nose';
import { OrdersWall } from './OrdersWall';
import { Notice, Panel } from './Panel';
import { PolicyRoom } from './PolicyRoom';
import type { PolicySource } from './policy-types';
import { Proof } from './Proof';
import { RealStore } from './RealStore';
import type { RealRun } from './real-types';
import { Relay } from './Relay';
import { Score } from './Score';
import { PlayedStage, ShopStage } from './ShopStage';
import { RuleRail } from './Tickets';
import { usePlayback } from './usePlayback';
import { useWall } from './useWall';
import { ordersOf, replayOf, tidy } from './view';
import type { ApprovalRecord, AskGate, CheckRecords, Heist as Game, LogLine, Proof as Smallest, Tools } from './trust-types';
import { WallStage } from './WallStage';
import type { WallSource } from './wall-types';
import { YourTurn } from './YourTurn';

export type ModelStatus =
  | { kind: 'ready'; name: string } | { kind: 'none' } | { kind: 'off' }
  | { kind: 'problem'; text: string };

export interface ScreenProps {
  /** Shown beside the store's name whenever the run isn't live, for example "Recorded run". */
  sourceLabel?: string;
  /** Set only when the engine really runs Ferret's trained network. The first panel names it only then. */
  network?: boolean;
  stores: { id: string; name: string }[];
  /** Absent while it loads. */
  store?: Store;
  loadError?: string | null;
  intent: Intent;
  events: RunEvent[];
  /** Changes with every new run. */
  runKey: string;
  model: ModelStatus;
  memory: MemoryEntry[];
  replaying?: boolean;
  replayResult?: { total: number; stillWork: number };
  approved: boolean;
  declined: boolean;
  /** The approval was refused because the store changed. */
  stale?: boolean;
  approvedText?: string[];
  textError?: { line: number; message: string } | null;
  readingWords?: boolean;
  readError?: string | null;
  /** Every safeguard the store has now, in the rule language, including ones approved on an earlier visit. */
  guardText?: string[];
  /** The whole store as text, for the "Use your own store" dialog. */
  storeText?: string;
  storeError?: { line: number; message: string } | null;
  /** Return false to keep the dialog open. */
  onStoreText?: (text: string) => boolean;
  /** This store, its limits or its memory differ from the start. */
  canReset?: boolean;
  onReset?: () => void;
  /** Pick one of the options on "This one is your call", by its place in the list. */
  onChoose?: (index: number, name?: string) => void;
  /** The orders behind this run. Make a new one for each run. Without it the store stays lit and the wall is not shown. */
  wall?: WallSource;
  /** Signed answers so far. With this, every approval asks for a name first and passes it on. */
  approvals?: ApprovalRecord[];
  onCheckApprovals?: CheckRecords;
  onDownloadApprovals?: () => void;
  /** The name used last time. */
  signer?: string;
  /** Which agent may use which tool, and a way to send one real request through that gate. */
  tools?: Tools;
  onAskGate?: AskGate;
  /** The calls the agents made in this run. */
  log?: LogLine[];
  /** Why no smaller set of rules would do. */
  proof?: Smallest;
  /** The most one shopper could take, before the fix and after it. */
  heist?: { before: Game; after?: Game | null };
  /** Plays the long game again, one step at a time. Called when someone opens that room. */
  inside?: () => InsideSource;
  /** What the prover found, and a way to ask it for more. */
  guarantee?: { result: Proven; open: () => GuaranteeSource; onDownload?: () => void };
  /** Reads a policy written for people and turns it into rules a person can switch on. */
  policy?: PolicySource;
  /** The saved run on a real shop server. Shown once a run is over. */
  real?: RealRun;
  onRetryLoad: () => void;
  onPickStore: (id: string) => void;
  /** Return false to keep the dialog open, for example when the text can't be read. */
  onAddRule: (r: Rule) => void;
  onRuleText: (t: string) => boolean;
  onRemoveRule: (id: string) => void;
  onIntent: (i: Intent) => void;
  onReadWords: (t: string) => void;
  onRun: () => void;
  onStop: () => void;
  onApprove: (hash: string, name?: string) => void;
  onDecline: (name?: string) => void;
  onUndo: (name?: string) => void;
  onReplayMemory: () => void;
  onUseModel: (on: boolean) => void;
}

/** The rest of the Cashier's sentence (orders already past the limit) is in the strip right below the wall. */
const firstSentence = (text: string) => text.split(/(?<=\.)\s+(?=\d|[A-Z])/)[0] ?? text;

/** Points, rewards, invitations and gift cards are what a theft over several orders feeds on. */
const hasLongGame = (s?: Store) => Boolean(s && (s.points || s.reward || s.referral || s.products.some((x) => x.giftCard)));

export function Screen(p: ScreenProps) {
  const wall = useWall(p.wall);
  // The hunt waits a moment for its orders, so the wall never has to catch up.
  const play = usePlayback(p.events, p.runKey, { hold: wall === undefined, longHunt: Boolean(wall) });
  const { view } = play;
  const [dialog, setDialog] = useState<'rule' | 'intent' | 'store' | 'approved' | 'reset' | null>(null);
  const [tab, setTab] = useState<'wall' | 'orders' | 'shop'>('wall');

  // With a record to keep, every answer waits for a name.
  const [signing, setSigning] = useState<{ did: Answer; rules: string[]; send: (name?: string) => void } | null>(null);
  const answer = (did: Answer, rules: string[], send: (name?: string) => void) => {
    if (p.approvals === undefined) send();
    else setSigning({ did, rules: rules.map(tidy), send });
  };

  // Two doors, one room: the search behind the longest theft.
  const [policy, setPolicy] = useState(false);
  const [search, setSearch] = useState<InsideSource | null>(null);
  const onHow = p.inside && p.heist?.before.loss ? () => setSearch(p.inside!()) : undefined;

  const report = view.report;
  const leak = view.leaks[0];
  const fix = view.fixes.at(-1);
  const inFix = view.phase === 'fixing' || view.phase === 'rejected' || view.phase === 'passed' || view.phase === 'proving' || view.phase === 'auditing';
  const working = inFix ? view.job ?? leak : leak;
  const finished = view.phase === 'done' && report?.status === 'fixed';
  const choosing = view.phase === 'done' && report?.status === 'needs_choice';
  // Once the run is over, the orders shown belong to the rules on offer, not to a later try that was turned down.
  const offered = view.phase === 'done' && report?.patch ? view.fixes.filter((f) => f.state === 'passed').at(-1) : undefined;
  const normalCheck = (offered ?? fix)?.checks.find((c) => c.check === 'normal_same');
  // Nothing to offer: the store is unchanged. The wall is only worth showing if it shows why a try was turned down.
  const nothingOffered = choosing && !report?.patch;
  const canShowOrders = (inFix || finished || (choosing && (!nothingOffered || normalCheck?.pass === false))) && Boolean(normalCheck || report?.normal.orders);
  const after = leak && replayOf(leak, report);

  const normal = nothingOffered ? undefined
    : (finished || offered) && report ? report.normal
    : normalCheck ? normalCheck.counts : undefined;
  const closed = finished && !p.declined;
  const worst = view.phase === 'idle' ? undefined
    : closed ? report?.worstAfter
    : view.phase === 'done' && report?.status === 'stopped' ? view.leaks[0]?.amount || view.worst || undefined
    : view.phase === 'done' && report ? report.worstBefore
    : view.phase === 'theft' && !play.theftOver ? undefined
    : leak ? view.worstLeft ?? view.worst : undefined;
  const live = p.guardText ?? (p.approved ? p.approvedText ?? [] : []);
  // The lights go out while someone is robbing the store, and come back on when nothing gets out.
  const dark = Boolean(p.wall) && wall !== null && !play.stopped && report?.status !== 'stopped' && (view.phase !== 'idle' && !(view.phase === 'done' && (closed || report?.status === 'no_leak')));
  const onWall = Boolean(wall) && !play.stopped && view.phase !== 'idle' && view.phase !== 'theft' && report?.status !== 'stopped' && !(view.phase === 'done' && tab !== 'wall');
  const showOrders = !onWall && canShowOrders && !(finished && tab === 'shop');
  // While the store is running nobody edits the rules under it.
  const running = view.phase !== 'idle' && view.phase !== 'done';

  return (
    <>
      <a className="skip" href="#main">Skip to the store</a>
      <header className="top">
        <a className="brand" href="./"><Mark /><b>Ferret</b></a>
        <label className="store-pick"><span className="sr">Store</span>
          <select value={p.store?.id ?? ''} onChange={(e) => p.onPickStore(e.target.value)} disabled={!p.store || running}>
            {!p.store && <option value="">Opening the store</option>}
            {p.stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        {p.sourceLabel && <span className="source">{p.sourceLabel}</span>}
        <span className="model">
          {p.model.kind === 'none' ? 'No language model connected'
            : <label><input type="checkbox" role="switch" checked={p.model.kind !== 'off'} disabled={running} onChange={(e) => p.onUseModel(e.target.checked)} /> <span>Language model{p.model.kind === 'ready' && <span className="model-name">: {p.model.name}</span>}</span></label>}
        </span>
      </header>

      <main id="main">
        <div className={`bench ${dark ? 'is-night' : ''} ${onWall ? 'is-wall' : ''} ${wall && view.phase === 'done' ? 'is-done' : ''}`}>
          {p.loadError ? (
            <section className="panel" role="alert">
              <h1>The store didn’t open.</h1>
              <div className="panel-body"><p className="lede">{p.loadError}</p></div>
              <div className="actions"><button type="button" className="press" onClick={p.onRetryLoad}>Try again</button></div>
            </section>
          ) : (
            <Panel besideWall={onWall} withModel={p.model.kind === 'ready'} withNetwork={p.network && hasLongGame(p.store)} view={view} storeName={p.store?.name ?? 'the store'} products={p.store?.products ?? []} intent={p.intent} step={play.step} busy={!p.store}
              theftOver={play.theftOver} waiting={play.waiting} paused={play.paused} approved={p.approved} declined={p.declined} stale={p.stale}
              onRun={() => { setTab('wall'); toTop(); p.onRun(); }} stopped={play.stopped} onStop={() => { play.stop(); p.onStop(); }} onFix={() => { toTop(); play.openGate(); }} onReplayTheft={play.replayTheft} onSkipTheft={play.skipTheft} onSkipToEnd={play.skipToEnd}
              onPause={play.setPaused} onApprove={(hash) => answer('approved', report?.patch?.text ?? [], (name) => p.onApprove(hash, name))}
              onDecline={() => answer('turned down', report?.patch?.text ?? [], (name) => p.onDecline(name))} onUndo={() => answer('undone', p.approvedText ?? report?.patch?.text ?? [], (name) => p.onUndo(name))}
              onEditIntent={() => setDialog('intent')} onAddRule={() => setDialog('rule')} onPolicy={p.policy && (() => setPolicy(true))} live={live.length} onChoose={p.onChoose && ((i) => { const o = report?.choice?.options[i]; const go = (name?: string) => { toTop(); p.onChoose?.(i, name); }; if (o?.pick?.kind === 'guards') answer('approved', [o.text], go); else go(); })}
              onEditStore={p.onStoreText && p.storeText !== undefined ? () => setDialog('store') : undefined} onReset={p.canReset && p.onReset ? () => setDialog('reset') : undefined} />
          )}

          <div className="stage">
            {p.model.kind === 'problem' && <Notice title={p.model.text}>The run carries on without it.</Notice>}
            {p.model.kind !== 'problem' && view.problems.length > 0 && <Notice title={view.problems.at(-1) ?? ''}>The run carries on without it.</Notice>}
            {((finished && report?.replay) || (wall && choosing)) && (
              <div className="tabs" role="group" aria-label="What to look at">
                {wall && <button type="button" aria-pressed={tab === 'wall'} onClick={() => setTab('wall')}>Every order</button>}
                <button type="button" aria-pressed={tab === 'orders' || (tab === 'wall' && !wall)} onClick={() => setTab('orders')}>{choosing && !canShowOrders ? 'The store' : 'Normal orders'}</button>
                {finished && <button type="button" aria-pressed={tab === 'shop'} onClick={() => setTab('shop')}>Same trick, new rule</button>}
              </div>
            )}
            {after && closed && !showOrders && !onWall && report?.replay?.refused && <Notice title="The store refuses the return.">{tidy(report.replay.refused)}</Notice>}
            {onWall && wall && p.wall ? <WallStage key={p.runKey} source={p.wall} wall={wall} view={view} events={p.events} night={dark} offered={p.declined ? [] : report?.patch?.guards} products={p.store?.products ?? []} onHow={onHow} />
              : showOrders
              ? <OrdersWall orders={ordersOf(normalCheck, report)} total={(normal ?? normalCheck?.counts)?.orders ?? 0} title={(nothingOffered ? 'With the last rule tried, ' : '') + firstSentence(tidy(normalCheck?.detail ?? ''))} />
              : after && closed ? <PlayedStage products={p.store?.products ?? []} leak={after} />
              : <ShopStage products={p.store?.products ?? PLACEHOLDER} loading={!p.store} hunting={view.phase === 'hunting' && !play.paused}
                  leak={view.phase === 'theft' || (inFix && !normalCheck) || nothingOffered ? working : undefined} step={view.phase === 'theft' ? play.step : 99} />}
            {p.store && !onWall && <RuleRail store={p.store} used={play.theftOver && working && !closed && view.phase !== 'auditing' ? working.rules : []} approved={live.map(tidy)} onShowApproved={() => setDialog('approved')}
              onAdd={running ? undefined : () => setDialog('rule')} onRemove={running ? undefined : p.onRemoveRule} />}
          </div>
        </div>
        <Score worst={worst} normal={normal} proposed={(closed && !p.approved) || (inFix && view.worstLeft !== undefined)} soFar={inFix} trying={inFix || (choosing && !p.approved)} noChange={nothingOffered || (view.phase === 'done' && report?.status === 'no_leak')} />
        {p.guarantee && view.phase === 'done' && report && report.status !== 'stopped' && !p.declined && <Guarantee key={`proof-${p.runKey}`} {...p.guarantee} products={report.storeAfter.products} changed={Boolean(report.patch)} limited={report.intent.promises.some((x) => x.type === 'max_off')} caught={report.caught} />}
        {view.phase === 'done' && report && report.status !== 'stopped' && wall && p.wall && <YourTurn key={p.runKey} source={p.wall} wall={wall} ferret={report.patch?.guards ?? []} />}
        {p.heist && view.phase === 'done' && report && report.status !== 'stopped' && <Heist key={`heist-${p.runKey}`} products={p.store?.products ?? []} before={p.heist.before} after={p.heist.after} onHow={onHow} />}
        {p.proof && report?.patch && finished && <Proof rules={report.patch.text} proof={p.proof} />}
        {p.real && view.phase === 'done' && report && report.status !== 'stopped' && <RealStore run={p.real} />}
        <Relay tools={p.tools} ask={p.onAskGate} log={p.log} events={play.visible} waitingForPerson={finished && !p.approved && !p.declined} approved={p.approved} />
        {p.approvals && p.onCheckApprovals && <Approvals records={p.approvals} check={p.onCheckApprovals} onDownload={p.onDownloadApprovals} />}
        <Memory entries={p.memory} replaying={p.replaying} result={p.replayResult} onReplay={p.onReplayMemory} />
      </main>

      {search && p.heist && <Nose source={search} steps={p.heist.before.steps} loss={p.heist.before.loss} onClose={() => { search.close(); setSearch(null); }} />}
      {policy && p.policy && <PolicyRoom {...p.policy} storeText={p.storeText} onEditStore={p.onStoreText ? () => { setPolicy(false); setDialog('store'); } : undefined} onClose={() => setPolicy(false)}
        onUse={(text, promises) => { const wrong = p.policy!.onUse(text, promises); if (!wrong) { setPolicy(false); setTab('wall'); toTop(); } return wrong; }} />}
      <SignDialog answer={signing?.did ?? null} rules={signing?.rules ?? []} name={p.signer ?? ''} onClose={() => setSigning(null)} onSign={(name) => { signing?.send(name); setSigning(null); }} />
      {p.store && <RuleDialog open={dialog === 'rule'} store={p.store} textError={p.textError} onClose={() => setDialog(null)}
        onAddRule={(r) => { p.onAddRule(r); setDialog(null); toTop(); }}
        onRuleText={(t) => { if (p.onRuleText(t)) { setDialog(null); toTop(); } }} />}
      {p.store && <IntentDialog open={dialog === 'intent'} intent={p.intent} store={p.store} canRead={p.model.kind === 'ready'} reading={p.readingWords} readError={p.readError}
        onClose={() => setDialog(null)} onIntent={p.onIntent} onReadWords={p.onReadWords} />}
      {p.store && p.storeText !== undefined && p.onStoreText && <StoreDialog open={dialog === 'store'} store={p.store} storeText={p.storeText} error={p.storeError} onClose={() => setDialog(null)}
        onStoreText={(t) => { if (p.onStoreText?.(t)) { setDialog(null); toTop(); } }} />}
      <Dialog open={dialog === 'approved'} title={live.length === 1 ? 'One rule protects this store' : `${live.length} rules protect this store`} onClose={() => setDialog(null)}>
        <ul className="plain">{live.map((t) => <li key={t}>{tidy(t)}</li>)}</ul>
      </Dialog>
      <Dialog open={dialog === 'reset'} title="Start this store over?" onClose={() => setDialog(null)}>
        <p>A sample store goes back to how it began, and your own store is removed. The rules you approved here and the tricks it remembers are cleared.</p>
        <div className="actions"><button type="button" className="press" onClick={() => { p.onReset?.(); setDialog(null); toTop(); }}>Start over</button><button type="button" className="quiet" onClick={() => setDialog(null)}>Keep it</button></div>
      </Dialog>
    </>
  );
}

/** On a phone the store sits above the button, so bring it back into view. */
const toTop = () => scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });

const PLACEHOLDER: Store['products'] = ['Boots', 'Socks', 'Shirt', 'Mug'].map((name) => ({ id: name, name, price: 0, category: '' }));

export function NotFound() {
  return (
    <main className="lost">
      <div><h1>Nothing hangs here.</h1><p className="lede">This page doesn’t exist.</p><a className="press" href="./">Go to the store</a></div>
    </main>
  );
}
