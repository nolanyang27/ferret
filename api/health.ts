import { makeApi, readSettings } from '../server/api.ts';

const api = makeApi(readSettings(process.env));

export const GET = () => api.health();
