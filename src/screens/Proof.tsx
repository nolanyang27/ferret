import type { Proof as Smallest } from './trust-types';
import { money } from './money';
import { tidy } from './view';

const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];
const word = (x: number) => WORDS[x] ?? String(x);
const n = (x: number) => x.toLocaleString('en-US');

/** Why this many rules and not fewer: every smaller set was tried, and here is what comes back without each one. */
export function Proof({ rules, proof }: { rules: string[]; proof: Smallest }) {
  const all = rules.map(tidy);
  return (
    <section className="proof" aria-labelledby="proof-h">
      <div className="split">
        <h2 id="proof-h">{word(all.length)} {all.length === 1 ? 'rule' : 'rules'}. {all.length === 1 ? 'Doing nothing' : 'Fewer'} won’t hold.</h2>
        <p className="lede">{proof.complete
          ? <>There were {n(proof.choices)} rules to choose from. Ferret tried {proof.smaller === 1 ? 'the one smaller set' : `all ${n(proof.smaller)} smaller sets`} against {proof.tricks === 1 ? 'the trick' : `the ${n(proof.tricks)} tricks`} it found and {n(proof.orders)} normal orders. Every one lets a trick through or charges an honest customer more.</>
          : <>Take any of them down and a trick comes back. There were too many smaller sets to try them all.</>}</p>
      </div>
      <ul className="sets">
        {proof.needs.map((e) => {
          const gone = tidy(e.rule);
          return (
            <li key={gone}>
              <span className="hooks" aria-hidden="true">{all.map((r) => <i key={r} className={r === gone ? undefined : 'is-hung'} />)}</span>
              <p>Without: <b>{gone}</b></p>
              <p className="set-fails"><b>{e.loses > 0 ? `${money(e.loses)} gets out.` : 'A trick gets out.'}</b> {tidy(e.trick)}</p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
