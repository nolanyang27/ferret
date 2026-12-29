import { useState, type ReactNode } from 'react';
import type { Rule, Selector, Store } from './core-types';
import { money } from './money';

export function selectorText(s: Selector, store: Store): string {
  if (s.type === 'any') return 'everything';
  if (s.type === 'category') return `any ${s.id}`;
  return store.products.find((p) => p.id === s.id)?.name ?? s.id;
}

/** A rule in one plain line, for its ticket. */
export function ruleText(r: Rule, store: Store): string {
  const when = r.when.map((c) => c.type === 'buy'
    ? `buy ${c.qty > 1 ? `${c.qty} ` : ''}${selectorText(c.item, store)}`
    : `spend ${money(c.min)}${c.on.type === 'any' ? '' : ` on ${selectorText(c.on, store)}`}`).join(' and ');
  const e = r.then;
  const then = e.type === 'percent' ? `${e.off}% off ${selectorText(e.on, store)}`
    : e.type === 'amount' ? `${money(e.off)} off`
    : e.type === 'free' ? `get ${e.qty > 1 ? `${e.qty} ` : ''}${selectorText(e.item, store)} free`
    : 'free delivery';
  const text = when ? `${when}, ${then}` : then;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

interface TicketProps { title?: string; /** Several rules on one ticket. */ lines?: string[]; text?: string; state?: 'live' | 'used' | 'new' | 'rejected'; note?: string; onRemove?: () => void; children?: ReactNode }

/** A ticket with more rules than this opens on request, so the buttons under it stay in reach. */
const SHORT = 5;

export function Ticket({ title, lines, text, state = 'live', note, onRemove, children }: TicketProps) {
  const [open, setOpen] = useState(false);
  const long = (lines?.length ?? 0) > SHORT;
  return (
    <div className={`ticket is-${state}`}>
      {title && <strong>{title}</strong>}
      {long && <strong>{lines?.length} rules together</strong>}
      {lines && (lines.length > 1 ? <ul className={long ? 'is-long' : undefined}>{(long && !open ? lines.slice(0, 3) : lines).map((l) => <li key={l}><strong>{l}</strong></li>)}</ul> : <strong>{lines[0]}</strong>)}
      {long && <button type="button" className="ticket-x" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Show fewer' : `Read all ${lines?.length} rules`}</button>}
      {text && <span>{text}</span>}
      {note && <em>{note}</em>}
      {children}
      {onRemove && <button type="button" className="ticket-x" onClick={onRemove} aria-label={`Remove ${title}`}>Remove</button>}
    </div>
  );
}

interface RailProps {
  store: Store;
  /** Rules the current leak used. */
  used?: string[];
  /** Rules from the Fixer that are switched on, whether approved just now or on an earlier visit. */
  approved?: string[];
  onShowApproved?: () => void;
  onAdd?: () => void;
  onRemove?: (id: string) => void;
}

/** The shelf edge: every rule of the store as a yellow ticket. */
export function RuleRail({ store, used = [], approved = [], onShowApproved, onAdd, onRemove }: RailProps) {
  // What the store gives back over time. An owner sets these, so they are read here and not taken down.
  const thanks = [
    ...(store.points ? [`${store.points.perDollar.toLocaleString('en-US')} points per $1 spent`] : []),
    ...(store.reward ? [`${money(store.reward.card)} card per ${money(store.reward.every)} spent`] : []),
    ...(store.referral ? [`${money(store.referral.card)} card for inviting a ${money(store.referral.min)} shopper`] : []),
  ];
  return (
    <div className="rail" role="region" aria-label="The store’s rules" tabIndex={0}>
      {approved.length === 1 && <Ticket title={approved[0]} state="new" note="Protects this store" />}
      {approved.length > 1 && <Ticket title={`${approved.length} rules protect this store`} state="new">{onShowApproved && <button type="button" className="ticket-x" onClick={onShowApproved}>Read them</button>}</Ticket>}
      {store.rules.map((r) => (
        <Ticket key={r.id} title={r.code ? `Code ${r.code}` : r.name} text={ruleText(r, store)}
          state={used.includes(r.id) ? 'used' : 'live'}
          note={used.includes(r.id) ? 'Used in this trick' : r.oncePerShopper ? 'Once per shopper' : r.oncePerOrder ? 'Once per order' : undefined}
          onRemove={onRemove && (() => onRemove(r.id))} />
      ))}
      {thanks.length > 0 && <div className="ticket is-thanks"><strong>Thank-yous</strong>{thanks.map((t) => <span key={t}>{t}</span>)}</div>}
      {store.shipping > 0 && <div className="ticket is-thanks"><strong>Shipping</strong><span>{money(store.shipping)} an order</span></div>}
      {onAdd && <button type="button" className="ticket ticket-add" onClick={onAdd}><strong>Add a rule</strong><span>and see if it can be tricked</span></button>}
    </div>
  );
}
