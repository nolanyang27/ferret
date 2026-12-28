import { useMemo, useState, type CSSProperties } from 'react';
import { Room } from './Room';
import { POLICY_SAMPLE, POLICY_TEST } from './policy-sample';
import type { PolicyReading, PolicySource } from './policy-types';
import { tidy } from './view';

const LONGEST = 6000;
const n = (x: number) => x.toLocaleString('en-US');

/** `sale "Winter": spend $80, get $10 off` becomes a name and what it does. */
export function readLine(line: string): { title: string; text: string } {
  const [, kind = '', name = '', rest = ''] = /^(sale|code|shipping|points|reward|referral)\s*([^:]*):\s*(.*)$/.exec(line) ?? [];
  const title = { sale: name, code: name, reward: name, shipping: 'Shipping', points: 'Points', referral: 'Bring a friend' }[kind] ?? '';
  return { title: (kind === 'code' ? 'Code ' : '') + tidy(title.replace(/"/g, '')) || 'Rule', text: tidy((rest || line).replace(/^\w/, (c) => c.toUpperCase())) };
}

/** Finds quoted words in the text the way the checker does: capitals, quote marks and line breaks don't matter. */
function places(text: string, quotes: string[]): [number, number][] {
  const at: number[] = [];
  let flat = '';
  for (let i = 0; i < text.length; i++) {
    const c = /\s/.test(text[i]!) ? ' ' : text[i]!.replace(/[“”]/, '"').replace(/[‘’]/, "'").toLowerCase();
    if (c === ' ' && (flat === '' || flat.endsWith(' '))) continue;
    for (const one of c) { flat += one; at.push(i); }
  }
  return quotes.flatMap((q) => {
    const want = q.replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/\s+/g, ' ').trim().toLowerCase();
    const from = want ? flat.indexOf(want) : -1;
    return from < 0 ? [] : [[at[from]!, at[from + want.length - 1]! + 1] as [number, number]];
  });
}

interface Piece { text: string; rules: number[]; starts: number[]; left: boolean }

/** The policy cut wherever a quote starts or ends. */
function cut(text: string, reading: PolicyReading): Piece[] {
  const rules = reading.lines.flatMap((l, i) => places(text, l.quotes).map(([a, b]) => ({ a, b, i })));
  const left = places(text, reading.leftOut.map((l) => l.quote));
  const edges = [...new Set([0, text.length, ...rules.flatMap((r) => [r.a, r.b]), ...left.flat()])].sort((a, b) => a - b);
  return edges.slice(0, -1).map((a, k) => ({
    text: text.slice(a, edges[k + 1]),
    rules: [...new Set(rules.filter((r) => r.a <= a && a < r.b).map((r) => r.i))],
    starts: [...new Set(rules.filter((r) => r.a === a).map((r) => r.i))],
    left: left.some(([x, y]) => x <= a && a < y),
  }));
}

const productsIn = (store: string) => store.split('\n').flatMap((l) => { const m = /^\s*product\s+"([^"]+)"\s+(\$[\d.,]+)/i.exec(l); return m ? [{ name: m[1]!, price: m[2]! }] : []; });
const nameIn = (store: string) => /^\s*store\s+"([^"]+)"/im.exec(store)?.[1] ?? 'this store';
/** The name and the products only. The rules come from the policy. */
const shelf = (store: string) => store.split('\n').filter((l) => /^\s*(store|product)\b/i.test(l)).join('\n');

interface Answer { reading: PolicyReading; recorded: boolean; why?: string }
interface Props extends PolicySource { /** The store on screen, as text. */ storeText?: string; onEditStore?: () => void; onClose: () => void }

/** What was pasted last, so it is still here after a look at the store. */
let kept = '';

/** On a short phone an answer can land below the screen. */
const bringUp = (e: HTMLElement | null) => e?.scrollIntoView({ block: 'center' });

