import { useEffect, useMemo, useRef, useState } from 'react';
import type { Leak, Product } from './core-types';
import type { Guarantee as Result, GuaranteeSource, ProofCheck, Slice } from './guarantee-types';
import { Land } from './Land';
import { cashText, money } from './money';
import { useReducedMotion } from './usePlayback';
import { tidy } from './view';
import { useSize } from './Wall';
import type { OrderStory } from './wall-types';

const n = (x: number) => x.toLocaleString('en-US');
const cents = (x: number) => (x < 100 ? `${x}¢` : money(x));
type When = 'before' | 'after';
type Pair = [Product, Product];
const FIRST = 15;

/** A basket is red when an order for it can take more than rounding. */
const redOf = (s: Slice, spare: number) => { let c = 0; for (const x of s.lost) if (x > spare) c++; return c; };

/** One dot for each basket of two products. The bigger the red dot, the more it can take. */
function Dots({ slice, top, spare, at, big }: { slice: Slice; top: number; spare: number; at?: { x: number; y: number } | null; big?: boolean }) {
  const [ref, { w, h }] = useSize<HTMLDivElement>();
  const canvas = useRef<HTMLCanvasElement>(null);
  const still = useReducedMotion();
  // When the rules go up, each red dot shrinks from the size it had.
  const turn = useRef({ slice, was: slice, began: -1e9 });
  if (turn.current.slice !== slice) turn.current = { slice, was: turn.current.slice, began: performance.now() };
  useEffect(() => {
    const c = canvas.current, g = c?.getContext('2d');
    if (!c || !g || !w || !h) return;
    const dpr = Math.min(3, Math.max(1, devicePixelRatio || 1));
    c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
    const css = getComputedStyle(c), quiet = css.getPropertyValue('--hole').trim(), red = css.getPropertyValue('--loss').trim();
    const { across, down, lost } = slice, dx = w / across, dy = h / down, room = Math.min(dx, dy);
    const { was, began } = turn.current;
    const moves = Boolean(big) && !still && was !== slice && was.across === across && was.down === down;
    const share = (l: number) => (l > spare ? 0.42 + 0.52 * Math.sqrt(Math.min(1, l / top)) : 0);
    let id = 0;
    const draw = (t: number) => {
      const p = moves ? Math.min(1, (t - began) / 700) : 1, ease = 1 - (1 - p) ** 3;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      for (const bad of [false, true]) {
        g.fillStyle = bad ? red : quiet;
        for (let y = 0; y < down; y++) for (let x = 0; x < across; x++) {
          const i = y * across + x, now = share(lost[i]!), part = p < 1 ? share(was.lost[i]!) * (1 - ease) + now * ease : now;
          if (bad ? !part : now) continue;
          const px = (x + 0.5) * dx, py = h - (y + 0.5) * dy;
          // Small maps show areas, so their marks fill the cell whatever its shape.
          if (!big) { const f = bad ? 0.5 + part / 2 : 0.34; g.fillRect(px - dx * f / 2, py - dy * f / 2, dx * f, dy * f); continue; }
          const size = bad ? room * part : Math.min(room * 0.42, 9);
          if (size * dpr < 5) g.fillRect(px - size / 2, py - size / 2, size, size); else { g.beginPath(); g.arc(px, py, size / 2, 0, 7); g.fill(); }
        }
      }
      if (at) { g.strokeStyle = css.color; g.lineWidth = 2.5; g.beginPath(); g.arc((at.x + 0.5) * dx, h - (at.y + 0.5) * dy, Math.max(8, room / 2 + 2), 0, 7); g.stroke(); }
      if (p < 1) id = requestAnimationFrame(draw);
    };
    draw(performance.now());
    return () => cancelAnimationFrame(id);
  }, [slice, top, spare, at, w, h, big, still]);
  return <div ref={ref} className="dots"><canvas ref={canvas} aria-hidden="true" /></div>;
}

