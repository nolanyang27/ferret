/** npm run demo-numbers: every number the app shows for its sample stores, from the same runs the app makes. */
import { ordinaryReturns } from '../src/agents/cashier.ts';
import { runFerret } from '../src/agents/run.ts';
import { money, parseRules } from '../src/core/language.ts';
import { samples } from '../src/core/samples.ts';
import type { Store } from '../src/core/types.ts';

const plainfield = samples.find((s) => s.id === 'plainfield')!;
const added = parseRules('sale "Boots bring socks": buy 1 Work Boots, get 1 Thermal Socks free', plainfield.store).rules;
const all: { name: string; store: Store; intent: (typeof samples)[0]['intent'] }[] = [
  ...samples.map((s) => ({ name: s.title, store: s.store, intent: s.intent })),
  { name: 'Plainfield Goods, with "Boots bring socks" added', store: { ...plainfield.store, rules: [...plainfield.store.rules, ...added] }, intent: plainfield.intent },
];
for (const { name, store, intent } of all) {
  const turnedDown: string[] = [];
  for await (const e of runFerret({ store, intent, seed: 1 })) {
    if (e.type === 'fix.rejected') turnedDown.push(e.reason);
    if (e.type !== 'run.finished') continue;
    const { report: r } = e;
    const n = r.normal;
    console.log(`\n${name}: ${r.status}`);
    console.log(`  leaks: ${r.leaks.length ? r.leaks.map((l) => `${l.headline} (${money(l.amount)})`).join('; ') : 'none'}`);
    console.log(`  plans tried: ${r.plansTried.toLocaleString('en-US')}   worst loss before: ${money(r.worstBefore)}   after: ${money(r.worstAfter)}`);
    console.log(`  normal orders: ${n.same} of ${n.orders} the same, ${n.more} more, ${n.less} less. Already past the limit and now dearer: ${n.overLimit}`);
    if (r.guarantee) console.log(`  proof: ${r.guarantee.proven ? 'proven' : 'not proven'}, ${r.guarantee.orders.toLocaleString('en-US')} orders in ${r.guarantee.baskets.toLocaleString('en-US')} baskets of up to ${r.guarantee.bound.items} items, or two products up to ${money(r.guarantee.bound.pair)} of each. Rounding: ${r.guarantee.rounding} cents. Orders only the proof caught: ${r.caught?.length ? r.caught.map((l) => `${l.headline} (${money(l.amount)})`).join('; ') : 'none'}`);
    if (r.heist) console.log(`  one shopper with ${money(r.heist.before.wallet)} and ${r.heist.before.steps} steps: takes ${money(r.heist.before.loss)} before, ${money(r.heist.after?.loss ?? 0)} after`);
    if (r.proof) console.log(`  smallest set: ${r.patch?.guards.length} rules picked from ${r.proof.choices}. ${r.proof.smaller.toLocaleString('en-US')} smaller sets ${r.proof.complete ? 'ruled out' : 'looked at, not all of them'}, against ${r.proof.tricks} tricks and ${r.proof.orders} normal orders`);
    console.log(`  requests to tools: ${r.log?.length ?? 0}, refused: ${r.log?.filter((l) => !l.allowed).length ?? 0}   took ${(r.ms / 1000).toFixed(1)} s`);
    if (r.patch) {
      const o = ordinaryReturns(store, r.storeAfter, 7, 20_000);
      const pct = (x: number) => `${((100 * x) / o.tried).toFixed(1)}%`;
      console.log(`  ordinary one-item returns: ${o.tried.toLocaleString('en-US')} tried, ${o.less.toLocaleString('en-US')} get less back (${pct(o.less)}, typically ${money(o.typicalLess)}), ${o.refused.toLocaleString('en-US')} refused (${pct(o.refused)})`);
    }
    for (const t of turnedDown) console.log(`  turned down: ${t}`);
    for (const t of r.patch?.text ?? []) console.log(`  new rule: ${t}`);
    if (r.choice) console.log(`  asks the owner: ${r.choice.reason}`);
  }
}
