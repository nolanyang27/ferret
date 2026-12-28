import type { MemoryEntry } from './core-types';
import { money } from './money';
import { tidy } from './view';

interface Props { entries: MemoryEntry[]; replaying?: boolean; result?: { total: number; stillWork: number }; onReplay: () => void }

function replayed({ total, stillWork }: { total: number; stillWork: number }): string {
  if (total === 1) return stillWork ? 'It still works.' : 'It doesn’t work any more.';
  if (stillWork === 0) return `None of the ${total} work any more.`;
  return `${stillWork} of ${total} still ${stillWork === 1 ? 'works' : 'work'}.`;
}

export function Memory({ entries, replaying, result, onReplay }: Props) {
  return (
    <section className="memory" aria-labelledby="mem-h">
      <div>
        <h2 id="mem-h">Every trick it finds, it remembers.</h2>
        <p className="lede">{entries.length
          ? 'Each one is replayed after each change to the rules, so an old leak can’t quietly come back.'
          : 'Nothing is remembered yet. The first leak you find will be kept here and replayed after every change.'}</p>
        {entries.length > 0 && <button type="button" className="quiet" onClick={onReplay} disabled={replaying}>{replaying ? 'Replaying' : entries.length === 1 ? 'Replay it now' : 'Replay them all now'}</button>}
        {result && !replaying && <p role="status"><b>{replayed(result)}</b></p>}
      </div>
      {entries.length > 0 && (
        <ul>
          {entries.map((m) => (
            <li key={m.id} className={m.closedBy ? '' : 'is-open'}>
              <strong>{tidy(m.headline)}</strong><b>{money(m.amount)}</b>
              <span>{m.closedBy ? `Blocked by: ${m.closedBy.map(tidy).join('. ')}` : 'Not closed yet: no rule is switched on for it'}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
