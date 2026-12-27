import { useState } from 'react';
import type { Intent, MemoryEntry, Rule, RunEvent, Store } from './core-types';
import { Mark } from './art';
import { Dialog, IntentDialog, RuleDialog, StoreDialog } from './Dialogs';
import { Memory } from './Memory';
import { OrdersWall } from './OrdersWall';
import { Notice, Panel } from './Panel';
import { Relay } from './Relay';
import { Score } from './Score';
import { PlayedStage, ShopStage } from './ShopStage';
import { RuleRail } from './Tickets';
import { usePlayback } from './usePlayback';
import { ordersOf, replayOf, tidy } from './view';

export type ModelStatus =
  | { kind: 'ready'; name: string } | { kind: 'none' } | { kind: 'off' }
  | { kind: 'problem'; text: string };

export interface ScreenProps {
  /** Shown beside the store's name whenever the run isn't live, for example "Recorded run". */
  sourceLabel?: string;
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
  onChoose?: (index: number) => void;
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
  onApprove: (hash: string) => void;
  onDecline: () => void;
  onUndo: () => void;
  onReplayMemory: () => void;
  onUseModel: (on: boolean) => void;
}

/** The rest of the Cashier's sentence (orders already past the limit) is in the strip right below the wall. */
const firstSentence = (text: string) => text.split(/(?<=\.)\s+(?=\d|[A-Z])/)[0] ?? text;

export function Screen(p: ScreenProps) {
  const play = usePlayback(p.events, p.runKey);
  const { view } = play;
  const [dialog, setDialog] = useState<'rule' | 'intent' | 'store' | 'approved' | 'reset' | null>(null);
  const [tab, setTab] = useState<'orders' | 'shop'>('orders');

  const report = view.report;
  const leak = view.leaks[0];
  const fix = view.fixes.at(-1);
  const inFix = view.phase === 'fixing' || view.phase === 'rejected' || view.phase === 'passed' || view.phase === 'auditing';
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
  const showOrders = canShowOrders && !(finished && tab === 'shop');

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
          {p.model.kind === 'none' ? 'No AI model connected'
            : <label><input type="checkbox" role="switch" checked={p.model.kind !== 'off'} disabled={running} onChange={(e) => p.onUseModel(e.target.checked)} /> <span>AI model{p.model.kind === 'ready' && <span className="model-name">: {p.model.name}</span>}</span></label>}
        </span>
      </header>

      <main id="main">
        <div className="bench">
          {p.loadError ? (
            <section className="panel" role="alert">
              <h1>The store didn’t open.</h1>
              <div className="panel-body"><p className="lede">{p.loadError}</p></div>
              <div className="actions"><button type="button" className="press" onClick={p.onRetryLoad}>Try again</button></div>
            </section>
          ) : (
            <Panel withModel={p.model.kind === 'ready'} view={view} storeName={p.store?.name ?? 'the store'} products={p.store?.products ?? []} intent={p.intent} step={play.step} busy={!p.store}
              theftOver={play.theftOver} waiting={play.waiting} paused={play.paused} approved={p.approved} declined={p.declined} stale={p.stale}
              onRun={() => { setTab('orders'); toTop(); p.onRun(); }} stopped={play.stopped} onStop={() => { play.stop(); p.onStop(); }} onFix={() => { toTop(); play.openGate(); }} onReplayTheft={play.replayTheft} onSkipTheft={play.skipTheft} onSkipToEnd={play.skipToEnd}
              onPause={play.setPaused} onApprove={p.onApprove} onDecline={p.onDecline} onUndo={p.onUndo}
              onEditIntent={() => setDialog('intent')} onAddRule={() => setDialog('rule')} live={live.length} onChoose={p.onChoose && ((i) => { toTop(); p.onChoose?.(i); })}
              onEditStore={p.onStoreText && p.storeText !== undefined ? () => setDialog('store') : undefined} onReset={p.canReset && p.onReset ? () => setDialog('reset') : undefined} />
          )}

          <div className="stage">
            {p.model.kind === 'problem' && <Notice title={p.model.text}>The run carries on with plain search.</Notice>}
            {p.model.kind !== 'problem' && view.problems.length > 0 && <Notice title={view.problems.at(-1) ?? ''}>The run carries on with plain search.</Notice>}
            {finished && report?.replay && (
              <div className="tabs" role="group" aria-label="What to look at">
                <button type="button" aria-pressed={tab === 'orders'} onClick={() => setTab('orders')}>Normal orders</button>
                <button type="button" aria-pressed={tab === 'shop'} onClick={() => setTab('shop')}>Same trick, new rule</button>
              </div>
            )}
            {after && closed && !showOrders && report?.replay?.refused && <Notice title="The store refuses the return.">{tidy(report.replay.refused)}</Notice>}
            {showOrders
              ? <OrdersWall orders={ordersOf(normalCheck, report)} total={(normal ?? normalCheck?.counts)?.orders ?? 0} title={(nothingOffered ? 'With the last rule tried, ' : '') + firstSentence(tidy(normalCheck?.detail ?? ''))} />
              : after && closed ? <PlayedStage products={p.store?.products ?? []} leak={after} />
              : <ShopStage products={p.store?.products ?? PLACEHOLDER} loading={!p.store} hunting={view.phase === 'hunting' && !play.paused}
                  leak={view.phase === 'theft' || (inFix && !normalCheck) || nothingOffered ? working : undefined} step={view.phase === 'theft' ? play.step : 99} />}
            {p.store && <RuleRail store={p.store} used={play.theftOver && working && !closed && view.phase !== 'auditing' ? working.rules : []} approved={live.map(tidy)} onShowApproved={() => setDialog('approved')}
              onAdd={running ? undefined : () => setDialog('rule')} onRemove={running ? undefined : p.onRemoveRule} />}
          </div>
        </div>
        <Score worst={worst} normal={normal} proposed={(closed && !p.approved) || (inFix && view.worstLeft !== undefined)} soFar={inFix} trying={inFix || (choosing && !p.approved)} noChange={nothingOffered || (view.phase === 'done' && report?.status === 'no_leak')} />
        <Relay events={play.visible} waitingForPerson={finished && !p.approved && !p.declined} approved={p.approved} />
        <Memory entries={p.memory} replaying={p.replaying} result={p.replayResult} onReplay={p.onReplayMemory} />
      </main>

      {p.store && <RuleDialog open={dialog === 'rule'} store={p.store} textError={p.textError} onClose={() => setDialog(null)}
        onAddRule={(r) => { p.onAddRule(r); setDialog(null); toTop(); }}
        onRuleText={(t) => { if (p.onRuleText(t)) { setDialog(null); toTop(); } }} />}
      {p.store && <IntentDialog open={dialog === 'intent'} intent={p.intent} store={p.store} canRead={p.model.kind === 'ready'} reading={p.readingWords} readError={p.readError}
        onClose={() => setDialog(null)} onIntent={p.onIntent} onReadWords={p.onReadWords} />}
      {p.store && p.storeText !== undefined && p.onStoreText && <StoreDialog open={dialog === 'store'} store={p.store} storeText={p.storeText} error={p.storeError} onClose={() => setDialog(null)}
        onStoreText={(t) => { if (p.onStoreText?.(t)) { setDialog(null); toTop(); } }} />}
      <Dialog open={dialog === 'approved'} title={`${live.length} rules you approved`} onClose={() => setDialog(null)}>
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
