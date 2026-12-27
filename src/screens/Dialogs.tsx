import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import type { Intent, Promise_, Rule, Selector, Store } from './core-types';
import { ruleText } from './Tickets';

export function Dialog({ open, title, wide, onClose, children }: { open: boolean; title: string; wide?: boolean; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} className={wide ? 'is-wide' : undefined} onClose={onClose} onClick={(e) => { if (e.target === ref.current) onClose(); }} aria-labelledby={id}>
      <div className="dlg">
        <header><h2 id={id}>{title}</h2><button type="button" className="quiet" onClick={onClose}>Close</button></header>
        {open && children}
      </div>
    </dialog>
  );
}

const RULE_EXAMPLE = `sale "Big basket": spend $100, get $20 off\ncode WELCOME10: 10% off everything, once per shopper`;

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
                placeholder={RULE_EXAMPLE} />
            </label>
            <p id="rule-err" className="field-error" role="alert">{textError ? `Line ${textError.line}: ${textError.message}` : ''}</p>
          </>
        )}
        <div className="actions"><button type="submit" className="press">Add it and try to rob the store</button></div>
      </form>
    </Dialog>
  );
}

// ---------------------------------------------------------------- a whole store

interface StoreDialogProps {
  open: boolean;
  store: Store;
  /** The store as text, one line per product and rule. Both ways in end up here. */
  storeText: string;
  error?: { line: number; message: string } | null;
  onClose: () => void;
  onStoreText: (text: string) => void;
}

