import { useEffect, useRef } from 'react';
import type { Basket, Land as Shown, Relief } from './hall/relief';
import { useNear } from './useNear';
import { useReducedMotion } from './usePlayback';

interface Props {
  /** null until every basket has been worked out. */
  land: Shown | null;
  label: string;
  /** What the picked basket can take, for the tag above it. */
  tag: string;
  onPick: (b: Basket | null) => void;
  onKeyDown?: (e: React.KeyboardEvent) => void;
  /** This device can't draw it. */
  onFlat: () => void;
}

/** Every basket the prover went through, as a landscape to look over and to touch. */
export function Land({ land, label, tag, onPick, onKeyDown, onFlat }: Props) {
  const box = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), mark = useRef<HTMLSpanElement>(null), picture = useRef<Relief | null>(null);
  const still = useReducedMotion();
  const now = useRef({ land, onFlat });
  now.current = { land, onFlat };
  const near = useNear(box);
  useEffect(() => {
    const el = box.current, c = canvas.current;
    if (!el || !c || !near) return;
    let on = true, made: Relief | null = null, seen = true;
    const rest = () => made?.rest(!seen || document.hidden);
    const watch = new ResizeObserver(() => made?.size(el.clientWidth, el.clientHeight)), view = new IntersectionObserver(([e]) => { seen = e?.isIntersecting ?? true; rest(); });
    const font = Promise.race([document.fonts.load('640 60px Archivo'), new Promise((r) => setTimeout(r, 2500))]).catch(() => {});
    void Promise.all([import('./hall/relief').catch(() => null), font]).then(([deep]) => {
      if (!on) return;
      try {
        made = deep!.drawRelief(c, { small: matchMedia('(max-width: 900px), (pointer: coarse)').matches, still, onSlow: () => now.current.onFlat(), onSpot: (p) => {
          const m = mark.current; if (!m) return;
          m.style.opacity = p ? '1' : '0'; if (p) m.style.transform = `translate(${p.x.toFixed(1)}px, ${(p.y - 14).toFixed(1)}px) translate(-50%, -100%)`;
        } });
      } catch { now.current.onFlat(); return; }
      picture.current = made;
      made.size(el.clientWidth, el.clientHeight);
      if (now.current.land) made.show(now.current.land);
      watch.observe(el); view.observe(el); document.addEventListener('visibilitychange', rest);
    });
    return () => { on = false; watch.disconnect(); view.disconnect(); document.removeEventListener('visibilitychange', rest); made?.close(); picture.current = null; };
  }, [still, near]);
  const { sheets, when, close, pick, rules } = land ?? {};
  useEffect(() => { if (now.current.land) picture.current?.show(now.current.land); }, [sheets, when, close, pick?.x, pick?.y, pick?.sheet, rules]);
  const spot = (e: React.MouseEvent) => { const b = box.current!.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top] as const; };
  return (
    <div ref={box} className="land" onPointerMove={(e) => { if (e.pointerType === 'mouse') { const [x, y] = spot(e); picture.current?.lean(x / e.currentTarget.clientWidth - 0.5, y / e.currentTarget.clientHeight - 0.5); } }}>
      <canvas ref={canvas} aria-hidden="true" />
      <button type="button" className="land-field" tabIndex={onKeyDown ? 0 : -1} aria-label={label} onKeyDown={onKeyDown} onClick={(e) => { if (e.detail) onPick(picture.current?.at(...spot(e)) ?? null); }} />
      <span ref={mark} className="land-tag" aria-hidden="true" hidden={!tag}>{tag}</span>
    </div>
  );
}
