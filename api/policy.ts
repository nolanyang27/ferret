import { makeApi, readSettings } from '../server/api.ts';

const api = makeApi(readSettings(process.env));

export const config = { maxDuration: 120 };
/** Vercel sets x-real-ip itself, so a visitor can't pick their own. */
export const POST = (req: Request) => api.policy(req, req.headers.get('x-real-ip') ?? 'unknown');
