import type { Leak } from './core-types';
import { Price, money } from './money';

/** The theft as the store's own receipt, printed one step at a time. */
export function Receipt({ leak, step }: { leak: Leak; step: number }) {
  const total = leak.receipt.length;
  const over = step > total;
  return (
    <div className="receipt" aria-live="polite">
      <ol>
        {leak.receipt.map((l, i) => (
          <li key={i} className={i < step ? 'is-printed' : ''} aria-hidden={i >= step}>
            <span className="r-text">{l.text}</span>
            <span className="r-cash">{l.cash === 0 ? 'no charge' : l.cash > 0 ? money(l.cash) : `${money(-l.cash)} back`}</span>
            {l.discounts.map((d) => (
              <span key={d.rule} className="r-note">{d.name} takes off {money(d.amount)}</span>
            ))}
          </li>
        ))}
      </ol>
      <dl className={over ? 'is-printed' : ''} aria-hidden={!over}>
        <div><dt>Paid in the end</dt><dd>{money(leak.netPaid)}</dd></div>
        <div><dt>Should have paid</dt><dd>{money(leak.shouldPay)}</dd></div>
        <div className={leak.amount > 0 ? 'r-loss' : 'r-even'}><dt>Your store loses, each time</dt><dd><Price cents={leak.amount} /></dd></div>
      </dl>
    </div>
  );
}
