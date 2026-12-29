import type { Actor, Basket, CheckResult, Fix, Leak, NormalOrder, Plan, Product, Report, RunEvent, Via } from './core-types';
import { money } from './money';

/** What the screen shows, worked out from the events so far and nothing else. */
export interface FixView { fix: Fix; checks: CheckResult[]; state: 'checking' | 'rejected' | 'passed'; reason?: string }

export type Phase = 'idle' | 'hunting' | 'theft' | 'fixing' | 'rejected' | 'passed' | 'proving' | 'auditing' | 'done';

/** One try at proving the store safe. A proof that fails hands over the orders that break it. */
export interface ProofView { ok: boolean; /** Ways an order can end, when all of them were checked. */ orders?: number; text: string; leaks: Leak[] }

export interface RunView {
  phase: Phase;
  round: number;
  tried: number;
  leaking: number;
  worst: number;
  leaks: Leak[];
  fixes: FixView[];
  /** The leak the Fixer is working on. */
  job?: Leak;
  /** The leaks the Fixer has been handed so far, each once. A leak's number is its place here. */
  jobs: string[];
  /** What a shopper could still take, once a fix has passed. */
  worstLeft?: number;
  /** The Auditor's own hunt through the repaired store. */
  audit: { tried: number; leaking: number };
  /** Every try at a proof so far, the newest last. */
  proofs: ProofView[];
  problems: string[];
  model: string | null;
  note: string;
  memory?: { total: number; stillWork: number };
  report?: Report;
}

export function viewOf(events: RunEvent[]): RunView {
  const v: RunView = {
    phase: 'idle', round: 0, tried: 0, leaking: 0, worst: 0,
    leaks: [], jobs: [], fixes: [], audit: { tried: 0, leaking: 0 }, proofs: [], problems: [], model: null, note: '',
  };
  for (const e of events) {
    v.round = e.round;
    const fixView = (id: string) => v.fixes.find((f) => f.fix.id === id);
    // Anything after a retry means the retry is over.
    if (v.problems.at(-1)?.endsWith('Trying once more.')) v.problems = v.problems.slice(0, -1);
    switch (e.type) {
      case 'run.started': v.phase = 'hunting'; v.model = e.model; v.note = e.note; break;
      case 'memory.replayed': v.memory = { total: e.total, stillWork: e.stillWork }; break;
      case 'search.progress':
        if (e.agent === 'shopper') { v.tried = e.tried; v.leaking = e.leaking; v.worst = e.worst; }
        if (e.agent === 'auditor' && v.phase !== 'theft') { v.phase = 'auditing'; v.audit = { tried: e.tried, leaking: e.leaking }; }
        break;
      case 'agent.started': if (e.agent === 'auditor') { v.phase = 'auditing'; v.audit = { tried: 0, leaking: 0 }; } break;
      case 'agent.handoff': if (e.to === 'fixer') { v.job = e.leak; if (e.leak && !v.jobs.includes(e.leak.id)) v.jobs = [...v.jobs, e.leak.id]; } break;
      case 'leak.found':
        v.leaks = [...v.leaks, e.leak];
        // From here on the number on screen is the biggest leak we can show, not a passing search reading.
        v.worst = Math.max(...v.leaks.map((l) => l.amount));
        if (e.leak.foundBy === 'proof') { const p = v.proofs.at(-1); if (p) p.leaks = [...p.leaks, e.leak]; if (v.worstLeft !== undefined) v.worstLeft = Math.max(v.worstLeft, e.leak.amount); }
        // The first leak is acted out, whoever found it.
        if (v.phase === 'hunting' || (v.phase === 'proving' && v.leaks.length === 1)) v.phase = 'theft';
        break;
      case 'tool.called': if (e.tool === 'prove') { v.proofs = [...v.proofs, proofOf(e)]; v.phase = 'proving'; } break;
      case 'fix.proposed': v.phase = 'fixing'; v.fixes = [...v.fixes, { fix: e.fix, checks: [], state: 'checking' }]; break;
      case 'check.result': { const f = fixView(e.fixId); if (f) f.checks = [...f.checks, e.result]; break; }
      case 'fix.rejected': { const f = fixView(e.fixId); if (f) { f.state = 'rejected'; f.reason = e.reason; } v.phase = 'rejected'; break; }
      case 'fix.passed': { const f = fixView(e.fixId); if (f) f.state = 'passed'; v.worstLeft = e.worstLeft; v.phase = 'passed'; break; }
      case 'model.problem': v.problems = [...v.problems, e.text]; break;
      case 'run.finished': v.report = e.report; v.phase = 'done'; break;
    }
  }
  return v;
}

