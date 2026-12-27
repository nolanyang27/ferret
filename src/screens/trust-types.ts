import type { AgentName, Cents, Plan, ReceiptLine } from './core-types';

/** One signed answer from a person. Everything but the check is written by the app. */
export interface ApprovalRecord {
  n: number;
  /** ISO time. */
  at: string;
  who: { name: string; key: string };
  did: 'approved' | 'turned down' | 'undone';
  rules: string[];
  store: string;
  change: string;
  publicKey: string;
  signature: string;
  prev: string;
  hash: string;
}

/** One call an agent made. Each line carries the hash of the line before it. */
export interface LogLine { n: number; agent: AgentName; tool: string; target: string; allowed: boolean; prev: string; hash: string }

/** Every smaller set of rules was tried, and none of them works. */
export interface SmallestSet {
  /** How many tricks and normal orders each set was tried on. */
  tricks: number;
  orders: number;
  /** How many rules there were to choose from. */
  choices: number;
  /** How many sets with fewer rules there are. None of them works. */
  smaller: number;
  /** False when time ran out before every smaller set was tried. */
  complete: boolean;
  /** For each new rule, the worst trick that comes back without it. */
  needs: { rule: string; trick: string; loses: Cents }[];
}

export type Tools = Record<AgentName, readonly string[]>;
/** Sends one real request through the same gate the agents use. */
export type AskGate = (agent: AgentName, tool: string) => { allowed: boolean };
/** Checks signatures and the chain: null for a line that is sound, or what is wrong with it. */
export type CheckRecords = (records: ApprovalRecord[]) => Promise<{ ok: boolean; lines: (string | null)[] }>;

/** The most one shopper could take with so much money and so many steps. */
export interface Heist { wallet: Cents; steps: number; tried: number; loss: Cents; plan: Plan; receipt: ReceiptLine[]; by: 'network' | 'plain' }
