import type { Cents } from './core-types';

/** One step of the long game: every half-finished plan the search looked at, and the few it went on with. */
export interface Layer {
  /** 1 for the first step. */
  step: number;
  /** What the network thinks could be taken by the end, for each plan. */
  guess: Float32Array;
  /** The same plans by the rule of thumb: money taken so far, plus half of the gift cards and points in hand. */
  plain: Float32Array;
  /** Taken so far, by the engine's count. */
  taken: Uint32Array;
  /** The plan each one grew from, by its place in the step before. -1 in the first step. */
  from: Int32Array;
  /** The plans that went on, best first. */
  kept: Int32Array;
  /** Plans tried so far, the refused ones and doubles included. */
  tried: number;
}

export interface Ending {
  /** The most the search took. */
  loss: Cents;
  /** The winning plan's place in each step. Empty when nothing was taken. */
  path: number[];
  tried: number;
  /** How many go on after each step. */
  width: number;
  weights: number;
  ms: number;
}

/** What a part of the network's view does to its guess. */
export interface Clue { kind: 'order' | 'rule' | 'account'; name: string; /** The guess with this part covered up. */ without: Cents }

export interface PlanStory {
  steps: { text: string; cash: Cents }[];
  taken: Cents;
  guess: Cents;
  /** Places from the top, 1 is the best. */
  place: { network: number; plain: number; of: number };
  went: boolean;
  /** Biggest change first. */
  clues: Clue[];
  /** How strongly each cell of the network fired, from 0 to 1 within its layer. */
  cells: { name: string; fired: number[] }[];
}

/** The Shopper's long game, played again step by step. Every answer comes from the real engine and the real network. */
export interface InsideSource {
  /** Runs the search again. `onLayer` is called as each step really finishes. */
  open: (onLayer: (l: Layer) => void) => Promise<Ending>;
  plan: (step: number, i: number) => Promise<PlanStory | null>;
  /** The same search with the rule of thumb in the network's place. */
  race: () => Promise<{ loss: Cents; tried: number }>;
  close: () => void;
}
