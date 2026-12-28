/** Runs the second program on a proof, away from the page's own thread. */
import { check } from '../../check/check.js';

onmessage = ({ data }: MessageEvent<unknown>) => postMessage(check(data));
