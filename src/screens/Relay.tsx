import { useCallback, useEffect, useRef, useState } from 'react';
import type { Actor, RunEvent } from './core-types';
import { Permissions } from './Permissions';
import type { AskGate, LogLine, Tools } from './trust-types';
import { AGENT_NAME, viaText, logText, turnsOf } from './view';

const LANES: { id: Actor; job: string }[] = [
  { id: 'shopper', job: 'Looks for a trick' },
  { id: 'fixer', job: 'Writes a rule' },
  { id: 'cashier', job: 'Checks normal orders' },
  { id: 'auditor', job: 'Attacks the new rule' },
  { id: 'person', job: 'Make the final call' },
];

/** Space between two columns, the same as in ferret.css. */
const GAP = 22;
/** How many steps a phone lists before asking. ferret.css hides the rest. */
const PHONE_STEPS = 3;

interface Props { events: RunEvent[]; waitingForPerson?: boolean; approved?: boolean; tools?: Tools; ask?: AskGate; log?: LogLine[] }

/** Who did what, in order, and who they passed it to. One lane per agent, time runs to the right. */
export function Relay({ events, waitingForPerson, approved, tools, ask, log }: Props) {
  const turns = turnsOf(events).filter((t) => t.agent !== 'system');
  if (waitingForPerson || approved) {
    turns.push({ key: 'you', agent: 'person', via: 'person', did: approved ? 'Approved the change' : 'Your turn: approve it or reject it', mood: approved ? 'good' : 'plain' });
  }
  const track = useRef<HTMLOListElement>(null);
  const [all, setAll] = useState(false);
  /** Hundreds of lines, so they are written only once somebody opens the log. */
  const [reading, setReading] = useState(false);
  const [gate, setGate] = useState(false);
  const [view, setView] = useState({ from: 1, to: 1 });
  // Columns always fit a whole number of times, so no card is ever cut in half.
  const read = useCallback(() => {
    const el = track.current;
    const first = el?.querySelector<HTMLElement>('.turn');
    if (!el || !first) return;
    const col = first.offsetWidth + GAP;
    const from = Math.round(el.scrollLeft / col) + 1;
    setView({ from, to: Math.min(turns.length, from + Math.round((el.clientWidth + GAP) / col) - 1) });
  }, [turns.length]);
  // Keep the newest turn in view as the run goes on.
  useEffect(() => { track.current?.scrollTo({ left: track.current.scrollWidth }); read(); }, [turns.length, read]);
  useEffect(() => { addEventListener('resize', read); return () => removeEventListener('resize', read); }, [read]);
  const move = (by: 1 | -1) => track.current?.scrollBy({ left: by * (track.current.clientWidth + GAP) });
  const row = (a: Actor) => LANES.findIndex((l) => l.id === a) + 1;
  return (
    <section className="relay" aria-labelledby="relay-h">
      <div className="split">
        <h2 id="relay-h">Four agents do the work. Only you can change the store.</h2>
        <p className="lede">Each agent has one job. The Auditor never hears the Fixer’s reasons, so it tests every rule for itself.</p>
      </div>
      <div className="lanes">
        <div className="lane-names">
          {LANES.map((l) => <div key={l.id}><strong>{AGENT_NAME[l.id]}</strong><span>{l.job}</span></div>)}
        </div>
        <ol ref={track} className={all ? 'is-all' : undefined} tabIndex={0} aria-label="What each agent did, in order" onScroll={read}>
          {LANES.map((l, i) => <li key={l.id} className="lane-line" aria-hidden="true" style={{ gridRow: i + 1, gridColumn: `1 / span ${Math.max(turns.length, 6)}` }} />)}
          {turns.map((t, i) => {
            const prev = turns[i - 1];
            const a = prev ? row(prev.agent) : 0;
            const b = row(t.agent);
            return (
              <li key={t.key} className={`turn is-${t.mood}`} style={{ gridColumn: i + 1, gridRow: b }}>
                {prev && a !== b && <i aria-hidden="true" className={a < b ? 'from-above' : 'from-below'} style={{ ['--span' as string]: Math.abs(a - b) }} />}
                <span className="turn-who">{AGENT_NAME[t.agent]}</span>
                <p>{t.did}</p>
                <small>{viaText(t.via, t.agent)}</small>
              </li>
            );
          })}
        </ol>
        {turns.length === 0 && <p className="lanes-empty">Press play at the top, and each agent’s work shows up here.</p>}
      </div>
      {turns.length > PHONE_STEPS && <button type="button" className="quiet all-steps" onClick={() => setAll(!all)} aria-expanded={all}>{all ? `Show the last ${PHONE_STEPS} steps` : `Show all ${turns.length} steps`}</button>}
      {(view.from > 1 || view.to < turns.length) && (
        <div className="lane-nav">
          <button type="button" className="quiet" onClick={() => move(-1)} disabled={view.from <= 1}>Earlier</button>
          <button type="button" className="quiet" onClick={() => move(1)} disabled={view.to >= turns.length}>Later</button>
          <span>Steps {view.from} to {view.to} of {turns.length}</span>
        </div>
      )}
      {events.length > 0 && (
        <details className="log" onToggle={(e) => setReading(e.currentTarget.open)}>
          <summary>Read the full log ({events.length.toLocaleString('en-US')} entries)</summary>
          <ol>
            {reading && events.map((e) => (
              <li key={e.seq} className={e.type === 'tool.denied' || e.type === 'model.problem' ? 'is-bad' : ''}>
                <time>{(e.t / 1000).toFixed(2)} s</time><b>{AGENT_NAME[e.agent]}</b><span>{logText(e)}</span><em>{viaText(e.via, e.agent)}</em>
              </li>
            ))}
          </ol>
        </details>
      )}
      {tools && <details className="log gate-more" onToggle={(e) => setGate(e.currentTarget.open)}><summary>See what each agent is allowed to do</summary>{gate && <Permissions tools={tools} ask={ask} log={log} />}</details>}
    </section>
  );
}
