import type { ReactNode } from 'react';
import type { CheckName, Intent, Product, Report } from './core-types';
import type { FixView, RunView } from './view';
import { VIA_TEXT, replayOf, theftLine, tidy } from './view';
import { money } from './money';
import { Receipt } from './Receipt';
import { Ticket } from './Tickets';

const CHECKS: { id: CheckName; title: string }[] = [
  { id: 'leak_gone', title: 'The leak is gone' },
  { id: 'normal_same', title: 'Normal customers pay the same' },
  { id: 'no_new_leak', title: 'No new leak opened' },
];

export function CheckList({ fix, brief = false }: { fix: FixView; brief?: boolean | 'failures' }) {
  // Checks run in this order and stop at the first failure.
  const running = fix.state === 'checking' ? CHECKS.find((c) => !fix.checks.some((r) => r.check === c.id))?.id : undefined;
  return (
    <ul className="checks">
      {CHECKS.map((c) => {
        const r = fix.checks.find((x) => x.check === c.id);
        const state = r ? (r.pass ? 'passed' : 'failed') : running === c.id ? 'running' : fix.state === 'rejected' ? 'skipped' : 'waiting';
        const word = { passed: 'Passed', failed: 'Failed', running: 'Checking', waiting: 'Waiting', skipped: 'Not reached' }[state];
        return (
          <li key={c.id} className={`is-${state}`}>
            <span className="check-mark" aria-hidden="true">
              <svg viewBox="0 0 20 20">{state === 'passed' ? <path d="M4 10.5l4 4 8-9" /> : state === 'failed' ? <path d="M5 5l10 10M15 5L5 15" /> : null}</svg>
            </span>
            <strong>{c.title}</strong><i>{word}</i>
            {r && !(brief === true || (brief === 'failures' && r.pass)) && <p>{tidy(r.detail)}</p>}
          </li>
        );
      })}
    </ul>
  );
}

export function intentLines(intent: Intent): string[] {
  return intent.promises.map((p) => p.type === 'earned_after_return' ? 'A discount must still be earned after a return.'
    : p.type === 'one_each' ? 'One person gets each welcome offer once.'
    : p.type === 'no_free_money' ? 'Nobody leaves with more money than they came with.'
    : `Nobody gets more than ${p.percent}% off what they keep.`);
}

export interface PanelProps {
  /** A model is connected and on, so the agents may be called AI agents. */
  withModel?: boolean;
  /** Ferret's own trained network takes part. It only helps in stores where a theft can run over several orders. */
  withNetwork?: boolean;
  view: RunView;
  storeName: string;
  products: Product[];
  intent: Intent;
  step: number;
  theftOver: boolean;
  /** Playback is waiting for "Write a fix". */
  waiting: boolean;
  paused: boolean;
  stopped?: boolean;
  approved: boolean;
  declined: boolean;
  busy?: boolean;
  /** An approval was refused because the store changed. */
  stale?: boolean;
  onRun: () => void;
  onStop: () => void;
  onFix: () => void;
  onReplayTheft: () => void;
  onSkipTheft: () => void;
  onSkipToEnd: () => void;
  onPause: (p: boolean) => void;
  onApprove: (hash: string) => void;
  onDecline: () => void;
  onUndo: () => void;
  onEditIntent: () => void;
  onAddRule: () => void;
  /** Opens the room where the AI reads a written policy. */
  onPolicy?: () => void;
  onEditStore?: () => void;
  /** Set when this store, its limits or its memory differ from the start. */
  onReset?: () => void;
  /** Rules approved on this or an earlier visit that are switched on now. */
  live?: number;
  onChoose?: (index: number) => void;
  /** The wall beside this shows what the checks found, so the ending only has to say that they passed. */
  besideWall?: boolean;
}

