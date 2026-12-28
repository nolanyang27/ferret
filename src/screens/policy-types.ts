import type { Intent } from './core-types';

/** The same shape the server's /api/policy answers with. */
export interface PolicyReading {
  lines: { line: string; quotes: string[] }[];
  /** Sentences about money the rules can't say, or that need the owner. */
  leftOut: { quote: string; why: string }[];
  /** Lines the model insisted on and the checks refused. */
  refused: { line: string; problem: string }[];
}

export interface PolicySample {
  /** The store's name and products, as text. */
  store: string;
  policy: string;
  promises: Intent['promises'];
  /** A real answer, kept for when no model can be asked. */
  recorded: { model: string; at: string; ms: number; reading: PolicyReading };
}

export interface PolicySource {
  /** Absent when no model is connected. Then only the example can be read, from its recording. */
  read?: (policy: string, store: string) => Promise<PolicyReading>;
  model?: string;
  /** A person ticked these lines. Opens that store and robs it at once, or says why it can't. */
  onUse: (store: string, promises?: Intent['promises']) => string | null;
  /** The visitor's own store, when using a policy would take its place. */
  replaces?: string;
}
