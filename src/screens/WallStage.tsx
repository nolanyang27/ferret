import { useMemo, useState } from 'react';
import type { Guard, Product, RunEvent } from './core-types';
import { money } from './money';
import { redIn, movesOf, useMoveRings, useRing, type Move } from './useWall';
import { tidy, type RunView } from './view';
import { TagStrip, WallBoard } from './Wall';
import type { OrderStory, Ring, Wall, WallSource } from './wall-types';
import { WallRoom, type DeepSource } from './WallRoom';

const n = (x: number) => x.toLocaleString('en-US');
const NONE = new Uint16Array(0);

interface Props {
  source: WallSource;
  wall: Wall;
  /** The events shown so far, and all that have arrived. */
  view: RunView;
  events: RunEvent[];
  night: boolean;
  /** The rules on offer at the end of the run. */
  offered?: Guard[];
  products: Product[];
  /** Opens the search behind the longest theft, when the run has one. */
  onHow?: () => void;
}

/** The hunt and the contest: every order on the wall, every normal customer under it, and each rule the Fixer tried. */
export function WallStage({ source, wall, view, events, night, offered, products, onHow }: Props) {
  const moves = useMemo(() => movesOf(view), [view]);
  const rings = useMoveRings(source, events);
  const { ring: end } = useRing(source, offered ?? []);
  const [look, setLook] = useState<string | null>(null);
  const [story, setStory] = useState<{ i: number; order: OrderStory } | null>(null);
  const [close, setClose] = useState(false);
  const done = view.phase === 'done';
  const last = moves.at(-1);
  const seen = done && look ? moves.find((m) => m.id === look) : undefined;
  // A move that was turned down is taken off the wall again when the Fixer hangs the next one, or at the end.
  const shown = seen ?? (done ? undefined : view.phase === 'auditing' ? moves.filter((m) => m.state === 'passed').at(-1) : last);
  const ring = shown ? rings.get(shown.id) : done && look !== 'start' && offered?.length ? end : null;
  const lost = ring?.lost ?? wall.lost;
  const upTo = view.phase === 'hunting' ? Math.min(wall.lost.length, Math.round(view.tried)) : wall.lost.length;
  const red = redIn(lost, upTo);
  const rungUp = shown ? done || (view.fixes.find((f) => f.fix.id === shown.id)?.checks.some((c) => c.check === 'normal_same') ?? false) : done;
  const dearer = rungUp && ring ? ring.dearer : NONE;
  const guards = shown?.guards ?? (done && look !== 'start' ? offered ?? [] : []);
  const pick = async (i: number) => { const order = await source.order('tried', i, guards).catch(() => null); if (order) setStory({ i, order }); };

  const count = n(wall.lost.length);
  const says = view.phase === 'hunting' ? <>Each hole is one order the Shopper tried. <b className="red">Red ones walk out with money.</b></>
    : view.phase === 'auditing' ? <><b>{n(view.audit.tried)} new attacks from the Auditor.</b> {view.audit.leaking ? <b className="red">{n(view.audit.leaking)} got out.</b> : 'Nothing has got out.'}</>
    : dearer.length ? <><b className="red">{n(dearer.length)} honest {dearer.length === 1 ? 'customer' : 'customers'} would pay more.</b> {red ? `${n(red)} of ${count} orders still walk out with money.` : `Every red hole is closed, and that still isn’t good enough.`}</>
    : red ? <><b className="red">{n(red)} of {count} orders {moves.length ? 'still ' : ''}walk out with money.</b>{seen ? ' That is the wall with this rule up.' : ''}</>
    : <><b>None of the {count} orders walks out with money.</b>{done ? ' Each dot is one of them. Tap one to see it.' : ''}</>;

  return (
    <div className="wall-stage">
      <div className="wall-head"><p className="wall-says">{says}</p>{done && (source.glances || onHow) && <span className="wall-more">{source.glances && <button type="button" className="quiet" onClick={() => setClose(true)}>Look closer</button>}{onHow && <button type="button" className="quiet" onClick={onHow}>See how Ferret searches</button>}</span>}</div>
      {close && source.glances && <WallRoom source={source as DeepSource} wall={wall} events={events} products={products} onClose={() => setClose(false)} />}
      <WallBoard wall={wall} now={lost} shown={upTo} night={night} picked={story?.i ?? null} onPick={view.phase === 'hunting' ? undefined : pick} />
      {story && <Story story={story.order} at={story.i} onClose={() => setStory(null)} />}
      <div className="tags-line">
        <p>{!rungUp ? <>{n(wall.normal)} normal orders<small>Must stay white</small></> : dearer.length ? <><b className="red">{n(dearer.length)} cost more</b><small>of {n(wall.normal)} normal orders</small></> : <>{n(wall.normal)} normal orders<small>All cost the same</small></>}</p>
        <TagStrip total={wall.normal} dearer={dearer} night={night} waiting={!rungUp && view.phase === 'hunting'} />
      </div>
      {!(done && !moves.length) && <Moves start={upTo ? redIn(wall.lost, upTo) : null} moves={moves} rings={rings} current={shown?.id ?? (done ? look ?? 'end' : 'start')} onLook={done ? (id) => { setStory(null); setLook(id === look ? null : id); } : undefined} checking={(m) => !view.fixes.find((f) => f.fix.id === m.id)?.checks.some((c) => c.check === 'normal_same')} />}
    </div>
  );
}

