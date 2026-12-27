import { useState } from 'react';
import type { Guard } from './core-types';
import { redIn, useRing } from './useWall';
import { tidy } from './view';
import { Story } from './WallStage';
import { TagStrip, WallBoard } from './Wall';
import type { OrderStory, Wall, WallSource } from './wall-types';

const n = (x: number) => x.toLocaleString('en-US');
const same = (a: Guard, b: Guard) => JSON.stringify(a) === JSON.stringify(b);

/** A person takes the Fixer's place. Every switch rings up every order again on the real engine. */
export function YourTurn({ source, wall, ferret }: { source: WallSource; wall: Wall; ferret: Guard[] }) {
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
  const showRed = async () => {
    const reds = [...lost.keys()].filter((i) => lost[i]);
    // Each press moves on through the red ones, far enough apart to look different.
    const next = reds.find((i) => i > (story?.i ?? -1) + 700) ?? reds[0];
    if (next !== undefined) { const order = await source.order('tried', next, hung).catch(() => null); if (order) setStory({ i: next, order }); }
  };
  const pick = async (i: number) => { const order = await source.order('tried', i, hung).catch(() => null); if (order) setStory({ i, order }); };
  const says = !touched ? ['The lights are on.', ferret.length ? 'These are the Fixer’s rules. Take one down.' : 'Nothing gets out of this store.']
    : red && hurt ? ['Still dark, and honest customers pay.', 'Red holes are thefts. Red tags are normal orders that now cost more.']
    : red ? ['The lights are out.', `${n(red)} orders walk out with money.`]
    : hurt ? ['Safe, but not fair.', `No order gets out, and ${n(hurt)} normal ${hurt === 1 ? 'order costs' : 'orders cost'} more.`]
    : mine && ferret.length && hung.length > ferret.length ? ['Safe and fair, with more rules.', `You used ${hung.length}. The Fixer needed ${ferret.length}.`]
    : mine && ferret.length ? [hung.length < ferret.length ? 'You beat the Fixer.' : 'You did it.', `Every hole is closed and every tag is white, with ${hung.length} ${hung.length === 1 ? 'rule' : 'rules'}. The Fixer used ${ferret.length}.`]
    : mine ? ['The lights are on.', 'Nothing gets out, and no normal order costs more.']
    : ['The lights are back on.', 'That is the Fixer’s set.'];

  return (
    <section className={`turn-it ${night ? 'is-night' : ''}`} aria-labelledby="turn-h">
      <div className="split">
        <h2 id="turn-h">Now you be the Fixer.</h2>
        <p className="lede">Close every red hole without turning a white tag red. Each time you hang a rule or take one down, the engine rings up {n(wall.lost.length)} orders again.</p>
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
          <WallBoard wall={wall} now={lost} shown={wall.lost.length} night={night} picked={story?.i ?? null} onPick={pick} />
          {story && <Story story={story.order} at={story.i} onClose={() => setStory(null)} />}
          <div className="tags-line">
            <p>{hurt ? <><b className="red">{n(hurt)} cost more</b><small>of {n(wall.normal)} normal orders</small></> : <>{n(wall.normal)} normal orders<small>All cost the same</small></>}</p>
            <TagStrip total={wall.normal} dearer={ring?.dearer ?? new Uint16Array(0)} night={night} />
          </div>
          <div className="turn-foot">
            {red > 0 && <button type="button" className="quiet" onClick={showRed}>{story ? 'Show another red one' : 'Show me a red one'}</button>}
            <span>{busy || !ring ? 'Ringing up every order' : `${n(wall.lost.length + wall.normal)} orders rung up in ${(ring.ms / 1000).toFixed(2)} seconds on this device.`} Simulated orders.</span>
          </div>
        </div>
      </div>
    </section>
  );
}
