#!/usr/bin/env node
// node check/run.js proof.json
import { readFileSync } from 'node:fs';
import { check } from './check.js';

const file = process.argv[2];
if (!file) { console.error('Usage: node check/run.js proof.json'); process.exit(2); }
const proof = JSON.parse(readFileSync(file, 'utf8'));
const { ok, orders, baskets, reasons, ms } = check(proof);
const n = (x) => x.toLocaleString('en-US');
const dollars = `$${proof.bound.pair / 100}`;
console.log(`${proof.store.name ?? 'This store'}: ${ok ? 'the proof holds' : 'the proof does not hold'}.`);
console.log(`Checked ${n(orders)} ways ${n(baskets)} baskets can end, in ${(ms / 1000).toFixed(1)} s. Every basket of up to ${proof.bound.items} items, and any two products up to ${dollars} of each.`);
for (const r of reasons) console.log(`- ${r}`);
process.exit(ok ? 0 : 1);
