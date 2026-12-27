/**
 * The run: Shopper, then Fixer, Auditor and Cashier in rounds until the store holds.
 * Models only ever suggest. Every plan is played by the engine and every rule passes three checks,
 * so a wrong answer costs a little time and nothing else.
 */
import { play } from '../core/engine.ts';
import { formatGuard, formatRule, money, parseGuards } from '../core/language.ts';
import { describeLeak, perUnit } from '../core/leak.ts';
import { judge } from '../core/promises.ts';
import { mutate, random } from '../core/search.ts';
import type { Actor, CheckResult, EventBody, Fix, Guard, Intent, Leak, MemoryEntry, Plan, Report, RunEvent, Store, Via } from '../core/types.ts';
import { patchHash } from './approve.ts';
import { compareNormal, normalPlans, ordinaryReturns, type NormalPlans } from './cashier.ts';
import { candidateFixes, everySafeguard, just } from './fixer.ts';
import { converse, Guarded, type Model } from './model.ts';
import { readPlan, TRY_PLAN } from './plans.ts';
import { auditorSystem, fixerSystem, fixTask, huntTask, PROPOSE_RULE, shopperSystem } from './prompts.ts';
import { breathe, Stopped, Toolbelt, type Emit } from './tools.ts';

export interface RunOptions {
  store: Store;
  intent: Intent;
  seed?: number;
  /** Scales every search budget. 1 is the normal run. */
  effort?: number;
  model?: Model | null;
  /** The most times one run may ask the model. */
  modelCalls?: number;
  memory?: MemoryEntry[];
  signal?: AbortSignal;
  maxRounds?: number;
  now?: () => number;
}

/** Turns the Shopper and the Auditor each get with the model, for every hunt. */
const HUNT_TURNS = 4;

export const NO_MODEL = 'No AI model is connected. Plain search and the built-in fixer are running.';

export async function* runFerret(options: RunOptions): AsyncGenerator<RunEvent> {
  const queue: RunEvent[] = [];
  let wake: () => void = () => {};
  let finished = false;
  let crash: unknown = null;
  const run = new Run(options, (e) => { queue.push(e); wake(); });
  void run.go().catch((e) => { crash = e; }).finally(() => { finished = true; wake(); });
  for (;;) {
    while (queue.length) yield queue.shift()!;
    if (crash) throw crash;
    if (finished) return;
    await new Promise<void>((r) => { wake = r; });
  }
}

type Verdict = { passed: boolean; reason: string; store: Store; next: Leak[] };

class Run {
  private seq = 0;
  private round = 0;
  private tried = 0;
  private readonly clock: () => number;
  private readonly began: number;
  private readonly seed: number;
  private readonly effort: number;
  private readonly model: Guarded | null;
  private readonly known: Leak[] = [];
  private readonly listed: Leak[] = [];
  private readonly fixes: Fix[] = [];
  private normal!: NormalPlans;
  private current: Store;
  /** The worst leak in the store as it was given to us. */
  private first: Leak | undefined;

  private readonly o: RunOptions;
  private readonly send: (e: RunEvent) => void;

  constructor(o: RunOptions, send: (e: RunEvent) => void) {
    this.o = o;
    this.send = send;
    this.clock = o.now ?? (() => performance.now());
    this.began = this.clock();
    this.seed = o.seed ?? 1;
    this.effort = o.effort ?? 1;
    this.current = o.store;
    this.model = o.model ? new Guarded(o.model, (text) => this.as('system', 'system')({ type: 'model.problem', text }), o.modelCalls) : null;
  }

  private as(agent: Actor, via: Via): Emit {
    return (body: EventBody) => this.send({ seq: this.seq++, t: Math.round(this.clock() - this.began), agent, via, round: this.round, ...body });
  }

  private belt(role: 'shopper' | 'fixer' | 'auditor' | 'cashier', store: Store, via: Via = 'search') {
    return new Toolbelt(role, store, this.o.intent, this.as(role, via), this.o.signal);
  }

  async go() {
    const { store, model } = this.o;
    this.as('system', 'system')({ type: 'run.started', storeName: store.name, model: model?.name ?? null, note: model ? `${model.name} is suggesting ideas. The engine checks every one.` : NO_MODEL });
    try {
      await this.finish(await this.loop());
    } catch (e) {
      if (!(e instanceof Stopped)) throw e;
      await this.finish({ status: 'stopped' });
    }
  }

