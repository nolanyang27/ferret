import type { Cents } from './core-types';

/** "$12" for whole dollars, "$12.50" otherwise. */
export function money(c: Cents): string {
  const abs = Math.abs(c);
  const whole = Math.floor(abs / 100).toLocaleString('en-US');
  const rest = abs % 100;
  return `${c < 0 ? '-' : ''}$${whole}${rest ? '.' + String(rest).padStart(2, '0') : ''}`;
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
