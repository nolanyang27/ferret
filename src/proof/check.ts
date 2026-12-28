/** Hands a proof to the second program and waits for its answer. */
import type { Checked } from '../../check/check.js';
import type { ProofFile } from '../core/prove.ts';
import CheckWorker from './check.worker.ts?worker&inline';

export const checkProof = (file: ProofFile) => () => new Promise<Checked>((yes, no) => {
  const worker = new CheckWorker();
  worker.onmessage = ({ data }: MessageEvent<Checked>) => { worker.terminate(); yes(data); };
  worker.onerror = () => { worker.terminate(); no(new Error('The second program could not run here.')); };
  worker.postMessage(file);
});
