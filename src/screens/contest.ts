import type { Guard, Leak, RunEvent } from './core-types';
import { proofOf, tidy } from './view';

/** One turn in the contest, with the rules that were hanging while it happened. */
export interface Beat {
  id: string;
  who: 'shopper' | 'fixer' | 'prover' | 'auditor' | 'person';
  /** The Fixer's tries are numbered in the order it made them. */
  no?: number;
  guards: Guard[];
  text: string[];
  state?: 'rejected' | 'passed';
  reason?: string;
  tried?: number;
  leaking?: number;
  /** New leaks the Auditor handed back. */
  fresh?: number;
  /** The order that broke the proof. */
  broke?: Leak;
}

const unique = (guards: Guard[]) => [...new Map(guards.map((g) => [JSON.stringify(g), g])).values()];

/** The whole contest from the run's own events: the hunt, every rule that was tried, and every attack on the repaired store. */
export function beatsOf(events: RunEvent[]): Beat[] {
  const beats: Beat[] = [];
  let kept: Guard[] = [];
  let no = 0;
  for (const e of events) {
    const last = beats.at(-1);
    switch (e.type) {
      case 'search.progress': {
        const who = e.agent === 'auditor' ? 'auditor' : 'shopper';
        if (last?.who === who) { last.tried = e.tried; last.leaking = e.leaking; } else beats.push({ id: `${e.seq}`, who, guards: kept, text: [], tried: e.tried, leaking: e.leaking });
        break;
      }
      case 'tool.called': if (e.tool === 'prove') beats.push({ id: `${e.seq}`, who: 'prover', guards: kept, text: [], state: proofOf(e).ok ? 'passed' : 'rejected', reason: tidy(e.text) }); break;
      case 'leak.found': if (last?.who === 'prover') last.broke ??= e.leak; else if (last?.who === 'auditor') last.fresh = (last.fresh ?? 0) + 1; break;
      case 'fix.proposed': beats.push({ id: e.fix.id, who: 'fixer', no: ++no, guards: unique([...kept, ...e.fix.guards]), text: e.fix.text.map(tidy) }); break;
      case 'fix.rejected': case 'fix.passed': {
        const b = beats.find((x) => x.id === e.fixId);
        if (!b) break;
        b.state = e.type === 'fix.passed' ? 'passed' : 'rejected';
        if (e.type === 'fix.rejected') b.reason = tidy(e.reason); else kept = b.guards;
        break;
      }
      case 'run.finished': if (e.report.patch) beats.push({ id: 'end', who: 'person', guards: e.report.patch.guards, text: e.report.patch.text.map(tidy) }); break;
      default: break;
    }
  }
  return beats;
}