  /** Rules of the owner's that go past their own limit with no trick. Only they can settle those. */
  private owners: Leak[] = [];
  private forOwner(guards: Guard[], base = this.current): boolean {
    const copy = { ...base, guards: [...base.guards, ...guards] };
    return compareNormal(base, copy, this.owners.map((l) => l.plan)).more > 0;
  }

  private async loop(): Promise<{ status: Report['status']; choice?: Report['choice'] }> {
    const { store, intent } = this.o;
    this.normal = normalPlans(store, intent, this.seed);
    const remembered = this.replayMemory();

    const old = new Set(remembered.map((plan) => ({ plan, f: judge(store, intent, plan) })).flatMap(({ plan, f }) => (f ? [describeLeak(store, intent, plan, f, 'memory').id] : [])));
    let open = (await this.huntAs('shopper', store, remembered, 20000)).map((l) => (old.has(l.id) ? { ...l, foundBy: 'memory' as const } : l));
    this.remember(open);
    this.first = open[0];
    for (const leak of open) this.as('shopper', viaOf(leak))({ type: 'leak.found', leak });
    if (open.length === 0) return { status: 'no_leak' };

    // A rule that breaks a promise all by itself is a decision, not a loophole.
    let choice: Report['choice'];
    const stuck: NonNullable<Report['choice']>[] = [];
    const setAside = new Set<string>();
    // Two tricks can share a name and need different rules. A kind is only given up on after two different examples of it.
    const failures = new Map<string, Set<string>>();
    const plan = (l: Leak) => JSON.stringify(l.plan);
    const waiting = (l: Leak) => setAside.has(l.id) || (failures.get(l.id)?.has(plan(l)) ?? false);
    const giveUp = (l: Leak) => {
      const seen = failures.get(l.id) ?? new Set();
      failures.set(l.id, seen.add(plan(l)));
      if (seen.size >= 2) setAside.add(l.id);
    };
    let progressed = false;
    let swept = false;
    let rounds = this.o.maxRounds ?? 20;
    /** One rule at a time has run out. Before handing it to the owner, see if every safeguard together is safe. */
    const lastResort = async () => {
      const left = this.stillOpen([]).filter((l) => !this.owners.some((o) => leansOn(l, o)));
      if (swept || !left[0]) return false;
      swept = true;
      const together = await this.sweep(left[0]);
      if (!together) return false;
      this.current = together.store;
      rounds = this.round + 8;
      progressed = true;
      failures.clear();
      for (const l of left) setAside.delete(l.id);
      open = this.stillOpen(together.next);
      return true;
    };
    while (this.round < rounds || await lastResort()) {
      const own = open.find((l) => l.contradiction && !setAside.has(l.id));
      if (own) {
        // Any trick that leans on the same rule waits for the same decision.
        this.owners.push(own);
        for (const l of open) if (leansOn(l, own)) setAside.add(l.id);
        const rule = store.rules.find((r) => r.id === own.rules[0]);
        choice ??= { leak: own, reason: `"${rule?.name ?? 'This rule'}" goes past your own limit with no trick involved. Change the rule or change the limit.`, options: [] };
        continue;
      }
      const leak = open.find((l) => !waiting(l));
      if (leak) {
        this.round++;
        this.as('shopper', 'system')({ type: 'agent.handoff', to: 'fixer', text: `${leak.headline}. Loses ${money(leak.amount)}.`, leak });
        const fixed = await this.repair(leak);
        if (!fixed) {
          giveUp(leak);
          stuck.push(this.stuckOn(leak));
          continue;
        }
        this.current = fixed.store;
        progressed = true;
        open = this.stillOpen(fixed.next);
        continue;
      }
      // Nothing left on the list. One long, independent look before anyone calls it safe.
      const retry = progressed ? this.stillOpen([]).filter((l) => waiting(l) && !l.contradiction) : [];
      if (retry.length > 0) {
        progressed = false;
        for (const l of retry) { setAside.delete(l.id); failures.delete(l.id); }
        open = retry;
        continue;
      }
      this.round++;
      const found = await this.huntAs('auditor', this.current, this.known.map((l) => l.plan), 40000);
      // Everything it finds counts against calling the store fixed, even a kind that was already given up on.
      this.remember(found);
      const late = found.filter((l) => !waiting(l));
      if (late.length === 0) {
        if (await lastResort()) continue;
        break;
      }
      for (const l of late) this.as('auditor', viaOf(l))({ type: 'leak.found', leak: l });
      open = late;
    }
    await this.dropSpareGuards();
    const left = this.stillOpen([]);
    if (left[0]) {
      const same = stuck.find((c) => left.some((l) => l.id === c.leak.id));
      choice ??= same ?? this.stuckOn(left[0]);
    }
    return choice ? { status: 'needs_choice', choice } : { status: 'fixed' };
  }

