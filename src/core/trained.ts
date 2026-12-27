/** The weights of Ferret's network, trained from scratch by train/fit.py on stores made up by train/practice.ts. */
import weights from './nose-weights.json' with { type: 'json' };
import { unpack } from './nose.ts';

export const nose = unpack(weights as Parameters<typeof unpack>[0]);
