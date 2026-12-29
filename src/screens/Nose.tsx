import { useEffect, useMemo, useRef, useState } from 'react';
import { cashText, money } from './money';
import type { Ending, InsideSource, Layer, PlanStory } from './inside-types';
import { Room } from './Room';
import { tidy } from './view';
import { useReducedMotion } from './usePlayback';
import { useSize } from './Wall';

const n = (x: number) => x.toLocaleString('en-US');
const nth = (x: number) => `${n(x)}${x % 100 > 10 && x % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][x % 10] ?? 'th'}`;
type By = 'network' | 'plain';

/** The best few by either way of picking. The network's own list comes with the step. */
function best(l: Layer, by: By, width: number): Int32Array {
  if (by === 'network') return l.kept;
  return Int32Array.from([...l.plain.keys()].sort((a, b) => l.plain[b]! - l.plain[a]!).slice(0, width));
}

interface Column { x: Float32Array; y: Float32Array; best: Int32Array; cut: number }
interface Chart { columns: Column[]; top: number; dot: number }

const PAD = { top: 26, bottom: 30, left: 46, right: 10 };

/** Each step is a column. A plan hangs as high as its score, and plans with about the same score stand side by side. */
function arrange(layers: Layer[], by: By, w: number, h: number, steps: number, width: number): Chart {
  const top = Math.max(1, ...layers.map((l) => (by === 'network' ? l.guess : l.plain).reduce((a, b) => Math.max(a, b), 0))) * 1.04;
  const wide = (w - PAD.left - PAD.right) / steps;
  const dot = wide > 90 ? 3 : 2;
  const big = wide > 90 ? 6 : 4;
  const columns = layers.map((l, s): Column => {
    const score = by === 'network' ? l.guess : l.plain;
    const x = new Float32Array(score.length), y = new Float32Array(score.length);
    // Nothing goes on after the last step.
    const chosen = l.step < steps ? best(l, by, width) : new Int32Array(0);
    const went = new Set(chosen);
    const mid = PAD.left + wide * (s + 0.5);
    const place = (ids: number[], size: number) => {
      const rows = new Map<number, number[]>();
      for (const i of ids) { const r = Math.round(((1 - score[i]! / top) * (h - PAD.top - PAD.bottom)) / size); rows.set(r, [...(rows.get(r) ?? []), i]); }
      // One spacing for the whole step, so a bulge really means more plans.
      const gap = Math.min(size, (wide * 0.92) / Math.max(1, ...[...rows.values()].map((row) => row.length)));
      for (const [r, row] of rows) {
        row.forEach((i, k) => { x[i] = mid + (k - (row.length - 1) / 2) * gap; y[i] = PAD.top + r * size; });
      }
    };
    place([...score.keys()].filter((i) => !went.has(i)), dot);
    place([...chosen], big);
    return { x, y, best: chosen, cut: chosen.length ? PAD.top + (1 - score[chosen.at(-1)!]! / top) * (h - PAD.top - PAD.bottom) + big / 2 : -1 };
  });
  return { columns, top, dot };
}

interface Pick { step: number; i: number }

interface BoardProps { layers: Layer[]; by: By; steps: number; width: number; path: number[]; picked: Pick | null; onPick?: (p: Pick) => void; label: string }

const COLUMN = 520;
const SWAP = 800;

