/** Keeps the 20,000 orders off the page's own thread. */
import { answers } from './answers.ts';
import type { Ask } from './wall.ts';

const answer = answers();
onmessage = ({ data }: MessageEvent<Ask>) => postMessage(answer(data));
