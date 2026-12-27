import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import type { Intent, Promise_, Rule, Selector, Store } from './core-types';
import { ruleText } from './Tickets';

function Dialog({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} onClose={onClose} onClick={(e) => { if (e.target === ref.current) onClose(); }} aria-labelledby="dlg-h">
      <div className="dlg">
        <header><h2 id="dlg-h">{title}</h2><button type="button" className="quiet" onClick={onClose}>Close</button></header>
        {open && children}
      </div>
    </dialog>
  );
}

// ---------------------------------------------------------------- add a rule

type Kind = 'free' | 'amount' | 'percent' | 'shipping';
const KINDS: { id: Kind; label: string }[] = [
  { id: 'free', label: 'Buy one, get one free' }, { id: 'amount', label: 'Money off a big order' },
  { id: 'percent', label: 'Percent off' }, { id: 'shipping', label: 'Free delivery' },
];

interface RuleDialogProps {
  open: boolean;
  store: Store;
  /** Set when a typed rule could not be read. */
  textError?: { line: number; message: string } | null;
  onClose: () => void;
  onAddRule: (r: Rule) => void;
  onRuleText: (text: string) => void;
}

/** A rule is a yellow ticket with blanks in it. Typing the rule is the other way in. */
export function RuleDialog({ open, store, textError, onClose, onAddRule, onRuleText }: RuleDialogProps) {
  const goods = store.products.filter((p) => !p.giftCard);
  const [mode, setMode] = useState<'blanks' | 'text'>('blanks');
  const [kind, setKind] = useState<Kind>('free');
  const [buy, setBuy] = useState(goods[0]?.id ?? '');
  const [gift, setGift] = useState(goods[1]?.id ?? goods[0]?.id ?? '');
  const [min, setMin] = useState('100');
  const [off, setOff] = useState('20');
  const [pct, setPct] = useState('15');
  const [on, setOn] = useState('any');
  const [code, setCode] = useState('');
  const [text, setText] = useState('');

  const num = (s: string, max: number) => Math.min(max, Math.max(0, Math.round(Number(s) * 100) / 100 || 0));
  const target: Selector = on === 'any' ? { type: 'any' } : { type: 'product', id: on };
  const draft: Rule = {
    id: `v${Date.now().toString(36)}`, name: '',
    ...(code.trim() ? { code: code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '') } : {}),
    when: kind === 'free' ? [{ type: 'buy', item: { type: 'product', id: buy }, qty: 1 }]
      : kind === 'percent' ? [] : [{ type: 'spend', min: Math.round(num(min, 10000) * 100), on: { type: 'any' } }],
    then: kind === 'free' ? { type: 'free', item: { type: 'product', id: gift }, qty: 1 }
      : kind === 'amount' ? { type: 'amount', off: Math.round(num(off, 10000) * 100) }
      : kind === 'percent' ? { type: 'percent', off: num(pct, 100), on: target } : { type: 'free_shipping' },
  };
  draft.name = draft.code ?? ruleText(draft, store);
  const problem = kind === 'amount' && num(off, 1e4) <= 0 ? 'Type how much comes off.'
    : kind === 'percent' && num(pct, 100) <= 0 ? 'Type a percentage above zero.'
    : (kind === 'amount' || kind === 'shipping') && num(min, 1e4) <= 0 ? 'Type how much they have to spend.' : null;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (mode === 'text') { if (text.trim()) onRuleText(text); return; }
    if (!problem) onAddRule(draft);
  };
  const pick = (label: string, value: string, set: (v: string) => void, any = false) => (
    <select aria-label={label} value={value} onChange={(e) => set(e.target.value)}>
      {any && <option value="any">everything</option>}
      {goods.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
    </select>
  );
  const box = (label: string, value: string, set: (v: string) => void) => (
    <input aria-label={label} inputMode="decimal" value={value} onChange={(e) => set(e.target.value.replace(/[^\d.]/g, ''))} />
  );

  return (
    <Dialog open={open} title="Add a rule. We’ll try to rob it." onClose={onClose}>
      <div className="modes" role="group" aria-label="How to add it">
        <button type="button" aria-pressed={mode === 'blanks'} onClick={() => setMode('blanks')}>Fill in the ticket</button>
        <button type="button" aria-pressed={mode === 'text'} onClick={() => setMode('text')}>Type it</button>
      </div>
      <form onSubmit={submit}>
        {mode === 'blanks' ? (
          <>
            <div className="kinds" role="group" aria-label="Kind of rule">
              {KINDS.map((k) => <button key={k.id} type="button" aria-pressed={kind === k.id} onClick={() => setKind(k.id)}>{k.label}</button>)}
            </div>
            <div className="blank-ticket">
              {kind === 'free' && <p>Buy {pick('Product to buy', buy, setBuy)} get {pick('Free product', gift, setGift)} free</p>}
              {kind === 'amount' && <p>Spend ${box('Amount to spend', min, setMin)} get ${box('Amount off', off, setOff)} off</p>}
              {kind === 'percent' && <p>{box('Percent off', pct, setPct)}% off {pick('Applies to', on, setOn, true)}</p>}
              {kind === 'shipping' && <p>Spend ${box('Amount to spend', min, setMin)} get free delivery</p>}
              <label>Code, if they need one <input value={code} onChange={(e) => setCode(e.target.value)} maxLength={16} placeholder="No code" /></label>
            </div>
            {problem && <p className="field-error" role="alert">{problem}</p>}
          </>
        ) : (
          <>
            <label className="typed">One rule per line
              <textarea rows={4} value={text} onChange={(e) => setText(e.target.value)} spellCheck={false}
                aria-invalid={Boolean(textError)} aria-describedby="rule-err"
                placeholder={`sale "Big basket": spend $100, get $20 off\ncode WELCOME10: 10% off everything, once per shopper`} />
            </label>
            <p id="rule-err" className="field-error" role="alert">{textError ? `Line ${textError.line}: ${textError.message}` : ''}</p>
          </>
        )}
        <div className="actions"><button type="submit" className="press">Add it and try to rob the store</button></div>
      </form>
    </Dialog>
  );
}