function NoseBoard({ layers, by, steps, width, path, picked, onPick, label }: BoardProps) {
  const [ref, { w, h }] = useSize<HTMLDivElement>();
  const canvas = useRef<HTMLCanvasElement>(null);
  const still = useReducedMotion();
  const chart = useMemo(() => (w > 0 && h > 0 ? arrange(layers, by, w, h, steps, width) : null), [layers, by, w, h, steps, width]);
  /** When each column came in, so a quick search is still shown one step at a time. */
  const born = useRef<number[]>([]);
  const was = useRef<{ chart: Chart | null; by: By; swapped: number; w: number; h: number }>({ chart: null, by, swapped: -1e9, w: 0, h: 0 });
  const ended = useRef(0);
  if (layers.length < born.current.length) { born.current = []; ended.current = 0; }

  useEffect(() => {
    const c = canvas.current;
    const g = c?.getContext('2d');
    if (!c || !g || !chart) return;
    const dpr = Math.min(3, Math.max(1, devicePixelRatio));
    c.width = w * dpr;
    c.height = h * dpr;
    const now = performance.now();
    while (born.current.length < layers.length) born.current.push(still ? -1e9 : Math.max(now, (born.current.at(-1) ?? -1e9) + COLUMN));
    if (path.length && !ended.current) ended.current = still ? -1e9 : Math.max(now, (born.current.at(-1) ?? now) + COLUMN);
    const before = was.current;
    const swap = before.by !== by && before.w === w && before.h === h && before.chart ? before.chart : null;
    const began = swap && !still ? now : -1e9;
    was.current = { chart, by, swapped: began, w, h };
    const css = getComputedStyle(c);
    const color = (name: string) => css.getPropertyValue(name).trim();
    const [dim, line, ink, soft, red] = [color('--peg-tried'), color('--line'), color('--ink'), color('--muted'), color('--peg-loss')];
    const wide = (w - PAD.left - PAD.right) / steps;
    const { columns, top, dot } = chart;
    const big = wide > 90 ? 5 : 3.4;
    let id = 0;
    const draw = (t: number) => {
      const k = Math.min(1, (t - began) / SWAP);
      const ease = 1 - (1 - k) ** 3;
      const at = (s: number, i: number): [number, number] => {
        const c1 = columns[s]!, c0 = swap?.columns[s];
        return c0 && k < 1 ? [c0.x[i]! + (c1.x[i]! - c0.x[i]!) * ease, c0.y[i]! + (c1.y[i]! - c0.y[i]!) * ease] : [c1.x[i]!, c1.y[i]!];
      };
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      // Money up the side.
      g.font = `500 13px ${css.fontFamily}`;
      g.textBaseline = 'middle';
      const each = top > 24_000 ? 10_000 : top > 9_000 ? 5_000 : 2_500;
      for (let v = 0; v <= top; v += each) {
        const y = PAD.top + (1 - v / top) * (h - PAD.top - PAD.bottom);
        g.strokeStyle = line; g.lineWidth = 1; g.beginPath(); g.moveTo(PAD.left, y); g.lineTo(w - PAD.right, y); g.stroke();
        g.fillStyle = soft; g.textAlign = 'right'; g.fillText(money(v), PAD.left - 8, y);
      }
      g.textAlign = 'center';
      for (let s = 0; s < steps; s++) { g.fillStyle = s < columns.length ? ink : soft; g.fillText(wide > 70 ? `Step ${s + 1}` : `${s + 1}`, PAD.left + wide * (s + 0.5), h - 11); }

      const age = (s: number) => Math.max(0, Math.min(1, (t - born.current[s]!) / COLUMN));
      // Which plan grew from which.
      if (by === 'network') for (let s = 1; s < columns.length; s++) {
        const a = age(s);
        if (!a) continue;
        g.strokeStyle = ink; g.globalAlpha = 0.2 * a; g.lineWidth = 1; g.beginPath();
        for (const i of s < steps - 1 ? columns[s]!.best : path.slice(-1)) { const p = layers[s]!.from[i]!; if (p < 0) continue; const [x0, y0] = at(s - 1, p), [x1, y1] = at(s, i); g.moveTo(x0, y0); g.bezierCurveTo((x0 + x1) / 2, y0, (x0 + x1) / 2, y1, x1, y1); }
        g.stroke();
      }
      g.globalAlpha = 1;
      columns.forEach((col, s) => {
        const a = age(s);
        if (!a) return;
        const fall = PAD.top + a * (h - PAD.top) * 1.1;
        g.fillStyle = dim;
        for (let i = 0; i < col.x.length; i++) { const [x, y] = at(s, i); if (y < fall) g.fillRect(x - dot / 2 + 0.5, y - dot / 2 + 0.5, dot - 1, dot - 1); }
        if (a >= 0.6 && col.cut >= 0) {
          g.fillStyle = ink;
          for (const i of col.best) { const [x, y] = at(s, i); g.beginPath(); g.arc(x, y, big / 2, 0, 7); g.fill(); }
          g.strokeStyle = ink; g.globalAlpha = 0.65; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(PAD.left + wide * s + 4, col.cut); g.lineTo(PAD.left + wide * (s + 1) - 4, col.cut); g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
        }
      });

      // The theft that won, drawn last so nothing hides it.
      const run = path.length ? Math.max(0, Math.min(1, (t - ended.current) / 1400)) * (path.length - 1) : 0;
      if (path.length && t >= ended.current) {
        g.strokeStyle = red; g.lineWidth = 3; g.lineJoin = 'round'; g.beginPath();
        path.forEach((i, s) => {
          if (s > Math.ceil(run)) return;
          const [x1, y1] = at(s, i);
          if (!s) return g.moveTo(x1, y1);
          const [x0, y0] = at(s - 1, path[s - 1]!);
          const f = Math.min(1, run - s + 1);
          g.lineTo(x0 + (x1 - x0) * f, y0 + (y1 - y0) * f);
        });
        g.stroke();
        let right = -1, level = 0;
        path.forEach((i, s) => {
          if (s > run) return;
          const [x, y] = at(s, i);
          const inside = columns[s]!.best.includes(i) || s === steps - 1;
          g.beginPath(); g.arc(x, y, big + 1, 0, 7); g.fillStyle = inside ? red : color('--wall'); g.fill();
          g.lineWidth = 2.5; g.strokeStyle = inside ? '#fff' : red; g.stroke();
          const text = money(layers[s]!.taken[i]!);
          if (wide > 70 && k === 1) {
            g.font = `700 14px ${css.fontFamily}`;
            const half = g.measureText(text).width / 2 + 6;
            let ty = Math.max(12, y - 22);
            // Under the dot when the last label is in the way.
            if (x - half < right + 3 && Math.abs(ty - level) < 22) ty = y + 24;
            [right, level] = [x + half, ty];
            g.fillStyle = '#c8140a'; g.beginPath(); g.roundRect(x - half, ty - 10, half * 2, 20, 3); g.fill();
            g.fillStyle = '#fff'; g.fillText(text, x, ty + 0.5);
          }
        });
      }
      if (picked && columns[picked.step - 1]) {
        const [x, y] = at(picked.step - 1, picked.i);
        g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.arc(x, y, 12, 0, 7); g.stroke();
      }
      if (k < 1 || (columns.length > 0 && age(columns.length - 1) < 1) || (path.length > 0 && run < path.length - 1)) id = requestAnimationFrame(draw);
    };
    draw(now);
    return () => cancelAnimationFrame(id);
  }, [chart, layers, by, w, h, steps, path, picked, still]);

  const pick = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!chart || !onPick) return;
    const box = e.currentTarget.getBoundingClientRect();
    const [px, py] = [e.clientX - box.left, e.clientY - box.top];
    const wide = (w - PAD.left - PAD.right) / steps;
    const s = Math.max(0, Math.min(chart.columns.length - 1, Math.floor((px - PAD.left) / wide)));
    const col = chart.columns[s];
    if (!col) return;
    let near = Infinity, got = -1;
    const bright = new Set(col.best);
    for (let i = 0; i < col.x.length; i++) {
      // The winning theft and the ones that went on are easier to hit.
      const d = ((col.x[i]! - px) ** 2 + (col.y[i]! - py) ** 2) * (path[s] === i ? 0.15 : bright.has(i) ? 0.5 : 1);
      if (d < near) { near = d; got = i; }
    }
    if (got >= 0) onPick({ step: s + 1, i: got });
  };
  return <div className="nose-board" ref={ref}><canvas ref={canvas} role="img" aria-label={label} onPointerDown={onPick ? pick : undefined} className={onPick ? 'can-pick' : undefined} /></div>;
}

