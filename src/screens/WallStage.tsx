import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Guard, Product, RunEvent } from './core-types';
import { cashText, money } from './money';
import { redIn, movesOf, useMoveRings, useRing, type Move } from './useWall';
import { tidy, type RunView } from './view';
import { TagStrip } from './Wall';
import type { OrderStory, Ring, Wall, WallSource } from './wall-types';
import { WallRoom, type DeepSource } from './WallRoom';

const n = (x: number) => x.toLocaleString('en-US');
const NONE = new Uint16Array(0);
const EMPTY: Uint32Array = new Uint32Array(0);

interface Given {
  source?: WallSource;
  wall?: Wall | null;
  view: RunView;
  events: RunEvent[];
  /** The rules on offer at the end of the run. */
  offered?: Guard[];
}

export interface Orders {
  /** What each order takes with the rules hanging now. */
  lost: Uint32Array;
  /** How many have been tried so far. */
  tried: number;
  red: number;
  guards: Guard[];
  dearer: Uint16Array;
  rungUp: boolean;
  moves: Move[];
  rings: Map<string, Ring>;
  current: string;
  says: ReactNode;
  look: string | null;
  onLook: (id: string | null) => void;
}

/** Every order with the rules that hang at this moment of the run, and what to say about it. */
export function useOrders({ source, wall, view, events, offered }: Given): Orders {
  const moves = useMemo(() => movesOf(view), [view]);
  const rings = useMoveRings(source, events);
  const { ring: latest, busy } = useRing(wall ? source : undefined, offered ?? []);
  // While the rules on offer are being rung up, the last answer is for other rules.
  const end = busy ? null : latest;
  const [look, setLook] = useState<string | null>(null);
  useEffect(() => setLook(null), [source, view.phase === 'idle']); // eslint-disable-line react-hooks/exhaustive-deps
  const done = view.phase === 'done';
  const last = moves.at(-1);
  const seen = done && look ? moves.find((m) => m.id === look) : undefined;
  // A move that was turned down is taken off again when the Fixer hangs the next one, or at the end.
  const shown = seen ?? (done ? undefined : view.phase === 'auditing' || view.phase === 'proving' ? moves.filter((m) => m.state === 'passed').at(-1) : last);
  const ring = shown ? rings.get(shown.id) : done && look !== 'start' && offered?.length ? end ?? rings.get(moves.filter((m) => m.state === 'passed').at(-1)?.id ?? '') : null;
  /** These rules haven't been rung up yet, so what hangs there is still the last answer. */
  const waiting = !ring && (Boolean(shown) || (done && look !== 'start' && Boolean(offered?.length)));
  const kept = useRef(EMPTY);
  const lost = ring?.lost ?? (waiting && kept.current.length === wall?.lost.length ? kept.current : wall?.lost ?? EMPTY);
  useEffect(() => { kept.current = lost; }, [lost]);
  const tried = view.phase === 'hunting' ? Math.min(lost.length, Math.round(view.tried)) : lost.length;
  const red = useMemo(() => redIn(lost, tried), [lost, tried]);
  const rungUp = shown ? done || (view.fixes.find((f) => f.fix.id === shown.id)?.checks.some((c) => c.check === 'normal_same') ?? false) : done;
  const dearer = rungUp && ring ? ring.dearer : NONE;
  const guards = shown?.guards ?? (done && look !== 'start' ? offered ?? [] : []);

  const count = n(lost.length);
  const proof = view.phase === 'proving' ? view.proofs.at(-1) : undefined;
  const says = view.phase === 'hunting' ? <>Each strip is one order Ferret tried. <b className="red">Red is money the store lost.</b></>
    : waiting && done ? <>Trying all {count} orders again with these rules.</>
    : proof ? proof.ok ? <><b>The strips are only the orders Ferret tried. The proof goes further</b>{proof.orders ? `: all ${n(proof.orders)} ways an order can end, up to a set size` : ''}.</> : !proof.leaks.length ? <><b className="red">No proof yet.</b> It needs a rule that holds for the whole store, not only for these orders.</>
      : red ? <><b className="red">The proof found an order that still costs the store money.</b> It goes through every order up to a set size, not only the ones here.</>
      : <><b className="red">None of these {count} orders costs the store money, but the proof found one that does.</b> It goes through every order up to a set size, not only the ones here.</>
    : view.phase === 'auditing' ? <><b>{n(view.audit.tried)} new attacks by the Auditor agent.</b> {view.audit.leaking ? <b className="red">{n(view.audit.leaking)} worked.</b> : 'None has worked.'}</>
    : dearer.length ? <><b className="red">{n(dearer.length)} honest {dearer.length === 1 ? 'customer' : 'customers'} would pay more.</b> {red ? `${n(red)} of ${count} orders still cost the store money.` : 'The trick is stopped, but that isn’t good enough.'}</>
    : red ? <><b className="red">{n(red)} of {count} orders {moves.length ? 'still ' : ''}cost the store money.</b>{seen ? ' That is the store with this rule on.' : ''}</>
    : <><b>None of the {count} test orders costs the store money now.</b>{done ? ' Tap a strip to read its receipt.' : ''}</>;

  return { lost, tried, red, guards, dearer, rungUp, moves, rings, says, look, onLook: setLook, current: shown?.id ?? (done ? look ?? 'end' : 'start') };
}

