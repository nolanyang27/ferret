import { useState } from 'react';
import type { NormalOrder } from './core-types';
import { money } from './money';
import { tidy } from './view';

interface Props {
  orders: NormalOrder[];
  /** How many normal orders were rung up in all. */
  total: number;
  /** The Cashier's own sentence, with the count in it. */
  title: string;
}

const MAX_TAGS = 60;

/** Every normal order as a price tag on the wall. Any that changed turn red and swing. */
export function OrdersWall({ orders, total, title }: Props) {
  const [picked, setPicked] = useState<string | null>(null);
  const shown = orders.slice(0, MAX_TAGS);
  const blanks = Math.max(0, Math.min(MAX_TAGS, total) - shown.length);
  const moved = (o: NormalOrder) => o.before !== o.after;
  const up = (o: NormalOrder) => o.after > o.before;
  const open = shown.find((o) => o.id === picked) ?? shown.find(moved) ?? shown[0];
  return (
    <div className="orders">
      <div className="orders-head">
        <h2>
          {title}
        </h2>
        <p>
          {open
            ? <>{tidy(open.text)}: {money(open.before)} before, {up(open) ? <b className="bad">{money(open.after)} after</b> : <>{money(open.after)} after</>}.</>
            : 'Each tag is one simulated customer who isn’t trying any tricks.'}
        </p>
      </div>
      <ul>
        {shown.map((o, i) => (
          <li key={o.id} style={{ ['--i' as string]: i }}>
            <button type="button" className={`otag ${up(o) ? 'is-moved' : moved(o) ? 'is-less' : ''} ${open?.id === o.id ? 'is-open' : ''}`}
              onClick={() => setPicked(o.id)}>
              <span className="sr">{o.text}: </span>
              {moved(o) ? <><s>{money(o.before)}</s><b>{money(o.after)}</b></> : <b>{money(o.before)}</b>}
            </button>
          </li>
        ))}
        {Array.from({ length: blanks }, (_, i) => (
          <li key={`b${i}`} aria-hidden="true" style={{ ['--i' as string]: shown.length + i }}><span className="otag is-blank" /></li>
        ))}
      </ul>
      <p className="orders-foot"><span>Simulated from this store’s own products and rules.{total > MAX_TAGS && ` Showing ${Math.min(MAX_TAGS, shown.length + blanks)} of ${total.toLocaleString('en-US')}.`}</span></p>
    </div>
  );
}