/** One half-finished plan: its receipt, both opinions of it, and what the network was looking at. */
function Plan({ story, step, steps, width }: { story: PlanStory; step: number; steps: number; width: number }) {
  const last = step === steps;
  const top = Math.max(1, ...story.clues.map((c) => Math.abs(c.without - story.guess)));
  return (
    <div className="nose-plan" aria-live="polite">
      <h3>After step {step}</h3>
      <dl className="nose-two">
        <div><dt>Taken so far</dt><dd className={story.taken ? 'red' : undefined}>{money(story.taken)}</dd></div>
        <div><dt>The network’s guess</dt><dd>{money(story.guess)}</dd></div>
      </dl>
      <ul className="nose-place">
        <li><b>{nth(story.place.network)}</b> of {n(story.place.of)} for the network. {last ? 'This was the last step.' : story.went ? 'It went on.' : 'It was dropped.'}</li>
        <li><b>{nth(story.place.plain)}</b> for the simple formula.{!last && (story.place.plain > width ? ' It would have been dropped.' : ' It would have gone on.')}</li>
      </ul>
      <div className="nose-bill">
        <ol>{story.steps.map((s, i) => <li key={i}><span>{tidy(s.text)}</span><b>{cashText(s.cash, s.text)}</b></li>)}</ol>
      </div>
      <h4>What the network looks at</h4>
      <p className="small">Cover up one part of the plan and the guess moves. A longer bar moves it more.</p>
      <ul className="clues">
        {story.clues.map((c) => {
          const by = c.without - story.guess;
          return <li key={`${c.kind}${c.name}`}><span>{tidy(c.name)}</span><i style={{ ['--h' as string]: Math.abs(by) / top }} /><b>{by === 0 ? 'no change' : `${money(Math.abs(by))} ${by < 0 ? 'lower' : 'higher'}`}</b></li>;
        })}
      </ul>
    </div>
  );
}