const Bill = ({ story }: { story: OrderStory }) => (
  <div className="nose-bill">
    <ol>{story.steps.map((s, i) => <li key={i}><span>{tidy(s.text)}</span><b>{cashText(s.cash, s.text)}</b></li>)}</ol>
    <p className={story.lost ? 'is-lost' : undefined}>{story.refused ? <><b>The store said no.</b> {tidy(story.refused)}</> : <b>{story.lost ? `The store loses ${cents(story.lost)}.` : 'The store loses nothing.'}</b>}</p>
  </div>
);

interface Props { result: Result; open: () => GuaranteeSource; products: Product[]; /** The run changed something, so there is a before to compare with. */ changed: boolean; /** The owner set a limit on how much anybody may get off. */ limited: boolean; /** What the rules say, for the tape that puts them up. */ rules?: string[]; /** Orders that broke a proof on the way, and that no attack had found. */ caught?: Leak[]; onDownload?: () => void }

/** What was proven, how far it reaches, and a picture of every basket it covers. */
export function Guarantee({ result, open, products, changed, limited, rules, caught, onDownload }: Props) {
  const box = useRef<HTMLElement>(null);
  const still = useReducedMotion();
  const map = useRef<HTMLDivElement>(null);
  /** A device without 3D graphics gets the flat map. */
  const [deep, setDeep] = useState(true);
  const [source, setSource] = useState<GuaranteeSource | null>(null);
  const opener = useRef(open);
  // The maps take real work, so they wait until somebody scrolls here.
  useEffect(() => {
    let made: GuaranteeSource | null = null;
    const io = new IntersectionObserver(([e]) => { if (e?.isIntersecting && !made) { made = opener.current(); setSource(made); io.disconnect(); } }, { rootMargin: '200px' });
    if (box.current) io.observe(box.current);
    return () => { io.disconnect(); made?.close(); };
  }, []);

  const pairs = useMemo(() => {
    const { among } = result.bound;
    const about = among ? products.filter((x) => among.includes(x.id)) : products;
    return about.flatMap((a, i) => about.slice(i + 1).map((b): Pair => [a, b]));
  }, [products, result]);
  const [maps, setMaps] = useState(new Map<string, Slice>());
  const [failed, setFailed] = useState(false);
  const [all, setAll] = useState(false);
  const [when, setWhen] = useState<When>(changed ? 'before' : 'after');
  const [chosen, setChosen] = useState<string | null>(null);
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const [story, setStory] = useState<OrderStory | null>(null);
  const key = ([a, b]: Pair, w: When) => `${w} ${a.id} ${b.id}`;
  useEffect(() => {
    if (!source) return;
    let on = true;
    void (async () => {
      try {
        for (const p of pairs) for (const w of changed ? ['before', 'after'] as const : ['after'] as const) {
          const s = await source.slice(w, p[0].id, p[1].id);
          if (!on) return;
          setMaps((old) => new Map(old).set(key(p, w), s));
        }
      } catch { if (on) setFailed(true); }
    })();
    return () => { on = false; };
  }, [source, pairs, changed]);

  const spare = result.rounding;
  /** The owner's limit is left out of the proof while one of their own rules goes past it. */
  const unsettled = limited && !result.promises.includes('max_off');
  const whole = pairs.length > 0 && pairs.every((p) => maps.has(key(p, 'after')));
  const first = (w: When) => pairs.map((p) => ({ p, s: maps.get(key(p, w)) }));
  const top = useMemo(() => { let t = 100; for (const s of maps.values()) for (const x of s.lost) if (x > t) t = x; return t; }, [maps]);
  // Once everything is drawn, the rules go up by themselves, one time. Anyone who touches the map first keeps what they chose.
  const mine = useRef(false);
  useEffect(() => {
    const el = map.current;
    if (!whole || !changed || !el) return;
    let id: ReturnType<typeof setTimeout> | undefined;
    const io = new IntersectionObserver(([e]) => { clearTimeout(id); if (e?.isIntersecting) id = setTimeout(() => { if (!mine.current) setWhen('after'); io.disconnect(); }, 3400); }, { threshold: 0.55 });
    io.observe(el);
    return () => { clearTimeout(id); io.disconnect(); };
  }, [whole, changed]);
  // The pairs with the most red come first, once they are all in.
  const order = useMemo(() => whole ? first(changed ? 'before' : 'after').sort((a, b) => redOf(b.s!, spare) / b.s!.lost.length - redOf(a.s!, spare) / a.s!.lost.length).map((x) => x.p) : pairs,
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sorted once
    [whole, pairs]);
  const sheets = useMemo(() => whole ? order.slice(0, FIRST).map((p) => { const after = maps.get(key(p, 'after'))!, before = maps.get(key(p, changed ? 'before' : 'after'))!; return { name: `${p[0].name} + ${p[1].name}`, across: after.across, down: after.down, before: before.lost, after: after.lost }; }) : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the maps don't change once they are all in
    [whole, order]);
  const peak = useMemo(() => sheets?.reduce((t, s) => s.before.reduce((a, b) => Math.max(a, b), t), 0) ?? 0, [sheets]);
  const pair = order.find((p) => key(p, 'after') === chosen) ?? order[0];
  const slice = pair && maps.get(key(pair, when));
  const tally = (w: When) => first(w).reduce((t, { s }) => ({ red: t.red + (s ? redOf(s, spare) : 0), all: t.all + (s?.lost.length ?? 0) }), { red: 0, all: 0 });
  const total = tally(when);

  const place = pair ? order.indexOf(pair) : -1;
  /** The room holds the first fifteen pairs. Any other pair is drawn flat. */
  const inRoom = deep && place < FIRST;
  const near = chosen !== null && inRoom ? place : null;

  const names = pair ? `${pair[0].name} ${pair[1].name}` : '';
  const next = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => { setAt(next.current); next.current = null; setStory(null); }, [names]);
  useEffect(() => {
    if (!at || !source || !pair) return setStory(null);
    let on = true;
    source.worst(when, pair[0].id, pair[1].id, at.x, at.y).then((s) => on && setStory(s), () => {});
    return () => { on = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `names` stands for the pair
  }, [at, when, source, names]);
  const lostHere = at && slice ? slice.lost[at.y * slice.across + at.x] ?? 0 : 0;
  const keys = (e: React.KeyboardEvent) => {
    const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
    if (!by || !slice) return;
    e.preventDefault();
    setAt((c) => c ? { x: Math.max(0, Math.min(slice.across - 1, c.x + by[0]!)), y: Math.max(0, Math.min(slice.down - 1, c.y + by[1]!)) } : { x: 1, y: 1 });
  };
  const tap = (e: React.MouseEvent<HTMLElement>) => {
    if (!slice || !e.detail) return;
    const b = e.currentTarget.getBoundingClientRect();
    setAt({ x: Math.min(slice.across - 1, Math.floor((e.clientX - b.left) / b.width * slice.across)), y: Math.min(slice.down - 1, Math.floor((b.bottom - e.clientY) / b.height * slice.down)) });
  };

  const [holes, setHoles] = useState<OrderStory | null>(null);
  const hole = useMemo(() => [...result.holes].sort((a, b) => b.lost - a.lost)[0], [result]);
  useEffect(() => { let on = true; if (source && hole) source.play(hole.plan).then((s) => on && setHoles(s), () => {}); return () => { on = false; }; }, [source, hole]);
  const [checked, setChecked] = useState<ProofCheck | 'running' | 'failed' | null>(null);
  const check = () => { if (!source?.check) return; setChecked('running'); source.check().then(setChecked, () => setChecked('failed')); };

  const { items, pair: most, among } = result.bound;
  const reach = `up to ${items === 1 ? 'one item' : `${items} items of any kind`}${most > 0 ? `, or any amount of any two products up to ${money(most)} of each` : ''}`
    + (among ? `, among ${among.length} of its ${products.length.toLocaleString('en-US')} products: every one a deal names, then the cheapest and the dearest of each kind` : '');

  const tabs = changed && (
    <div className="tabs" role="group" aria-label="Which rules are up">
      <button type="button" aria-pressed={when === 'before'} onClick={() => setWhen('before')}>Before the rules</button>
      <button type="button" aria-pressed={when === 'after'} onClick={() => setWhen('after')}>With the rules</button>
    </div>
  );
  const tells = <p role="status" className="map-tells">{!whole ? `Drawing every basket of two products${pairs.length > 60 ? `, ${n(Math.floor(pairs.filter((p) => maps.has(key(p, 'after'))).length / pairs.length * 10) * 10)}% done` : ''}.` : total.red ? <><b className="red">{n(total.red)} of {n(total.all)} two-product baskets</b> can cost the store money.</> : <><b>None of the {n(total.all)} two-product baskets</b> can cost the store money.</>}</p>;
  const field = pair && `${pair[0].name} across and ${pair[1].name} up. ${at ? `${at.x} and ${at.y}: ${lostHere > spare ? `${cents(lostHere)} can be taken` : 'nothing can be taken'}.` : 'Arrow keys pick a basket.'}`;
  const basket = at && pair && <>
    <h3>{at.x} × {pair[0].name}, {at.y} × {pair[1].name}</h3>
    {lostHere > spare && story ? <><p>The worst of every way to pay for this basket and send things back:</p><Bill story={story} /></> : <p>{lostHere > spare ? 'Finding the order.' : lostHere ? `No way to pay for this or send it back takes more than ${cents(lostHere)}, which is rounding.` : 'No way to pay for this or send any of it back takes money.'}</p>}
  </>;
  const touched = { onPointerDown: () => { mine.current = true; }, onKeyDown: () => { mine.current = true; } };
  const room = deep && !failed && pairs.length > 0;
  const back = () => { setChosen(null); setAt(null); };
  return (
    <section className="promise" ref={box} aria-labelledby="promise-h">
      <div className={`proof-stage ${room ? 'has-room' : ''} ${room && changed && when === 'before' ? 'is-night' : ''} ${near !== null ? 'is-near' : ''}`} ref={map}>
        {room && source && <Land land={sheets && { sheets, top, spare, when: changed ? when : 'after', close: near, pick: near !== null && at ? { sheet: near, ...at } : null, rules: !rules?.length ? 'The rules' : rules.length === 1 ? rules[0]! : `${rules.length} rules together` }}
          label={near !== null ? field ?? '' : 'Every basket of two products. A red stack stands where one order can take money. The list below opens a pair.'} tag={at && lostHere > spare ? cents(lostHere) : at ? 'Nothing' : near === null && when === 'before' && peak > spare ? `${cents(peak)} in one order` : ''} onKeyDown={near !== null ? keys : undefined}
          onPick={(b) => { mine.current = true; if (!b) return; const p = order[b.sheet]!, spot = { x: b.x, y: b.y }; if (p === pair) setAt(spot); else next.current = spot; setChosen(key(p, 'after')); }} onFlat={() => setDeep(false)} />}
        <div className="promise-says">
          <h2 id="promise-h">{result.proven ? unsettled ? 'Proven, apart from your limit.' : 'Proven, not just tested.' : hole ? 'Not proven. One order still costs the store money.' : 'Not proven yet.'}</h2>
          {result.proven ? (
            <p className="lede">{spare === 0
              ? <>In Ferret’s model of this store, <b>no number of orders can cost the store money</b> when each one holds {reach}.</>
              : <>In Ferret’s model of this store, <b>no order can cost the store more than {cents(spare)}</b>, which is rounding, when it holds {reach}.</>}{unsettled && ' It doesn’t cover the most a shopper may get off, because one of your own rules goes past that and you still have to settle it.'}</p>
          ) : hole ? <p className="lede">Ferret checked every order that holds {reach}. This is the worst one left. It costs the store {cents(hole.lost)}.</p>
            : <p className="lede">Ferret found no order that costs the store money, but it can’t promise that about many orders together{result.missing.length ? ' until the store has:' : '.'}</p>}
          {!result.proven && hole && holes && <Bill story={holes} />}
          {!result.proven && result.missing.length > 0 && <ul className="plain">{result.missing.map((m) => <li key={m}>{tidy(m)}</li>)}</ul>}
          <dl>
            <div><dt>Shopping baskets checked</dt><dd>{n(result.baskets)}</dd></div>
            <div><dt>Ways to pay for them and return things</dt><dd>{n(result.orders)}</dd></div>
          </dl>
          {room && <p className="map-how">Each sheet is a pair of products. Each square on it is one shopping basket. {changed && when === 'after' ? <>The <b className="is-held">yellow</b> ones cost the store money until a rule stopped them.</> : <>A <b className="red">red stack</b> costs the store money, and a taller one costs more.</>} Tap one to see how.</p>}
        </div>
        {room && <div className="land-top" {...touched}>{near !== null && <button type="button" className="quiet" onClick={back}>All pairs</button>}{tabs}{tells}</div>}
        {room && near !== null && basket && <div className="land-story" role="status">{basket}</div>}
      </div>

      {!failed && pair && (
        <div className="promise-map" {...touched}>
          {!room && <div className="map-top">{tabs}{tells}</div>}
          {(!inRoom || !room) && <div className="map-big">
            <div className="map-frame">
              <span className="map-y">{pair[1].name}, up to {n((slice?.down ?? 1) - 1)}</span>
              <button type="button" className="map-field" onClick={tap} onKeyDown={keys} aria-label={field}>
                {slice && <Dots slice={slice} top={top} spare={spare} at={at} big />}
              </button>
              <span className="map-x">{pair[0].name}, up to {n((slice?.across ?? 1) - 1)}</span>
            </div>
            <div className="map-story" role="status">
              {basket || <p>Each dot is one basket: more {pair[0].name} to the right, more {pair[1].name} going up. <b className="red">Red</b> costs the store money, and a bigger dot costs more. Tap one to see how.</p>}
            </div>
          </div>}
          <ul className="map-all">
            {(all ? order : order.slice(0, FIRST)).map((p) => {
              const s = maps.get(key(p, when)), red = s ? redOf(s, spare) : 0;
              return <li key={key(p, when)}><button type="button" aria-pressed={p === pair && (chosen !== null || !room)} onClick={() => { setChosen(key(p, 'after')); if (room && order.indexOf(p) < FIRST) map.current?.scrollIntoView({ block: 'nearest', behavior: still ? 'auto' : 'smooth' }); }}>
                <span className="map-small">{s && <Dots slice={s} top={top} spare={spare} />}</span>
                <span>{p[0].name} + {p[1].name}</span><span className="sr">{s ? `, ${red ? `${n(red)} of ${n(s.lost.length)} baskets red` : 'none red'}` : ''}</span>
              </button></li>;
            })}
          </ul>
          {pairs.length > FIRST && <button type="button" className="quiet" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${pairs.length} pairs`}</button>}
        </div>
      )}

      {result.proven && (caught?.[0] || source?.check || onDownload) && (
        <div className="promise-more">
          {caught?.[0] && (
            <div className="promise-caught">
              <h3>{caught.length === 1 ? 'Only the proof caught this one.' : `Only the proof caught ${caught.length} orders. This is the worst.`}</h3>
              <p>Ferret’s own attack missed it. The Fixer agent wrote its last rules because of it.</p>
              <div className="nose-bill">
                <ol>{caught[0].receipt.map((l, i) => <li key={i}><span>{tidy(l.text)}</span><b>{cashText(l.cash, l.text)}</b></li>)}</ol>
                <p className="is-lost"><b>The store lost {money(caught[0].amount)}, before those rules.</b></p>
              </div>
            </div>
          )}
          {(source?.check || onDownload) && (
            <div className="promise-check">
              <h3>You don’t have to trust Ferret.</h3>
              <p>A second program, which shares no code with the first, can check the proof.</p>
              <div className="heist-more">
                {source?.check && <button type="button" className="quiet" onClick={check} disabled={checked === 'running'}>{checked === 'running' ? 'Checking' : 'Check the proof here'}</button>}
                {onDownload && <button type="button" className="quiet" onClick={onDownload}>Download the proof</button>}
              </div>
              <p role="status">{checked && (checked === 'running' ? 'The second program is going through every order.' : checked === 'failed' ? 'The second program could not run in this browser.'
                : checked.ok ? <><b>It agrees.</b> It checked {n(checked.orders)} orders in {checked.ms < 100 ? 'under a tenth of a second' : `${(checked.ms / 1000).toFixed(1)} seconds`} on this device.</>
                : <><b className="red">It does not agree.</b> {checked.reasons[0]}</>)}</p>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
