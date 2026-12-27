/** npm run bench:catalog: how long one run takes as the catalog grows. The rules stay the same. */
import { runFerret } from '../src/agents/run.ts';
import { samples } from '../src/core/samples.ts';

const { store, intent } = samples[0]!;
for (const size of [5, 100, 1000, 10_000]) {
  const extra = Array.from({ length: size - store.products.length }, (_, i) => ({ id: `x${i}`, name: `Item ${i}`, price: 500 + ((i * 37) % 20_000), category: ['shoes', 'basics', 'clothing', 'gear', 'camp'][i % 5]! }));
  const began = performance.now();
  for await (const e of runFerret({ store: { ...store, products: [...store.products, ...extra] }, intent, seed: 1 })) {
    if (e.type === 'run.finished') console.log(`${size} products: ${e.report.status}, ${e.report.plansTried} plans, ${((performance.now() - began) / 1000).toFixed(1)} s`);
  }
}
