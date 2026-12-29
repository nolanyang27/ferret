import { useState } from 'react';
import type { Intent, MemoryEntry, Rule, RunEvent, Store } from './core-types';
import { Approvals, SignDialog, type Answer } from './Approvals';
import { Hall } from './Hall';
import { slipOfLeak } from './hall/slip';
import { Setup } from './Setup';
import { biggest, nextRed, useSlip } from './useSlip';
import type { InsideSource } from './inside-types';
import { Guarantee } from './Guarantee';
import type { Guarantee as Proven, GuaranteeSource } from './guarantee-types';
import { Heist } from './Heist';
import { Dialog, IntentDialog, RuleDialog, StoreDialog } from './Dialogs';
import { Memory } from './Memory';
import { Nose } from './Nose';
import { OrdersWall } from './OrdersWall';
import { Panel } from './Panel';
import { PolicyRoom } from './PolicyRoom';
import type { PolicySource } from './policy-types';
import { Proof } from './Proof';
import { RealStore } from './RealStore';
import type { RealRun } from './real-types';
import { Relay } from './Relay';
import { Score } from './Score';
import { usePlayback } from './usePlayback';
import { useWall } from './useWall';
import { ordersOf, replayOf, tidy } from './view';
import type { ApprovalRecord, AskGate, CheckRecords, Heist as Game, LogLine, Proof as Smallest, Tools } from './trust-types';
import { useOrders, WallStage } from './WallStage';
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
  const trouble = p.model.kind === 'problem' ? p.model.text : view.problems.at(-1);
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
  // While the store is running nobody edits the rules under it.
  const running = view.phase !== 'idle' && view.phase !== 'done';
  const listing = view.phase === 'done' && tab === 'orders' && canShowOrders;

  // What hangs in the room, and the one receipt that hangs in front of it.
  const name = p.store?.name ?? 'the store';
  const orders = useOrders({ source: p.wall, wall, view, events: p.events, offered: p.declined ? [] : report?.patch?.guards });
  const scene = view.phase === 'idle' ? 'idle' : view.phase === 'done' ? `done-${orders.look ?? ''}-${p.approved}-${p.declined}` : view.phase;
  const asked = useSlip(p.wall, wall, name, orders.guards, view.phase === 'idle', scene);
  const proof = view.phase === 'proving' ? view.proofs.at(-1) : undefined;
  const broke = proof && !proof.ok ? biggest(proof.leaks) : (view.phase === 'fixing' || view.phase === 'rejected') && view.job?.foundBy === 'proof' ? view.job : undefined;
  const slip = view.phase === 'theft' && leak ? slipOfLeak(leak, name, play.step)
    : proof && broke ? slipOfLeak(broke, name, 99, 'The order Ferret’s first search missed')
    : asked.slip ?? (after && closed && (tab === 'shop' || (p.approved && tab === 'wall')) ? slipOfLeak(after, name, 99, 'The same trick, tried again', report?.replay?.refused) : null);
  // Each rule is a tape across the room. Of a long set, the last two hang by name.
  const texts = view.phase === 'idle' || p.declined ? live : p.approved ? p.approvedText ?? [] : view.phase === 'done' && !orders.look && report?.patch ? report.patch.text : null;
  const move = orders.moves.find((m) => m.id === orders.current);
  const few = (t: string[]) => (t.length > 3 ? [`${t.length - 2} more rules`, ...t.slice(-2).map(tidy)] : t.map(tidy));
  const tapes = texts ? few([...new Set(texts)]).map((text) => ({ text, state: 'up' as const }))
    : [...few([...new Set(orders.moves.filter((m) => m.state === 'passed' && m !== move).flatMap((m) => m.text))]).map((text) => ({ text, state: 'up' as const })), ...few(move?.text ?? []).map((text) => ({ text, state: move?.state === 'rejected' && view.phase !== 'done' ? 'down' as const : 'up' as const }))];
  const canPick = Boolean(wall) && !play.stopped && !listing && view.phase !== 'hunting' && view.phase !== 'theft' && view.phase !== 'proving';
  const reds = (x: number) => x.toLocaleString('en-US');

  const setup = p.store && (
    <Setup store={p.store} intent={p.intent} approved={live.map(tidy)} onShowApproved={() => setDialog('approved')} onAdd={() => setDialog('rule')} onRemove={p.onRemoveRule} onEditIntent={() => setDialog('intent')}
      onEditStore={p.onStoreText && p.storeText !== undefined ? () => setDialog('store') : undefined} onReset={p.canReset && p.onReset ? () => setDialog('reset') : undefined}
      workers={p.model.kind === 'ready' ? 'Four AI agents. They use a language model along with Ferret’s own search and proof.' : p.network && hasLongGame(p.store) ? 'Four agents. They use Ferret’s own trained network, search and proof.' : 'Four agents. They use Ferret’s own search and proof.'}
      model={p.model.kind === 'none' ? <p className="small">No language model connected.</p>
        : <label className="model"><input type="checkbox" role="switch" checked={p.model.kind !== 'off'} onChange={(e) => p.onUseModel(e.target.checked)} /> <span>Language model{p.model.kind === 'ready' && `: ${p.model.name}`}</span></label>} />
  );

  return (
    <>
      <a className="skip" href="#main">Skip to the store</a>
      <header className={`top ${dark ? 'is-night' : ''}`}>
        <a className="brand" href="./">Ferret</a>
        <label className="store-pick"><span>Store</span>
          <select value={p.store?.id ?? ''} onChange={(e) => p.onPickStore(e.target.value)} disabled={!p.store || running}>
            {!p.store && <option value="">Opening the store</option>}
            {p.stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        {p.sourceLabel && <span className="source">{p.sourceLabel}</span>}
      </header>

      <main id="main">
        <div className={`bench at-${view.phase} ${dark ? 'is-night' : ''} ${listing ? 'is-listing' : ''} ${slip ? 'has-slip' : ''} ${view.phase === 'idle' ? 'is-front' : view.phase === 'hunting' || view.phase === 'theft' ? 'is-full' : 'is-work'}`}>
          <Hall showing={{
            wall: wall ?? null, lost: wall ? orders.lost : null, tried: orders.tried, night: dark, slip, tapes, stray: broke?.amount ?? 0, proven: view.proofs.filter((x) => x.ok).length,
            shot: view.phase === 'idle' ? 'front' : view.phase === 'hunting' ? 'hunt' : view.phase === 'theft' ? 'read' : view.phase === 'done' ? 'done' : 'work',
          }} label={wall ? `${reds(orders.tried)} test orders hang as paper strips. ${reds(orders.red)} of them have a red end, which is money the store lost.` : 'The room where every order will hang.'} onPick={canPick ? asked.show : undefined} />
          {p.loadError ? (
            <section className="panel" role="alert">
              <h1>The store didn’t open.</h1>
              <div className="panel-body"><p className="lede">{p.loadError}</p></div>
              <div className="actions"><button type="button" className="press" onClick={p.onRetryLoad}>Try again</button></div>
            </section>
          ) : (
            <Panel besideWall={onWall} aside={trouble && (/[.!?]\s/.test(trouble) ? trouble : `${trouble} Ferret carries on without it.`)} view={view} products={p.store?.products ?? []} busy={!p.store}
              caption={<p className="caption">{wall ? <>Each paper strip is one of {reds(wall.lost.length)} test orders. {orders.red ? <>Red is money the store lost: it happened on {reds(orders.red)} of them.</> : 'None of them costs the store money.'}{asked.at !== null && orders.red > 1 && <> <button type="button" className="link" onClick={() => { const i = nextRed(wall.lost, asked.at ?? -1); if (i !== undefined) void asked.show(i); }}>Show another receipt</button></>}</> : 'Trying this store’s test orders.'}</p>}
              theftOver={play.theftOver} waiting={play.waiting} thinking={play.behind && Boolean(view.model)} paused={play.paused} approved={p.approved} declined={p.declined} stale={p.stale}
              onRun={() => { setTab('wall'); toTop(); p.onRun(); }} stopped={play.stopped} onStop={() => { play.stop(); p.onStop(); }} onFix={() => { toTop(); play.openGate(); }} onReplayTheft={play.replayTheft} onSkipTheft={play.skipTheft} onSkipToEnd={play.skipToEnd}
              onPause={play.setPaused} onApprove={(hash) => answer('approved', report?.patch?.text ?? [], (name) => p.onApprove(hash, name))}
              onDecline={() => answer('turned down', report?.patch?.text ?? [], (name) => p.onDecline(name))} onUndo={() => answer('undone', p.approvedText ?? report?.patch?.text ?? [], (name) => p.onUndo(name))}
              onEditIntent={() => setDialog('intent')} onAddRule={() => setDialog('rule')} onPolicy={p.policy && (() => setPolicy(true))} live={live.length} onChoose={p.onChoose && ((i) => { const o = report?.choice?.options[i]; const go = (name?: string) => { toTop(); p.onChoose?.(i, name); }; if (o?.pick?.kind === 'guards') answer('approved', [o.text], go); else go(); })} />
          )}

          <div className="stage">
            {((finished && report?.replay) || (wall && choosing && canShowOrders)) && (
              <div className="tabs" role="group" aria-label="What to look at">
                {wall && <button type="button" aria-pressed={tab === 'wall'} onClick={() => setTab('wall')}>All test orders</button>}
                <button type="button" aria-pressed={tab === 'orders'} onClick={() => { asked.clear(); setTab('orders'); }}>Normal orders</button>
                {finished && <button type="button" aria-pressed={tab === 'shop'} onClick={() => { asked.clear(); setTab('shop'); }}>Same trick, tried again</button>}
              </div>
            )}
            {listing ? <OrdersWall orders={ordersOf(normalCheck, report)} total={(normal ?? normalCheck?.counts)?.orders ?? 0} title={(nothingOffered ? 'With the last rule tried, ' : '') + firstSentence(tidy(normalCheck?.detail ?? ''))} />
              : onWall && wall && p.wall && view.phase !== 'hunting' ? <WallStage key={p.runKey} {...orders} source={p.wall} wall={wall} view={view} events={p.events} night={dark} products={p.store?.products ?? []} pastLimit={normal?.overLimit ?? 0} onHow={onHow} /> : null}
            {asked.slip && view.phase !== 'idle' && <button type="button" className="quiet put-back" onClick={asked.clear}>Put this receipt back</button>}
          </div>
        </div>
        {view.phase !== 'idle' && <Score worst={worst} normal={normal} proposed={(closed && !p.approved) || (inFix && view.worstLeft !== undefined)} soFar={inFix} trying={inFix || (choosing && !p.approved)} noChange={nothingOffered || (view.phase === 'done' && report?.status === 'no_leak')} />}
        {view.phase === 'idle' && setup}
        {p.guarantee && view.phase === 'done' && report && report.status !== 'stopped' && !p.declined && <Guarantee key={`proof-${p.runKey}`} {...p.guarantee} products={report.storeAfter.products} changed={Boolean(report.patch)} rules={report.patch?.text.map(tidy)} limited={report.intent.promises.some((x) => x.type === 'max_off')} caught={report.caught} />}
        {view.phase === 'done' && report && report.status !== 'stopped' && wall && p.wall && <YourTurn key={p.runKey} store={name} source={p.wall} wall={wall} ferret={report.patch?.guards ?? []} />}
        {p.heist && view.phase === 'done' && report && report.status !== 'stopped' && <Heist key={`heist-${p.runKey}`} products={p.store?.products ?? []} before={p.heist.before} after={p.heist.after} onHow={onHow} />}
        {p.proof && report?.patch && finished && <Proof rules={report.patch.text} proof={p.proof} />}
        {p.real && view.phase === 'done' && report && report.status !== 'stopped' && <RealStore run={p.real} />}
        {view.phase === 'done' && setup}
        <Relay tools={p.tools} ask={p.onAskGate} log={p.log} events={play.visible} waitingForPerson={finished && !p.approved && !p.declined} approved={p.approved} />
        {Boolean(p.approvals?.length) && p.approvals && p.onCheckApprovals && <Approvals records={p.approvals} check={p.onCheckApprovals} onDownload={p.onDownloadApprovals} />}
        {p.memory.length > 0 && <Memory entries={p.memory} replaying={p.replaying} result={p.replayResult} onReplay={p.onReplayMemory} />}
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

export function NotFound() {
  return (
    <main className="lost">
      <div><h1>Nothing hangs here.</h1><p className="lede">This page doesn’t exist.</p><a className="press" href="./">Go to the store</a></div>
    </main>
  );
}
