import type { Leak } from './core-types';
import { Price, money } from './money';
import { tidy } from './view';

/** The theft as the store's own receipt, printed one step at a time. */
export function Receipt({ leak, step, refused, closed = false }: { leak: Leak; step: number; refused?: string | null; closed?: boolean }) {
  const last = leak.receipt.at(-1);
  const storeMoney = last !== undefined && last.cashTotal !== leak.netPaid;
  const total = leak.receipt.length;
  const over = step > total;
  return (
    <div className="receipt" aria-live="polite">
      <ol>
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
        <div><dt>{storeMoney ? 'Paid, minus the store money they hold' : 'Paid in the end'}</dt><dd>{money(leak.netPaid)}</dd></div>
        {!closed && <div><dt>Should have paid</dt><dd>{money(leak.shouldPay)}</dd></div>}
        <div className={leak.amount > 0 ? 'r-loss' : 'r-even'}><dt>Your store loses, each time</dt><dd><Price cents={leak.amount} /></dd></div>
      </dl>
    </div>
  );
}