// ---------------------------------------------------------------- what the owner wants

interface IntentDialogProps {
  open: boolean;
  intent: Intent;
  store: Store;
  /** False with no model: the owner uses the switches. */
  canRead: boolean;
  reading?: boolean;
  readError?: string | null;
  onClose: () => void;
  onIntent: (i: Intent) => void;
  onReadWords: (text: string) => void;
}

export function IntentDialog({ open, intent, store, canRead, reading, readError, onClose, onIntent, onReadWords }: IntentDialogProps) {
  const [words, setWords] = useState(intent.words);
  useEffect(() => setWords(intent.words), [intent.words]);
  const find = <T extends Promise_['type']>(t: T) => intent.promises.find((p) => p.type === t) as Extract<Promise_, { type: T }> | undefined;
  const earned = find('earned_after_return');
  const cap = find('max_off');
  const put = (type: Promise_['type'], next: Promise_ | null) =>
    onIntent({ ...intent, promises: [...intent.promises.filter((p) => p.type !== type), ...(next ? [next] : [])] });
  return (
    <Dialog open={open} title="What do you want to be true?" onClose={onClose}>
      <p className="lede">A leak is only a leak if you didn’t mean it. Some stores are happy to let a free gift go.</p>
      {canRead && (
        <form onSubmit={(e) => { e.preventDefault(); if (words.trim()) onReadWords(words); }}>
          <label className="typed">In your own words<textarea rows={2} value={words} onChange={(e) => setWords(e.target.value)} maxLength={400} /></label>
          {readError && <p className="field-error" role="alert">{readError}</p>}
          <button type="submit" className="quiet" disabled={reading}>{reading ? 'Reading it' : 'Read it into the switches'}</button>
        </form>
      )}
      <div className="switches">
        <label><input type="checkbox" role="switch" checked={Boolean(earned)} onChange={(e) => put('earned_after_return', e.target.checked ? { type: 'earned_after_return', except: [] } : null)} />
          <span>A discount must still be earned after a return.</span></label>
        {earned && store.rules.length > 0 && (
          <fieldset><legend>Except for these, which I’m happy to let go</legend>
            {store.rules.map((r) => (
              <label key={r.id}><input type="checkbox" checked={earned.except.includes(r.id)}
                onChange={(e) => put('earned_after_return', { ...earned, except: e.target.checked ? [...earned.except, r.id] : earned.except.filter((x) => x !== r.id) })} />
                <span>{r.name}</span></label>
            ))}
          </fieldset>
        )}
        <label><input type="checkbox" role="switch" checked={Boolean(find('no_free_money'))} onChange={(e) => put('no_free_money', e.target.checked ? { type: 'no_free_money' } : null)} />
          <span>Nobody leaves with more money than they came with.</span></label>
        <label><input type="checkbox" role="switch" checked={Boolean(cap)} onChange={(e) => put('max_off', e.target.checked ? { type: 'max_off', percent: 60 } : null)} />
          <span>Nobody gets more than {cap ? (
            <input className="inline-num" aria-label="Most percent off" inputMode="numeric" value={cap.percent} onChange={(e) => put('max_off', { type: 'max_off', percent: Math.min(100, Number(e.target.value.replace(/\D/g, '')) || 0) })} />
          ) : '60'}% off what they keep.</span></label>
      </div>
      <div className="actions"><button type="button" className="press" onClick={onClose} disabled={intent.promises.length === 0}>{intent.promises.length ? 'Use these' : 'Turn on at least one'}</button></div>
    </Dialog>
  );
}
