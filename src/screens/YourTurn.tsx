import { useState } from 'react';
import type { Guard } from './core-types';
import { redIn, useRing } from './useWall';
import { tidy } from './view';
import { Hall } from './Hall';
import { slipOfOrder } from './hall/slip';
import { nextRed } from './useSlip';
import { TagStrip } from './Wall';
import type { OrderStory, Wall, WallSource } from './wall-types';

const n = (x: number) => x.toLocaleString('en-US');
const same = (a: Guard, b: Guard) => JSON.stringify(a) === JSON.stringify(b);

/** A person takes the Fixer's place. Every switch rings up every order again on the real engine. */
export function YourTurn({ source, wall, ferret, store }: { source: WallSource; wall: Wall; ferret: Guard[]; store: string }) {
  // The Fixer's own rules first, so taking one down is the first thing to try.
  const [hung, setHung] = useState<Guard[]>(ferret);
  const [story, setStory] = useState<{ i: number; order: OrderStory } | null>(null);
  const [touched, setTouched] = useState(false);
  const { ring, busy } = useRing(source, hung);
  const lost = ring?.lost ?? wall.lost;
  const red = redIn(lost);
  const hurt = ring?.dearer.length ?? 0;
  const night = red > 0;
  const mine = !(hung.length === ferret.length && hung.every((g) => ferret.some((f) => same(f, g))));
  const change = (next: Guard[]) => { setHung(next); setStory(null); setTouched(true); };
  const flip = (g: Guard) => change(hung.some((h) => same(h, g)) ? hung.filter((h) => !same(h, g)) : [...hung, g]);
  const rules = [...wall.safeguards].sort((a, b) => Number(ferret.some((f) => same(f, b.guard))) - Number(ferret.some((f) => same(f, a.guard))));
  const showRed = () => { const next = nextRed(lost, story?.i ?? -1); if (next !== undefined) void pick(next); };
  const pick = async (i: number) => { const order = await source.order('tried', i, hung).catch(() => null); if (order) setStory({ i, order }); };
  const says = !touched ? ['Every strip is white.', ferret.length ? 'These are the Fixer’s rules. Take one down.' : 'Nothing gets out of this store.']
    : red && hurt ? ['Still red, and honest customers pay.', 'Red strips are thefts. Red tags are normal orders that now cost more.']
    : red ? ['The store is being robbed.', `${n(red)} orders walk out with money.`]
    : hurt ? ['Safe, but not fair.', `No order gets out, and ${n(hurt)} normal ${hurt === 1 ? 'order costs' : 'orders cost'} more.`]
    : mine && ferret.length && hung.length > ferret.length ? ['Safe and fair, with more rules.', `You used ${hung.length}. The Fixer needed ${ferret.length}.`]
    : mine && ferret.length ? [hung.length < ferret.length ? 'You beat the Fixer.' : 'You did it.', `No strip is red and no normal order costs more, with ${hung.length} ${hung.length === 1 ? 'rule' : 'rules'}. The Fixer used ${ferret.length}.`]
    : mine ? ['Every strip is white.', 'Nothing gets out, and no normal order costs more.']
    : ['White again.', 'That is the Fixer’s set.'];

  return (
    <section className={`turn-it ${night ? 'is-night' : ''}`} aria-labelledby="turn-h">
      <div className="split">
        <h2 id="turn-h">Now you be the Fixer.</h2>
        <p className="lede">Turn every strip white without charging a normal customer more. Each time you hang a rule or take one down, the engine rings up {n(wall.lost.length)} orders again.</p>
      </div>
      <div className="turn-grid">
        <div className="turn-rules">
          <div className="turn-sets">
            <button type="button" className="quiet" onClick={() => change([])} disabled={!hung.length}>Take them all down</button>
            {ferret.length > 0 && <button type="button" className="quiet" onClick={() => change(ferret)} disabled={!mine}>Hang the Fixer’s rules</button>}
          </div>
          <fieldset>
            <legend>Rules you can hang</legend>
            {rules.map((s) => {
              const on = hung.some((h) => same(h, s.guard));
              return <label key={s.text} className={on ? 'is-hung' : undefined}><input type="checkbox" role="switch" checked={on} onChange={() => flip(s.guard)} /><span>{tidy(s.text)}</span></label>;
            })}
          </fieldset>
        </div>
        <div className="turn-wall">
          <div className="turn-says" role="status"><strong>{says[0]}</strong><span>{says[1]}</span></div>
          <Hall showing={{ wall, lost, tried: lost.length, night, shot: 'turn', tapes: rules.filter((s) => hung.some((h) => same(h, s.guard))).slice(0, 7).map((s) => ({ text: tidy(s.text), state: 'up' as const })), slip: story && slipOfOrder(story.order, store, `turn-${story.i}-${hung.length}`) }} onPick={pick}
            label={`${n(lost.length)} orders hang as paper strips. ${n(red)} of them have a red end, which is money the store lost.`} />
          <div className="tags-line">
            <p>{hurt ? <><b className="red">{n(hurt)} cost more</b><small>of {n(wall.normal)} normal orders</small></> : <>{n(wall.normal)} normal orders<small>All cost the same</small></>}</p>
            <TagStrip total={wall.normal} dearer={ring?.dearer ?? new Uint16Array(0)} night={night} />
          </div>
          <div className="turn-foot">
            {story && <button type="button" className="quiet" onClick={() => setStory(null)}>Hang it back up</button>}
            {red > 0 && <button type="button" className="quiet" onClick={showRed}>{story ? 'Show another red one' : 'Show me a red one'}</button>}
            <span>{busy || !ring ? 'Ringing up every order' : `${n(wall.lost.length + wall.normal)} orders rung up in ${(ring.ms / 1000).toFixed(2)} seconds on this device.`} Simulated orders.</span>
          </div>
        </div>
      </div>
    </section>
  );
}
