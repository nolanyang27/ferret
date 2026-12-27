import type { AgentName } from './core-types';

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

export type { Heist, LogLine, Proof } from './core-types';

export type Tools = Record<AgentName, readonly string[]>;
/** Sends one real request through the same gate the agents use. */
export type AskGate = (agent: AgentName, tool: string) => { allowed: boolean };
/** Checks signatures and the chain: null for a line that is sound, or what is wrong with it. */
export type CheckRecords = (records: ApprovalRecord[]) => Promise<{ ok: boolean; lines: (string | null)[] }>;
