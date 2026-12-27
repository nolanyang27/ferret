import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Basket, Leak, Product } from './core-types';
import { Goods, Mark, Shadow, artFor } from './art';
import { Price, money } from './money';
import { PACE } from './usePlayback';
import { bagsOf } from './view';

interface Props {
  products: Product[];
  leak?: Leak;
  /** 0: before the first step. n: after step n. More than the number of steps: the reveal. */
  step?: number;
  hunting?: boolean;
  /** Draw only the shadows, while the store loads. */
  loading?: boolean;
}

const MAX_ON_WALL = 8;

/** The shop wall, the shopper's bag, and everything that moves between them. */
export function ShopStage({ products, leak, step = 0, hunting = false, loading = false }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 800, h: 460 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const bags = useMemo(() => (leak ? bagsOf(leak.plan) : []), [leak]);
  const total = leak?.receipt.length ?? 0;
  const over = Boolean(leak) && step > total;
  const stolen = (leak?.amount ?? 0) > 0;
  const line = leak && step > 0 ? leak.receipt[Math.min(step, total) - 1] : undefined;
  const bag: Basket = step === 0 ? {} : over ? leak?.kept ?? {} : bags[step - 1] ?? {};

  // Products in the story always make it onto the wall.
  const wall = useMemo(() => {
    const used = new Set(bags.flatMap((b) => Object.keys(b)));
    return [...products].sort((a, b) => Number(used.has(b.id)) - Number(used.has(a.id))).slice(0, MAX_ON_WALL)
      .sort((a, b) => products.indexOf(a) - products.indexOf(b));
  }, [products, bags]);

  const small = size.w < 560;
  const pad = small ? 10 : 28;
  const boardW = size.w * (small ? 0.62 : 0.67) - pad;
  const top = small ? 10 : 18;
  const boardH = size.h - top - (small ? 56 : 84);
  const label = small ? 46 : 44;
  const minCol = small ? 68 : 116; // room for a name tag
  let cols = 1;
  let cell = 0;
  for (let c = 1; c <= Math.max(1, wall.length); c++) {
    if (c > 1 && boardW / c < minCol) break;
    const rows = Math.ceil(wall.length / c);
    const s = Math.min(boardW / c, boardH / rows - label);
    if (s > cell) { cell = s; cols = c; }
  }
  const item = Math.min(cell * 0.94, small ? 118 : 210);
  const rows = Math.max(1, Math.ceil(wall.length / cols));
  const bagX = pad + boardW + (small ? 6 : 20);
  const bagW = size.w - bagX - (small ? 8 : pad);
  const bagH = Math.min(size.h * 0.5, bagW * 1.12);

  const inBag = wall.filter((p) => (bag[p.id] ?? 0) > 0);
  const place = (p: Product, i: number) => {
    const home = {
      x: pad + (i % cols + 0.5) * (boardW / cols) - item / 2,
      y: Math.floor(i / cols) * (boardH / rows) + (boardH / rows - label - item) / 2 + top,
    };
    const k = inBag.indexOf(p);
    if (k < 0) return { home, now: home, scale: 1 };
    const n = inBag.length;
    const scale = Math.min(1, (bagW * (n === 1 ? 0.86 : 1.25 / n)) / item);
    const cx = bagX + bagW * (n === 1 ? 0.5 : (k + 0.5) / n);
    const y = size.h - bagH - item * scale * (over ? 0.93 : 0.52);
    return { home, now: { x: cx - item / 2, y: y - (item * (1 - scale)) / 2 }, scale };
  };

  const flying = line && line.cash !== 0 && !over ? line : undefined;
  const kept = leak ? wall.filter((p) => (leak.kept[p.id] ?? 0) > 0) : [];

  return (
    <div ref={ref} className={`shop ${hunting ? 'is-hunting' : ''} ${loading ? 'is-loading' : ''} ${leak ? 'is-playing' : ''}`}
      role="img" aria-label={describe(leak, step, total, over, kept)}>
      {wall.map((p, i) => {
        const { home } = place(p, i);
        const gone = (bag[p.id] ?? 0) > 0;
        return (
          <div key={p.id} className="peg" style={{ transform: `translate(${home.x}px, ${home.y}px)`, width: item }}>
            <Shadow art={artFor(p)} lost={over && gone && stolen} />
            {!loading && (
              <div className={`tag ${over && gone && stolen ? 'is-lost' : ''}`} style={{ maxWidth: boardW / cols - 5 }}>
                <span>{p.name.length > 24 ? `${p.name.slice(0, 23).trimEnd()}…` : p.name}</span> <b>{money(p.price)}</b>
              </div>
            )}
          </div>
        );
      })}

      <div className="bag bag-back" style={{ left: bagX, width: bagW, height: bagH }} />
      {!loading && wall.map((p, i) => {
        const { now, scale } = place(p, i);
        const held = bag[p.id] ?? 0;
        return (
          <div key={p.id} className="fly-x" style={{ transform: `translateX(${now.x}px)`, width: item }}>
            <div className="fly-y" style={{ transform: `translateY(${now.y}px) scale(${scale})` }}>
              <Goods art={artFor(p)} />
              {held > 1 && <span className="qty">{held}</span>}
            </div>
          </div>
        );
      })}
      <div className="bag bag-front" style={{ left: bagX, width: bagW, height: bagH }}>
        <Mark />
      </div>

      {!leak && !loading && products.length > wall.length && (
        <p className="more" style={{ left: pad }}>And {products.length - wall.length} more on the shelves</p>
      )}
      {leak && (
        <div className="till" style={{ left: pad, maxWidth: boardW }}>
          <span>{over ? 'Shopper paid' : 'Paid so far'}</span>
          <Price cents={line?.cashTotal ?? 0} />
        </div>
      )}
      {flying && (
        <div key={`${leak?.id}-${step}`} className={`bill ${flying.cash > 0 ? 'to-till' : 'to-bag'}`}
          style={{ ['--from-x' as string]: `${bagX + bagW / 2 - 50}px`, ['--to-x' as string]: `${pad + 90}px` }}>
          {money(Math.abs(flying.cash))}
        </div>
      )}
      <div className="shelf" />
    </div>
  );
}

/** Plays a whole story by itself, from the wall to the end. */
export function PlayedStage({ products, leak }: { products: Product[]; leak: Leak }) {
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (step > leak.receipt.length) return;
    const id = setTimeout(() => setStep((s) => s + 1), step === 0 ? 500 : PACE.theftStep);
    return () => clearTimeout(id);
  }, [step, leak]);
  return <ShopStage products={products} leak={leak} step={step} />;
}

function describe(leak: Leak | undefined, step: number, total: number, over: boolean, kept: Product[]): string {
  if (!leak || step === 0) return 'The store wall, with every product on its hook.';
  if (over) return `The shopper leaves with ${kept.map((p) => p.name).join(' and ') || 'the money'}, having paid ${money(leak.receipt[total - 1]?.cashTotal ?? 0)}.`;
  return leak.receipt[step - 1]?.text ?? '';
}
