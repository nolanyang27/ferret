/**
 * What each agent is allowed to touch. Agents reach the store only through a toolbelt,
 * and the belt refuses anything outside the agent's job and writes down every request. Installing a rule is nobody's tool:
 * only a person's signed approval does that (see approvals.ts).
 */
import { play } from '../core/engine.ts';
import { formatGuard, money } from '../core/language.ts';
import { judge, type Finding } from '../core/promises.ts';
import { heist, type HeistOptions, type HeistResult } from '../core/heist.ts';
import { firstHunt, hunt, random, type HuntOptions, type HuntProgress, type HuntResult, secondGuess } from '../core/search.ts';
import { prove } from '../core/prove.ts';
import type { AgentName, Bound, EventBody, Guard, Intent, LogLine, MemoryEntry, Plan, Proven, ReceiptLine, Store } from '../core/types.ts';
import { sha } from './approvals.ts';
import { smallestSet, type Answer, type Question } from './smallest.ts';

export const AGENT_TOOLS: Record<AgentName, readonly string[]> = Object.freeze({
  shopper: ['read_memory', 'search', 'long_game', 'try_plan', 'prove'],
  fixer: ['propose_rule', 'smallest_set'],
  auditor: ['search', 'long_game', 'try_plan', 'second_guess', 'prove'],
  cashier: ['ring_up'],
});

/** A pass names one agent and what it may do. Only `issue` can make one, and it can't be changed or copied. */
export interface Pass { readonly agent: AgentName; readonly tools: readonly string[] }
const issued = new WeakSet<Pass>();
export function issue(agent: AgentName): Pass {
  const pass = Object.freeze({ agent, tools: Object.freeze([...AGENT_TOOLS[agent]]) });
  issued.add(pass);
  return pass;
}

/** Every time an agent asks for a tool, allowed or not. At the end each line is given the hash of the one before it. */
export class Ledger {
  private readonly lines: Omit<LogLine, 'prev' | 'hash'>[] = [];
  write(agent: AgentName, tool: string, target: string, allowed: boolean) {
    this.lines.push({ n: this.lines.length + 1, agent, tool, target, allowed });
  }
  async close(): Promise<LogLine[]> {
    const out: LogLine[] = [];
    for (const l of this.lines) out.push({ ...l, prev: out.at(-1)?.hash ?? '', hash: await lineHash(l, out.at(-1)?.hash ?? '') });
    return out;
  }
}
const lineHash = (l: Omit<LogLine, 'prev' | 'hash'>, prev: string) => sha(JSON.stringify([l.n, l.agent, l.tool, l.target, l.allowed, prev]));

/** The first line that was changed, moved or taken out, or null when the log is as it was written. */
export async function brokenLine(log: LogLine[]): Promise<number | null> {
  let prev = '';
  for (const [i, l] of log.entries()) {
    if (l.n !== i + 1 || l.prev !== prev || l.hash !== await lineHash(l, prev)) return i + 1;
    prev = l.hash;
  }
  return null;
}

export type Emit = (body: EventBody) => void;

/** Lets the page breathe, so a stop button works even while the search is busy. */
export const breathe = () => new Promise<void>((r) => setTimeout(r, 0));

export class Stopped extends Error {}

export class Toolbelt {
  readonly store: Store;
  readonly intent: Intent;
  private readonly pass: Pass;
  private readonly emit: Emit;
  private readonly signal: AbortSignal | undefined;
  private readonly ledger: Ledger;

  constructor(pass: Pass, store: Store, intent: Intent, emit: Emit, signal?: AbortSignal, ledger = new Ledger()) {
    if (!issued.has(pass)) throw new Error('This pass was not issued by Ferret.');
    this.pass = pass;
    this.store = store;
    this.intent = intent;
    this.emit = emit;
    this.signal = signal;
    this.ledger = ledger;
  }

  may(tool: string, target = ''): boolean {
    const allowed = this.pass.tools.includes(tool);
    this.ledger.write(this.pass.agent, tool, target, allowed);
    if (!allowed) this.emit({ type: 'tool.denied', tool, text: `The ${this.pass.agent} is not allowed to use "${tool}".` });
    return allowed;
  }