/** Paste a policy written for people. The AI turns it into rules, code checks each one, and a person says which count. */
export function PolicyRoom({ read, model, onUse, replaces, storeText, onEditStore, onClose }: Props) {
  const sample = POLICY_SAMPLE;
  const [mine, setMine] = useState(false);
  const [drafts, setDrafts] = useState({ sample: sample.policy, mine: kept });
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [off, setOff] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [near, setNear] = useState<number | null>(null);

  const store = shelf(mine ? storeText ?? '' : sample.store);
  const policy = mine ? drafts.mine : drafts.sample;
  const untouched = !mine && policy.trim() === sample.policy.trim();
  /** Rules are numbered the way the page is read. */
  const inOrder = (r: PolicyReading): PolicyReading => {
    const first = (l: PolicyReading['lines'][number]) => Math.min(...places(policy.trim(), l.quotes).map(([a]) => a), LONGEST);
    return { ...r, lines: [...r.lines].sort((a, b) => first(a) - first(b)) };
  };
  const show = (to: Answer | null) => { setAnswer(to && { ...to, reading: inOrder(to.reading) }); setOff([]); setNear(null); setError(null); };
  const turn = (to: boolean) => { setMine(to); show(null); };

  const go = async () => {
    setError(null);
    if (!read) return show({ reading: sample.recorded.reading, recorded: true });
    setBusy(true);
    try {
      show({ reading: await read(policy.trim(), store), recorded: false });
    } catch (e) {
      const why = e instanceof Error && e.message ? e.message : 'The AI didn’t answer.';
      if (untouched) show({ reading: sample.recorded.reading, recorded: true, why });
      else setError(why);
    }
    setBusy(false);
  };

  const lines = answer?.reading.lines ?? [];
  const chosen = lines.filter((_, i) => !off.includes(i));
  const canRead = read ? policy.trim().length > 0 && policy.length <= LONGEST : untouched;

  return (
    <Room title="Let the AI read a written policy" onClose={onClose}>
      <div className="policy">
        <section className="policy-text" aria-label="The policy">
          <div className="tabs" role="group" aria-label="Whose policy">
            <button type="button" aria-pressed={!mine} disabled={busy} onClick={() => turn(false)}>An example</button>
            {storeText && <button type="button" aria-pressed={mine} disabled={busy} onClick={() => turn(true)}>Your own words</button>}
            {answer && <button type="button" className="link" onClick={() => show(null)}>Edit</button>}
          </div>
          {answer
            ? <PolicyPaper pieces={cut(policy.trim(), answer.reading)} near={near} off={off} onNear={setNear} />
            : <textarea className="paper" aria-label="The policy, in the owner’s words" value={policy} maxLength={LONGEST} readOnly={busy || (!read && !mine)} placeholder="Paste a sales page, an email, or the sign by the till."
                onChange={(e) => { if (mine) kept = e.target.value; setDrafts((d) => ({ ...d, [mine ? 'mine' : 'sample']: e.target.value })); }} />}
          <p className="small">{nameIn(store)} is {mine ? 'the store on screen' : 'made up'}. It sells {productsIn(store).map((x) => `${x.name} ${x.price}`).join(', ')}.{mine && onEditStore && <> <button type="button" className="link" onClick={onEditStore}>Change what it sells</button></>}</p>
        </section>

        <section className="policy-rules" aria-live="polite">
          {answer ? (
            <>
              <h3>{lines.length === 0 ? 'The AI found no rules it could use.' : `The AI found ${lines.length === 1 ? 'one rule' : `${n(lines.length)} rules`}.`}</h3>
              {answer.recorded
                ? <p className="policy-source"><b>Recorded answer.</b> {answer.why ? `${answer.why} ` : 'No AI is connected here. '}This is what {sample.recorded.model} answered on {when(sample.recorded.at)}, in {(sample.recorded.ms / 1000).toFixed(1)} seconds.</p>
                : <p className="policy-source"><b>Live answer</b> from {model ?? 'the AI'}, just now.</p>}
              <ol className="found">
                {lines.map((l, i) => {
                  const r = readLine(l.line);
                  return (
                    <li key={i} style={{ '--i': i } as CSSProperties} className={off.includes(i) ? 'is-off' : undefined} onMouseEnter={() => setNear(i)} onMouseLeave={() => setNear(null)} onFocus={() => setNear(i)} onBlur={() => setNear(null)}>
                      <label className="ticket"><input type="checkbox" checked={!off.includes(i)} onChange={(e) => setOff((o) => (e.target.checked ? o.filter((x) => x !== i) : [...o, i]))} />
                        <span><strong>{i + 1}. {r.title}</strong><span>{r.text}</span></span></label>
                      <blockquote>{l.quotes.map((q) => <span key={q}>{said(q)}</span>)}</blockquote>
                    </li>
                  );
                })}
              </ol>
              {lines.length > 0 && <p className="small">Plain code checked each rule. The quoted words are in the policy, and so are the numbers. It can still be misread: on {POLICY_TEST.policies} made-up policies, gemini-3.5-flash-lite got {POLICY_TEST.right} of {POLICY_TEST.facts} facts right. Untick any rule that’s wrong.</p>}
              {answer.reading.leftOut.length > 0 && (
                <div className="policy-left"><h4>Left out, and why</h4>
                  <ul>{answer.reading.leftOut.map((l) => <li key={l.quote}><span>{said(l.quote)}</span> <b>{sentence(l.why)}</b></li>)}</ul></div>
              )}
              {answer.reading.refused.length > 0 && (
                <div className="policy-left is-refused"><h4>Refused by the check</h4>
                  <ul>{answer.reading.refused.map((l) => <li key={l.line}><span>{readLine(l.line).text}</span> <b>{tidy(l.problem)}</b></li>)}</ul></div>
              )}
            </>
          ) : (
            <div className="policy-how">
              <h3>{busy ? 'The AI is reading.' : 'Your sales, in your own words.'}</h3>
              <p>{busy ? 'It picks out each deal and copies the words it came from. This takes a few seconds.' : 'Old offers, jokes and second thoughts can stay in. The AI picks out what counts today and shows the words behind each rule.'}</p>
              {!busy && <p>Then you decide which rules are right, and Ferret tries to rob the store that has them.</p>}
              {!read && mine && <p className="policy-source"><b>No AI is connected here,</b> so only the example can be read. You can still type your rules from the first screen.</p>}
              {error && <div className="policy-source is-bad" role="alert" ref={bringUp}><p>{mine ? error.replace(/\s*Try the example, or type the rules yourself.*$/, '') : error}</p>
                {mine && <div className="policy-next"><button type="button" className="quiet" onClick={() => turn(false)}>Try the example</button>{onEditStore && <button type="button" className="quiet" onClick={onEditStore}>Type the rules yourself</button>}</div>}</div>}
            </div>
          )}
          <div className="actions">
            {answer
              ? <button type="button" className="press" disabled={chosen.length === 0} onClick={() => setError(onUse(`${store}\n${chosen.map((l) => l.line).join('\n')}\n`, mine ? undefined : sample.promises))}>{chosen.length === 1 ? 'Use this rule and rob the store' : `Use ${chosen.length === lines.length ? 'these' : 'the'} ${n(chosen.length)} rules and rob the store`}</button>
              : <button type="button" className="press" disabled={busy || !canRead} onClick={go}>{busy ? 'Reading' : 'Read this policy'}</button>}
            {answer && error && <p className="policy-source is-bad" role="alert" ref={bringUp}>{error}</p>}
            {answer && replaces && <p className="small">This takes the place of {replaces}, your own store.</p>}
          </div>
        </section>
      </div>
    </Room>
  );
}

