import type { Cents } from './core-types';

/** "$12" for whole dollars, "$12.50" otherwise. */
export function money(c: Cents): string {
  const abs = Math.abs(c);
  const whole = Math.floor(abs / 100).toLocaleString('en-US');
  const rest = abs % 100;
  return `${c < 0 ? '-' : ''}$${whole}${rest ? '.' + String(rest).padStart(2, '0') : ''}`;
}

/** What one step did to the shopper's purse. Something sent back for nothing says so, because that is where the trick or the rule shows. */
export function cashText(cash: Cents, step: string): string {
  if (cash === 0) return /^return/i.test(step) ? '$0 back' : 'no charge';
  return cash > 0 ? money(cash) : `${money(-cash)} back`;
}

/** A price set like a shelf ticket: small raised dollar sign and cents. */
export function Price({ cents, className = '' }: { cents: Cents; className?: string }) {
  const abs = Math.abs(cents);
  return (
    <span className={`price ${className}`}>
      <span className="sr">{money(cents)}</span>
      <span aria-hidden="true">
        {cents < 0 && '-'}
        <sup>$</sup>
        {Math.floor(abs / 100).toLocaleString('en-US')}
        <sup>{String(abs % 100).padStart(2, '0')}</sup>
      </span>
    </span>
  );
}
