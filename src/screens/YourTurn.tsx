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
  const [more, setMore] = useState(false);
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
  const says = !touched ? ['No strip is red.', ferret.length ? 'These are Ferret’s rules. Switch one off and see.' : 'No order costs this store money.']
    : red && hurt ? ['Not safe, and not fair.', 'Red strips cost the store money. Red tags are normal orders that now cost more.']
    : red ? ['The store is being robbed.', `${n(red)} orders cost the store money.`]
    : hurt ? ['Safe, but not fair.', `No order costs the store money, but ${n(hurt)} normal ${hurt === 1 ? 'order costs' : 'orders cost'} more.`]
    : mine && ferret.length && hung.length > ferret.length ? ['Safe and fair, with more rules.', `You used ${hung.length}. Ferret needed ${ferret.length}.`]
    : mine && ferret.length ? [hung.length < ferret.length ? 'You beat Ferret.' : 'You did it.', `No strip is red and no normal order costs more, with ${hung.length} ${hung.length === 1 ? 'rule' : 'rules'}. Ferret used ${ferret.length}.`]
    : mine ? ['No strip is red.', 'No order costs the store money, and no normal order costs more.']
    : ['Safe again.', 'These are Ferret’s own rules.'];

  return (
    <section className={`turn-it ${night ? 'is-night' : ''}`} aria-labelledby="turn-h">
      <div className="split">
        <h2 id="turn-h">Your turn: can you fix this store?</h2>
        <p className="lede">Switch rules on until no strip is red. Don’t make a normal customer pay more.</p>
      </div>
      <div className="turn-grid">
        <div className="turn-rules">
          <div className="turn-sets">
            <button type="button" className="quiet" onClick={() => change([])} disabled={!hung.length}>Switch all off</button>
            {ferret.length > 0 && <button type="button" className="quiet" onClick={() => change(ferret)} disabled={!mine}>Use Ferret’s rules</button>}
          </div>
          <fieldset>
            <legend>Rules you can switch on</legend>
            {rules.filter((s, i) => more || i < Math.max(4, ferret.length) || hung.some((h) => same(h, s.guard))).map((s) => {
              const on = hung.some((h) => same(h, s.guard));
              return <label key={s.text} className={on ? 'is-hung' : undefined}><input type="checkbox" role="switch" checked={on} onChange={() => flip(s.guard)} /><span>{tidy(s.text)}</span></label>;
            })}
          </fieldset>
          {!more && rules.length > Math.max(4, ferret.length) && <button type="button" className="quiet" onClick={() => setMore(true)}>Show {rules.length - Math.max(4, ferret.length)} more rules</button>}
        </div>
        <div className="turn-wall">
          <div className="turn-says" role="status"><strong>{says[0]}</strong><span>{says[1]}</span></div>
          <Hall later showing={{ wall, lost, tried: lost.length, night, shot: 'turn', tapes: rules.filter((s) => hung.some((h) => same(h, s.guard))).slice(0, 7).map((s) => ({ text: tidy(s.text), state: 'up' as const })), slip: story && slipOfOrder(story.order, store, `turn-${story.i}-${hung.length}`) }} onPick={pick}
            label={`${n(lost.length)} orders hang as paper strips. ${n(red)} of them have a red end, which is money the store lost.`} />
          <div className="tags-line">
            <p>{hurt ? <><b className="red">{n(hurt)} cost more</b><small>of {n(wall.normal)} normal orders</small></> : <>{n(wall.normal)} normal orders<small>All cost the same</small></>}</p>
            <TagStrip total={wall.normal} dearer={ring?.dearer ?? new Uint16Array(0)} night={night} />
          </div>
          <div className="turn-foot">
            {story && <button type="button" className="quiet" onClick={() => setStory(null)}>Put it back</button>}
            {red > 0 && <button type="button" className="quiet" onClick={showRed}>{story ? 'Show another red order' : 'Show me a red order'}</button>}
            <span>{busy || !ring ? 'Trying every order' : `${n(wall.lost.length + wall.normal)} simulated orders tried in ${(ring.ms / 1000).toFixed(2)} seconds`}</span>
          </div>
        </div>
      </div>
    </section>
  );
}
