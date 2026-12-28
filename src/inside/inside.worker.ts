/** Keeps the search off the page's own thread. */
import { nose } from '../core/trained.ts';
import { Game } from './game.ts';
import type { Ask } from './inside.ts';

let game: Game | null = null;
onmessage = async ({ data }: MessageEvent<Ask>) => {
  try {
    if (data.do === 'open') {
      game = new Game(data.store, data.intent, nose, data.options);
      const run = game.run();
      for (;;) {
        const next = run.next();
        if (next.done) { postMessage({ id: data.id, answer: next.value }); return; }
        postMessage({ id: data.id, layer: next.value });
      }
    }
    if (!game) throw new Error('The search has not run yet.');
    if (data.do === 'plan') return postMessage({ id: data.id, answer: game.story(data.step, data.i) });
    const race = game.race();
    for (;;) {
      const next = race.next();
      if (next.done) { postMessage({ id: data.id, answer: next.value }); return; }
      // Questions about a plan don't have to wait for the whole race.
      await new Promise((r) => { setTimeout(r, 0); });
    }
  } catch (e) {
    postMessage({ id: data.id, failed: e instanceof Error ? e.message : 'The search could not be played again.' });
  }
};
