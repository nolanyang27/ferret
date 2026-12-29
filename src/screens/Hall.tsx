import { useEffect, useRef, useState } from 'react';
import { drawFlat } from './hall/flat';
import type { Picture, Showing } from './hall/scene';
import { useNear } from './useNear';
import { useReducedMotion } from './usePlayback';

interface Props {
  showing: Showing;
  /** What the picture shows, in words. */
  label: string;
  onPick?: (order: number) => void;
  /** Further down the page: nothing is made until someone is close to it. */
  later?: boolean;
}

/** The room where every order hangs. The 3D part loads after the words, and a device without 3D graphics gets the same room drawn flat. */
export function Hall({ showing, label, onPick, later }: Props) {
  const box = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), picture = useRef<Picture | null>(null);
  const live = useRef(showing);
  const still = useReducedMotion();
  const [flat, setFlat] = useState(false);
  live.current = showing;
  const near = useNear(box, !later);

  useEffect(() => {
    const el = box.current, c = canvas.current;
    if (!el || !c || !near) return;
    let on = true, made: Picture | null = null;
    let tall = 0;
    const watch = new ResizeObserver(() => {
      const h = el.clientHeight, jump = tall > 0 && Math.abs(h - tall) > tall * 0.08;
      tall = h; made?.size(el.clientWidth, h);
      // On a phone each part of the run has a room of another height. The new one comes up softly instead of snapping in.
      if (jump && !still) c.animate([{ opacity: 0.15 }, { opacity: 1 }], { duration: 420, easing: 'ease-out' });
    });
    let seen = true;
    const rest = () => made?.rest(!seen || document.hidden);
    const view = new IntersectionObserver(([e]) => { seen = e?.isIntersecting ?? true; rest(); });
    const font = Promise.race([Promise.all(['560 46px Archivo', '740 74px Archivo'].map((f) => document.fonts.load(f))), new Promise((r) => setTimeout(r, 2500))]).catch(() => {});
    const scene = flat ? null : import('./hall/scene').catch(() => null);
    void Promise.all([scene, font]).then(([deep]) => {
      if (!on) return;
      if (flat) made = drawFlat(c);
      else try { made = deep!.draw3d(c, { small: matchMedia('(max-width: 900px), (pointer: coarse)').matches, still, onSlow: () => setFlat(true) }); } catch { setFlat(true); return; }
      picture.current = made;
      made.size(el.clientWidth, el.clientHeight);
      made.show(live.current);
      watch.observe(el); view.observe(el); document.addEventListener('visibilitychange', rest);
    });
    return () => { on = false; watch.disconnect(); view.disconnect(); document.removeEventListener('visibilitychange', rest); made?.close(); picture.current = null; };
  }, [flat, still, near]);

  const { wall, lost, tried, night, shot, slip, stray, proven, tapes } = showing;
  const hung = tapes?.map((t) => t.text + t.state).join();
  useEffect(() => { picture.current?.show(live.current); }, [wall, lost, tried, night, shot, slip?.id, slip?.step, stray, proven, hung]);

  const spot = (e: React.MouseEvent) => { const b = box.current!.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top] as const; };
  return (
    <div ref={box} className={`hall ${onPick ? 'can-pick' : ''}`} onPointerMove={(e) => { if (e.pointerType === 'mouse') { const [x, y] = spot(e); picture.current?.lean(x / e.currentTarget.clientWidth - 0.5, y / e.currentTarget.clientHeight - 0.5); } }}
      onClick={onPick && ((e) => { const i = picture.current?.at(...spot(e)); if (i !== null && i !== undefined) onPick(i); })}>
      <canvas ref={canvas} key={flat ? 'flat' : 'deep'} role="img" aria-label={label} />
    </div>
  );
}