  /** Starts again from the store as it came, because a rule written for one trick can be what opens another. */
  private async sweep(leak: Leak): Promise<Verdict | null> {
    const { store, intent } = this.o;
    const has = store.guards.map((g) => JSON.stringify(g));
    // What would settle the owner's own question stays out.
    const guards = everySafeguard(store, intent).filter((g) => !has.includes(JSON.stringify(g)) && !this.forOwner([g], store));
    if (guards.length === 0) return null;
    this.as('shopper', 'system')({ type: 'agent.handoff', to: 'fixer', text: `${leak.headline}. Loses ${money(leak.amount)}.`, leak });
    const v = await this.tryFix(leak, guards, 'One rule at a time wasn’t enough. This starts over with every safeguard together, and drops the ones it can do without at the end.', 'search', store);
    return v.passed ? v : null;
  }

  private replayMemory(): Plan[] {
    const mine = (this.o.memory ?? []).filter((m) => m.storeId === this.o.store.id);
    if (mine.length === 0) return [];
    const work = mine.filter((m) => judge(this.o.store, this.o.intent, m.plan));
    this.as('shopper', 'memory')({ type: 'memory.replayed', total: mine.length, stillWork: work.length });
    return mine.map((m) => m.plan);
  }

  /** Every plan is kept for retesting. The report lists each kind of leak once, as first found. */
  private remember(leaks: Leak[]) {
    for (const l of leaks) {
      // Two tricks of one kind can need different rules, so a smaller one is kept too.
      const plan = JSON.stringify(l.plan);
      if (!this.known.some((k) => JSON.stringify(k.plan) === plan)) this.known.push(l);
      if (!this.listed.some((k) => k.id === l.id)) this.listed.push(l);
    }
  }

  /**
   * Known leaks that still work in the repaired store, described as they are now. A kind of leak keeps the example it
   * was first shown with for as long as that one works, so a bigger basket never looks like a bigger hole.
   */
  private stillOpen(extra: Leak[], store = this.current): Leak[] {
    const all = new Map<string, Leak>();
    const shown = new Set<string>();
    for (const l of [...this.listed, ...extra, ...this.known]) {
      const f = judge(store, this.o.intent, l.plan);
      if (!f) continue;
      const now = describeLeak(store, this.o.intent, l.plan, f, l.foundBy);
      const old = all.get(now.id);
      if (shown.has(now.id)) continue;
      if (this.listed.includes(l)) shown.add(now.id);
      if (!old || perUnit(now.plan, now.amount) > perUnit(old.plan, old.amount)) all.set(now.id, now);
    }
    return [...all.values()].sort((a, b) => b.amount - a.amount);
  }

