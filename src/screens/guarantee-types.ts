import type { Cents, Plan } from './core-types';
import type { OrderStory } from './wall-types';

/** What the prover found out about the repaired store. */
export interface Guarantee {
  proven: boolean;
  /** Safeguards the store as a whole would need before one order says anything about many, in words. */
  missing: string[];
  /** Orders that still take money. */
  holes: { kind: string; plan: Plan; lost: Cents }[];
  bound: { /** Items in a basket of any mix. */ items: number; /** Money's worth of each, for a basket of two products. */ pair: Cents };
  baskets: number;
  /** Every way each basket can be paid for and sent back. */
  orders: number;
  /** The most that rounding to whole cents gives away on one order. */
  rounding: Cents;
}

/** Every basket of two products: how many of each, and the most one order can take. `lost[y * across + x]` is x of the first and y of the second. */
export interface Slice { across: number; down: number; lost: Uint32Array }

export interface ProofCheck { ok: boolean; orders: number; baskets: number; reasons: string[]; ms: number }

/** Answers questions about the proof. Every answer comes from the prover or the engine. */
export interface GuaranteeSource {
  slice: (when: 'before' | 'after', a: string, b: string) => Promise<Slice>;
  /** The worst order for one basket. null when no order loses anything there. */
  worst: (when: 'before' | 'after', a: string, b: string, x: number, y: number) => Promise<OrderStory | null>;
  /** One of the orders the proof failed on, played in the repaired store. */
  play: (plan: Plan) => Promise<OrderStory>;
  /** Runs the separate checking program over the proof file. */
  check?: () => Promise<ProofCheck>;
  close: () => void;
}
