import { runFerret } from '../agents/run.ts';
import type { FromWorker, Job } from './runner.ts';

const stop = new AbortController();
const send = (m: FromWorker) => postMessage(m);

onmessage = async ({ data }: MessageEvent<Job | 'stop'>) => {
  if (data === 'stop') return stop.abort();
  try {
    for await (const event of runFerret({ ...data, signal: stop.signal })) send({ event });
    send({ done: true });
  } catch (e) {
    send({ failed: e instanceof Error ? e.message : 'The run failed.' });
  }
};
