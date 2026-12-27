import { useEffect, useState, type FormEvent } from 'react';
import { Dialog } from './Dialogs';
import { Ticket } from './Tickets';
import type { ApprovalRecord, CheckRecords } from './trust-types';
import { tidy } from './view';

export type Answer = ApprovalRecord['did'];
const DID: Record<Answer, string> = { approved: 'Approved', 'turned down': 'Turned down', undone: 'Undone' };
const VERB: Record<Answer, { title: string; press: string; note: string }> = {
  approved: { title: 'Put your name on it.', press: 'Sign and turn on', note: 'These rules go live in this store.' },
  'turned down': { title: 'Put your name on it.', press: 'Sign and turn down', note: 'The store stays as it is.' },
  undone: { title: 'Put your name on it.', press: 'Sign and undo', note: 'These rules come off again.' },
};

interface SignProps { answer: Answer | null; rules: string[]; name: string; onSign: (name: string) => void; onClose: () => void }

/** The last step belongs to a person, and it carries their name. */
export function SignDialog({ answer, rules, name, onSign, onClose }: SignProps) {
  const [typed, setTyped] = useState(name);
  useEffect(() => { if (answer) setTyped(name); }, [answer, name]);
  const v = answer && VERB[answer];
  const submit = (e: FormEvent) => { e.preventDefault(); if (typed.trim()) onSign(typed.trim()); };
  return (
    <Dialog open={answer !== null} title={v?.title ?? ''} onClose={onClose}>
      <form onSubmit={submit}>
        <Ticket lines={rules} state={answer === 'approved' ? 'new' : 'rejected'} note={v?.note} />
        <label className="typed">Your name
          <input value={typed} onChange={(e) => setTyped(e.target.value)} maxLength={60} autoComplete="name" required autoFocus />
        </label>
        <p className="small">Your browser signs this answer with a key it keeps to itself. The name and the key stay on this device.</p>
        <div className="actions"><button type="submit" className="press" disabled={!typed.trim()}>{v?.press}</button><button type="button" className="quiet" onClick={onClose}>Not yet</button></div>
      </form>
    </Dialog>
  );
}

const when = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? iso : d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); };
/** The change a cheat would make: a yes becomes a no, or the other way round. */
const flipped = (r: ApprovalRecord): ApprovalRecord => ({ ...r, did: r.did === 'approved' ? 'turned down' : 'approved' });

/** Who said yes to what. Anyone can try to change a line and watch the check fail. */
export function Approvals({ records, check, onDownload }: { records: ApprovalRecord[]; check: CheckRecords; onDownload?: () => void }) {
  const [altered, setAltered] = useState<number | null>(null);
  const [good, setGood] = useState<(string | null)[] | null>(null);
  const shown = records.map((r) => (r.n === altered ? flipped(r) : r));
  useEffect(() => {
    let live = true;
    check(records.map((r) => (r.n === altered ? flipped(r) : r))).then((g) => live && setGood(g.lines), () => live && setGood(records.map(() => 'It could not be checked.')));
    return () => { live = false; };
  }, [records, altered, check]);
  return (
    <section className="signed" aria-labelledby="signed-h">
      <div>
        <h2 id="signed-h">Every yes has a name on it.</h2>
        <p className="lede">{records.length ? 'Each answer is signed, and carries a print of the one before it. Change a line and the check shows it.' : 'Nothing has been approved yet. When you say yes or no to a rule, your signed answer is kept here.'}</p>
        {records.length > 0 && onDownload && <button type="button" className="quiet" onClick={onDownload}>Download the record</button>}
      </div>
      {records.length > 0 && (
        <ol>
          {shown.map((r, i) => {
            const ok = good ? good[i] === null : undefined;
            const mine = r.n === altered;
            return (
              <li key={r.n} className={ok === false ? 'is-broken' : undefined}>
                <strong>{DID[r.did]} by {r.who.name}</strong><time dateTime={r.at}>{when(r.at)}</time>
                <p>{r.rules.length ? r.rules.map(tidy).join('. ') : 'No rule was changed'}</p>
                <span className="seal" role="status">{ok === undefined ? 'Checking' : ok ? 'Checked' : mine ? 'This record was changed' : 'Follows a changed record'}</span>
                <button type="button" className="link" onClick={() => setAltered(mine ? null : r.n)}>{mine ? 'Put it back' : `Change “${DID[r.did]}” and see`}</button>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
