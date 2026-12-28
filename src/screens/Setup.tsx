import type { ReactNode } from 'react';
import type { Intent, Store } from './core-types';
import { intentLines } from './Panel';
import { RuleRail } from './Tickets';

interface Props {
  store: Store;
  intent: Intent;
  /** Rules approved on this or an earlier visit that are switched on now. */
  approved: string[];
  model: ReactNode;
  /** Who does the work here: a model, the trained network, or plain code. */
  workers: string;
  onShowApproved: () => void;
  onAdd: () => void;
  onRemove: (id: string) => void;
  onEditIntent: () => void;
  onEditStore?: () => void;
  onReset?: () => void;
}

/** The store before anyone attacks it: its rules, what its owner wants, and what will do the attacking. */
export function Setup({ store, intent, approved, model, workers, onShowApproved, onAdd, onRemove, onEditIntent, onEditStore, onReset }: Props) {
  return (
    <section className="setup" aria-labelledby="setup-h">
      <div className="setup-head">
        <h2 id="setup-h">The rules at {store.name}</h2>
        <p className="lede">Each one looks fair by itself. Ferret looks for the mix that isn’t.</p>
      </div>
      <RuleRail store={store} approved={approved} onShowApproved={onShowApproved} onAdd={onAdd} onRemove={onRemove} />
      <div className="setup-more">
        <div className="intent">
          <h3>What this owner wants</h3>
          {intent.words ? <blockquote>“{intent.words}”</blockquote> : <ul>{intentLines(intent).map((t) => <li key={t}>{t}</li>)}</ul>}
          <button type="button" className="link" onClick={onEditIntent}>Change this</button>
        </div>
        <div className="intent">
          <h3>Who does the looking</h3>
          <p>{workers}</p>
          {model}
        </div>
        {(onEditStore || onReset) && <div className="intent">
          <h3>Your own store</h3>
          <p>Type in products, prices and rules, and Ferret attacks those instead.</p>
          {onEditStore && <button type="button" className="link" onClick={onEditStore}>Use your own store</button>}
          {onReset && <button type="button" className="link" onClick={onReset}>Start this store over</button>}
        </div>}
      </div>
    </section>
  );
}