/** The left side: what is happening, in one headline, and the one thing to do next. */
export function Panel(p: PanelProps) {
  const { view } = p;
  const leak = view.leaks[0];
  const fix = view.fixes.at(-1);
  const pause = <button type="button" className="quiet" onClick={() => p.onPause(!p.paused)}>{p.paused ? 'Carry on' : 'Pause'}</button>;

  if (p.stopped || view.report?.status === 'stopped') {
    return (
      <Sheet title="You stopped the run." actions={<button type="button" className="press" onClick={p.onRun}>Start again</button>}>
        <p className="lede">{view.tried ? `The Shopper had tried ${view.tried.toLocaleString('en-US')} orders. ` : ''}Nothing in the store has changed.</p>
      </Sheet>
    );
  }

  if (view.phase === 'done' && view.report) return <Ending {...p} report={view.report} />;

  if (view.phase === 'idle') {
    return (
      <Sheet
        title="Find your store’s free money before shoppers do." big
        actions={<><button type="button" className="press" onClick={p.onRun} disabled={p.busy}>{p.busy ? 'Opening the store' : 'Try to rob this store'}</button>
          {p.onPolicy
            ? <button type="button" className="quiet" onClick={p.onPolicy} disabled={p.busy}>Paste a written policy</button>
            : <button type="button" className="quiet" onClick={p.onAddRule} disabled={p.busy}>Add your own rule</button>}</>}
        after={(
        <div className="intent">
          <h2>What this owner wants</h2>
          {p.intent.words && <blockquote>“{p.intent.words}”</blockquote>}
          {!p.intent.words && <ul>{intentLines(p.intent).map((t) => <li key={t}>{t}</li>)}</ul>}
          <button type="button" className="quiet" onClick={p.onEditIntent}>Change this</button>
          {(p.onEditStore || p.onReset) && (
            <p className="store-line">
              {p.onEditStore && <button type="button" className="link" onClick={p.onEditStore}>Use your own store</button>}
              {p.onReset && <button type="button" className="link" onClick={p.onReset}>Start this store over</button>}
            </p>
          )}
        </div>
        )}>
        <p className="lede">{p.withModel ? 'AI agents hunt' : 'Four agents hunt'} for the order that walks out of {p.storeName} with your money, then write the rule that stops it.{p.withModel ? '' : p.withNetwork ? ' They run on Ferret’s own trained network and plain code.' : ' Here they run on plain code.'}</p>
      </Sheet>
    );
  }

  if (view.phase === 'hunting') {
    return (
      <Sheet title="The Shopper is trying every trick." actions={<><button type="button" className="quiet" onClick={p.onStop}>Stop</button>{pause}</>}>
        {view.tried > 0 && <p className="count"><b>{view.tried.toLocaleString('en-US')}</b> orders tried</p>}
        <p className="lede">{view.leaking > 0
          ? <>{view.leaking.toLocaleString('en-US')} of them lose money. The worst so far costs {money(view.worst)}.</>
          : 'It buys, stacks codes, spends points and sends things back.'}</p>
      </Sheet>
    );
  }

  if (view.phase === 'theft' && leak) {
    return (
      <Sheet theft title={p.theftOver ? theftLine(leak, p.products) : 'Watch the bag.'}
        actions={p.waiting
          ? <><button type="button" className="press" onClick={p.onFix}>Write a fix</button><button type="button" className="quiet" onClick={p.onReplayTheft}>Watch it again</button></>
          : <><button type="button" className="quiet" onClick={p.onSkipTheft}>Skip to the end</button>{pause}</>}>
        <Receipt leak={leak} step={p.step} />
      </Sheet>
    );
  }

  const skip = <button type="button" className="quiet" onClick={p.onSkipToEnd}>Skip to the result</button>;

  if (view.phase === 'proving') {
    const proof = view.proofs.at(-1)!;
    const order = [...proof.leaks].sort((a, b) => b.amount - a.amount)[0];
    return proof.ok ? (
      <Sheet title="Proven." actions={<>{skip}{pause}</>}>
        {proof.orders && <p className="count"><b>{proof.orders.toLocaleString('en-US')}</b> ways an order can end</p>}
        <p className="lede">{view.proofs.length > 1 ? 'The prover checked every one again, and this time' : 'The prover checked every one, and'} none of them takes money{/apart from/.test(proof.text) ? ', apart from the limit you still have to settle' : ''}. Now the Auditor attacks anyway.</p>
      </Sheet>
    ) : (
      <Sheet title="Not proven." tone="bad" actions={<>{skip}{pause}</>}>
        <p className="lede">{!order ? `${proof.text.replace(/^Not proven\. /, '')} Until a rule settles that, nobody can say what many orders together might take. So the Auditor goes looking.`
          : order.smallest !== undefined ? 'This order takes less than a dollar, so the hunt let it pass. The prover doesn’t, because nobody has to stop at one. The Fixer has to try again.'
          : 'Ferret’s own hunt missed this order. The prover doesn’t pick and choose: it goes through every order up to a set size. The Fixer has to try again.'}</p>
        {order && <Receipt leak={order} step={99} />}
      </Sheet>
    );
  }

  if (view.phase === 'auditing') {
    return (
      <Sheet title="The Auditor attacks the repaired store." actions={<>{skip}{pause}</>}>
        <p className="count"><b>{view.audit.tried.toLocaleString('en-US')}</b> new attacks</p>
        <p className="lede">{view.audit.leaking ? `${view.audit.leaking.toLocaleString('en-US')} of them lose money.` : 'None of them lose money so far.'} It hasn’t been told why the Fixer thinks the new rules work.</p>
      </Sheet>
    );
  }

  if (fix) {
    const rejected = view.phase === 'rejected';
    const forCustomers = fix.checks.at(-1)?.check === 'normal_same';
    const tries = view.fixes.filter((f) => f.fix.round === fix.fix.round).length;
    const title = rejected ? (forCustomers ? 'Turned down. Honest customers would pay more.' : 'Turned down. The trick still works.')
      : tries > 1 ? 'The Fixer tries another rule.' : fix.fix.round > 1 ? 'The Fixer takes on the next leak.' : 'The Fixer writes a rule.';
    return (
      <Sheet title={title} tone={rejected ? 'bad' : undefined} actions={<>{skip}{pause}</>}>
        {view.job && <p className="job">Leak {fix.fix.round}: {tidy(view.job.headline)}</p>}
        <Ticket lines={fix.fix.text.map(tidy)} state={rejected ? 'rejected' : 'new'} note={`Try ${tries}, written by ${VIA_TEXT[fix.fix.via]}`} />
        {!rejected && <p className="lede">{fix.fix.why}</p>}
        <CheckList fix={fix} brief={rejected ? 'failures' : false} />
      </Sheet>
    );
  }
  return null;
}

