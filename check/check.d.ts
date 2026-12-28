export interface Checked { ok: boolean; orders: number; baskets: number; reasons: string[]; digest: number; ms: number }
export function steps(proof: unknown): Generator<number, Checked>;
export function check(proof: unknown): Checked;