  /** Search first, then let the model look for what search missed, then search around its ideas. */
  private async huntAs(role: 'shopper' | 'auditor', store: Store, seeds: Plan[], budget: number, quiet = false): Promise<Leak[]> {
    const say = this.as(role, 'search');
    if (!quiet) say({ type: 'agent.started', text: role === 'shopper' ? 'Looking for an order that walks out with the money.' : 'Attacking the repaired store again.' });
    const belt = this.belt(role, store);
    const first = await belt.search(
      { budget: Math.round(budget * this.effort), seed: this.seed + this.round * 101 + (role === 'auditor' ? 7 : 0), seeds, mutate: role === 'auditor' ? 0.35 : 0.1 },
      quiet ? undefined : (p) => say({ type: 'search.progress', ...p }),
    );
    this.tried += first.tried;
    if (!quiet) say({ type: 'search.progress', tried: first.tried, leaking: first.leaking, worst: first.worst });
    // A plan is filed under the promise it breaks most, which can hide a second broken promise. Look for each of those by itself.
    if (first.leaks.length) for (const p of this.o.intent.promises) {
      if (first.leaks.some((l) => l.promise === p.type)) continue;
      const alone = await new Toolbelt(role, store, { words: '', promises: [p] }, this.as(role, 'search'), this.o.signal)
        .search({ budget: Math.round((budget / 4 + 5000) * this.effort), seed: this.seed + this.round * 101 + 29, seeds: first.leaks.map((l) => l.plan), mutate: 0.3 });
      this.tried += alone.tried;
      // The very same order told a second way is not a second leak.
      const told = new Set(first.leaks.map((l) => JSON.stringify(l.plan)));
      first.leaks.push(...alone.leaks.filter((l) => !told.has(JSON.stringify(l.plan))));
    }
    first.leaks.sort((a, b) => b.amount - a.amount);
    if (!this.model?.usable || quiet) return first.leaks;

    const ideas = await this.askForPlans(role, store, first.leaks);
    if (ideas.length === 0) return first.leaks;
    const second = await belt.search({ budget: Math.round(3000 * this.effort), seed: this.seed + 53, seeds: ideas, mutate: 0.9 });
    this.tried += second.tried;
    const leaks = new Map(first.leaks.map((l) => [l.id, l]));
    for (const plan of ideas) {
      const f = judge(store, this.o.intent, plan);
      if (!f) continue;
      const l = describeLeak(store, this.o.intent, plan, f, 'model');
      if (!leaks.has(l.id)) leaks.set(l.id, l);
    }
    for (const l of second.leaks) if (!leaks.has(l.id)) leaks.set(l.id, l);
    return [...leaks.values()].sort((a, b) => b.amount - a.amount);
  }

  private async askForPlans(role: 'shopper' | 'auditor', store: Store, leaks: Leak[]): Promise<Plan[]> {
    const say = this.as(role, 'model');
    const belt = this.belt(role, store, 'model');
    const plans: Plan[] = [];
    await converse(this.model!, role === 'shopper' ? shopperSystem : auditorSystem, huntTask(store, this.o.intent, leaks), [TRY_PLAN], async (call) => {
      if (call.name !== TRY_PLAN.name) { belt.may(call.name); return { reply: 'You are not allowed to use that tool.' }; }
      const read = readPlan(call.args, store);
      if ('error' in read) return { reply: read.error };
      const r = belt.tryPlan(read.plan);
      this.tried++;
      plans.push(read.plan);
      say({ type: 'tool.called', tool: 'try_plan', text: `${read.idea || 'An idea'}: ${r.refused ? `refused. ${r.refused}` : r.found ? `the store loses ${money(r.found.amount)}` : 'no leak'}` });
      return { reply: { store_loses: r.found ? money(r.found.amount) : 'nothing', refused: r.refused, receipt: r.receipt.map((x) => ({ did: x.text, cash: money(x.cash), discounts: x.discounts.map((d) => `${d.name} ${money(d.amount)}`), gift_card_balance: money(x.giftCardBalance), points: x.points })) } };
    }, HUNT_TURNS, this.o.signal);
    return plans;
  }

