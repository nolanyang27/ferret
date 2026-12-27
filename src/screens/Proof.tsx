import type { Proof as Smallest } from './trust-types';
import { money } from './money';
import { tidy } from './view';

const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];
const word = (x: number) => WORDS[x] ?? String(x);
const n = (x: number) => x.toLocaleString('en-US');

/**
 * Why this many rules and not fewer: no smaller set works, and here is what comes back without each rule.
 * Don't write that every smaller set was tried. Sets that lack a rule nothing else can replace are ruled out without a replay.
 */
export function Proof({ rules, proof }: { rules: string[]; proof: Smallest }) {
  const all = rules.map(tidy);
  return (
    <section className="proof" aria-labelledby="proof-h">
      <div className="split">
        <h2 id="proof-h">{word(all.length)} {all.length === 1 ? 'rule' : 'rules'}. {all.length === 1 ? 'Doing nothing won’t hold.' : proof.complete ? 'Fewer won’t hold.' : 'Each one is needed.'}</h2>
        <p className="lede">{proof.complete
          ? <>There were {n(proof.choices)} rules to choose from. {proof.smaller === 1 ? 'The one smaller set doesn’t work: it' : `None of the ${n(proof.smaller)} smaller sets works. Each one`} lets {proof.tricks === 1 ? 'the trick Ferret found' : `at least one of the ${n(proof.tricks)} tricks Ferret found`} through, or raises the price of at least one of the {n(proof.orders)} normal orders.</>
          : <>Take any of them down and a trick comes back. Ferret has not ruled out every smaller set.</>}</p>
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
