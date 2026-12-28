/**
 * The simple method the policy reader is compared with: no model, only patterns, written against the same ten practice policies.
 * It gets the same help with numbers written as words. It reads one sentence at a time, skips the ones that sound finished,
 * and looks for an amount, a condition, and the products and categories named.
 */
import { findNumbers } from '../../src/core/numbers.ts';
import type { Store } from '../../src/core/types.ts';

const OVER = /\b(ended|finished|no longer|stopped|last (?:year|week|fall)|expired|used to|forget|closed|retired|not this|over\b.*\bswitched|don't give)\b/i;

export function readWithPatterns(store: Store, policy: string): string[] {
  const out: string[] = [];
  const shelf = [...store.products.filter((p) => !p.giftCard).map((p) => ({ word: p.name, as: p.name, product: true })), ...[...new Set(store.products.filter((p) => !p.giftCard).map((p) => p.category))].map((c) => ({ word: c, as: `any ${c}`, product: false }))];
  const stem = (s: string) => s.toLowerCase().replace(/(es|s)$/, '');
  const named = (s: string) => shelf.map((x) => ({ ...x, at: s.toLowerCase().search(new RegExp(`\\b${stem(x.word).replace(/[^a-z0-9 ]/g, '.')}`)) })).filter((x) => x.at >= 0).sort((a, b) => a.at - b.at || Number(b.product) - Number(a.product));
  const digits = (s: string) => {
    let t = s;
    for (const n of findNumbers(s).reverse()) if (!/^\d/.test(s.slice(n.at, n.end)) && n.value > 1) t = `${t.slice(0, n.at)}${n.value}${t.slice(n.end)}`;
    return t.replace(/\$\s?(\d)/g, '$$$1').replace(/(\d+(?:\.\d+)?) ?(?:dollars?|bucks)\b/gi, '$$$1').replace(/(\d+) ?(?:percent|per cent)\b/gi, '$1%').replace(/\ba 10 off/gi, '10% off').replace(/\ba? ?50 price/gi, '50% off');
  };
  let n = 0;
  const add = (l: string) => { if (!out.includes(l)) out.push(l); };
  const once = (s: string) => (/\b(one use|once per|one time|single time|per (?:person|customer|shopper)|each customer|new (?:here|customers?|shoppers?)|newcomers|1x)\b/i.test(s) ? ', once per shopper' : '');
  const amount = (s: string | undefined) => (s ? `$${s}` : '');
  const back = (s: string) => (/\b(cancel|go away|take back|taken back|clawed|reverse)/i.test(s) ? 'taken back' : 'kept');

  const parts = policy.split(/(?<=[.!?])\s+|\n+|;\s+/).map((s) => s.trim()).filter(Boolean);
  parts.forEach((whole, i) => {
    const raw = whole.replace(/\([^)]*\bwas\b[^)]*\)/gi, '');
    if (OVER.test(raw)) return;
    const s = digits(raw);
    const near = digits(parts.slice(i, i + 3).join(' '));
    const money = [...s.matchAll(/\$(\d+(?:\.\d+)?)/g)].map((m) => m[1]!);
    const min = /(?:spend|over|hits?|at|above|from|reach(?:es)?|orders? of|least|minimum)\D{0,25}\$?(\d+(?:\.\d+)?)/i.exec(s)?.[1];

    if (/\b(points?)\b/i.test(s)) {
      const per = /(\d+)(?: reward)? points? (?:per|for every|for each|a) /i.exec(near)?.[1] ?? /points?: ?(\d+) per/i.exec(near)?.[1];
      const worth = /(\d+) cents?/i.exec(near)?.[1] ?? (/\ba penny\b/i.test(near) ? '1' : undefined);
      if (per && worth) add(`points: earn ${per} per $1, worth ${worth} cents each, ${back(near)} on return`);
      return;
    }
    if (/\bgift card\b/i.test(s) && money.length) {
      const all = [...near.matchAll(/\$(\d+(?:\.\d+)?)/g)].map((m) => m[1]!);
      const friend = /\b(invite|refer|friend|neighbor)/i.test(near);
      const card = /\$(\d+(?:\.\d+)?) gift card/i.exec(near)?.[1];
      const spend = all.find((a) => a !== card);
      if (card && spend) add(friend ? `referral: a new shopper spends $${spend}, whoever invited them gets a $${card} gift card, ${back(near)} on return` : `reward "Club": every $${spend} spent, get a $${card} gift card, ${back(near)} on return`);
      return;
    }
    if (/\b(shipping|delivery|ships?|postage|deliver)\b/i.test(s)) {
      const free = /\b(?:free|no cost)\b/i.test(s);
      if (free && min) add(`sale "S${n++}": spend $${min}, get free shipping`);
      const flat = money.find((m) => m !== (free ? min : undefined));
      if (flat) add(`shipping: $${flat}`);
      return;
    }
    const code = /\b([A-Z][A-Z0-9]{3,})\b/.exec(raw)?.[1];
    const head = code && (/\bcodes?\b/i.test(near) || /\d/.test(code)) ? `code ${code}` : `sale "S${n++}"`;
    const all = named(s);
    // "Glass Teapot" also contains "tea". A product that is named wins over a category found inside its name.
    const items = all.filter((x) => x.product || !all.some((p) => p.product && x.at >= p.at && x.at < p.at + p.word.length));
    const percent = /(\d+(?:\.\d+)?)%/.exec(s)?.[1];
    const off = /\$(\d+(?:\.\d+)?) (?:off|back)|(?:knock|takes?|save) \$(\d+(?:\.\d+)?)/i.exec(s);
    const buy = /\b(?:buy|take|every|with|gets? you)\b/i.test(s) || items.length > 1;
    const free = /\b(free|on us|no charge|for nothing|on the house|included|complimentary)\b/i.test(s);
    const tail = head.startsWith('code') ? once(s) : '';
    if (percent) {
      const on = /\b(everything|whole order|entire order)\b/i.test(s) || items.length === 0 ? 'everything' : items.at(-1)!.as;
      const need = min ? `spend $${min}${items.length ? ` on ${items[0]!.as}` : ''}, get ` : buy && items.length > 1 && items[0]!.product ? `buy ${/\b(\d+) (?=[A-Z])/.exec(s)?.[1] ?? '1'} ${items[0]!.as}, get ` : '';
      add(`${head}: ${need}${percent}% off ${on}${tail}`);
    } else if (free && items.length) {
      const prize = items.at(-1)!;
      const qty = /\b(\d+)(?: (?:bags|boxes|packs|sets) of)? (?=[A-Z])/.exec(s)?.[1] ?? '1';
      if (min) add(`${head}: spend $${min}, get 1 ${prize.as} free${/one per order|per order/i.test(s) ? ', once per order' : ''}${tail}`);
      else if (items.length > 1) add(`${head}: buy ${qty} ${items[0]!.as}, get 1 ${prize.as} free${tail}`);
    } else if (off) {
      const o = off[1] ?? off[2];
      add(`${head}: ${min && min !== o ? `spend ${amount(min)}, get ` : ''}$${o} off${tail}`);
    }
  });
  return out;
}