/** What came of one try at a proof. */
export function proofOf(e: Extract<RunEvent, { type: 'tool.called' }>): ProofView {
  const ok = e.proof?.proven ?? e.text.startsWith('Proven');
  return { ok, ...(ok && e.proof ? { orders: e.proof.orders } : {}), text: tidy(e.text), leaks: [] };
}

/** Rule text and headlines as they read best on screen: curly quotes, a capital, no ".00". */
export function tidy(text: string): string {
  const t = text.replace(/"([^"]*)"/g, '“$1”').replace(/'/g, '’').replace(/\.00\b/g, '').replace(/, then ([A-Z])/g, (_, c: string) => `, then ${c.toLowerCase()}`);
  return t.charAt(0).toUpperCase() + t.slice(1);
}

const stop = (t: string) => t.replace(/\.?$/, '.');

/** The theft in one line. Gift cards and points have their own wording, so those keep the engine's headline. */
export function theftLine(leak: Leak, products: Product[]): string {
  const kept = Object.entries(leak.kept).filter(([, n]) => n > 0).map(([id, n]) => ({ n, p: products.find((x) => x.id === id) }));
  const cash = leak.receipt.at(-1)?.cashTotal;
  if (!kept.length || cash !== leak.netPaid || kept.some((k) => !k.p || k.p.giftCard)) return stop(tidy(leak.headline).replace(/^Keep /, 'They kept '));
  const goods = kept.map((k) => (k.n > 1 ? `${k.n} × ${k.p?.name}` : `the ${k.p?.name}`));
  const list = goods.length > 1 ? `${goods.slice(0, -1).join(', ')} and ${goods.at(-1)}` : goods[0];
  return leak.netPaid === 0 ? `They kept ${list} and paid $0.` : `They kept ${list} for ${money(leak.netPaid)}, not ${money(leak.shouldPay)}.`;
}

/** The same trick in the repaired store, once the engine sends it. */
export function replayOf(leak: Leak, report: Report | undefined): Leak | undefined {
  const r = report?.replay;
  return r && { ...leak, id: `${leak.id}-after`, receipt: r.receipt, kept: r.kept, netPaid: r.netPaid, amount: report.worstAfter };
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
  search: 'Ferret’s own code', network: 'Ferret’s network', model: 'language model', memory: 'memory', proof: 'Ferret’s proof', person: 'a person', system: 'the system',
};

/** Who did it, by name. Ferret's own code is a different part for each agent. */
export const viaText = (via: Via, agent: Actor) => (via !== 'search' ? VIA_TEXT[via] : agent === 'fixer' ? 'the built-in Fixer' : agent === 'cashier' ? 'Ferret’s own checkout' : agent === 'shopper' || agent === 'auditor' ? 'Ferret’s own search' : VIA_TEXT.search);

/** One stretch of work by one agent, and what it handed on. */
export interface Turn { key: string; agent: Actor; via: Via; did: string; mood: 'plain' | 'bad' | 'good'; /** One tool's result: later work starts a new card. */ own?: boolean; /** New leaks counted on this card. */ fresh?: number }

/** Tools whose results the relay shows on a card. The rest are in the log. */
const OWN_CARD = new Set(['long_game', 'second_guess']);

