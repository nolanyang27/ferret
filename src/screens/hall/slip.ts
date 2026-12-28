/** One order, printed the way a till prints it. */
import { cashText, money } from '../money';
import { tidy } from '../view';
import type { Leak } from '../core-types';
import type { OrderStory } from '../wall-types';

export interface SlipLine { text: string; cash: string; notes: string[] }
export interface Slip {
  /** A new receipt drops in when this changes. */
  id: string;
  store: string;
  about: string;
  lines: SlipLine[];
  totals: [string, string][];
  /** The last line: what the store lost, or that it lost nothing. */
  end: { label: string; amount: string; bad: boolean };
  /** How many lines are printed. More than there are: the end as well. */
  step: number;
}

export function slipOfLeak(leak: Leak, store: string, step: number, about = 'One shopper, one visit after another', refused?: string | null): Slip {
  const last = leak.receipt.at(-1), storeMoney = last !== undefined && last.cashTotal !== leak.netPaid;
  return {
    id: leak.id, store, about, step,
    lines: [...leak.receipt.map((l) => ({
      text: tidy(l.text), cash: cashText(l.cash, l.text),
      notes: [...l.discounts.map((d) => `${d.name} takes off ${money(d.amount)}`), ...(l.giftCardBalance > 0 || l.points > 0 ? [`Now holds ${[l.giftCardBalance > 0 ? `${money(l.giftCardBalance)} in gift cards` : '', l.points > 0 ? `${l.points.toLocaleString('en-US')} points` : ''].filter(Boolean).join(', ')}`] : [])],
    })), ...(refused ? [{ text: 'Return refused', cash: '', notes: [tidy(refused)] }] : [])],
    totals: [
      ...(storeMoney ? [['Paid', money(last.cashTotal)], [last.giftCardBalance > 0 ? last.points > 0 ? 'Holds in cards and points' : 'Holds in gift cards' : 'Holds in points', money(last.cashTotal - leak.netPaid)], ['So it all cost', money(leak.netPaid)]] as [string, string][] : [['Paid in the end', money(leak.netPaid)]] as [string, string][]),
      ...(leak.amount > 0 ? [['Should have paid', money(leak.shouldPay)]] as [string, string][] : []),
    ],
    end: { label: leak.amount > 0 ? 'Your store loses, each time' : 'Your store loses', amount: money(leak.amount), bad: leak.amount > 0 },
  };
}

export function slipOfOrder(o: OrderStory, store: string, id: string): Slip {
  return {
    id, store, about: 'One shopper, one visit after another', step: 99,
    lines: o.steps.map((s) => ({ text: tidy(s.text), cash: cashText(s.cash, s.text), notes: [] })),
    totals: [['Paid in the end', money(o.paid)], ...(o.should !== undefined && o.lost ? [['Should have paid', money(o.should)]] as [string, string][] : [])],
    end: { label: 'The store lost', amount: money(o.lost), bad: o.lost > 0 },
  };
}

export interface Printed { canvas: HTMLCanvasElement; /** How far down the newest printed line ends, from 0 to 1. */ upTo: number }

const W = 900, PAD = 62, INK = '#1a232c', FAINT = '#38434d', RED = '#c8140a';

export function print(s: Slip, into = document.createElement('canvas')): Printed {
  const c = into, g = c.getContext('2d')!;
  const font = (size: number, weight = 500, stretch = 'condensed') => { g.font = `${weight} ${size}px Archivo, Arial, sans-serif`; (g as unknown as { fontStretch: string }).fontStretch = stretch; };
  const wrap = (text: string, room: number) => {
    const out: string[] = [];
    let line = '';
    for (const w of text.split(' ')) { const next = line ? `${line} ${w}` : w; if (line && g.measureText(next).width > room) { out.push(line); line = w; } else line = next; }
    return [...out, line];
  };
  // Every line gets its place first, so the paper never changes size while it prints.
  const long = s.lines.length > 5, size = long ? 42 : 48, step = long ? 48 : 56, gap = long ? 20 : 30;
  const rows = s.lines.map((l) => {
    font(size, 560); const text = wrap(l.text, W - PAD * 2 - 215);
    font(size - 5); const notes = l.notes.flatMap((t) => wrap(t, W - PAD * 2));
    return { text, notes, cash: l.cash, high: text.length * step + notes.length * (step - 6) + gap };
  });
  font(46, 560);
  const H = 300 + rows.reduce((n, r) => n + r.high, 0) + s.totals.length * 62 + 40 + 436;
  if (c.width !== W) c.width = W;
  if (c.height !== H) c.height = H;
  g.fillStyle = '#f4f4f0'; g.fillRect(0, 0, W, H); g.textBaseline = 'alphabetic';
  g.fillStyle = INK; font(74, 740); g.fillText(s.store, PAD, 146, W - PAD * 2);
  g.fillStyle = FAINT; font(38); g.fillText(s.about, PAD, 202, W - PAD * 2);
  const cut = (y: number) => { g.save(); g.strokeStyle = INK; g.lineWidth = 3; g.setLineDash([12, 9]); g.beginPath(); g.moveTo(PAD, y); g.lineTo(W - PAD, y); g.stroke(); g.restore(); };
  cut(240);
  const right = (text: string, y: number) => { g.textAlign = 'right'; g.fillText(text, W - PAD, y); g.textAlign = 'left'; };
  let y = 306, upTo = 0.2;
  rows.forEach((r, i) => {
    if (i < s.step) {
      g.fillStyle = INK; font(size, 560); r.text.forEach((t, k) => g.fillText(t, PAD, y + k * step));
      font(size, 680); right(r.cash, y);
      g.fillStyle = FAINT; font(size - 5); r.notes.forEach((t, k) => g.fillText(t, PAD, y + r.text.length * step + k * (step - 6) - 6));
    }
    y += r.high;
    if (i < s.step) upTo = (y - gap) / H;
  });
  if (s.step > s.lines.length) {
    cut(y - 26); y += 40;
    g.fillStyle = INK;
    for (const [label, amount] of s.totals) { font(46, 560); g.fillText(label, PAD, y); font(46, 720); right(amount, y); y += 62; }
    y -= 8;
    g.fillStyle = s.end.bad ? RED : INK; g.fillRect(0, y, W, H - y); g.fillStyle = '#fff';
    font(50, 620); g.fillText(s.end.label, PAD, y + 90, W - PAD * 2);
    font(218, 820); g.fillText(s.end.amount, PAD - 6, y + 286, W - PAD * 2);
    upTo = 1;
  }
  return { canvas: c, upTo };
}