/** What the new rules do to an ordinary shopper who sends one thing back. An owner should know before saying yes. */
function returnsLine(report: Report): string | null {
  const r = report.returns;
  if (!r?.tried) return null;
  const n = (x: number) => x.toLocaleString('en-US');
  const less = r.less ? `${n(r.less)} get less back${r.typicalLess ? `, usually ${money(r.typicalLess)} less` : ''}` : '';
  const refused = r.refused ? `${n(r.refused)} ${r.refused === 1 ? 'is' : 'are'} refused` : '';
  const of = `Of ${n(r.tried)} simulated one-item returns, `;
  return less || refused ? `${of}${[less, refused].filter(Boolean).join(', and ')}.` : `${of}every one gets the same refund as before.`;
}

function Ending(p: PanelProps & { report: Report }) {
  const { report, view } = p;
  const after = view.leaks[0] && replayOf(view.leaks[0], report);
  const lines = (report.patch?.text ?? []).map(tidy);
  const many = lines.length > 1;
  const passed = [...view.fixes].reverse().find((f) => f.state === 'passed');

  if (report.status === 'no_leak') {
    return (
      <Sheet title="Nothing got out." actions={<><button type="button" className="press" onClick={p.onAddRule}>Add a rule and try again</button><button type="button" className="quiet" onClick={p.onRun}>Run it again</button></>}>
        <p className="lede">The Shopper tried {report.plansTried.toLocaleString('en-US')} orders and every one kept the owner’s promises.{p.live ? ` The ${p.live === 1 ? 'rule that protects it was' : `${p.live} rules that protect it were`} switched on.` : ''}</p>
        <ul className="plain">{intentLines(report.intent).map((t) => <li key={t}>{t}</li>)}</ul>
      </Sheet>
    );
  }

  if (report.status === 'needs_choice' && report.choice) {
    const c = report.choice;
    const patch = report.patch;
    return (
      <Sheet title="This one is your call."
        actions={<><button type="button" className={p.onChoose && c.options.some((o) => o.pick) ? 'quiet' : 'press'} onClick={p.onEditIntent}>Change what you want</button>
          {patch && !p.approved && !p.declined && <button type="button" className="quiet" onClick={() => p.onApprove(patch.hash)}>{patch.text.length > 1 ? `Approve only these ${patch.text.length} rules` : 'Approve only this rule'}</button>}
          {!patch && !(p.onChoose && c.options.some((o) => o.pick?.kind === 'leave')) && <button type="button" className="quiet" onClick={p.onDecline} disabled={p.declined}>{p.declined ? 'Rules kept as they are' : 'Keep the rules as they are'}</button>}</>}>
        <p className="lede">{tidy(c.reason)}</p>
        <div className="trade">{c.options.map((o, i) => p.onChoose && o.pick
          ? <button type="button" key={o.text} onClick={() => p.onChoose?.(i)} disabled={p.declined}><strong>{tidy(o.text)}</strong><span>{o.effect}</span></button>
          : <div key={o.text}><h2>{tidy(o.text)}</h2><p>{o.effect}</p></div>)}</div>
        {p.declined && !p.approved && <p className="lede"><b>Your rules stay as they are.</b></p>}
        {patch && <Ticket lines={patch.text.map(tidy)} state="new" note={p.approved ? 'Approved by you' : 'This one passed all three checks. It’s waiting for you.'} />}
        {patch && !p.approved && !p.declined && returnsLine(report) && <p className="small">{returnsLine(report)}</p>}
      </Sheet>
    );
  }

  if (p.approved) {
    return (
      <Sheet title={lines.length > 1 ? `${lines.length} new rules are live.` : 'The new rule is live.'} actions={<><button type="button" className="press" onClick={p.onAddRule}>Add a rule and break it</button><button type="button" className="quiet" onClick={p.onUndo}>Undo the change</button></>}>
        {after && <><h2>The same trick, tried again</h2><Receipt leak={after} step={99} closed refused={report.replay?.refused} /></>}
        {lines.length > 0 && <div className="live-rules"><Ticket lines={lines} state="new" note="Approved by you" /></div>}
      </Sheet>
    );
  }

  return (
    <Sheet title={p.declined ? many ? 'You turned them down.' : 'You turned it down.' : `${many ? 'These rules close' : 'This rule closes'} ${report.leaks.length === 1 ? 'the leak' : report.leaks.length === 2 ? 'both leaks' : `all ${report.leaks.length} leaks`}.`}
      actions={p.declined
        ? <button type="button" className="press" onClick={p.onRun}>Run it again</button>
        : <><button type="button" className="press" onClick={() => report.patch && p.onApprove(report.patch.hash)}>{many ? `Approve these ${lines.length} rules` : 'Approve this rule'}</button><button type="button" className="quiet" onClick={p.onDecline}>{many ? 'Turn them down' : 'Turn it down'}</button></>}>
      {p.stale && <Notice tone="bad" title="The store changed after this rule was tested.">Run it again so the rules are checked against the store as it is now.</Notice>}
      {many || lines.length ? <Ticket lines={lines} state={p.declined ? 'rejected' : 'new'} note={p.declined ? 'Not in use' : 'Waiting for you. No agent can turn a rule on.'} /> : null}
      {passed && !p.declined && <><p className="lede">{returnsLine(report) ?? tidy(passed.checks.find((c) => c.check === 'normal_same')?.detail ?? '')}</p>{p.besideWall ? <p className="all-passed"><span className="check-mark" aria-hidden="true"><svg viewBox="0 0 20 20"><path d="M4 10.5l4 4 8-9" /></svg></span>All three checks passed.{report.returns && (report.returns.less || report.returns.refused) ? ' They cover prices, not refunds, so weigh the line above before you approve.' : ''}</p> : <CheckList fix={passed} brief />}</>}
      {p.declined && <p className="lede">Your rules are exactly as they were, so the leak is still open.</p>}
    </Sheet>
  );
}

function Sheet({ title, big, tone, theft, after, children, actions }: { title: string; big?: boolean; theft?: boolean; tone?: 'bad'; after?: ReactNode; children: ReactNode; actions: ReactNode }) {
  return (
    <section className={`panel ${big ? 'is-first' : ''} ${theft ? 'is-theft' : ''}`} aria-live="polite">
      <h1 className={tone ? `is-${tone}` : ''}>{title}</h1>
      <div className="panel-body">{children}</div>
      <div className="actions">{actions}</div>
      {after}
    </section>
  );
}

export function Notice({ title, children, tone = 'plain', action }: { title: string; children?: ReactNode; tone?: 'plain' | 'bad'; action?: { label: string; onClick: () => void } }) {
  return (
    <div className={`notice is-${tone}`} role={tone === 'bad' ? 'alert' : 'status'}>
      <strong>{title}</strong> {children}
      {action && <button type="button" className="quiet" onClick={action.onClick}>{action.label}</button>}
    </div>
  );
}
