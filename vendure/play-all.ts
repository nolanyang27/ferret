/** Runs in its own process, because Vendure keeps one configuration per process. Rings up every plan on one store. */
import type { Plan } from '../src/core/types.ts';
import type { Installed } from './refund-guard.ts';
import { VendureShop } from './shop.ts';
import { products, promotions } from './trailhead.ts';

process.once('message', async ({ plans, guards, port }: { plans: Plan[]; guards: Installed | null; port: number }) => {
  const shop = new VendureShop(guards, port);
  await shop.open(products, promotions);
  const bought = [];
  for (const p of plans) {
    try { bought.push(await shop.play(p)); } catch (e) { throw new Error(`Vendure stopped on ${JSON.stringify(p)}: ${(e as Error).message}`); }
  }
  console.log(`Returns where Vendure's own rounding needed the amount typed in: ${shop.roundedReturns}`);
  process.send!(bought, () => process.exit(0));
});
