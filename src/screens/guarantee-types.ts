import type { Plan } from './core-types';
import type { OrderStory } from './wall-types';

export type { Proven as Guarantee } from './core-types';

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