interface Props { source: InsideSource; steps: number; /** What the run itself took. The replay is only shown if it agrees. */ loss: number; onClose: () => void }

/** The Shopper's long game from the inside. It really runs again while you watch. */
export function Nose({ source, steps, loss, onClose }: Props) {
  const [layers, setLayers] = useState<Layer[]>([]);
  const [end, setEnd] = useState<Ending | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [by, setBy] = useState<By>('network');
  const [picked, setPicked] = useState<Pick | null>(null);
  const [story, setStory] = useState<{ at: Pick; plan: PlanStory } | null>(null);
  const [race, setRace] = useState<{ loss: number; tried: number } | null>(null);
  useEffect(() => {
    let on = true;
    setLayers([]);
    source.open((l) => on && setLayers((all) => [...all, l])).then((e) => {
      if (!on) return;
      if (e.loss !== loss) return setFailed('This replay came out different from the run, so it isn’t shown.');
      setEnd(e);
    }, () => on && setFailed('The search could not be played again in this browser.'));
    return () => { on = false; };
  }, [source, loss]);
  const width = end?.width ?? 24;
  const path = useMemo(() => end?.path ?? [], [end]);
  /** Where the winning theft stands for the plain rule at each step. */
  const plainPlace = useMemo(() => path.map((i, s) => { const p = layers[s]!.plain; let k = 1; for (const x of p) if (x > p[i]!) k++; return k; }), [path, layers]);
  const turn = plainPlace.findIndex((p, s) => p > width && s < steps - 1);

  const show = async (p: Pick) => { setPicked(p); const plan = await source.plan(p.step, p.i).catch(() => null); if (plan) setStory({ at: p, plan }); };
  useEffect(() => {
    // Start on the step that tells the two apart, or halfway.
    if (!end) return;
    let on = true;
    const s = turn >= 0 ? turn : Math.min(path.length - 1, 3);
    // The plain rule gets its turn once there is something to read.
    void (path.length ? show({ step: s + 1, i: path[s]! }) : Promise.resolve()).then(() => source.race()).then((r) => on && setRace(r), () => {});
    return () => { on = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the search ends
  }, [end]);
  const thrownAway = () => {
    // The one with the most in its pocket that still wasn't followed.
    const s = picked?.step && picked.step < steps ? picked.step - 1 : 3;
    const l = layers[s];
    if (!l) return;
    const went = new Set(l.kept);
    let i = -1;
    for (let k = 0; k < l.taken.length; k++) if (!went.has(k) && (i < 0 || l.taken[k]! > l.taken[i]!)) i = k;
    if (i >= 0) show({ step: s + 1, i });
  };

  const looked = layers.reduce((sum, l) => sum + l.guess.length, 0);
  const says = failed ? failed
    : !end ? (layers.length ? `Step ${layers.length} of ${steps} is done. ${n(layers.at(-1)!.tried)} plans tried.` : 'Trying the first step.')
    : by === 'network' ? `${n(end.tried)} plans tried in ${(end.ms / 1000).toFixed(1)} seconds on this device, just now. The red line is the theft that took ${money(end.loss)}.`
    : turn >= 0 ? `The simple formula puts this theft ${nth(plainPlace[turn]!)} at step ${turn + 1}. Only ${width} go on, so it would have been lost there. Hollow dots mark where the formula drops it.`
    : 'The simple formula would have followed this theft too.';
  return (
    <Room title={`How Ferret found ${money(loss)}`} onClose={onClose}>
      <div className="nose">
        <div className="nose-main">
          <p className="lede">Each dot is a half-finished theft. The higher the dot, the more money {by === 'network' ? 'Ferret’s network thinks it can take by the end' : 'the simple formula gives it: money taken so far, plus half the gift cards and points in hand'}. After each step, only the best {width} go on. Red labels show the money already taken.</p>
          <div className="nose-bar">
            <div className="tabs" role="group" aria-label="Who picks">
              <button type="button" aria-pressed={by === 'network'} onClick={() => setBy('network')}>Ferret’s network picks</button>
              <button type="button" aria-pressed={by === 'plain'} disabled={!end} onClick={() => setBy('plain')}>A simple formula picks</button>
            </div>
            <p role="status">{says}</p>
          </div>
          {!failed && <NoseBoard layers={layers} by={by} steps={steps} width={width} path={path} picked={picked} onPick={end ? show : undefined} label={`${n(looked)} half-finished plans in ${layers.length} steps.`} />}
          {end && (
            <div className="nose-foot">
              <div className="nose-steps" role="group" aria-label="The winning theft, step by step">
                <span>Follow the theft</span>
                {path.map((i, s) => <button key={s} type="button" aria-label={`Step ${s + 1}`} aria-pressed={picked?.step === s + 1 && picked.i === i} onClick={() => show({ step: s + 1, i })}>{s + 1}</button>)}
              </div>
              <button type="button" className="quiet" onClick={thrownAway}>Show one it dropped</button>
              {race && <p className="small">With the same number of tries, the network’s search takes {money(end.loss)} here and the simple formula’s takes {money(race.loss)}.</p>}
            </div>
          )}
        </div>
        <aside className="nose-side" tabIndex={0} aria-label="The plan you picked">
          {story ? <Plan story={story.plan} step={story.at.step} steps={steps} width={width} />
            : <div className="nose-wait"><h3>The search is running again.</h3><p>This is the real one, not a recording. When it’s done, tap any dot to see its receipt and what the network was looking at.</p></div>}
          {end && <p className="small nose-note">Ferret’s small neural network has {n(end.weights)} weights and was trained on made-up stores. It only says where to look next. The checkout engine decides what counts as a theft.</p>}
        </aside>
      </div>
    </Room>
  );
}
