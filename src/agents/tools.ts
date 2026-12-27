/**
 * What each agent is allowed to touch. Agents reach the store only through a toolbelt,
 * and the belt refuses anything outside the agent's job. Installing a rule is nobody's tool:
 * only a person's approval does that (see approve.ts).
 */
import { play } from '../core/engine.ts';
import { formatGuard } from '../core/language.ts';
import { judge, type Finding } from '../core/promises.ts';
import { hunt, type HuntOptions, type HuntProgress, type HuntResult } from '../core/search.ts';
import type { AgentName, EventBody, Guard, Intent, Plan, ReceiptLine, Store } from '../core/types.ts';

export const AGENT_TOOLS: Record<AgentName, readonly string[]> = {
  shopper: ['try_plan', 'search', 'read_memory'],
  fixer: ['read_leak', 'propose_rule'],
  auditor: ['try_plan', 'search', 'read_memory'],
  cashier: ['ring_up'],
};

export type Emit = (body: EventBody) => void;

/** Lets the page breathe, so a stop button works even while the search is busy. */
export const breathe = () => new Promise<void>((r) => setTimeout(r, 0));

export class Stopped extends Error {}

export class Toolbelt {
  readonly role: AgentName;
  readonly store: Store;
  readonly intent: Intent;
  private readonly emit: Emit;
  private readonly signal: AbortSignal | undefined;

  constructor(role: AgentName, store: Store, intent: Intent, emit: Emit, signal?: AbortSignal) {
    this.role = role;
    this.store = store;
    this.intent = intent;
    this.emit = emit;
    this.signal = signal;
  }

  may(tool: string): boolean {
    if (AGENT_TOOLS[this.role].includes(tool)) return true;
    this.emit({ type: 'tool.denied', tool, text: `The ${this.role} is not allowed to use "${tool}".` });
    return false;
  }

  private need(tool: string) {
    if (!this.may(tool)) throw new Error(`${this.role} may not use ${tool}`);
    if (this.signal?.aborted) throw new Stopped();
  }

  tryPlan(plan: Plan): { found: Finding | null; receipt: ReceiptLine[]; refused: string | null } {
    this.need('try_plan');
    const o = play(this.store, plan, true);
    return { found: judge(this.store, this.intent, plan), receipt: o.receipt, refused: o.refused };
  }

  async search(opts: HuntOptions, onProgress?: (p: HuntProgress) => void): Promise<HuntResult> {
    this.need('search');
    const it = hunt(this.store, this.intent, opts);
    for (;;) {
      const next = it.next();
      if (next.done) return next.value;
      onProgress?.(next.value);
      await breathe();
      if (this.signal?.aborted) throw new Stopped();
    }
  }

  /** A proposal is only text and a copy of the store. The real store never changes here. */
  proposeRule(guards: Guard[]): { text: string[]; copy: Store } {
    this.need('propose_rule');
    return { text: guards.map((g) => formatGuard(g, this.store)), copy: { ...this.store, guards: [...this.store.guards, ...guards] } };
  }

  ringUp<T>(work: () => T): T {
    this.need('ring_up');
    return work();
  }
}
