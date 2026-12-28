import type { Cents } from './core-types';

/** What `vendure/result.json` holds: every theft carried out on a real shop server, before the rules and with them. */
export interface RealRun {
  /** The version of Vendure. */
  vendure: string;
  guards: string[];
  leaks: { headline: string; realLoss: Cents; realLossAfter: Cents; /** What the server answered, step by step. */ steps: string; after: string }[];
  normalOrders: { orders: number; same: number };
  model: { plans: number; withinThreeCents: number };
}
