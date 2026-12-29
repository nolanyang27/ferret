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
        <h2 id="mem-h">Ferret remembers every trick it finds.</h2>
        <p className="lede">{entries.length
          ? 'It tries each one again after every change to the rules.'
          : 'Nothing yet. The first trick Ferret finds is kept here.'}</p>
        {entries.length > 0 && <button type="button" className="quiet" onClick={onReplay} disabled={replaying}>{replaying ? 'Trying them' : entries.length === 1 ? 'Try it again now' : 'Try them all again now'}</button>}
        {result && !replaying && <p role="status"><b>{replayed(result)}</b></p>}
      </div>
      {entries.length > 0 && (
        <details className="more"><summary>{entries.length === 1 ? 'See the trick' : `See the ${entries.length} tricks`}</summary><ul>
          {entries.map((m) => (
            <li key={m.id} className={m.closedBy ? '' : 'is-open'}>
              <strong>{tidy(m.headline)}</strong><b>{money(m.amount)}</b>
              <span>{m.closedBy ? `Stopped by: ${m.closedBy.map(tidy).join('. ')}` : 'Still works. No rule stops it yet.'}</span>
            </li>
          ))}
        </ul></details>
      )}
    </section>
  );
}
