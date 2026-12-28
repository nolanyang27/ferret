import { useCallback, useEffect, useMemo, useState } from 'react';
import type { RunEvent } from './core-types';
import { proofOf, viewOf } from './view';

/**
 * How long each moment rests on screen, in milliseconds, in one place so the pace is easy to tune.
 * The first of each kind gets time to be read. After that the run speeds up.
 */
export const PACE = {
  hunt: 2400, longHunt: 5200, propose: [2600, 900], check: [1400, 420], rejectedForCustomers: [4400, 1200], rejected: 1300, passed: 600, proven: [3600, 1800], unproven: [5200, 2400], other: 120, theftStep: 2100, longTheft: 11000, laterHunt: 1100, frames: 50,
} as const;

/** A long hunt sends hundreds of small updates. Showing every one would take longer than the hunt itself, so some are skipped. */
function strideAt(events: RunEvent[], i: number): number {
  // A failed proof and the orders that broke it are one moment.
  const first = events[i];
  if (first?.type === 'tool.called' && first.tool === 'prove') {
    let n = 1;
    for (let e = events[i + n]; e?.type === 'leak.found' && e.leak.foundBy === 'proof'; e = events[i + n]) n++;
    return n;
  }
  const kind = (e?: RunEvent) => (e?.type === 'search.progress' ? e.agent : null);
  const agent = kind(events[i]);
  if (!agent) return 1;
  let end = i;
  while (kind(events[end + 1]) === agent) end++;
  return Math.max(1, Math.min(end - i, Math.ceil((end - i + 1) / PACE.frames)));
}

function restAfter(events: RunEvent[], i: number, hunt: number): number {
  const e = events[i];
  if (!e) return 0;
  const seen = (match: (x: RunEvent) => boolean) => events.slice(0, i).filter(match).length;
  switch (e.type) {
    case 'search.progress': {
      const n = events.filter((x) => x.type === e.type && x.agent === e.agent && x.round === e.round).length;
      const again = seen((x) => x.type === e.type && x.agent === e.agent && x.round < e.round) > 0;
      return Math.min(260, Math.max(16, ((again ? PACE.laterHunt : hunt) * strideAt(events, i)) / n));
    }
    case 'fix.proposed': return PACE.propose[seen((x) => x.type === e.type) ? 1 : 0];
    case 'check.result': return PACE.check[seen((x) => x.type === e.type) > 2 ? 1 : 0];
    case 'fix.rejected': {
      const forCustomers = (k: number) => { const c = events[k - 1]; return c?.type === 'check.result' && c.result.check === 'normal_same'; };
      if (!forCustomers(i)) return PACE.rejected;
      return PACE.rejectedForCustomers[events.slice(0, i).some((x, k) => x.type === e.type && forCustomers(k)) ? 1 : 0];
    }
    case 'fix.passed': return PACE.passed;
    case 'tool.called': {
      if (e.tool !== 'prove') return PACE.other;
      const again = seen((x) => x.type === e.type && x.tool === 'prove') > 0 ? 1 : 0;
      return (proofOf(e).ok ? PACE.proven : PACE.unproven)[again]!;
    }
    // The rest after a failed proof belongs to the last order it handed over, because they are shown together.
    case 'leak.found': return e.leak.foundBy === 'proof' ? PACE.unproven[seen((x) => x.type === 'tool.called' && x.tool === 'prove' && !proofOf(x).ok) > 1 ? 1 : 0]! : PACE.other;
    default: return PACE.other;
  }
}

export function useReducedMotion(): boolean {
  const q = '(prefers-reduced-motion: reduce)';
  const [on, set] = useState(() => typeof matchMedia !== 'undefined' && matchMedia(q).matches);
  useEffect(() => {
    const m = matchMedia(q);
    const f = () => set(m.matches);
    m.addEventListener('change', f);
    return () => m.removeEventListener('change', f);
  }, []);
  return on;
}

/**
 * Shows a run's events at a readable pace. It waits at one gate, after the theft,
 * until `openGate` is called. Events may keep arriving while it plays.
 */
export function usePlayback(events: RunEvent[], runKey: string, { hold = false, longHunt = false } = {}) {
  const [shown, setShown] = useState(0);
  const [step, setStep] = useState(0);
  const [gateOpen, setGate] = useState(false);
  const [paused, setPaused] = useState(false);
  // The engine is often done long before the screen is, so stopping has to stop the playback too.
  const [stopped, setStopped] = useState(false);
  useEffect(() => { setShown(0); setStep(0); setGate(false); setPaused(false); setStopped(false); }, [runKey]);

  const visible = useMemo(() => events.slice(0, shown), [events, shown]);
  const view = useMemo(() => {
    const v = viewOf(visible);
    return stopped ? { ...v, phase: 'done' as const, report: undefined } : v;
  }, [visible, stopped]);
  const theftSteps = view.leaks[0]?.receipt.length ?? 0;
  const next = events[shown];
  // The gate stands before the first thing that isn't another leak.
  const atGate = view.phase === 'theft' && !gateOpen && next !== undefined && next.type !== 'leak.found';

  useEffect(() => {
    if (paused || stopped || !next || atGate || (hold && shown > 0)) return;
    const id = setTimeout(() => setShown((n) => n + strideAt(events, n)), shown ? restAfter(events, shown - 1, longHunt ? PACE.longHunt : PACE.hunt) : 0);
    return () => clearTimeout(id);
  }, [events, shown, next, atGate, paused, stopped, hold, longHunt]);

  // step 0 = everything still on the wall, theftSteps + 1 = the reveal
  useEffect(() => {
    if (view.phase !== 'theft' || paused || step > theftSteps) return;
    const id = setTimeout(() => setStep((s) => s + 1), step === 0 ? 700 : Math.min(PACE.theftStep, PACE.longTheft / theftSteps));
    return () => clearTimeout(id);
  }, [view.phase, paused, step, theftSteps]);

  return {
    view, visible, step, paused, stopped,
    stop: useCallback(() => setStopped(true), []),
    theftOver: view.phase !== 'theft' || step > theftSteps,
    waiting: atGate && step > theftSteps,
    openGate: useCallback(() => setGate(true), []),
    replayTheft: useCallback(() => setStep(0), []),
    skipTheft: useCallback(() => setStep(theftSteps + 1), [theftSteps]),
    setPaused,
    skipToEnd: useCallback(() => { setGate(true); setShown(events.length); }, [events.length]),
  };
}
