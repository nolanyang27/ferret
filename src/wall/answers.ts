/** What the wall says to each question. The worker runs this, and so does the page itself where workers aren't allowed. */
import { Board } from './board.ts';
import type { Ask, Told } from './wall.ts';

export function answers(): (ask: Ask) => Told {
  let board: Board | null = null;
  return (ask) => {
    try {
      if (ask.do === 'open') board = new Board(ask.store, ask.intent, ask.seeds);
      if (!board) throw new Error('The wall is not open yet.');
      const answer = ask.do === 'open' ? board.wall : ask.do === 'ring' ? board.ring(ask.guards) : ask.do === 'glances' ? board.glances(ask.which, ask.guards) : board.order(ask.which, ask.i, ask.guards);
      return { id: ask.id, answer };
    } catch (e) {
      return { id: ask.id, failed: e instanceof Error ? e.message : 'The wall could not be drawn.' };
    }
  };
}
