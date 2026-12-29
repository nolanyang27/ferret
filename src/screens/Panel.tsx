import { createContext, use, type ReactNode } from 'react';
import type { CheckName, Intent, Product, Report } from './core-types';
import type { FixView, RunView } from './view';
import { viaText, replayOf, theftLine, tidy } from './view';
import { money } from './money';
import { Told } from './Told';
import { Ticket } from './Tickets';

const CHECKS: { id: CheckName; title: string }[] = [
  { id: 'leak_gone', title: 'The trick no longer works' },
  { id: 'normal_same', title: 'Normal customers pay the same' },
  { id: 'no_new_leak', title: 'It doesn’t open a new trick' },
];

export function CheckList({ fix, brief = false }: { fix: FixView; brief?: boolean | 'failures' }) {
  // Checks run in this order and stop at the first failure.
  const running = fix.state === 'checking' ? CHECKS.find((c) => !fix.checks.some((r) => r.check === c.id))?.id : undefined;
  return (
    <ul className="checks">
      {CHECKS.map((c) => {
        const r = fix.checks.find((x) => x.check === c.id);
        const state = r ? (r.pass ? 'passed' : 'failed') : running === c.id ? 'running' : fix.state === 'rejected' ? 'skipped' : 'waiting';
        const word = { passed: 'Passed', failed: 'Failed', running: 'Checking', waiting: 'Waiting', skipped: 'Skipped' }[state];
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
  view: RunView;
  /** What the first screen's picture shows. */
  caption?: ReactNode;
  products: Product[];
  theftOver: boolean;
  /** Playback is waiting for "Watch Ferret fix it". */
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
  /** Rules approved on this or an earlier visit that are switched on now. */
  live?: number;
  onChoose?: (index: number) => void;
  /** The wall beside this shows what the checks found, so the ending only has to say that they passed. */
  besideWall?: boolean;
  /** Something small to know that stops nothing, such as a busy model. It stands under the buttons, clear of the picture. */
  aside?: string;
  /** The next part of the run is still being worked out by the language model. */
  thinking?: boolean;
}

const Aside = createContext<string | undefined>(undefined);

/** The run plays like a short film in four parts, so anyone can see how far along it is. */
const PARTS = ['find a trick', 'watch the trick', 'write a rule', 'test the rule'];
const PART: Partial<Record<RunView['phase'], number>> = { hunting: 1, theft: 2, fixing: 3, rejected: 3, passed: 3, proving: 4, auditing: 4 };
const Part = createContext<ReactNode>(null);

const Playing = ({ at, doing }: { at: number; doing: string }) => (
  <div className="playing">
    <span aria-hidden="true">{PARTS.map((x, i) => <i key={x} className={i < at ? 'is-on' : undefined} />)}</span>
    <p>{doing} {at} of 4: {PARTS[at - 1]}</p>
  </div>
);
const Play = () => <svg className="play" viewBox="0 0 20 20" aria-hidden="true"><path d="M5 3.2v13.6L17 10z" /></svg>;

/** The left side: what is happening, in one headline, and the one thing to do next. */
export function Panel(p: PanelProps) {
  const at = p.stopped ? undefined : PART[p.view.phase];
  const doing = p.paused ? 'Paused at part' : p.waiting ? 'Part' : p.thinking ? 'Waiting for the AI model, part' : 'Now playing, part';
  return <Aside value={p.aside}><Part value={at ? <Playing at={at} doing={doing} /> : null}><Now {...p} /></Part></Aside>;
}

function Now(p: PanelProps) {
  const { view } = p;
  const leak = view.leaks[0];
  const fix = view.fixes.at(-1);
  const pause = <button type="button" className="quiet" onClick={() => p.onPause(!p.paused)}>{p.paused ? 'Play' : 'Pause'}</button>;

  if (p.stopped || view.report?.status === 'stopped') {
    return (
      <Sheet title="You stopped it." actions={<button type="button" className="press" onClick={p.onRun}><Play />Play it again</button>}>
        <p className="lede">{view.tried ? `Ferret had tried ${view.tried.toLocaleString('en-US')} orders. ` : ''}The store’s rules haven’t changed.</p>
      </Sheet>
    );
  }

  if (view.phase === 'done' && view.report) return <Ending {...p} report={view.report} />;

  if (view.phase === 'idle') {
    return (
      <Sheet
        title="Rob your own store first." big
        actions={<><button type="button" className="press" onClick={p.onRun} disabled={p.busy}>{p.busy ? 'Opening the store' : <><Play />Watch Ferret try to rob it<small><span>about </span>30 sec</small></>}</button>
          {p.onPolicy
            ? <button type="button" className="quiet" onClick={p.onPolicy} disabled={p.busy}>Try your own store policy</button>
            : <button type="button" className="quiet" onClick={p.onAddRule} disabled={p.busy}>Add your own rule</button>}</>}
        after={p.caption}>
        <p className="lede">Some shoppers combine codes, free gifts and returns until a store loses money. Ferret finds those tricks first, then writes the rules that stop them.</p>
      </Sheet>
    );
  }

  if (view.phase === 'hunting') {
    return (
      <Sheet title="The Shopper agent is looking for a way to rob the store." actions={<><button type="button" className="quiet" onClick={p.onStop}>Stop</button>{pause}</>}>
        {view.tried > 0 && <p className="count"><b>{view.tried.toLocaleString('en-US')}</b> orders tried</p>}
        <p className="lede">{view.leaking > 0
          ? <>{view.leaking.toLocaleString('en-US')} of them cost the store money. The worst so far: {money(view.worst)}.</>
          : 'It buys things, combines codes, spends points and sends things back.'}</p>
      </Sheet>
    );
  }

  if (view.phase === 'theft' && leak) {
    return (
      <Sheet theft title={p.theftOver ? theftLine(leak, p.products) : 'Watch how one shopper does it.'}
        actions={p.waiting
          ? <><button type="button" className="press" onClick={p.onFix}><Play />Watch Ferret fix it</button><button type="button" className="quiet" onClick={p.onReplayTheft}>Replay</button></>
          : <><button type="button" className="quiet" onClick={p.onSkipTheft}>Skip</button>{pause}</>}>
        <p className="lede">{p.theftOver ? <>The store’s own rules allow every step. Together, they cost it <b>{money(leak.amount)}</b> each time.</> : 'The receipt prints each step and what it costs.'}</p>
        <Told leak={leak} />
      </Sheet>
    );
  }

  const skip = <button type="button" className="quiet" onClick={p.onSkipToEnd}>Skip to the result</button>;

  if (view.phase === 'proving') {
    const proof = view.proofs.at(-1)!;
    const order = [...proof.leaks].sort((a, b) => b.amount - a.amount)[0];
    return proof.ok ? (
      <Sheet title="Proven, up to a set size." actions={<>{skip}{pause}</>}>
        {proof.orders && <p className="count"><b>{proof.orders.toLocaleString('en-US')}</b> ways an order can end, all checked</p>}
        <p className="lede">None of them costs the store money{/apart from/.test(proof.text) ? ', apart from the limit you still have to settle' : ''}. Next, the Auditor agent attacks it anyway.</p>
      </Sheet>
    ) : (
      <Sheet title={order ? 'Not safe yet.' : 'Not proven yet.'} tone="bad" actions={<>{skip}{pause}</>}>
        <p className="lede">{!order ? `${proof.text.replace(/^Not proven\. /, '')} Until a rule settles that, nobody can say what many orders together might cost. So the Auditor agent goes looking.`
          : order.smallest !== undefined ? 'This order costs the store less than a dollar, so the first search let it pass. The proof doesn’t, because a shopper can repeat it. The Fixer agent has to try again.'
          : 'Ferret’s first search missed this order. The proof found it, because it goes through every order up to a set size. The Fixer agent has to try again.'}</p>
        {order && <Told leak={order} />}
      </Sheet>
    );
  }

  if (view.phase === 'auditing') {
    return (
      <Sheet title="The Auditor agent attacks the fixed store." actions={<>{skip}{pause}</>}>
        <p className="count"><b>{view.audit.tried.toLocaleString('en-US')}</b> new attacks</p>
        <p className="lede">{view.audit.leaking ? `${view.audit.leaking.toLocaleString('en-US')} of them worked.` : 'None has worked so far.'} It isn’t told why the Fixer thinks its rules are good, so it has to test them for itself.</p>
      </Sheet>
    );
  }

  if (fix) {
    const rejected = view.phase === 'rejected';
    const forCustomers = fix.checks.at(-1)?.check === 'normal_same';
    const leakNo = Math.max(1, view.jobs.indexOf(view.job?.id ?? '') + 1);
    const tries = view.fixes.filter((f) => f.fix.round === fix.fix.round).length;
    const title = rejected ? (forCustomers ? 'Rejected: honest customers would pay more.' : 'Rejected: the trick still works.')
      : tries > 1 ? 'The Fixer agent tries another rule.' : leakNo > 1 ? 'The Fixer agent takes on the next trick.' : 'The Fixer agent writes a rule.';
    return (
      <Sheet title={title} tone={rejected ? 'bad' : undefined} actions={<>{skip}{pause}</>}>
        {view.job && <p className="job">Trick {leakNo}: {tidy(view.job.headline)}</p>}
        <Ticket lines={fix.fix.text.map(tidy)} state={rejected ? 'rejected' : 'new'} note={`Attempt ${tries}, written by ${viaText(fix.fix.via, 'fixer')}`} />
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
  const less = r.less ? `${n(r.less)} get less money back${r.typicalLess ? ` (usually ${money(r.typicalLess)} less)` : ''}` : '';
  const refused = r.refused ? `${n(r.refused)} ${r.refused === 1 ? 'is' : 'are'} refused` : '';
  const of = `What it costs shoppers: of ${n(r.tried)} simulated one-item returns, `;
  return less || refused ? `${of}${[less, refused].filter(Boolean).join(' and ')}.` : `${of}every one gets the same refund as before.`;
}

function Ending(p: PanelProps & { report: Report }) {
  const { report, view } = p;
  const after = view.leaks[0] && replayOf(view.leaks[0], report);
  const lines = (report.patch?.text ?? []).map(tidy);
  const many = lines.length > 1;
  const passed = [...view.fixes].reverse().find((f) => f.state === 'passed');

  if (report.status === 'no_leak') {
    return (
      <Sheet title="No trick worked." actions={<><button type="button" className="press" onClick={p.onAddRule}>Add a rule and try again</button><button type="button" className="quiet" onClick={p.onRun}>Play it again</button></>}>
        <p className="lede">Ferret tried {report.plansTried.toLocaleString('en-US')} orders, and none of them broke the owner’s limits:</p>
        <ul className="plain">{intentLines(report.intent).map((t) => <li key={t}>{t}</li>)}</ul>
        {p.live ? <p className="small">{p.live === 1 ? 'The rule you approved was' : `The ${p.live} rules you approved were`} switched on.</p> : null}
      </Sheet>
    );
  }

  if (report.status === 'needs_choice' && report.choice) {
    const c = report.choice;
    const patch = report.patch;
    return (
      <Sheet title="This one is up to you."
        actions={<><button type="button" className={p.onChoose && c.options.some((o) => o.pick) ? 'quiet' : 'press'} onClick={p.onEditIntent}>Change the owner’s limits</button>
          {patch && !p.approved && !p.declined && <button type="button" className="quiet" onClick={() => p.onApprove(patch.hash)}>{patch.text.length > 1 ? `Approve only these ${patch.text.length} rules` : 'Approve only this rule'}</button>}
          {!patch && !(p.onChoose && c.options.some((o) => o.pick?.kind === 'leave')) && <button type="button" className="quiet" onClick={p.onDecline} disabled={p.declined}>{p.declined ? 'Rules kept as they are' : 'Keep the rules as they are'}</button>}</>}>
        <p className="lede">{tidy(c.reason)}</p>
        <div className="trade">{c.options.map((o, i) => p.onChoose && o.pick
          ? <button type="button" key={o.text} onClick={() => p.onChoose?.(i)} disabled={p.declined}><strong>{tidy(o.text)}</strong><span>{o.effect}</span></button>
          : <div key={o.text}><h2>{tidy(o.text)}</h2><p>{o.effect}</p></div>)}</div>
        {p.declined && !p.approved && <p className="lede"><b>Your rules stay as they are.</b></p>}
        {patch && <Ticket lines={patch.text.map(tidy)} state="new" note={p.approved ? 'Approved by you' : 'Passed all three checks. Not switched on until you approve it.'} />}
        {patch && !p.approved && !p.declined && returnsLine(report) && <p className="small">{returnsLine(report)}</p>}
      </Sheet>
    );
  }

  if (p.approved) {
    return (
      <Sheet title={lines.length > 1 ? `${lines.length} new rules are switched on.` : 'The new rule is switched on.'} actions={<><button type="button" className="press" onClick={p.onAddRule}>Add a rule and test it</button><button type="button" className="quiet" onClick={p.onUndo}>Undo</button></>}>
        {after && <><p className="lede">The receipt shows the same trick, tried again. {report.replay?.refused ? tidy(report.replay.refused) : after.amount > 0 ? `It still costs the store ${money(after.amount)}.` : 'Now it costs the store nothing.'}</p><Told leak={after} refused={report.replay?.refused} /></>}
        {lines.length > 0 && <div className="live-rules"><Ticket lines={lines} state="new" note="Approved by you" /></div>}
      </Sheet>
    );
  }

  return (
    <Sheet title={p.declined ? many ? 'You rejected these rules.' : 'You rejected this rule.' : `${many ? `These ${lines.length} rules stop` : 'This rule stops'} ${report.leaks.length === 1 ? 'the trick' : report.leaks.length === 2 ? 'both tricks' : `all ${report.leaks.length} tricks`} Ferret found.`}
      actions={p.declined
        ? <button type="button" className="press" onClick={p.onRun}><Play />Play it again</button>
        : <><button type="button" className="press" onClick={() => report.patch && p.onApprove(report.patch.hash)}>{many ? `Approve these ${lines.length} rules` : 'Approve this rule'}</button><button type="button" className="quiet" onClick={p.onDecline}>{many ? 'Reject them' : 'Reject it'}</button></>}>
      {p.stale && <Notice tone="bad" title="The store changed after this rule was tested.">Play it again so the rules are checked against the store as it is now.</Notice>}
      {many || lines.length ? <Ticket lines={lines} state={p.declined ? 'rejected' : 'new'} note={p.declined ? 'Not in use' : 'Not switched on yet. Only you can do that.'} /> : null}
      {passed && !p.declined && <><p className="lede weigh">{returnsLine(report) ?? tidy(passed.checks.find((c) => c.check === 'normal_same')?.detail ?? '')}</p>{p.besideWall ? <p className="all-passed"><span className="check-mark" aria-hidden="true"><svg viewBox="0 0 20 20"><path d="M4 10.5l4 4 8-9" /></svg></span>All three checks passed.{report.returns && (report.returns.less || report.returns.refused) ? ' They look at prices, not refunds, so read the line above before you approve.' : ''}</p> : <CheckList fix={passed} brief />}</>}
      {p.declined && <p className="lede">The store’s rules are exactly as they were, so the trick still works.</p>}
    </Sheet>
  );
}

function Sheet({ title, big, tone, theft, after, children, actions }: { title: string; big?: boolean; theft?: boolean; tone?: 'bad'; after?: ReactNode; children: ReactNode; actions: ReactNode }) {
  return (
    <section className={`panel ${big ? 'is-first' : ''} ${theft ? 'is-theft' : ''}`} aria-live="polite">
      {use(Part)}
      <h1 className={tone ? `is-${tone}` : ''}>{title}</h1>
      <div className="panel-body">{children}</div>
      <div className="actions">{actions}<p className="aside" role="status">{use(Aside)}</p></div>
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