export function turnsOf(events: RunEvent[]): Turn[] {
  const turns: Turn[] = [];
  let tried = 0;
  let found = 0;
  let attack: Turn | undefined;
  const put = (e: RunEvent, did: string, mood: Turn['mood'] = 'plain') => {
    const last = turns.at(-1);
    if (last && !last.own && last.agent === e.agent && last.mood === mood && mood !== 'bad') {
      last.did = did;
      if (e.via === 'model') last.via = 'model';
    } else turns.push({ key: `${e.seq}`, agent: e.agent, via: e.via, did, mood });
  };
  for (const e of events) {
    switch (e.type) {
      case 'agent.started': if (e.agent === 'shopper') put(e, e.text); break;
      case 'search.progress': {
        const n = e.tried.toLocaleString('en-US');
        if (e.agent === 'shopper') { tried = e.tried; put(e, `Tried ${n} orders`); }
        if (e.agent === 'auditor') {
          // One long attack is one card, updated as it goes, even when it keeps finding leaks.
          if (!attack || turns.at(-1) !== attack) {
            attack = { key: `${e.seq}`, agent: e.agent, via: e.via, did: '', mood: 'good' };
            turns.push(attack);
          }
          attack.did = `Attacked the fixed store ${n} times. ${e.leaking ? `${e.leaking.toLocaleString('en-US')} worked` : 'Nothing worked'}`;
          attack.mood = e.leaking ? 'bad' : 'good';
        }
        break;
      }
      case 'tool.called':
        if (e.tool === 'prove') turns.push({ key: `${e.seq}`, agent: e.agent, via: e.via, did: tidy(e.text), mood: proofOf(e).ok ? 'good' : 'bad', own: true });
        else if (OWN_CARD.has(e.tool)) turns.push({ key: `${e.seq}`, agent: e.agent, via: e.via, did: tidy(e.text), mood: 'plain', own: true });
        break;
      case 'leak.found':
        // The card of the failed proof already says what it found.
        if (e.leak.foundBy === 'proof') break;
        if (e.agent === 'shopper') {
          found += 1;
          put(e, `Tried ${tried.toLocaleString('en-US')} orders and found ${found === 1 ? 'a trick' : `${found} tricks`}`);
        } else {
          // The Auditor's leaks are new ones, counted per card. How many attacks it took is on its own card.
          const last = turns.at(-1);
          const more = last?.agent === e.agent && last.fresh ? last.fresh + 1 : 1;
          put(e, `Found ${more === 1 ? 'a new trick' : `${more} new tricks`}`);
          turns.at(-1)!.fresh = more;
        }
        break;
      case 'fix.proposed': put(e, e.fix.text.length > 5 ? `${e.fix.text.length} rules together` : e.fix.text.map(tidy).join('. ')); break;
      case 'check.result': {
        const c = e.result.counts;
        put(e, e.result.pass && c?.overLimit ? `All ${c.same.toLocaleString('en-US')} normal orders cost the same. ${c.overLimit.toLocaleString('en-US')} already past your limit cost more.` : e.result.detail, e.result.pass ? 'good' : 'bad');
        break;
      }
      default: break;
    }
  }
  return turns;
}

/** Every normal order we have prices for, the changed ones first. */
export function ordersOf(check: CheckResult | undefined, report: Report | undefined): NormalOrder[] {
  const rows = [...(check?.changed ?? []), ...(check?.sample ?? []), ...(report?.normal.sample ?? [])];
  const seen = new Set<string>();
  const rank = (o: NormalOrder) => (o.before !== o.after ? 0 : o.before > 0 ? 1 : 2); // changed first, fully returned last
  return rows.filter((o) => !seen.has(o.id) && seen.add(o.id)).sort((a, b) => rank(a) - rank(b));
}

export function logText(e: RunEvent): string {
  switch (e.type) {
    case 'run.started': return `Started on ${e.storeName}. ${e.note}`;
    case 'agent.started': case 'tool.called': case 'tool.denied': case 'model.problem': return e.text;
    case 'agent.handoff': return `Handed to ${AGENT_NAME[e.to]}: ${e.text}`;
    case 'search.progress': return `${e.tried.toLocaleString('en-US')} orders tried, ${e.leaking.toLocaleString('en-US')} cost the store money`;
    case 'leak.found': return e.leak.headline;
    case 'fix.proposed': return `Proposed: ${e.fix.text.join('; ')}`;
    case 'check.result': return `${e.result.pass ? 'Passed' : 'Failed'}: ${e.result.detail}`;
    case 'fix.rejected': return `Rejected: ${e.reason}`;
    case 'fix.passed': return 'All three checks passed';
    case 'memory.replayed': return `Tried ${e.total} remembered tricks again, ${e.stillWork} still work`;
    case 'run.finished': return 'Finished';
  }
}
