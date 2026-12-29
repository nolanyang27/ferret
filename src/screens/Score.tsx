import { useEffect, useRef, useState } from 'react';
import type { Cents } from './core-types';
import { Price } from './money';
import { useReducedMotion } from './usePlayback';

/** Counts down as rules close leaks. A new loss is never shown smaller than it is, so it goes up at once. */
function useCount(value: number, ms = 700): number {
  const still = useReducedMotion();
  const [shown, set] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    if (still || value >= from.current) { from.current = value; set(value); return; }
    const a = from.current;
    const t0 = performance.now();
    let id = 0;
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / ms);
      const now = Math.round(a + (value - a) * (1 - (1 - k) ** 3));
      from.current = now;
      set(now);
      if (k < 1) id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [value, ms, still]);
  return shown;
}

interface Props {
  /** Left out until the store has been attacked. */
  worst?: Cents;
  /** `overLimit`: plain orders already past the owner's limit, which now cost more. They count in the total. */
  normal?: { orders: number; same: number; more: number; overLimit: number };
  /** The numbers describe the proposed rule, not the store as it runs today. */
  proposed?: boolean;
  /** A rule is being checked: only the normal orders describe it so far. */
  trying?: boolean;
  /** The run is still going: the money is after the fixes that passed so far, the orders are for the rule on trial. */
  soFar?: boolean;
  /** Said in place of the normal orders when there was nothing to change. */
  noChange?: boolean;
}

export function Score({ worst, normal, proposed, trying, soFar, noChange }: Props) {
  const shown = useCount(worst ?? 0);
  return (
    <dl className="score">
      <div className={worst ? 'is-bad' : ''}>
        <dt>{proposed ? soFar ? 'With the rules so far, a shopper can take' : 'With the new rules, a shopper can take' : 'A shopper can take'}</dt>
        <dd>{worst === undefined ? <span className="unknown">Not tested yet</span> : <Price cents={shown} />}</dd>
      </div>
      <div className={normal && normal.more > 0 ? 'is-bad' : ''}>
        <dt>Normal orders that cost the same{proposed || (trying && normal) ? soFar ? ', with this rule' : ', with the new rules' : ''}</dt>
        <dd>{normal ? <>{normal.same}<small> of {normal.orders + normal.overLimit}</small>
          {normal.overLimit > 0 && <span className="why">{normal.overLimit} {normal.overLimit === 1 ? 'was' : 'were'} already over the owner’s discount limit, so {normal.overLimit === 1 ? 'it costs' : 'they cost'} more now</span>}</> : <span className="unknown">{noChange ? 'All of them, nothing changed' : 'Not tested yet'}</span>}</dd>
      </div>
    </dl>
  );
}
