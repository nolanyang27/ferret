import { expect, test } from 'vitest';
import { runFerret } from '../src/agents/run.ts';
import { samples } from '../src/core/samples.ts';
import type { RunEvent } from '../src/core/types.ts';
import { Board, SEED } from '../src/wall/board.ts';

/** The page draws the orders of the run it shows, so the two counts have to agree. */
test.each(samples.slice(0, 3).map((s) => [s.id, s] as const))('the wall of %s holds exactly the orders the Shopper tried', async (_id, s) => {
  let told: Extract<RunEvent, { type: 'search.progress' }> | null = null;
  for await (const e of runFerret({ store: s.store, intent: s.intent, seed: SEED })) {
    if (e.type === 'search.progress') told = e;
    // The Shopper's last count before anything else happens.
    else if (told) break;
  }
  const { wall } = new Board(s.store, s.intent);
  expect(wall.lost.length).toBe(told!.tried);
  expect(wall.lost.filter((x) => x > 0).length).toBe(told!.leaking);
  expect(wall.row.length).toBe(told!.tried);
}, 30_000);

test('the Fixer’s own rules turn every order on the wall green', async () => {
  const s = samples[0]!;
  const board = new Board(s.store, s.intent);
  expect(board.ring([]).lost.some((x) => x > 0)).toBe(true);
  for await (const e of runFerret({ store: s.store, intent: s.intent, seed: SEED })) {
    if (e.type !== 'run.finished') continue;
    const { lost, dearer } = board.ring(e.report.patch!.guards);
    expect(lost.some((x) => x > 0)).toBe(false);
    expect(dearer).toHaveLength(0);
  }
}, 60_000);
