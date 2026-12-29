import { useEffect, useRef, useState } from 'react';
import type { Product } from './core-types';
import { cashText, Price, money } from './money';
import type { Heist as Game } from './trust-types';
import { bagsOf, tidy } from './view';

const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];
const n = (x: number) => x.toLocaleString('en-US');

/**
 * The longest con: one shopper, a full wallet, and every step they get. Shown on one till roll, with their money under each step.
 * `after` is null when the same search found nothing to take from the repaired store.
 */
export function Heist({ before, after, products, onHow }: { before: Game; after?: Game | null; products: Product[]; /** Opens the search that found this. Without it there is no way in. */ onHow?: () => void }) {
  const ref = useRef<HTMLElement>(null);
  const [seen, setSeen] = useState(false);
  const [again, setAgain] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el || seen) return;
    const io = new IntersectionObserver(([e]) => { if (e?.isIntersecting) setSeen(true); }, { threshold: 0.35 });
    io.observe(el);
    return () => io.disconnect();
  }, [seen]);
  const { wallet, receipt } = before;
  // What the shopper holds after each step: cash, and store money that spends like it.
  const held = [{ cash: wallet, card: 0 }, ...receipt.map((l) => ({ cash: wallet - l.cashTotal, card: l.giftCardBalance }))];
  const top = Math.max(1, ...held.map((h) => h.cash + h.card));
  const cards = held.some((h) => h.card > 0);
  const kept = Object.entries(bagsOf(before.plan).at(-1) ?? {}).filter(([id, q]) => q > 0 && !products.find((p) => p.id === id)?.giftCard)
    .map(([id, q]) => `${q} × ${products.find((p) => p.id === id)?.name ?? id}`);
  const end = held.at(-1)!;
  const steps = WORDS[before.steps] ?? n(before.steps);
  return (
    <section ref={ref} className={`heist is-night ${seen ? 'is-seen' : ''}`} aria-labelledby="heist-h">
      <div className="heist-top">
        <h2 id="heist-h">What one shopper can do with {money(wallet)} and {steps.toLowerCase()} steps.</h2>
        <dl>
          <div className={before.loss ? 'is-bad' : undefined}><dt>Before the new rules, the store loses</dt><dd><Price cents={before.loss} /></dd></div>
          {after !== undefined && <div className={after?.loss ? 'is-bad' : undefined}><dt>With the new rules</dt><dd><Price cents={after?.loss ?? 0} /></dd></div>}
        </dl>
      </div>
      {receipt.length > 0 && (
        <ol key={again} className="roll" style={{ ['--n' as string]: held.length + 1 }} aria-label="The theft, step by step">
          {held.map((h, i) => {
            const line = receipt[i - 1];
            return (
              <li key={i} style={{ ['--i' as string]: i }}>
                <div className="roll-text">
                  <strong>{line ? tidy(line.text) : 'Walks in'}</strong>
                  {line && <b>{line.cash > 0 ? `${money(line.cash)} paid` : cashText(line.cash, line.text)}</b>}
                  {line?.discounts.map((d) => <small key={d.rule}>{d.name}, {money(d.amount)} off</small>)}
                </div>
                <div className="roll-money">
                  <span>{money(h.cash)}{h.card > 0 && <small>+ {money(h.card)} card</small>}</span>
                  <i className="is-card" style={{ ['--h' as string]: h.card / top }} />
                  <i style={{ ['--h' as string]: h.cash / top }} />
                </div>
              </li>
            );
          })}
          <li style={{ ['--i' as string]: held.length }} className="is-last">
            <div className="roll-text">
              <strong>Walks out</strong>
              <span>With {[...kept, money(end.cash), ...(end.card ? [`${money(end.card)} on a gift card`] : [])].join(', ')}</span>
            </div>
            <div className="roll-money"><span>{money(before.loss)}<small>the store loses</small></span><i style={{ ['--h' as string]: Math.min(1, before.loss / top) }} /></div>
          </li>
        </ol>
      )}
      <div className="heist-foot">
        <p>The bars show the cash left in the shopper’s pocket after each step{cards && ', with store gift cards on top'}. {before.by === 'network' ? 'Ferret’s own trained network' : 'Ferret’s own search'} found this theft in {n(before.tried)} simulated tries.{after !== undefined && !after?.loss ? ' With the new rules, the same search found nothing to take.' : ''}</p>
        <div className="heist-more">
          {onHow && receipt.length > 0 && <button type="button" className="quiet" onClick={onHow}>See how Ferret found it</button>}
          {receipt.length > 0 && <button type="button" className="quiet" onClick={() => setAgain(again + 1)}>Replay</button>}
        </div>
      </div>
    </section>
  );
}
