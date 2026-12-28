/**
 * ferret check store.ferret            exits 1 if the store leaks, so a promotion can't go live by accident
 * ferret fix store.ferret --out new    writes a copy with the checked guards added, for a person to review.
 *                                      exits 1 if a leak is still open in it
 *                                      --proof saves the proof, which node check/run.js verifies without Ferret's code
 * ferret record ferret-approvals.json  checks every signature in a downloaded approval record. Exits 1 if a line was changed
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { check, type Signed } from '../src/agents/approvals.ts';
import { learn } from '../src/agents/memory.ts';
import { runFerret } from '../src/agents/run.ts';
import { formatStore, money, parseStore } from '../src/core/language.ts';
import { proofFile } from '../src/core/prove.ts';
import type { Intent, MemoryEntry, Report } from '../src/core/types.ts';

const usage = `ferret check <store file> [--max-off 60] [--one-each] [--memory file] [--proof file] [--json]
ferret fix   <store file> --out <new file> [--max-off 60] [--one-each] [--memory file] [--proof file]
ferret record <approval record>`;

/** Who approved what, and whether anyone has touched the record since. */
async function record(path: string): Promise<number> {
  const lines = JSON.parse(readFileSync(path, 'utf8')) as Signed[];
  if (!Array.isArray(lines)) { console.error('That file is not an approval record.'); return 2; }
  const { ok, lines: wrong } = await check(lines);
  lines.forEach((l, i) => console.log(`${wrong[i] ? `BAD   ${wrong[i]}` : 'sound'}  ${l?.at} ${l?.who?.name} ${l?.did}: ${l?.rules?.join('; ')}`));
  console.log(ok ? `All ${lines.length} lines are as they were signed.` : 'This record was changed after it was signed.');
  return ok ? 0 : 1;
}

async function main(): Promise<number> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { 'max-off': { type: 'string', default: '60' }, 'one-each': { type: 'boolean', default: false }, memory: { type: 'string' }, proof: { type: 'string' }, out: { type: 'string' }, json: { type: 'boolean', default: false }, help: { type: 'boolean', short: 'h', default: false } },
  });
  const [command, path] = positionals;
  if (values.help) {
    console.log(usage);
    return 0;
  }
  if (command === 'record' && path) return record(path);
  const percent = Number(values['max-off']);
  if (!path || !['check', 'fix'].includes(command ?? '') || (command === 'fix' && !values.out) || !(percent > 0 && percent <= 100)) {
    console.error(usage);
    return 2;
  }
  const { store, problems } = parseStore(readFileSync(path, 'utf8'));
  if (problems.length || store.products.length === 0) {
    for (const p of problems) console.error(`Line ${p.line}: ${p.message}`);
    if (store.products.length === 0) console.error('The file has no products.');
    return 2;
  }
  const intent: Intent = { words: '', promises: [{ type: 'earned_after_return', except: [] }, { type: 'no_free_money' }, { type: 'max_off', percent }, ...(values['one-each'] ? [{ type: 'one_each' as const }] : [])] };
  const memory: MemoryEntry[] = values.memory && existsSync(values.memory) ? JSON.parse(readFileSync(values.memory, 'utf8')) : [];

  let report: Report | null = null;
  for await (const e of runFerret({ store, intent, memory })) if (e.type === 'run.finished') report = e.report;
  if (!report) return 2;
  if (values.memory) writeFileSync(values.memory, JSON.stringify(learn(memory, report, false, new Date().toISOString().slice(0, 10)), null, 2));

  if (values.json) console.log(JSON.stringify(report));
  else print(report);
  if (command === 'fix' && report.patch) {
    writeFileSync(values.out!, formatStore(report.storeAfter), { flag: 'wx' });
    console.log(`\nWrote ${values.out}. Nothing in ${path} changed. Read the new guard lines before you use it.`);
  }
  const proof = report.guarantee && proofFile(report.storeAfter, intent, report.guarantee);
  if (values.proof && proof) {
    writeFileSync(values.proof, JSON.stringify(proof, null, 2));
    console.log(`Wrote ${values.proof}. Check it with: node check/run.js ${values.proof}`);
  } else if (values.proof) console.error('There is no proof to save.');
  if (command === 'fix' && report.status === 'fixed') return 0;
  return report.leaks.length ? 1 : 0;
}

/** One sentence that never claims more than the proof does. */
function promise({ guarantee: g, choice, storeAfter }: Report): string {
  if (!g) return '';
  const size = `every basket of up to ${g.bound.items} items, and any two products up to ${money(g.bound.pair)} of each${g.bound.among ? `, among ${g.bound.among.length} of its ${storeAfter.products.length.toLocaleString('en-US')} products: every one that a deal names, then the cheapest and the dearest of each kind` : ''}`;
  if (g.proven) return `Proven in Ferret's model of this store, for ${size}: ${g.rounding ? `no order can take more than ${money(g.rounding)}, which is rounding` : 'no number of orders can take money'}${choice?.leak.contradiction ? ', apart from the limit you have to settle' : ''}.`;
  return `Not proven${g.missing.length ? `. ${g.missing.join(' ')}` : `: one order still loses ${money(g.holes[0]!.lost)}.`}`;
}

function print(r: Report) {
  if (r.leaks.length === 0) return console.log(`No leak found in ${r.plansTried.toLocaleString('en-US')} shopper plans.\n${promise(r)}`);
  for (const l of r.leaks) {
    console.log(`\n${money(l.amount)}  ${l.headline}`);
    for (const s of l.receipt) console.log(`    ${s.text}: ${s.cash < 0 ? `gets back ${money(-s.cash)}` : `pays ${money(s.cash)}`}`);
  }
  if (r.patch) console.log(`\nRules that close ${r.status === 'fixed' ? 'every leak' : 'what can be closed'}:\n${r.patch.text.map((t) => `    guard: ${t}`).join('\n')}`);
  if (r.choice) console.log(`\nYour call: ${r.choice.reason}`);
  console.log(`\n${r.normal.same} of ${r.normal.orders} simulated normal orders cost the same${r.normal.less ? `, ${r.normal.less} cost less` : ''}. ${r.plansTried.toLocaleString('en-US')} plans tried.\n${promise(r)}`);
}

main().then((code) => { process.exitCode = code; }, (e: Error) => { console.error(e.message); process.exitCode = 2; });