  private async repair(leak: Leak): Promise<Verdict | null> {
    const tried = new Set<string>();
    const once = (guards: Guard[]) => {
      const k = guards.map((g) => formatGuard(g, this.current)).sort().join('\n');
      return tried.has(k) ? false : (tried.add(k), true);
    };
    // The Auditor's look at the end is worth more than one more try at a rule, so its turns are kept back.
    const ask = (this.model?.left ?? 0) > HUNT_TURNS;
    this.as('fixer', ask ? 'model' : 'search')({ type: 'agent.started', text: 'Writing a new rule.' });

    let won: Verdict | null = null;
    if (this.model && ask) {
      const belt = this.belt('fixer', this.current, 'model');
      await converse(this.model, fixerSystem, fixTask(this.current, this.o.intent, leak), [PROPOSE_RULE], async (call) => {
        if (call.name !== PROPOSE_RULE.name) { belt.may(call.name); return { reply: 'You are not allowed to use that tool.' }; }
        const a = call.args as { lines?: unknown; why?: unknown };
        const lines = Array.isArray(a?.lines) ? a.lines.map(String).slice(0, 3) : [];
        const read = parseGuards(lines.join('\n'), this.current);
        if (lines.length === 0 || read.problems.length) return { reply: read.problems[0]?.message ?? 'Give at least one line.' };
        if (this.forOwner(read.guards)) return { reply: 'That would settle a question only the owner can answer. Stop the trick another way.' };
        if (!once(read.guards)) return { reply: 'You already tried that. Try something different.' };
        const v = await this.tryFix(leak, read.guards, String(a.why ?? '').slice(0, 240), 'model');
        if (v.passed) won = v;
        return { reply: v.passed ? 'All three checks passed.' : v.reason, done: v.passed };
      }, 3, this.o.signal);
      if (won) return won;
    }
    // A rule that overcharges normal customers still does when another rule is added to it.
    const unfair: Guard[][] = [];
    for (const c of candidateFixes(this.current, this.o.intent, leak)) {
      if (unfair.some((u) => u.every((g) => c.guards.some((x) => formatGuard(x, this.current) === formatGuard(g, this.current))))) continue;
      if (this.forOwner(c.guards) || !once(c.guards)) continue;
      const v = await this.tryFix(leak, c.guards, c.why, 'search');
      if (v.passed) return v;
      if (this.fixes.at(-1)?.checks.at(-1)?.check === 'normal_same') unfair.push(c.guards);
    }
    return null;
  }

  /** The three checks, cheapest first. */
  private async tryFix(leak: Leak, guards: Guard[], why: string, via: 'search' | 'model', base = this.current): Promise<Verdict> {
    const { intent, store: original } = this.o;
    const { text, copy } = this.belt('fixer', base, via).proposeRule(guards);
    const fix: Fix = { id: `f${this.fixes.length + 1}`, round: this.round, guards, text, why, via, forLeak: leak.id, status: 'proposed', checks: [] };
    this.fixes.push(fix);
    this.as('fixer', via)({ type: 'fix.proposed', fix: structuredClone(fix) });
    await breathe();
    const report = (agent: 'auditor' | 'cashier', result: CheckResult) => {
      fix.checks.push(result);
      this.as(agent, 'search')({ type: 'check.result', fixId: fix.id, result });
      return result.pass;
    };
    const reject = (reason: string): Verdict => {
      fix.status = 'rejected';
      this.as('fixer', 'system')({ type: 'fix.rejected', fixId: fix.id, reason });
      return { passed: false, reason, store: this.current, next: [] };
    };

    const gone = this.leakGone(leak, copy);
    if (gone.leak) this.remember([gone.leak]);
    if (!report('auditor', gone)) return reject(gone.detail);

    const same = this.belt('cashier', copy).ringUp(() => compareNormal(original, copy, this.normal.plans));
    const moved = this.normal.overLimit.length ? compareNormal(original, copy, this.normal.overLimit).more : 0;
    const samePass = same.more === 0;
    const n = (x: number) => x.toLocaleString('en-US');
    const sameDetail = !samePass
      ? `${n(same.more)} of ${n(same.orders)} normal orders would cost more.`
      : (same.less ? `${n(same.same)} of ${n(same.orders)} normal orders cost the same, to the cent. The other ${n(same.less)} cost less.` : `All ${n(same.orders)} normal orders cost the same, to the cent.`)
        + (moved ? ` ${n(moved)} plain ${moved === 1 ? 'order was' : 'orders were'} already past your limit and will cost more.` : '');
    if (!report('cashier', { check: 'normal_same', pass: samePass, detail: sameDetail, tried: same.orders, counts: { orders: same.orders, same: same.same, more: same.more, less: same.less, overLimit: moved }, changed: same.changed, sample: same.sample })) return reject(sameDetail);

    const again = await this.belt('auditor', copy).search({ budget: Math.round(8000 * this.effort), seed: this.seed + this.fixes.length * 17, seeds: this.known.map((l) => l.plan), mutate: 0.4 });
    this.tried += again.tried;
    // New means new: not a leak we already know about turning up in another basket.
    const open = this.stillOpen([]);
    const opened = again.leaks.find((l) => l.amount > (judge(this.current, intent, l.plan)?.amount ?? 0) && !open.some((k) => k.id === l.id && k.amount >= l.amount));
    const detail = opened ? `This opens a new leak: ${opened.headline}.` : `${again.tried.toLocaleString('en-US')} new attacks opened nothing new.`;
    if (!report('auditor', { check: 'no_new_leak', pass: !opened, detail, tried: again.tried, ...(opened ? { leak: opened } : {}) })) return reject(detail);

    fix.status = 'passed';
    this.remember(again.leaks);
    const worstLeft = this.stillOpen([], copy)[0]?.amount ?? 0;
    this.as('auditor', 'system')({ type: 'fix.passed', fixId: fix.id, worstLeft });
    return { passed: true, reason: '', store: copy, next: again.leaks };
  }

