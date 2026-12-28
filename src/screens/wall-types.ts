import type { Cents, Guard } from './core-types';

/** Every order the Shopper tried, ready to hang on the wall. Orders keep the place they were tried in. */
export interface Wall {
  /** The deals each row of the wall used, by name. An empty list: no deal. null: every mix too small for a row of its own. */
  rows: (string[] | null)[];
  /** The row each order hangs in. */
  row: Uint8Array;
  /** What the store loses on each order as it is today. 0: nothing. */
  lost: Uint32Array;
  /** The order to show first: a big loss in few steps. Null when nothing loses money. */
  clearest: number | null;
  /** How many normal orders the Cashier rings up. */
  normal: number;
  /** Rules a person can hang to try them out. */
  safeguards: { guard: Guard; text: string }[];
}

/** Every order rung up again with some rules added. */
export interface Ring {
  lost: Uint32Array;
  /** Which normal orders would cost more. */
  dearer: Uint16Array;
  /** How long it really took. */
  ms: number;
}

export interface OrderStory {
  steps: { text: string; cash: Cents }[];
  /** The store's reason, if it said no. */
  refused: string | null;
  paid: Cents;
  /** For a normal order: what it costs without the added rules. */
  before?: Cents;
  /** What an honest shopper pays for the same goods, when it compares with `paid` directly. */
  should?: Cents;
  lost: Cents;
}

/** Enough about one order to draw it small. */
export interface Glance { kept: Record<string, number>; paid: Cents; lost: Cents; refused: boolean }

/** Where the wall gets its orders. Every answer comes from the real engine. Without one, the screens show the store as before. */
export interface WallSource {
  open: () => Promise<Wall>;
  ring: (guards: Guard[]) => Promise<Ring>;
  order: (which: 'tried' | 'normal', i: number, guards: Guard[]) => Promise<OrderStory | null>;
  /** Many tried orders at once, for the ones close enough to draw. Without it the wall can't be opened up close. */
  glances?: (which: number[], guards: Guard[]) => Promise<Glance[]>;
}
