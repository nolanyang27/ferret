import { useEffect, useMemo, useRef, useState } from 'react';
import type { Guard, Product, RunEvent } from './core-types';
import { artFor, Goods } from './art';
import { beatsOf, type Beat } from './contest';
import { money } from './money';
import { Room } from './Room';
import { useReducedMotion } from './usePlayback';
import { redIn } from './useWall';
import { AGENT_NAME, tidy } from './view';
import { arrange, rowName, TagStrip, useSize } from './Wall';
import type { Glance, OrderStory, Ring, Wall, WallSource } from './wall-types';

const n = (x: number) => x.toLocaleString('en-US');
const keyOf = (guards: Guard[]) => JSON.stringify(guards);

/** Where the camera is: how much bigger than the whole wall, and where its corner sits. */
interface Camera { k: number; x: number; y: number }
const HOME: Camera = { k: 1, x: 0, y: 0 };
/** Holes this far apart are drawn as cards, with the goods and the price on them. */
const CARD = 96;

interface BoardProps {
  wall: Wall; now: Uint32Array; guards: Guard[]; night: boolean; products: Product[];
  picked: number | null; onPick: (i: number | null) => void;
  glances: NonNullable<WallSource['glances']>;
}

/** The wall you can fly into: from every order at once down to a handful, with what each one took. */
function DeepWall({ wall, now, guards, night, products, picked, onPick, glances }: BoardProps) {
  const [ref, { w, h }] = useSize<HTMLDivElement>();
  const canvas = useRef<HTMLCanvasElement>(null);
  const still = useReducedMotion();
  const dpr = Math.min(3, typeof devicePixelRatio === 'number' ? Math.max(1, Math.round(devicePixelRatio)) : 1);
  const at = useMemo(() => (w > 0 && h > 0 ? arrange(wall, w, h, dpr) : null), [wall, w, h, dpr]);
  const [cam, setCam] = useState<Camera>(HOME);
  const flight = useRef(0);
  const live = useRef(cam);
  live.current = cam;
  const card = w < 500 ? 124 : 158;
  const most = at ? card / at.pitch : 1;
  const hold = (c: Camera): Camera => { const k = Math.max(1, Math.min(most, c.k)); return { k, x: Math.min(0, Math.max(w - w * k, c.x)), y: Math.min(0, Math.max(h - h * k, c.y)) }; };
  /** Zooms around one point, so that what is under the finger stays there. */
  const zoom = (c: Camera, by: number, px: number, py: number): Camera => { const k = Math.max(1, Math.min(most, c.k * by)); const f = k / c.k; return hold({ k, x: px - (px - c.x) * f, y: py - (py - c.y) * f }); };
  const land = () => cancelAnimationFrame(flight.current);
  const fly = (to: Camera) => {
    land();
    const from = live.current, goal = hold(to), t0 = performance.now(), long = still ? 0 : 900;
    if (!long) return setCam(goal);
    // The middle of the view moves in a straight line while the distance shrinks evenly.
    const mid = (c: Camera) => [(w / 2 - c.x) / c.k, (h / 2 - c.y) / c.k] as const;
    const [ax, ay] = mid(from), [bx, by] = mid(goal);
    const go = (t: number) => {
      const p = Math.min(1, (t - t0) / long), e = p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2;
      const k = from.k * (goal.k / from.k) ** e;
      const f = goal.k === from.k ? e : (1 / k - 1 / from.k) / (1 / goal.k - 1 / from.k);
      setCam(hold({ k, x: w / 2 - (ax + (bx - ax) * f) * k, y: h / 2 - (ay + (by - ay) * f) * k }));
      if (p < 1) flight.current = requestAnimationFrame(go);
    };
    flight.current = requestAnimationFrame(go);
  };
  useEffect(() => land, []);
  useEffect(() => { land(); setCam(HOME); }, [at]);

  /** What changed colour since the last turn swells for a moment. */
  const turn = useRef({ now, was: now, began: -1e9 });
  if (turn.current.now !== now) turn.current = { now, was: turn.current.now, began: performance.now() };

  useEffect(() => {
    const c = canvas.current;
    const g = c?.getContext('2d');
    if (!c || !g || !at) return;
    if (c.width !== w * dpr) c.width = w * dpr;
    if (c.height !== h * dpr) c.height = h * dpr;
    const css = getComputedStyle(c);
    const color = (name: string) => css.getPropertyValue(name).trim();
    const [tried, red] = [color('--peg-tried'), color('--peg-loss')];
    let id = 0;
    const draw = (t: number) => {
      const { k, x: ox, y: oy } = cam;
      const pitch = at.pitch * k;
      const size = Math.max(1, pitch * 0.68);
      const p = still ? 1 : Math.min(1, (t - turn.current.began) / 700);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      const { was } = turn.current;
      const dot = (x: number, y: number, s: number) => { if (s * dpr < 5) g.fillRect(x - s / 2, y - s / 2, s, s); else { g.beginPath(); g.arc(x, y, s / 2, 0, 7); g.fill(); } };
      for (const bad of [false, true]) {
        g.fillStyle = bad ? red : tried;
        for (let i = 0; i < now.length; i++) {
          if (now[i]! > 0 !== bad) continue;
          const x = at.x[i]! * k + ox, y = at.y[i]! * k + oy;
          if (x < -pitch || y < -pitch || x > w + pitch || y > h + pitch) continue;
          const moved = p < 1 && was.length === now.length && was[i]! > 0 !== bad;
          dot(x, y, moved ? size * (1 + 0.9 * (1 - p)) : size);
        }
      }
      if (pitch >= 40 && pitch < CARD) {
        g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.font = `700 ${Math.round(Math.min(20, pitch * 0.26))}px ${css.fontFamily}`;
        for (let i = 0; i < now.length; i++) {
          if (!now[i]) continue;
          const x = at.x[i]! * k + ox, y = at.y[i]! * k + oy;
          if (x > -pitch && y > -pitch && x < w + pitch && y < h + pitch) g.fillText(money(now[i]!), x, y);
        }
      }
      if (picked !== null) {
        const x = at.x[picked]! * k + ox, y = at.y[picked]! * k + oy;
        g.strokeStyle = night ? '#fff' : '#12332f'; g.lineWidth = 2.5;
        if (pitch < CARD) { g.beginPath(); g.arc(x, y, Math.max(9, size / 2 + 4), 0, 7); g.stroke(); }
      }
      if (p < 1) id = requestAnimationFrame(draw);
    };
    draw(performance.now());
    return () => cancelAnimationFrame(id);
  }, [at, cam, now, night, picked, w, h, dpr, still]);

  // Only the orders in view are asked about, once each for the rules hanging now.
  const pitch = at ? at.pitch * cam.k : 0;
  const near = useMemo(() => {
    if (!at || pitch < CARD) return [];
    const out: number[] = [];
    for (let i = 0; i < at.x.length; i++) { const x = at.x[i]! * cam.k + cam.x, y = at.y[i]! * cam.k + cam.y; if (x > -pitch / 2 && y > -pitch / 2 && x < w + pitch / 2 && y < h + pitch / 2) out.push(i); }
    return out;
  }, [at, cam, pitch, w, h]);
  const rules = keyOf(guards);
  const [known, setKnown] = useState<{ rules: string; cards: Map<number, Glance> }>({ rules, cards: new Map() });
  const asked = useRef<{ rules: string; ids: Set<number> }>({ rules, ids: new Set() });
  useEffect(() => {
    if (asked.current.rules !== rules) asked.current = { rules, ids: new Set() };
    const ask = near.filter((i) => !asked.current.ids.has(i));
    if (!ask.length) return;
    ask.forEach((i) => asked.current.ids.add(i));
    glances(ask, JSON.parse(rules) as Guard[]).then((got) => setKnown((old) => {
      const cards = new Map(old.rules === rules ? old.cards : []);
      ask.forEach((i, j) => cards.set(i, got[j]!));
      return { rules, cards };
    }), () => {});
  }, [near, rules, glances]);

  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const moved = useRef(0);
  const spot = (e: { clientX: number; clientY: number }) => { const b = ref.current!.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; };
  const down = (e: React.PointerEvent) => { if (e.button) return; land(); e.currentTarget.setPointerCapture(e.pointerId); fingers.current.set(e.pointerId, spot(e)); if (fingers.current.size === 1) moved.current = 0; };
  const drag = (e: React.PointerEvent) => {
    const all = fingers.current, was = all.get(e.pointerId);
    if (!was) return;
    const to = spot(e);
    if (all.size === 1) {
      moved.current += Math.hypot(to.x - was.x, to.y - was.y);
      if (moved.current > 5) setCam((c) => hold({ ...c, x: c.x + to.x - was.x, y: c.y + to.y - was.y }));
    } else {
      moved.current = 99;
      const other = [...all].find(([id]) => id !== e.pointerId)![1];
      const by = Math.hypot(to.x - other.x, to.y - other.y) / Math.max(1, Math.hypot(was.x - other.x, was.y - other.y));
      setCam((c) => { const z = zoom(c, by, (to.x + other.x) / 2, (to.y + other.y) / 2); return hold({ ...z, x: z.x + (to.x - was.x) / 2, y: z.y + (to.y - was.y) / 2 }); });
    }
    all.set(e.pointerId, to);
  };
  const up = (e: React.PointerEvent) => {
    const tap = fingers.current.size === 1 && moved.current <= 5 && e.type === 'pointerup';
    fingers.current.delete(e.pointerId);
    if (!tap || !at) return;
    const { x, y } = spot(e);
    let best = -1, dist = Math.max(18, pitch) ** 2;
    for (let i = 0; i < now.length; i++) { const d = ((at.x[i]! * cam.k + cam.x - x) ** 2 + (at.y[i]! * cam.k + cam.y - y) ** 2) * (now[i] ? 0.5 : 1); if (d < dist) { dist = d; best = i; } }
    if (best >= 0) onPick(best);
  };
  /** Down to one order. */
  useEffect(() => {
    if (picked === null || !at) return;
    const c = live.current, x = at.x[picked]! * c.k + c.x, y = at.y[picked]! * c.k + c.y;
    // Already close and in view: stay where we are.
    if (at.pitch * c.k >= CARD && x > card / 2 && x < w - card / 2 && y > card / 2 && y < h - card / 2) return;
    fly({ k: most, x: w / 2 - at.x[picked]! * most, y: h / 2 - at.y[picked]! * most });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- flies once for each pick
  }, [picked, at]);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => { e.preventDefault(); land(); const { x, y } = spot(e); setCam((c) => zoom(c, Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0022)), x, y)); };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  });
  const step = (by: number) => { const c = live.current; fly(zoom(c, by, w / 2, h / 2)); };
  const keys = (e: React.KeyboardEvent) => {
    const by = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
    if (by) { e.preventDefault(); land(); setCam((c) => hold({ ...c, x: c.x + by[0]! * w * 0.2, y: c.y + by[1]! * h * 0.2 })); }
    else if (e.key === '+' || e.key === '=') step(2);
    else if (e.key === '-') step(0.5);
  };
  const deals = Math.max(0, ...wall.rows.map((r) => r?.length ?? 0));
  const goods = (id: string) => products.find((p) => p.id === id);
  return (
    <div className="deep">
      <div className="deep-board" ref={ref} onPointerDown={down} onPointerMove={drag} onPointerUp={up} onPointerCancel={up} onKeyDown={keys} tabIndex={0} role="group" aria-label="The wall. Arrow keys move, plus and minus zoom.">
        <canvas ref={canvas} role="img" aria-label={`${n(now.length)} orders. ${n(redIn(now))} walk out with money.`} />
        {at && wall.rows.map((r, i) => {
          const row = at.rows[i]!, top = row.top * cam.k + cam.y, tall = row.height * cam.k;
          if (top + tall < 4 || top > h - 16) return null;
          return <span key={i} className={`deep-row ${cam.k > 1.02 ? 'is-in' : ''}`} style={{ top: Math.max(4, Math.min(h - 26, top + (cam.k > 1.02 ? 4 : tall / 2 - 11))) }}>{rowName(r, deals)}</span>;
        })}
        {pitch >= CARD && known.rules === rules && near.map((i) => {
          const c = known.cards.get(i);
          if (!c || !at) return null;
          const kept = Object.entries(c.kept).filter(([id, q]) => q > 0 && goods(id));
          return (
            <div key={i} className={`peg-card ${c.lost ? 'is-lost' : ''} ${picked === i ? 'is-picked' : ''}`} style={{ width: pitch * 0.9, height: pitch * 0.9, transform: `translate(${at.x[i]! * cam.k + cam.x - pitch * 0.45}px, ${at.y[i]! * cam.k + cam.y - pitch * 0.45}px)` }} aria-hidden="true">
              <span className="peg-goods">{kept.length ? kept.slice(0, 2).map(([id, q]) => <span key={id}><Goods art={artFor(goods(id)!)} />{q > 1 && <em>×{q}</em>}</span>) : <small>{c.refused ? 'Store said no' : 'Kept nothing'}</small>}{kept.length > 2 && <small>+{kept.length - 2}</small>}</span>
              <span className="peg-paid">{c.paid < 0 ? `got ${money(-c.paid)}` : `paid ${money(c.paid)}`}</span>
              {c.lost > 0 && <b>{money(c.lost)} lost</b>}
            </div>
          );
        })}
      </div>
      <div className="deep-tools">
        <button type="button" className="quiet" aria-label="Zoom in" onClick={() => step(2.4)} disabled={cam.k >= most - 0.01}>+</button>
        <button type="button" className="quiet" aria-label="Zoom out" onClick={() => step(1 / 2.4)} disabled={cam.k <= 1.01}>−</button>
        <button type="button" className="quiet" onClick={() => { onPick(null); fly(HOME); }} disabled={cam.k <= 1.01}>Whole wall</button>
      </div>
    </div>
  );
}