interface Props extends Orders {
  source: WallSource;
  wall: Wall;
  view: RunView;
  events: RunEvent[];
  night: boolean;
  products: Product[];
  /** Normal orders already past the owner's limit. They are counted apart. */
  pastLimit: number;
  /** Opens the search behind the longest theft, when the run has one. */
  onHow?: () => void;
}

/** What stands under the hanging orders: what they show, the normal customers, and each rule the Fixer tried. */
export function WallStage({ source, wall, view, events, night, products, pastLimit, onHow, says, dearer, rungUp, moves, rings, current, look, onLook }: Props) {
  const [close, setClose] = useState(false);
  const done = view.phase === 'done';
  return (
    <div className="under">
      <div className="wall-head"><p className="wall-says">{says}</p>{done && (source.glances || onHow) && <span className="wall-more">{source.glances && <button type="button" className="quiet" onClick={() => setClose(true)}>Look at them up close</button>}{onHow && <button type="button" className="quiet" onClick={onHow}>See how Ferret searches</button>}</span>}</div>
      {close && source.glances && <WallRoom source={source as DeepSource} wall={wall} events={events} products={products} onClose={() => setClose(false)} />}
      {view.phase !== 'hunting' && <div className="tags-line">
        <p>{!rungUp ? <>{n(wall.normal)} normal orders<small>None of them may cost more</small></> : dearer.length ? <><b className="red">{n(dearer.length)} cost more</b><small>of {n(wall.normal)} normal orders</small></> : <>{n(wall.normal)} normal orders<small>{pastLimit ? 'All within the limit cost the same' : 'All cost the same'}</small></>}</p>
        <TagStrip total={wall.normal} dearer={dearer} night={night} waiting={!rungUp} />
      </div>}
      {moves.length > 0 && <Moves start={redIn(wall.lost)} moves={moves} rings={rings} current={current} onLook={done ? (id) => onLook(id === look ? null : id) : undefined} checking={(m) => !view.fixes.find((f) => f.fix.id === m.id)?.checks.some((c) => c.check === 'normal_same')} />}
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
      <p>{now && now.state !== 'start' ? <><b>Rule {now.label}, {now.state === 'passed' ? 'kept' : now.state === 'rejected' ? 'rejected' : 'being tested'}</b><span>{now.text}</span></>
        : <><b>{moves.length ? 'Every rule Ferret tried' : 'Next, the Fixer agent writes a rule'}</b><span>{moves.length ? `Each bar: how many orders still cost the store money.${onLook ? ' Tap one to see it.' : ''}` : 'It has to stop every trick without making a normal customer pay more.'}</span></>}</p>
      <ol>
        {cols.map((c) => {
          const inside = <><span className="bar"><i style={{ height: `${start && c.red !== null ? Math.max(c.red ? 4 : 0, (c.red / start) * 100) : 0}%` }} /></span>
            <span className="sr">{c.state === 'start' ? 'At the start' : `Rule ${c.label}, ${c.state === 'passed' ? 'kept' : c.state === 'rejected' ? 'rejected' : 'being tested'}`}: {c.red === null ? c.state === 'start' ? 'not tried yet' : 'being tested' : `${n(c.red)} orders still cost the store money`}{c.hurt ? `, ${n(c.hurt)} normal orders cost more` : ''}</span>
            <em aria-hidden="true">{c.red === null ? '' : n(c.red)}</em>{c.hurt > 0 && <strong aria-hidden="true">{cols.length < 6 ? `${n(c.hurt)} pay more` : `+${n(c.hurt)}`}</strong>}</>;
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
      <ol>{story.steps.map((s, i) => <li key={i}><span>{tidy(s.text)}</span><b>{cashText(s.cash, s.text)}</b></li>)}</ol>
      {story.refused ? <p><b>The store said no.</b> {tidy(story.refused)}</p>
        : story.lost ? <p className="red"><b>The store loses {money(story.lost)}.</b></p> : <p><b>The store loses nothing.</b></p>}
    </div>
  );
}