  /** The trick itself, then a few hundred variations of it. */
  private leakGone(leak: Leak, copy: Store): CheckResult {
    const intent = just(this.o.intent, leak.promise);
    const rnd = random(this.seed + 31 * this.fixes.length);
    const total = Math.max(60, Math.round(300 * this.effort));
    let described = 0;
    for (let i = 0; i <= total; i++) {
      let plan = leak.plan;
      if (i > 0) for (let n = 1 + (i % 3); n > 0; n--) plan = mutate(plan, copy, rnd);
      const f = judge(copy, intent, plan);
      this.tried++;
      if (!f) continue;
      if (i === 0) return { check: 'leak_gone', pass: false, detail: `The same trick still takes ${money(f.amount)}.`, tried: 1 };
      if (f.promise !== leak.promise || described++ > 25) continue;
      const l = describeLeak(copy, intent, plan, f, 'search');
      if (l.id === leak.id) return { check: 'leak_gone', pass: false, detail: `A close variation still works: ${l.headline}.`, tried: i + 1, leak: l };
    }
    return { check: 'leak_gone', pass: true, detail: `The trick and ${total} variations of it no longer work.`, tried: total + 1 };
  }

  /** What the owner can do about it, worked out at the end so the counts belong to the rules on offer. */
  private async optionsFor(choice: NonNullable<Report['choice']>): Promise<NonNullable<Report['choice']>['options']> {
    const { store, intent } = this.o;
    const n = (x: number) => x.toLocaleString('en-US');
    const { leak, bestFix } = choice;
    /** The extra guards go in with the rules already on offer, as one change. */
    const add = async (extra: Guard[], plans: Plan[], kind: string) => {
      const have = this.current.guards.map((g) => formatGuard(g, store));
      const guards = [...this.current.guards.slice(store.guards.length), ...extra.filter((g) => !have.includes(formatGuard(g, store)))];
      const c = compareNormal(store, { ...store, guards: [...store.guards, ...guards] }, plans);
      return {
        text: `Add: ${extra.map((g) => formatGuard(g, store)).join(', and ')}`,
        effect: `${n(c.more)} of ${n(c.orders)} simulated ${kind} orders would cost more.`,
        pick: { kind: 'guards' as const, guards, text: guards.map((g) => formatGuard(g, store)), hash: await patchHash(store, guards) },
      };
    };
    const limit = intent.promises.find((p) => p.type === 'max_off');
    if (!leak.contradiction || !limit) {
      return [
        { text: 'Leave it as it is', effect: `The store can lose ${money(leak.amount)} each time.`, pick: { kind: 'leave' } },
        ...(bestFix ? [await add(bestFix.guards, this.normal.plans, 'normal')] : []),
      ];
    }
    // High enough for every plain order this one rule makes, not only the example shown.
    const plain = [leak.plan, ...this.normal.overLimit.filter((p) => play(store, p).rulesUsed.every((r) => leak.rules.includes(r)))];
    let percent = limit.percent;
    while (percent < 100 && plain.some((p) => judge(store, { words: '', promises: [{ type: 'max_off', percent }] }, p, 1))) percent++;
    return [
      ...(percent < 100 ? [{ text: `Keep the rule and raise your limit to ${percent}%`, effect: `Up to ${money(leak.amount)} below your limit on an order like this one.`, pick: { kind: 'limit' as const, percent } }] : [{ text: 'Leave it as it is', effect: `Up to ${money(leak.amount)} below your limit on an order like this one.`, pick: { kind: 'leave' as const } }]),
      await add([{ type: 'cap', percent: limit.percent }], [...this.normal.plans, ...this.normal.overLimit].filter((p) => p.length === 1), 'plain'),
    ];
  }

