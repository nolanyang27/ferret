import { useRef, useState } from 'react';
import { money } from './money';
import type { RealRun } from './real-types';
import { tidy } from './view';

const FIRST = 7;

interface Line { text: string; cash?: string; no?: boolean }

/** "paid 12900, refunded 8897" and the server's own refusals, one line each. */
export function slip(steps: string): Line[] {
  return steps.split(/,\s+(?=(?:paid|refunded|declined)\b)/).map((s) => {
    const [, did, cents] = /^(paid|refunded) (\d+)$/.exec(s.trim()) ?? [];
    if (did) return did === 'paid' ? { text: 'The shopper pays', cash: money(Number(cents)) } : { text: 'The store sends back', cash: money(Number(cents)) };
    return { text: tidy(s.replace(/^declined:\s*/, '').replace(/\.*$/, '.')), no: true };
  });
}

/** The same thefts, carried out on shop software Ferret didn't write. */
export function RealStore({ run }: { run: RealRun }) {
  // A theft with a refund in it shows both halves of the job, so one of those is open first.
  const [at, setAt] = useState(() => Math.max(0, run.leaks.slice(0, FIRST).findIndex((l) => l.steps.includes('refunded'))));
  const slips = useRef<HTMLDivElement>(null);
  /** On a phone the slips sit under the list, so a tap brings them up. */
  const pick = (i: number) => {
    setAt(i);
    if (matchMedia('(max-width: 900px)').matches) slips.current?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };
  const [all, setAll] = useState(false);
  /** A phone opens with the result, and the list is a tap away. */
  const [wide] = useState(() => matchMedia('(min-width: 901px)').matches);
  const { leaks, guards, normalOrders: normal, model } = run;
  const leak = leaks[at];
  if (!leak) return null;
  const worked = leaks.filter((l) => l.realLoss > 0).length, still = leaks.filter((l) => l.realLossAfter > 0).length;
  const most = Math.max(...leaks.map((l) => l.realLoss));
  return (
    <section className="real" aria-labelledby="real-h">
      <div className="split">
        <h2 id="real-h">Tested on real shop software.</h2>
        <p className="lede">Ferret tried each theft through the checkout and refunds of Vendure, an open-source shop server. The products, shoppers and payment card are made up.</p>
      </div>
      <dl className="real-facts">
        <div><dt>thefts worked before Ferret’s rules</dt><dd className="red">{worked} of {leaks.length}</dd></div>
        <div><dt>worked with Ferret’s {guards.length} rules on</dt><dd>{still} of {leaks.length}</dd></div>
        <div><dt>normal orders cost the same</dt><dd>{normal.same} of {normal.orders}</dd></div>
      </dl>
      <details className="more" open={wide || undefined}><summary>See the thefts</summary><div className="real-try">
        <div>
          <ol className="real-list" aria-label="The thefts, biggest first">
            {(all ? leaks : leaks.slice(0, FIRST)).map((l, i) => (
              <li key={i}><button type="button" aria-pressed={i === at} onClick={() => pick(i)}>
                <span>{tidy(l.headline)}</span><b>{money(l.realLoss)}</b>
                <i style={{ width: `${(l.realLoss / most) * 100}%` }} aria-hidden="true" />
              </button></li>
            ))}
          </ol>
          {leaks.length > FIRST && <button type="button" className="quiet" onClick={() => { setAll(!all); if (all && at >= FIRST) setAt(0); }}>{all ? 'Show fewer' : `Show all ${leaks.length} thefts`}</button>}
        </div>
        <div className="real-slips" role="status" ref={slips}>
          <Slip title="Before Ferret’s rules" lines={slip(leak.steps)} end={`The store lost ${money(leak.realLoss)}.`} bad />
          <Slip title={`With Ferret’s ${guards.length} rules`} lines={slip(leak.after)} end={leak.realLossAfter > 0 ? `The store lost ${money(leak.realLossAfter)}.` : 'The store lost nothing.'} bad={leak.realLossAfter > 0} />
          <p className="small">The server’s own answers, from Vendure {run.vendure}. On {model.withinThreeCents === model.plans ? `all ${model.plans}` : `${model.withinThreeCents} of ${model.plans}`} orders tried, Ferret’s own prices were within 3 cents of the shop’s.</p>
        </div>
      </div></details>
    </section>
  );
}

function Slip({ title, lines, end, bad }: { title: string; lines: Line[]; end: string; bad?: boolean }) {
  return (
    <div className="slip">
      <h3>{title}</h3>
      <ol>{lines.map((l, i) => <li key={i} className={l.no ? 'is-no' : undefined}><span>{l.no && <b>Refused. </b>}{l.text}</span>{l.cash && <b>{l.cash}</b>}</li>)}</ol>
      <p className={bad ? 'red' : undefined}><b>{end}</b></p>
    </div>
  );
}
