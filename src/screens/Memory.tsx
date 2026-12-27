import type { MemoryEntry } from './core-types';
import { money } from './money';
import { tidy } from './view';

interface Props { entries: MemoryEntry[]; replaying?: boolean; result?: { total: number; stillWork: number }; onReplay: () => void }

export function Memory({ entries, replaying, result, onReplay }: Props) {
  return (
    <section className="memory" aria-labelledby="mem-h">
      <div>
        <h2 id="mem-h">Every trick it finds, it remembers.</h2>
        <p className="lede">{entries.length
          ? 'All of them are replayed after each change to the rules, so an old leak can’t quietly come back.'
          : 'Nothing is remembered yet. The first leak you find will be kept here and replayed after every change.'}</p>
        {entries.length > 0 && <button type="button" className="quiet" onClick={onReplay} disabled={replaying}>{replaying ? 'Replaying' : 'Replay them all now'}</button>}
        {result && !replaying && <p role="status"><b>{result.stillWork === 0 ? `None of the ${result.total} work any more.` : `${result.stillWork} of ${result.total} still work.`}</b></p>}
      </div>
      {entries.length > 0 && (
        <ul>
          {entries.map((m) => (
            <li key={m.id} className={m.closedBy ? '' : 'is-open'}>
              <strong>{tidy(m.headline)}</strong><b>{money(m.amount)}</b>
              <span>{m.closedBy ? `Blocked by: ${m.closedBy.map(tidy).join('. ')}` : 'Still open'}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