  private stuckOn(leak: Leak): NonNullable<Report['choice']> {
    const near = this.nearest(leak);
    return { leak, reason: near ? 'Every rule that stops this also changes what normal customers pay.' : 'Ferret found no rule that stops this without causing another problem.', options: [], ...(near ? { bestFix: near } : {}) };
  }

  private nearest(leak: Leak): Fix | undefined {
    const cost = (f: Fix) => {
      const c = f.checks.find((x) => x.check === 'normal_same');
      return c ? Number(/^([\d,]+) of/.exec(c.detail)?.[1]?.replace(/,/g, '') ?? 0) : Infinity;
    };
    return this.fixes.filter((f) => f.forLeak === leak.id && Number.isFinite(cost(f))).sort((a, b) => cost(a) - cost(b))[0];
  }

  /** A later rule can make an earlier one pointless. Drop a guard only if a fresh hunt without it finds nothing more. */
  private async dropSpareGuards() {
    const { store, intent } = this.o;
    const leaking = (s: Store) => this.known.filter((l) => judge(s, intent, l.plan)).length;
    for (const g of this.current.guards.slice(store.guards.length)) {
      const without = { ...this.current, guards: this.current.guards.filter((x) => x !== g) };
      if (leaking(without) > leaking(this.current)) continue;
      const found = await this.belt('auditor', without).search({ budget: Math.round(12000 * this.effort), seed: this.seed + 977, seeds: this.known.map((l) => l.plan), mutate: 0.4 });
      this.tried += found.tried;
      if (found.leaks.every((l) => (judge(this.current, intent, l.plan)?.amount ?? 0) >= l.amount)) this.current = without;
      else this.remember(found.leaks);
    }
  }

  private async finish({ status, choice }: { status: Report['status']; choice?: Report['choice'] }) {
    const { store, intent } = this.o;
    const stopped = status === 'stopped';
    const after = stopped ? store : this.current;
    const guards = after.guards.slice(store.guards.length);
    const normal = stopped || !this.normal ? { orders: 0, same: 0, more: 0, less: 0, overLimit: 0, changed: [], sample: [] }
      : { ...compareNormal(store, after, this.normal.plans), overLimit: compareNormal(store, after, this.normal.overLimit).more };
    const worst = this.first;
    const again = worst && !stopped ? play(after, worst.plan, true) : null;
    const report: Report = {
      status,
      storeBefore: store,
      storeAfter: after,
      intent,
      leaks: [...this.listed].sort((a, b) => b.amount - a.amount),
      fixes: this.fixes,
      patch: guards.length ? { guards, text: guards.map((g) => formatGuard(g, store)), hash: await patchHash(store, guards) } : null,
      worstBefore: worst?.amount ?? 0,
      worstAfter: stopped ? worst?.amount ?? 0 : this.stillOpen([])[0]?.amount ?? 0,
      plansTried: this.tried,
      normal,
      ...(again ? { replay: { receipt: again.receipt, kept: again.kept, netPaid: again.net, refused: again.refused } } : {}),
      ...(guards.length ? { returns: ordinaryReturns(store, after, this.seed + 3) } : {}),
      ...(choice ? { choice: { ...choice, options: await this.optionsFor(choice) } } : {}),
      model: { used: (this.model?.calls ?? 0) > 0, name: this.o.model?.name ?? null, calls: this.model?.calls ?? 0, note: this.o.model ? '' : NO_MODEL },
      ms: Math.round(this.clock() - this.began),
    };
    this.as('system', 'system')({ type: 'run.finished', report });
  }
}

/** The trick uses the very rule the owner has to decide on. */
const leansOn = (l: Leak, own: Leak) => l.promise === own.promise && own.rules.every((r) => l.rules.includes(r));
const viaOf = (l: Leak): Via => l.foundBy;
export const ruleText = (store: Store) => store.rules.map((r) => formatRule(r, store));