/** Someone else's words stay exactly as they wrote them. Quote marks inside become single ones. */
const said = (q: string) => `“${q.trim().replace(/["“]([^"”]*)["”]/g, '‘$1’')}”`;
const sentence = (s: string) => tidy(s.trim().replace(/^\w/, (c) => c.toUpperCase()).replace(/\.?$/, '.'));
const when = (at: string) => new Date(at).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });

/** The owner's own page, with the words behind each rule marked. */
function PolicyPaper({ pieces, near, off, onNear }: { pieces: Piece[]; near: number | null; off: number[]; onNear: (i: number | null) => void }) {
  const body = useMemo(() => pieces.map((p, k) => {
    if (p.rules.length === 0) return p.left ? <span key={k} className="is-left">{p.text}</span> : <span key={k}>{p.text}</span>;
    const gone = p.rules.every((r) => off.includes(r));
    return (
      <mark key={k} style={{ '--i': p.rules[0] } as CSSProperties} className={`${gone ? 'is-off' : ''} ${near !== null && p.rules.includes(near) ? 'is-near' : ''}`} onMouseEnter={() => onNear(p.rules[0]!)} onMouseLeave={() => onNear(null)}>
        {p.starts.length > 0 && <b aria-hidden="true">{p.starts.map((s) => s + 1).join(', ')}</b>}{p.text}
      </mark>
    );
  }), [pieces, near, off, onNear]);
  return <div className={`paper ${near !== null ? 'has-near' : ''}`} tabIndex={0} role="group" aria-label="The policy, with the words behind each rule marked">{body}</div>;
}