/** Every distinct set of rules in the contest, rung up over all the orders. */
function useRings(source: WallSource, beats: Beat[]): Map<string, Ring> {
  const [rings, set] = useState(new Map<string, Ring>());
  const key = [...new Set(beats.filter((b) => b.guards.length).map((b) => keyOf(b.guards)))].join('\n');
  useEffect(() => {
    let on = true;
    for (const k of key ? key.split('\n') : []) source.ring(JSON.parse(k) as Guard[]).then((r) => on && set((old) => new Map(old).set(k, r)), () => {});
    return () => { on = false; };
  }, [source, key]);
  return rings;
}

const NONE = new Uint16Array(0);
const holes = (x: number) => `${n(x)} ${x === 1 ? 'hole' : 'holes'}`;
const name = (b: Beat) => (b.who === 'fixer' ? `Fix ${b.no}` : b.who === 'prover' ? 'Prover' : AGENT_NAME[b.who]);

export type DeepSource = WallSource & Required<Pick<WallSource, 'glances'>>;
interface Props { source: DeepSource; wall: Wall; events: RunEvent[]; products: Product[]; onClose: () => void }

/** The wall up close, and the contest over it one turn at a time. */
export function WallRoom({ source, wall, events, products, onClose }: Props) {
  const beats = useMemo(() => beatsOf(events), [events]);
  const rings = useRings(source, beats);
  const [no, setNo] = useState(0);
  const [playing, setPlaying] = useState(false);
  /** Where the contest was paused. Looking around on your own ends it, and the next watch starts at the beginning. */
  const [paused, setPaused] = useState<number | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const [story, setStory] = useState<{ i: number; rules: string; order: OrderStory } | null>(null);
  const strip = useRef<HTMLOListElement>(null);
  const beat = beats[no]!;
  const ringOf = (b: Beat) => (b.guards.length ? rings.get(keyOf(b.guards)) : undefined);
  const lostOf = (b: Beat) => (b.guards.length ? ringOf(b)?.lost : wall.lost);
  const now = lostOf(beat) ?? wall.lost;
  const dearer = ringOf(beat)?.dearer ?? NONE;
  const red = redIn(now);
  const start = Math.max(1, redIn(wall.lost));
  const before = beats.slice(0, no).reverse().find((b) => b.state !== 'rejected');
  const change = before && lostOf(before) ? redIn(lostOf(before)!) - red : 0;

  useEffect(() => {
    if (!playing) return;
    if (no >= beats.length - 1) return setPlaying(false);
    const id = setTimeout(() => setNo(no + 1), 2600);
    return () => clearTimeout(id);
  }, [playing, no, beats.length]);
  useEffect(() => { strip.current?.children[no]?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [no]);
  const rules = keyOf(beat.guards);
  useEffect(() => {
    if (picked === null) return setStory(null);
    let on = true;
    source.order('tried', picked, JSON.parse(rules) as Guard[]).then((order) => on && order && setStory({ i: picked, rules, order }), () => {});
    return () => { on = false; };
  }, [picked, rules, source]);
  const showRed = () => {
    const reds = [...now.keys()].filter((i) => now[i]);
    const next = reds.find((i) => i > (picked ?? -1) + 900) ?? reds[0];
    if (next !== undefined) setPicked(next);
  };

  const said = beat.who === 'shopper' ? { h: `Before any fix, the Shopper tries ${n(beat.tried ?? wall.lost.length)} orders.`, p: `${red ? n(red) : 'None'} of them walk out with money. Every one is on this wall.` }
    : beat.who === 'auditor' ? { h: `The Auditor tries ${n(beat.tried ?? 0)} new orders.`, p: beat.leaking ? `${n(beat.leaking)} get out${beat.fresh ? `, and ${beat.fresh === 1 ? 'one trick is' : `${beat.fresh} tricks are`} new. Back to the Fixer.` : '.'} The wall can’t show these: it holds only the Shopper’s orders.` : 'None of them get out.' }
    : beat.who === 'prover' ? { h: beat.state === 'passed' ? 'The prover checks every order up to a set size.' : 'The prover finds an order nobody tried.', p: `${beat.reason ?? ''}${beat.broke ? ` ${tidy(beat.broke.headline)}. Back to the Fixer.` : ''}` }
    : beat.who === 'person' ? { h: 'Now it’s up to you.', p: `${beat.text.length === 1 ? 'One rule is' : `${beat.text.length} rules are`} waiting. No agent can turn a rule on.${red ? ` ${n(red)} orders are still red, and what to do about those is your call too.` : ''}` }
    : { h: beat.state === 'passed' ? `Fix ${beat.no} stays up.` : `Fix ${beat.no} is turned down.`,
      p: dearer.length ? `It ${red ? `leaves ${n(red)} ${red === 1 ? 'order' : 'orders'} red` : 'closes every hole'}, ${red ? 'and' : 'but'} ${n(dearer.length)} honest ${dearer.length === 1 ? 'customer' : 'customers'} would pay more.`
        : change > 0 ? `It closes ${holes(change)} and no honest customer pays more.${beat.state === 'rejected' ? ` ${beat.reason ?? ''}` : ''}` : beat.reason ?? 'No honest customer pays more.' };
  // One square for each fix that was tried: what became of this order.
  const life = beats.filter((b) => b.who === 'shopper' || b.who === 'fixer');
  return (
    <Room title="The wall up close" onClose={onClose}>
      <div className="wroom">
        <div className="wroom-main">
          <DeepWall wall={wall} now={now} guards={beat.guards} night={red > 0} products={products} picked={picked} onPick={(i) => { setPicked(i); if (i !== null) setPlaying(false); }} glances={source.glances} />
          <div className="wroom-tags"><p>{dearer.length ? <><b className="red">{n(dearer.length)} cost more</b> of {n(wall.normal)} normal orders</> : <>{n(wall.normal)} normal orders, all the same price</>}</p><TagStrip total={wall.normal} dearer={dearer} night /></div>
          <div className="beats">
            <button type="button" className="quiet beats-play" onClick={() => { if (!playing && paused !== no) setNo(0); setPaused(playing ? no : null); setPlaying(!playing); }}>{playing ? 'Pause' : paused === no ? 'Carry on' : 'Watch the contest'}</button>
            <ol ref={strip}>
              {beats.map((b, i) => {
                const l = lostOf(b), left = l ? redIn(l) : null;
                return (
                  <li key={b.id} className={`is-${b.who} ${b.state ? `is-${b.state}` : ''}`}>
                    <button type="button" aria-pressed={i === no} onClick={() => { setPlaying(false); setNo(i); }}>
                      <span className="bar" aria-hidden="true">{b.who === 'prover' ? <em>{b.state === 'passed' ? 'proven' : 'not proven'}</em> : b.who === 'auditor' ? <em>{b.leaking ? `${n(b.leaking)} out` : 'none out'}</em> : <><em>{left === null ? '' : n(left)}</em><i style={{ ['--h' as string]: (left ?? 0) / start }} /></>}</span>
                      <span>{name(b)}</span><span className="sr">{b.who === 'prover' ? '' : b.state === 'passed' ? ', kept' : b.state === 'rejected' ? ', turned down' : ''}{b.who !== 'auditor' && b.who !== 'prover' && left !== null ? `, ${n(left)} red` : ''}</span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
        <aside className="wroom-side" tabIndex={0} aria-label="This turn and the order you picked">
          <div role="status" className="wroom-said">
            <h3>{said.h}</h3><p>{said.p}</p>
            {beat.text.length > 0 && <ul className={`wroom-rules ${beat.state === 'rejected' ? 'is-rejected' : ''}`}>{beat.text.map((t) => <li key={t}>{t}</li>)}</ul>}
          </div>
          {story && picked !== null ? (
            <div className="wroom-order">
              <h4>Order {n(story.i + 1)}{story.rules === rules && beat.guards.length > 0 && ', with these rules up'}</h4>
              <div className="nose-bill">
                <ol>{story.order.steps.map((s, i) => <li key={i}><span>{tidy(s.text)}</span><b>{s.cash < 0 ? `${money(-s.cash)} back` : money(s.cash)}</b></li>)}</ol>
                <p className={story.order.lost ? 'is-lost' : undefined}>{story.order.refused ? <><b>The store said no.</b> {tidy(story.order.refused)}</> : story.order.lost ? <b>The store loses {money(story.order.lost)}.</b> : <b>The store loses nothing.</b>}</p>
              </div>
              <h4>This order through the contest</h4>
              <ol className="life">{life.map((b) => { const l = lostOf(b)?.[picked]; return <li key={b.id}><button type="button" className={l ? 'is-red' : undefined} aria-pressed={b === beat} aria-label={`${name(b)}: ${l === undefined ? 'being rung up' : l ? `${money(l)} gets out` : 'closed'}`} onClick={() => { setPlaying(false); setNo(beats.indexOf(b)); }}>{b.who === 'shopper' ? 'Start' : b.no}</button></li>; })}</ol>
              <p className="small">Red: it walks out with money. Press one to see its receipt with those rules up.</p>
            </div>
          ) : <p className="wroom-hint">Tap any hole to fly down to that order. Scroll or pinch to zoom, and drag to look around.</p>}
          {red > 0 && <button type="button" className="quiet" onClick={showRed}>{picked === null ? 'Take me to a red one' : 'Take me to another'}</button>}
        </aside>
      </div>
    </Room>
  );
}
