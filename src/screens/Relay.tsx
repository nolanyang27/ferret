import { useEffect, useRef } from 'react';
import type { Actor, RunEvent } from './core-types';
import { AGENT_NAME, VIA_TEXT, logText, turnsOf } from './view';

const LANES: { id: Actor; job: string }[] = [
  { id: 'shopper', job: 'Hunts for a leak' },
  { id: 'fixer', job: 'Writes a rule' },
  { id: 'cashier', job: 'Rings up normal orders' },
  { id: 'auditor', job: 'Attacks the fix' },
  { id: 'person', job: 'Has the last word' },
];

interface Props { events: RunEvent[]; waitingForPerson?: boolean; approved?: boolean }

/** Who did what, in order, and who they passed it to. One lane per agent, time runs to the right. */
export function Relay({ events, waitingForPerson, approved }: Props) {
  const turns = turnsOf(events).filter((t) => t.agent !== 'system');
  if (waitingForPerson || approved) {
    turns.push({ key: 'you', agent: 'person', via: 'person', did: approved ? 'Approved the change' : 'Your turn: approve it or turn it down', mood: approved ? 'good' : 'plain' });
  }
  // Keep the newest turn in view as the run goes on.
  const track = useRef<HTMLOListElement>(null);
  useEffect(() => { track.current?.scrollTo({ left: track.current.scrollWidth }); }, [turns.length]);
  const row = (a: Actor) => LANES.findIndex((l) => l.id === a) + 1;
  return (
    <section className="relay" aria-labelledby="relay-h">
      <div className="split">
        <h2 id="relay-h">Four agents, and none of them can change your store.</h2>
        <p className="lede">Each one gets only what the last one hands over. The Auditor never hears why the Fixer thinks its rule works, so it can’t be talked into it. Only you can turn a rule on.</p>
      </div>
      <div className="lanes">
        <div className="lane-names">
          {LANES.map((l) => <div key={l.id}><strong>{AGENT_NAME[l.id]}</strong><span>{l.job}</span></div>)}
        </div>
        <ol ref={track} tabIndex={0} aria-label="What each agent did, in order" style={{ gridTemplateColumns: `repeat(${Math.max(turns.length, 4)}, minmax(158px, 1fr))` }}>
          {LANES.map((l, i) => <li key={l.id} className="lane-line" aria-hidden="true" style={{ gridRow: i + 1 }} />)}
          {turns.map((t, i) => {
            const prev = turns[i - 1];
            const a = prev ? row(prev.agent) : 0;
            const b = row(t.agent);
            return (
              <li key={t.key} className={`turn is-${t.mood}`} style={{ gridColumn: i + 1, gridRow: b }}>
                {prev && a !== b && <i aria-hidden="true" className={a < b ? 'from-above' : 'from-below'} style={{ ['--span' as string]: Math.abs(a - b) }} />}
                <span className="turn-who">{AGENT_NAME[t.agent]}</span>
                <p>{t.did}</p>
                <small>{VIA_TEXT[t.via]}</small>
              </li>
            );
          })}
        </ol>
        {turns.length === 0 && <p className="lanes-empty">Run the store and this fills in as the agents work.</p>}
      </div>
      {events.length > 0 && (
        <details className="log">
          <summary>Read the full log, {events.length} entries</summary>
          <ol>
            {events.map((e) => (
              <li key={e.seq} className={e.type === 'tool.denied' || e.type === 'model.problem' ? 'is-bad' : ''}>
                <time>{(e.t / 1000).toFixed(2)} s</time><b>{AGENT_NAME[e.agent]}</b><span>{logText(e)}</span><em>{VIA_TEXT[e.via]}</em>
              </li>
            ))}
          </ol>
        </details>
      )}
    </section>
  );
}
