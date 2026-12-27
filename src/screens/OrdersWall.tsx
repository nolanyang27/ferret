import { useState } from 'react';
import type { NormalOrder } from './core-types';
import { money } from './money';

interface Props {
  orders: NormalOrder[];
  /** How many normal orders were rung up in all. */
  total: number;
  changedCount: number;
  pending?: boolean;
}

const MAX_TAGS = 60;

/** Every normal order as a price tag on the wall. Any that changed turn red and swing. */
export function OrdersWall({ orders, total, changedCount, pending = false }: Props) {
  const [picked, setPicked] = useState<string | null>(null);
  const shown = orders.slice(0, MAX_TAGS);
  const blanks = Math.max(0, Math.min(MAX_TAGS, total) - shown.length);
  const moved = (o: NormalOrder) => o.before !== o.after;
  const open = shown.find((o) => o.id === picked) ?? shown.find(moved) ?? shown[0];
  return (
    <div className={`orders ${pending ? 'is-pending' : ''}`}>
      <div className="orders-head">
        <h2>
          {pending ? 'Ringing up normal orders'
            : changedCount ? `${changedCount} of ${total} normal orders would cost something else`
            : `All ${total} normal orders cost the same`}
        </h2>
        <p>
          {open && !pending
            ? <>{open.text}: {money(open.before)} before, {moved(open) ? <b className="bad">{money(open.after)} after</b> : <>{money(open.after)} after</>}.</>
            : 'Each tag is one simulated customer who isn’t trying any tricks.'}
        </p>
      </div>
      <ul>
        {shown.map((o, i) => (
          <li key={o.id} style={{ ['--i' as string]: i }}>
            <button type="button" className={`otag ${moved(o) && !pending ? 'is-moved' : ''} ${open?.id === o.id && !pending ? 'is-open' : ''}`}
              onClick={() => setPicked(o.id)}>
              <span className="sr">{o.text}: </span>
              {moved(o) && !pending ? <><s>{money(o.before)}</s><b>{money(o.after)}</b></> : <b>{money(o.before)}</b>}
            </button>
          </li>
        ))}
        {Array.from({ length: blanks }, (_, i) => (
          <li key={`b${i}`} aria-hidden="true" style={{ ['--i' as string]: shown.length + i }}><span className="otag is-blank" /></li>
        ))}
      </ul>
      <p className="orders-foot"><span>Simulated from this store’s own products and rules.{total > MAX_TAGS && ` Showing ${MAX_TAGS} of ${total}.`}</span></p>
    </div>
  );
}
