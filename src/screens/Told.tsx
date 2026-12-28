import type { Leak } from './core-types';
import { cashText, money } from './money';
import { tidy } from './view';

/** The receipt in words, for people who can't see the paper one. */
export function Told({ leak, refused }: { leak: Leak; refused?: string | null }) {
  return (
    <div className="sr">
      <ol>{leak.receipt.map((l, i) => <li key={i}>{tidy(l.text)}: {cashText(l.cash, l.text)}{l.discounts.map((d) => `. ${d.name} takes off ${money(d.amount)}`).join('')}{l.giftCardBalance > 0 && `. Now holds ${money(l.giftCardBalance)} in gift cards`}{l.points > 0 && `. Now holds ${l.points.toLocaleString('en-US')} points`}</li>)}
        {refused && <li>{tidy(refused)}</li>}</ol>
      <p>Paid in the end: {money(leak.netPaid)}. The store loses {money(leak.amount)}, each time.</p>
    </div>
  );
}