/** One column for each rule the Fixer hung: how much red it left, and how many honest customers it hurt. */
function Moves({ start, moves, rings, current, onLook, checking }: { start: number | null; moves: Move[]; rings: Map<string, Ring>; current: string; onLook?: (id: string) => void; checking: (m: Move) => boolean }) {
  const cols = [{ id: 'start', label: 'Start', red: start, hurt: 0, state: 'start' as string, text: 'The store as it was' },
    ...moves.map((m, i) => {
      const r = rings.get(m.id);
      return { id: m.id, label: `${i + 1}`, red: r ? redIn(r.lost) : null, hurt: r && !checking(m) ? r.dearer.length : 0, state: m.state as string, text: m.text.length > 5 ? `${m.text.length} rules together` : m.text.map(tidy).join('. ') };
    })];
  const now = cols.find((c) => c.id === current);
  return (
    <div className="moves">
      <p>{now && now.state !== 'start' ? <><b>Rule {now.label}, {now.state === 'passed' ? 'kept' : now.state === 'rejected' ? 'turned down' : 'on trial'}</b><span>{now.text}</span></>
        : <><b>{moves.length ? 'Every rule the Fixer tried' : 'The Fixer’s turn comes next'}</b><span>{moves.length ? `Bars show the orders still red.${onLook ? ' Tap one to see its wall.' : ''}` : 'It has to close the red holes without touching a white tag.'}</span></>}</p>
      <ol>
        {cols.map((c) => {
          const inside = <><span className="bar"><i style={{ height: `${start && c.red !== null ? Math.max(c.red ? 4 : 0, (c.red / start) * 100) : 0}%` }} /></span>
            <span className="sr">{c.state === 'start' ? 'At the start' : `Rule ${c.label}, ${c.state === 'passed' ? 'kept' : c.state === 'rejected' ? 'turned down' : 'on trial'}`}: {c.red === null ? c.state === 'start' ? 'not tried yet' : 'being rung up' : `${n(c.red)} red`}{c.hurt ? `, ${n(c.hurt)} normal orders cost more` : ''}</span>
            <em aria-hidden="true">{c.red === null ? '' : n(c.red)}</em>{c.hurt > 0 && <strong aria-hidden="true">+{n(c.hurt)}</strong>}</>;
          return (
            <li key={c.id} className={`is-${c.state} ${c.id === current ? 'is-now' : ''}`}>
              {onLook ? <button type="button" aria-pressed={c.id === current} onClick={() => onLook(c.id)}>{inside}</button> : <div>{inside}</div>}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** One order, as the engine just played it. */
export function Story({ story, at, onClose }: { story: OrderStory; at: number; onClose: () => void }) {
  return (
    <div className="order-story" role="status">
      <button type="button" className="ticket-x" onClick={onClose}>Close</button>
      <h3>Order {n(at + 1)}</h3>
      <ol>{story.steps.map((s, i) => <li key={i}><span>{tidy(s.text)}</span><b>{s.cash < 0 ? `${money(-s.cash)} back` : money(s.cash)}</b></li>)}</ol>
      {story.refused ? <p><b>The store said no.</b> {tidy(story.refused)}</p>
        : story.lost ? <p className="red"><b>The store loses {money(story.lost)}.</b></p> : <p><b>The store loses nothing.</b></p>}
    </div>
  );
}
