import { useEffect, useRef } from 'react';
import type { Leak } from './core-types';
import { Price, money } from './money';
import { tidy } from './view';

/** The theft as the store's own receipt, printed one step at a time. */
export function Receipt({ leak, step, refused, closed = false }: { leak: Leak; step: number; refused?: string | null; closed?: boolean }) {
  const last = leak.receipt.at(-1);
  const storeMoney = last !== undefined && last.cashTotal !== leak.netPaid;
  const total = leak.receipt.length;
  const over = step > total;
  // A long theft gets tighter lines, and the list follows the newest one.
  const long = total > 4;
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const el = list.current;
    const at = el?.children[Math.min(step, total) - 1] as HTMLElement | undefined;
    if (long && el && at) el.scrollTo({ top: over ? 0 : at.offsetTop - el.clientHeight + at.offsetHeight + 60, behavior: 'smooth' });
  }, [step, long, over, total]);
  return (
    <div className={`receipt ${long ? 'is-long' : ''}`} aria-live="polite">
      <ol ref={list} tabIndex={long ? 0 : undefined} aria-label={long ? `The theft, ${total} steps` : undefined}>
        {leak.receipt.map((l, i) => (
          <li key={i} className={i < step ? 'is-printed' : ''} aria-hidden={i >= step}>
            <span className="r-text">{tidy(l.text)}</span>
            <span className="r-cash">{l.cash === 0 ? 'no charge' : l.cash > 0 ? money(l.cash) : `${money(-l.cash)} back`}</span>
            {l.discounts.map((d) => (
              <span key={d.rule} className="r-note">{d.name} takes off {money(d.amount)}</span>
            ))}
            {l.giftCardBalance > 0 && <span className="r-note">Now holds {money(l.giftCardBalance)} in gift cards</span>}
            {l.points > 0 && <span className="r-note">Now holds {l.points.toLocaleString('en-US')} points</span>}
          </li>
        ))}
        {refused && <li className="is-printed"><span className="r-text">Return refused</span><span className="r-note">{tidy(refused)}</span></li>}
      </ol>
      <dl className={over ? 'is-printed' : ''} aria-hidden={!over}>
        <div className={storeMoney ? undefined : 'r-paid'}><dt>{storeMoney ? 'Paid' : 'Paid in the end'}</dt><dd>{money(storeMoney ? last.cashTotal : leak.netPaid)}</dd></div>
        {storeMoney && <div><dt>{last.giftCardBalance > 0 ? last.points > 0 ? 'Holds in gift cards and points' : 'Holds in gift cards' : 'Holds in points'}</dt><dd>{money(last.cashTotal - leak.netPaid)}</dd></div>}
        {!closed && <div><dt>{storeMoney ? 'Should have paid for what they keep' : 'Should have paid'}</dt><dd>{money(leak.shouldPay)}</dd></div>}
        <div className={leak.amount > 0 ? 'r-loss' : 'r-even'}><dt>Your store loses, each time{leak.smallest !== undefined && <small>Under a dollar, so it only pays when it’s done over and over</small>}</dt><dd><Price cents={leak.amount} /></dd></div>
      </dl>
    </div>
  );
}
