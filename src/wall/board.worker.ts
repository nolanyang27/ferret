/** Keeps the 20,000 orders off the page's own thread. */
import { Board } from './board.ts';
import type { Ask } from './wall.ts';

let board: Board | null = null;
onmessage = ({ data }: MessageEvent<Ask>) => {
  try {
    if (data.do === 'open') board = new Board(data.store, data.intent, data.seeds);
    if (!board) throw new Error('The wall is not open yet.');
    const answer = data.do === 'open' ? board.wall : data.do === 'ring' ? board.ring(data.guards) : data.do === 'glances' ? board.glances(data.which, data.guards) : board.order(data.which, data.i, data.guards);
    postMessage({ id: data.id, answer });
  } catch (e) {
    postMessage({ id: data.id, failed: e instanceof Error ? e.message : 'The wall could not be drawn.' });
  }
};