interface Row { key: number; name: string; price: string; kind: string }
const IS_RULE = /^\s*(sale|code)\b/i;
const IS_HEAD = /^\s*(store|product)\b/i;
const clean = (s: string) => s.replace(/"/g, '').trim();

/** The owner's own products and rules: a price list to fill in, or one text to paste. */
export function StoreDialog({ open, store, storeText, error, onClose, onStoreText }: StoreDialogProps) {
  return (
    <Dialog open={open} title="Use your own store" wide onClose={onClose}>
      <StoreForm store={store} storeText={storeText} error={error} onStoreText={onStoreText} />
    </Dialog>
  );
}

function StoreForm({ store, storeText, error, onStoreText }: Omit<StoreDialogProps, 'open' | 'onClose'>) {
  const lines = storeText.split('\n').filter((l) => l.trim());
  const next = useRef(0);
  const row = (name = '', price = '', kind = ''): Row => ({ key: next.current++, name, price, kind });
  const [mode, setMode] = useState<'list' | 'text'>('list');
  const [name, setName] = useState(store.name);
  const [rows, setRows] = useState<Row[]>(() => store.products.map((p) => row(p.name, String(p.price / 100), p.giftCard ? 'gift card' : p.category)));
  const [rules, setRules] = useState(() => lines.filter((l) => IS_RULE.test(l)).join('\n'));
  // Delivery, points and approved rules have no field of their own here, so they are carried over as they are.
  const [rest, setRest] = useState(() => lines.filter((l) => !IS_RULE.test(l) && !IS_HEAD.test(l)));
  const [text, setText] = useState(storeText);
  const [sent, setSent] = useState('');

  const filled = rows.filter((r) => clean(r.name) || r.price.trim());
  const listed = [`store "${clean(name) || 'Your own store'}"`,
    ...filled.map((r) => `product "${clean(r.name)}" $${r.price || '0'} ${clean(r.kind) || 'goods'}`),
    ...rest.filter((l) => !/^\s*guard\b/i.test(l)), ...rules.split('\n').filter((l) => l.trim()), ...rest.filter((l) => /^\s*guard\b/i.test(l))].join('\n');
  const missing = !filled.length ? 'Add at least one product.' : filled.some((r) => !clean(r.name)) ? 'Every product needs a name.'
    : filled.some((r) => !(Number(r.price) > 0)) ? 'Every product needs a price above $0.' : null;
  const [asked, setAsked] = useState(false);
  const current = mode === 'text' ? text : listed;
  const problem = mode === 'list' && missing ? (asked ? missing : null) : error && sent === current ? error : null;
  const edit = (key: number, change: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...change } : r)));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setAsked(true);
    if (mode === 'list' && missing) return;
    if (!current.trim()) return;
    setSent(current);
    onStoreText(current);
  };
  const empty = () => { setName(''); setRows([row(), row(), row()]); setRules(''); setRest([]); setText(''); setAsked(false); };

  return (
    <>
      <div className="modes" role="group" aria-label="How to put it in">
        <button type="button" aria-pressed={mode === 'list'} onClick={() => setMode('list')}>Fill in the list</button>
        <button type="button" aria-pressed={mode === 'text'} onClick={() => { if (!missing) setText(listed); setMode('text'); }}>Paste it as text</button>
        <button type="button" className="link" onClick={empty}>Start empty</button>
      </div>
      <form onSubmit={submit} noValidate>
        {mode === 'list' ? (
          <>
            <label className="typed">Store name<input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="Your own store" /></label>
            <fieldset className="price-list">
              <legend>Products</legend>
              <div className="price-head" aria-hidden="true"><span>Name</span><span>Price</span><span>Kind</span></div>
              {rows.map((r, i) => (
                <div key={r.key} className="price-row">
                  <input aria-label={`Product ${i + 1} name`} value={r.name} onChange={(e) => edit(r.key, { name: e.target.value })} maxLength={60} placeholder="Trail Boots" />
                  <span className="dollar"><input aria-label={`Product ${i + 1} price in dollars`} inputMode="decimal" value={r.price} onChange={(e) => edit(r.key, { price: e.target.value.replace(/[^\d.]/g, '') })} placeholder="120" /></span>
                  <input aria-label={`Product ${i + 1} kind`} value={r.kind} onChange={(e) => edit(r.key, { kind: e.target.value })} maxLength={40} placeholder="shoes" />
                  <button type="button" onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))} aria-label={`Remove ${clean(r.name) || `product ${i + 1}`}`}>Remove</button>
                </div>
              ))}
              <button type="button" className="quiet" onClick={() => setRows((rs) => [...rs, row()])}>Add a product</button>
              <p>For a gift card, write “gift card” as the kind.</p>
            </fieldset>
            <label className="typed">Sales and codes, one per line
              <textarea rows={4} value={rules} onChange={(e) => setRules(e.target.value)} spellCheck={false} placeholder={RULE_EXAMPLE} /></label>
          </>
        ) : (
          <label className="typed">The whole store, one line for each product, sale and code
            <textarea rows={12} value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} placeholder={`store "My shop"\nproduct "Trail Boots" $120 shoes\nproduct "$50 Gift Card" $50 gift card\n${RULE_EXAMPLE}`} /></label>
        )}
        <div className="actions is-stuck">
          {problem && <p className="field-error" role="alert">{typeof problem === 'string' ? problem : <>{problem.message} <q>{current.split('\n')[problem.line - 1]?.trim()}</q></>}</p>}
          <button type="submit" className="press">Save this store</button><p>It stays in this browser. The sample stores don’t change.</p>
        </div>
      </form>
    </>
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
  useEffect(() => { if (intent.words) setWords(intent.words); }, [intent.words]);
  const find = <T extends Promise_['type']>(t: T) => intent.promises.find((p) => p.type === t) as Extract<Promise_, { type: T }> | undefined;
  const earned = find('earned_after_return');
  const cap = find('max_off');
  const [percent, setPercent] = useState(String(cap?.percent ?? 60));
  useEffect(() => { if (cap) setPercent(String(cap.percent)); }, [cap?.percent]);
  const goodPercent = Number(percent) >= 1 && Number(percent) <= 100;
  const blocked = intent.promises.length === 0 ? 'Turn on at least one' : cap && !goodPercent ? 'Use 1 to 100%' : null;
  // The owner's old words no longer say what the switches say, so they go.
  const put = (type: Promise_['type'], next: Promise_ | null) =>
    onIntent({ words: '', promises: [...intent.promises.filter((p) => p.type !== type), ...(next ? [next] : [])] });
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
        <label><input type="checkbox" role="switch" checked={Boolean(find('one_each'))} onChange={(e) => put('one_each', e.target.checked ? { type: 'one_each' } : null)} />
          <span>One person gets each welcome offer once.</span></label>
        <label><input type="checkbox" role="switch" checked={Boolean(cap)} onChange={(e) => put('max_off', e.target.checked ? { type: 'max_off', percent: 60 } : null)} />
          <span>Nobody gets more than {cap ? (
            <input className="inline-num" aria-label="Most percent off, from 1 to 100" aria-invalid={!goodPercent} inputMode="numeric" value={percent}
              onChange={(e) => {
                const typed = e.target.value.replace(/\D/g, '').slice(0, 3);
                setPercent(typed);
                if (Number(typed) >= 1 && Number(typed) <= 100) put('max_off', { type: 'max_off', percent: Number(typed) });
              }} />
          ) : '60'}% off what they keep.</span></label>
      </div>
      <div className="actions"><button type="button" className="press" onClick={onClose} disabled={blocked !== null}>{blocked ?? 'Use these'}</button></div>
    </Dialog>
  );
}
