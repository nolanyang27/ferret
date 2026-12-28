/** Starts a run in the right place and hands its events back: the server when a model is on, otherwise a worker in this page. */
import { formatStore } from '../core/language.ts';
import type { Intent, MemoryEntry, RunEvent, Store } from '../core/types.ts';
import checkUrl from '../proof/check.worker.ts?worker&url';
import proofUrl from '../proof/proof.worker.ts?worker&url';
import insideUrl from '../inside/inside.worker.ts?worker&url';
import runUrl from './run.worker.ts?worker&url';
import RunWorker from './run.worker.ts?worker';

const AHEAD = [runUrl, proofUrl, checkUrl, insideUrl];

export interface Job { store: Store; intent: Intent; memory: MemoryEntry[]; seed: number }
export type FromWorker = { event: RunEvent } | { done: true } | { failed: string };

/** Fetches what a run needs once the page is quiet, so a run still starts if the connection drops. */
export function fetchAhead(): () => void {
  if (import.meta.env.MODE === 'page' || !import.meta.env.PROD) return () => {};
  const timer = setTimeout(() => {
    for (const url of AHEAD) void fetch(url).then((r) => r.arrayBuffer()).catch(() => {});
  }, 1500);
  return () => clearTimeout(timer);
}

export function startRun(job: Job, onServer: boolean, onEvent: (e: RunEvent) => void, onProblem: (text: string) => void): () => void {
  const stop = new AbortController();
  let stopHere: () => void = () => {};
  const here = () => { stopHere = runHere(job, onEvent, onProblem); };
  if (onServer) {
    let started = false;
    runThere(job, (e) => { started = true; onEvent(e); }, stop.signal).catch((e: Error) => {
      if (stop.signal.aborted) return;
      onProblem(e.message);
      // Nothing shown yet: do the whole run in the page instead. Otherwise half a run would be stitched to another.
      if (!started) here();
    });
  } else here();
  return () => { stop.abort(); stopHere(); };
}

function runHere(job: Job, onEvent: (e: RunEvent) => void, onProblem: (text: string) => void): () => void {
  try {
    const worker = new RunWorker();
    let heard = false;
    let fallback: (() => void) | null = null;
    worker.onmessage = ({ data }: MessageEvent<FromWorker>) => {
      heard = true;
      if ('event' in data) onEvent(data.event);
      else { if ('failed' in data) onProblem(data.failed); worker.terminate(); }
    };
    // Some pages don't allow workers. The same code then runs in the page itself.
    worker.onerror = () => { worker.terminate(); if (!heard) fallback = runInPage(job, onEvent, onProblem); };
    worker.postMessage(job);
    return () => { worker.postMessage('stop'); fallback?.(); };
  } catch {
    return runInPage(job, onEvent, onProblem);
  }
}

function runInPage(job: Job, onEvent: (e: RunEvent) => void, onProblem: (text: string) => void): () => void {
  const stop = new AbortController();
  void (async () => {
    try {
      const { runFerret } = await import('../agents/run.ts');
      for await (const e of runFerret({ ...job, signal: stop.signal })) onEvent(e);
    } catch (e) {
      const offline = e instanceof TypeError && /import|fetch|load/i.test(e.message);
      onProblem(offline ? 'Part of the page didn’t load. Check your connection, then try again.' : e instanceof Error ? e.message : 'The run failed.');
    }
  })();
  return () => stop.abort();
}

/** The server sends one event per line. */
async function runThere(job: Job, onEvent: (e: RunEvent) => void, signal: AbortSignal) {
  const { store, ...rest } = job;
  const res = await fetch('/api/run', {
    method: 'POST', signal, headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ...rest, storeId: store.id, store: formatStore(store) }),
  });
  if (!res.ok || !res.body) throw new Error(await problemIn(res));
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let rest_ = '';
  let finished = false;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    const lines = (rest_ + value).split('\n');
    rest_ = lines.pop()!;
    for (const line of lines) {
      if (!line) continue;
      const e = JSON.parse(line) as RunEvent;
      finished ||= e.type === 'run.finished';
      onEvent(e);
    }
  }
  if (!finished) throw new Error('The connection dropped before the run finished. Run it again.');
}

export async function problemIn(res: Response): Promise<string> {
  const body = await res.json().catch(() => null) as { error?: string } | null;
  return body?.error ?? 'The server could not be reached.';
}
