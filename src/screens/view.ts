import type { Actor, Basket, CheckResult, Fix, Leak, NormalOrder, Plan, Product, Report, RunEvent, Via } from './core-types';
import { money } from './money';

/** What the screen shows, worked out from the events so far and nothing else. */
export interface FixView { fix: Fix; checks: CheckResult[]; state: 'checking' | 'rejected' | 'passed'; reason?: string }

export type Phase = 'idle' | 'hunting' | 'theft' | 'fixing' | 'rejected' | 'passed' | 'done';

export interface RunView {
  phase: Phase;
  round: number;
  tried: number;
  leaking: number;
  worst: number;
  leaks: Leak[];
  fixes: FixView[];
  problems: string[];
  model: string | null;
  note: string;
  memory?: { total: number; stillWork: number };
  report?: Report;
}

export function viewOf(events: RunEvent[]): RunView {
  const v: RunView = {
    phase: 'idle', round: 0, tried: 0, leaking: 0, worst: 0,
    leaks: [], fixes: [], problems: [], model: null, note: '',
  };
  for (const e of events) {
    v.round = e.round;
    const fixView = (id: string) => v.fixes.find((f) => f.fix.id === id);
    switch (e.type) {
      case 'run.started': v.phase = 'hunting'; v.model = e.model; v.note = e.note; break;
      case 'memory.replayed': v.memory = { total: e.total, stillWork: e.stillWork }; break;
      case 'search.progress':
        if (e.agent === 'shopper') { v.tried = e.tried; v.leaking = e.leaking; v.worst = Math.max(v.worst, e.worst); }
        break;
      case 'leak.found':
        v.leaks = [...v.leaks, e.leak]; v.worst = Math.max(v.worst, e.leak.amount);
        if (v.phase === 'hunting') v.phase = 'theft';
        break;
      case 'fix.proposed': v.phase = 'fixing'; v.fixes = [...v.fixes, { fix: e.fix, checks: [], state: 'checking' }]; break;
      case 'check.result': { const f = fixView(e.fixId); if (f) f.checks = [...f.checks, e.result]; break; }
      case 'fix.rejected': { const f = fixView(e.fixId); if (f) { f.state = 'rejected'; f.reason = e.reason; } v.phase = 'rejected'; break; }
      case 'fix.passed': { const f = fixView(e.fixId); if (f) f.state = 'passed'; v.phase = 'passed'; break; }
      case 'model.problem': v.problems = [...v.problems, e.text]; break;
      case 'run.finished': v.report = e.report; v.phase = 'done'; break;
    }
  }
  return v;
}

/** The theft in one past-tense line: what left the store, and what was paid for it. */
export function theftLine(leak: Leak, products: Product[]): string {
  const goods = Object.entries(leak.kept).filter(([, n]) => n > 0)
    .map(([id, n]) => { const name = products.find((p) => p.id === id)?.name ?? id; return n > 1 ? `${n} ${name}` : `the ${name}`; });
  const list = goods.length > 1 ? `${goods.slice(0, -1).join(', ')} and ${goods.at(-1)}` : goods[0];
  if (leak.netPaid < 0) return list ? `They kept ${list} and left ${money(-leak.netPaid)} richer.` : `They left ${money(-leak.netPaid)} richer.`;
  return list ? `They kept ${list} and paid ${money(leak.netPaid)}.` : `They got away with ${money(leak.amount)}.`;
}

/** The same trick in the repaired store, once the engine sends it. */
export function replayOf(leak: Leak, report: Report | undefined): Leak | undefined {
  const r = report?.replay;
  return r && { ...leak, id: `${leak.id}-after`, receipt: r.receipt, kept: r.kept, netPaid: r.netPaid, amount: Math.max(0, leak.shouldPay - r.netPaid) };
}

/** What the shopper holds after each step of a plan. */
export function bagsOf(plan: Plan): Basket[] {
  const bag: Basket = {};
  return plan.map((s) => {
    for (const [id, n] of Object.entries(s.items)) {
      bag[id] = Math.max(0, (bag[id] ?? 0) + (s.do === 'buy' ? n : -n));
    }
    return { ...bag };
  });
}

export const AGENT_NAME: Record<Actor, string> = {
  shopper: 'Shopper', fixer: 'Fixer', auditor: 'Auditor', cashier: 'Cashier', person: 'You', system: 'Ferret',
};

export const VIA_TEXT: Record<Via, string> = {
  search: 'plain code', model: 'AI model', memory: 'memory', person: 'a person', system: 'the system',
};

/** One stretch of work by one agent, and what it handed on. */
export interface Turn { key: string; agent: Actor; via: Via; did: string; mood: 'plain' | 'bad' | 'good' }

export function turnsOf(events: RunEvent[]): Turn[] {
  const turns: Turn[] = [];
  let tried = 0;
  let found = 0;
  const put = (e: RunEvent, did: string, mood: Turn['mood'] = 'plain') => {
    const last = turns.at(-1);
    if (last && last.agent === e.agent && last.mood === mood && mood !== 'bad') {
      last.did = did;
      if (e.via === 'model') last.via = 'model';
    } else turns.push({ key: `${e.seq}`, agent: e.agent, via: e.via, did, mood });
  };
  for (const e of events) {
    switch (e.type) {
      case 'agent.started': if (e.agent === 'shopper') put(e, e.text); break;
      case 'search.progress': if (e.agent === 'shopper') { tried = e.tried; put(e, `Tried ${tried.toLocaleString('en-US')} orders`); } break;
      case 'leak.found':
        found += 1;
        put(e, `Tried ${tried.toLocaleString('en-US')} orders and found ${found === 1 ? 'a leak' : `${found} leaks`}`);
        break;
      case 'fix.proposed': put(e, e.fix.text.join('; ')); break;
      case 'check.result': put(e, e.result.detail, e.result.pass ? 'good' : 'bad'); break;
      default: break;
    }
  }
  return turns;
}

/** Every normal order we have prices for, the changed ones first. */
export function ordersOf(check: CheckResult | undefined, report: Report | undefined): NormalOrder[] {
  const rows = [...(check?.changed ?? []), ...(check?.sample ?? []), ...(report?.normal.sample ?? [])];
  const seen = new Set<string>();
  return rows.filter((o) => !seen.has(o.id) && seen.add(o.id));
}

export function logText(e: RunEvent): string {
  switch (e.type) {
    case 'run.started': return `Started on ${e.storeName}. ${e.note}`;
    case 'agent.started': case 'tool.called': case 'tool.denied': case 'model.problem': return e.text;
    case 'agent.handoff': return `Handed to ${AGENT_NAME[e.to]}: ${e.text}`;
    case 'search.progress': return `${e.tried.toLocaleString('en-US')} orders tried, ${e.leaking.toLocaleString('en-US')} lose money`;
    case 'leak.found': return e.leak.headline;
    case 'fix.proposed': return `Proposed: ${e.fix.text.join('; ')}`;
    case 'check.result': return `${e.result.pass ? 'Passed' : 'Failed'}: ${e.result.detail}`;
    case 'fix.rejected': return `Turned down: ${e.reason}`;
    case 'fix.passed': return 'All three checks passed';
    case 'memory.replayed': return `Replayed ${e.total} remembered leaks, ${e.stillWork} still work`;
    case 'run.finished': return 'Finished';
  }
}