  private need(tool: string, target: string) {
    if (!this.may(tool, target)) throw new Error(`${this.pass.agent} may not use ${tool}`);
    if (this.signal?.aborted) throw new Stopped();
  }

  readMemory(entries: MemoryEntry[]): MemoryEntry[] {
    const mine = entries.filter((m) => m.storeId === this.store.id);
    if (mine.length) this.need('read_memory', `${mine.length} old tricks for ${this.store.name}`);
    return mine;
  }

  async smallest(q: Question): Promise<Answer> {
    this.need('smallest_set', `${q.tricks.length} tricks, ${q.choices.length} safeguards to pick from`);
    const it = smallestSet(q);
    for (;;) {
      const next = it.next();
      if (next.done) return next.value;
      await breathe();
      if (this.signal?.aborted) throw new Stopped();
    }
  }

  tryPlan(plan: Plan): { found: Finding | null; receipt: ReceiptLine[]; refused: string | null } {
    this.need('try_plan', `${plan.length} steps`);
    const o = play(this.store, plan, true);
    return { found: judge(this.store, this.intent, plan), receipt: o.receipt, refused: o.refused };
  }

  async search(opts: HuntOptions, onProgress?: (p: HuntProgress) => void): Promise<HuntResult> {
    this.need('search', `up to ${opts.budget.toLocaleString('en-US')} plans, ${count(this.store)}`);
    const it = hunt(this.store, this.intent, opts);
    return this.follow(it, onProgress);
  }

  /** The Shopper's first look, the same one the page repeats to draw it. */
  async firstSearch(more: Parameters<typeof firstHunt>[2], onProgress?: (p: HuntProgress) => void): Promise<HuntResult> {
    this.need('search', `first look, ${count(this.store)}`);
    return this.follow(firstHunt(this.store, this.intent, more), onProgress);
  }

  private async follow(it: Generator<HuntProgress, HuntResult>, onProgress?: (p: HuntProgress) => void): Promise<HuntResult> {
    for (;;) {
      const next = it.next();
      if (next.done) return next.value;
      onProgress?.(next.value);
      await breathe();
      if (this.signal?.aborted) throw new Stopped();
    }
  }

  /** Plays every plan twice, here and with every safeguard on, and follows up wherever the two differ. */
  async secondGuess(everything: Guard[], opts: { budget: number; seed: number; seeds?: Plan[] }): Promise<HuntResult> {
    this.need('second_guess', `up to ${opts.budget.toLocaleString('en-US')} plans, ${count(this.store)} against all ${everything.length}`);
    return this.follow(secondGuess(this.store, { ...this.store, guards: everything }, this.intent, opts));
  }

  /** Every order there is, instead of a sample. */
  async prove(bound?: Bound): Promise<Proven> {
    this.need('prove', count(this.store));
    const it = prove(this.store, this.intent, bound);
    for (;;) {
      const next = it.next();
      if (next.done) return next.value;
      await breathe();
      if (this.signal?.aborted) throw new Stopped();
    }
  }

  /** The long game: many steps, one wallet. */
  async longGame(opts: HeistOptions, seed: number): Promise<HeistResult> {
    this.need('long_game', `${opts.steps ?? 8} steps, ${money(opts.wallet)} to spend`);
    const it = heist(this.store, this.intent, opts, random(seed));
    for (;;) {
      const next = it.next();
      if (next.done) return next.value;
      await breathe();
      if (this.signal?.aborted) throw new Stopped();
    }
  }

  /** A proposal is only text and a copy of the store. The real store never changes here. */
  proposeRule(guards: Guard[]): { text: string[]; copy: Store } {
    this.need('propose_rule', guards.map((g) => formatGuard(g, this.store)).join('; '));
    return { text: guards.map((g) => formatGuard(g, this.store)), copy: { ...this.store, guards: [...this.store.guards, ...guards] } };
  }

  ringUp<T>(orders: number, work: () => T): T {
    this.need('ring_up', `${orders.toLocaleString('en-US')} normal orders, ${count(this.store)}`);
    return work();
  }
}

const count = (s: Store) => (s.guards.length ? `store with ${s.guards.length} safeguard${s.guards.length === 1 ? '' : 's'}` : 'store as it came');
