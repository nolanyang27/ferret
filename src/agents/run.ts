/**
 * The run: Shopper, then Fixer, Auditor and Cashier in rounds until the store holds.
 * Models only ever suggest. Every plan is played by the engine and every rule passes three checks,
 * so a wrong answer costs a little time and nothing else.
 */
import { play } from '../core/engine.ts';
import { formatGuard, formatRule, money, parseGuards } from '../core/language.ts';
import { describeLeak, perUnit, terms } from '../core/leak.ts';
import { judge } from '../core/promises.ts';
import { hasLongGame, plainLook } from '../core/heist.ts';
import { trainedLook } from '../core/nose.ts';
import { nose } from '../core/trained.ts';
import { mutate, random, usesAccounts } from '../core/search.ts';
import type { Actor, AgentName, Bound, CheckResult, EventBody, Fix, Guard, Heist, Intent, Leak, MemoryEntry, Plan, Proven, Report, RunEvent, Store, Via } from '../core/types.ts';
import { boundFor, ROUNDING } from '../core/prove.ts';
import { patchHash } from './approve.ts';
import { compareNormal, normalPlans, ordinaryReturns, type NormalPlans } from './cashier.ts';
import { candidateFixes, everySafeguard, just } from './fixer.ts';
import { converse, Guarded, type Model } from './model.ts';
import { readPlan, TRY_PLAN } from './plans.ts';
import { auditorSystem, fixerSystem, fixTask, huntTask, PROPOSE_RULE, shopperSystem } from './prompts.ts';
import { choicesFor, type Answer } from './smallest.ts';
import { breathe, issue, Ledger, Stopped, Toolbelt, type Emit } from './tools.ts';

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
  /** Who picks where the long game looks next. Only the tests change this, to see what the network is worth. */
  guide?: 'network' | 'plain';
  /** Which baskets the proof covers. Only the tests make it smaller. */
  bound?: Bound;
  signal?: AbortSignal;
  maxRounds?: number;
  now?: () => number;
}

/** What the shopper in the long game has to spend, and how far it goes. */
export const QUICK: Bound = { items: 3, pair: 0 };
const LONG_GAME = { wallet: 50_000, steps: 8, tries: 20_000, width: 24 };

/** Turns the Shopper and the Auditor each get with the model, for every hunt. */
const HUNT_TURNS = 4;

export const NO_MODEL = 'No language model is connected. Ferret’s own trained network, plain search and the built-in fixer are running.';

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

  private readonly ledger = new Ledger();
  private readonly passes = { shopper: issue('shopper'), fixer: issue('fixer'), auditor: issue('auditor'), cashier: issue('cashier') };
  private belt(role: AgentName, store: Store, via: Via = 'search', intent = this.o.intent) {
    return new Toolbelt(this.passes[role], store, intent, this.as(role, via), this.o.signal, this.ledger);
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
  private ask: Report['choice'];
  private forTheOwner(own: Leak) {
    this.owners.push(own);
    const rule = this.o.store.rules.find((r) => r.id === own.rules[0]);
    this.ask ??= { leak: own, reason: `"${rule?.name ?? 'This rule'}" goes past your own limit with no trick involved. Change the rule or change the limit.`, options: [] };
  }
  private forOwner(guards: Guard[], base = this.current): boolean {
    const copy = { ...base, guards: [...base.guards, ...guards] };
    return compareNormal(base, copy, this.owners.map((l) => l.plan)).more > 0;
  }

  private async loop(): Promise<{ status: Report['status']; choice?: Report['choice'] }> {
    const { store, intent } = this.o;
    this.normal = normalPlans(store, intent, this.seed);
    const remembered = this.replayMemory();

    const old = new Set(remembered.map((plan) => ({ plan, f: judge(store, intent, plan) })).flatMap(({ plan, f }) => (f ? [describeLeak(store, intent, plan, f, 'memory').id] : [])));
    let open = (await this.huntAs('shopper', store, remembered, 20000, true)).map((l) => (old.has(l.id) ? { ...l, foundBy: 'memory' as const } : l));
    this.remember(open);
    this.first = open[0];
    for (const leak of open) this.as('shopper', viaOf(leak))({ type: 'leak.found', leak });
    if (open.length === 0) {
      // Found nothing is not the same as nothing there.
      open = await this.prove('shopper');
      if (open.length === 0) return { status: 'no_leak' };
      this.remember(open);
      this.first = open[0];
      for (const leak of open) this.putDown('shopper', leak);
    }

    // A rule that breaks a promise all by itself is a decision, not a loophole.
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
    const rounds = this.o.maxRounds ?? 20;
    while (this.round < rounds) {
      const own = open.find((l) => l.contradiction && !setAside.has(l.id));
      if (own) {
        // Any trick that leans on the same rule waits for the same decision.
        this.forTheOwner(own);
        for (const l of open) if (leansOn(l, own)) setAside.add(l.id);
        continue;
      }
      const leak = open.find((l) => !waiting(l));
      if (leak) {
        this.round++;
        this.as('shopper', 'system')({ type: 'agent.handoff', to: 'fixer', text: `${leak.headline}. Loses ${money(leak.amount)}.`, leak });
        const fixed = await this.repair(leak);
        if (!fixed) { giveUp(leak); continue; }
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
      break;
    }
    const left = await this.settle(rounds + 10);
    if (left) {
      await this.nearMiss(left);
      this.ask ??= this.stuckOn(left);
    }
    const choice = this.ask;
    return choice ? { status: 'needs_choice', choice } : { status: 'fixed' };
  }

  /**
   * A trick that leans on a rule the owner has to decide on, and that every other safeguard together doesn't stop.
   * If the others do stop it, it is a trick like any other and gets a rule.
   */
  private ownersOwn = (l: Leak): boolean => {
    if (l.contradiction) return true;
    if (!this.owners.some((o) => leansOn(l, o) || (l.promise === 'max_off' && l.rules.some((r) => o.rules.includes(r))))) return false;
    const { store, intent } = this.o;
    const rest = choicesFor(store, intent, [l.plan]).gentle.filter((g) => !this.forOwner([g], store));
    return judge({ ...store, guards: [...store.guards, ...rest] }, this.asked(l), l.plan) !== null;
  };

  /** What a rule against this trick has to restore. The part that waits for the owner's answer is left out. */
  private asked(l: Leak): Intent {
    const intent = terms(this.o.intent, l);
    const waits = l.promise !== 'max_off' && l.rules.some((r) => this.owners.some((o) => o.rules.includes(r)));
    return waits ? { ...intent, promises: intent.promises.filter((p) => p.type !== 'max_off') } : intent;
  }

  /** The last word on the smallest set, and which safeguards it was picked from. */
  private answer: Answer | null = null;

  /**
   * Rules written one trick at a time can be more than the store needs, or leave something open that only shows when they are put
   * together. So the Fixer starts over from the store as it came and looks for the fewest rules that stop every trick found so far.
   * The Auditor attacks the result, and whatever it finds joins the list, until it finds nothing. Returns what no set of rules could stop.
   */
  private async settle(rounds: number): Promise<Leak | null> {
    const { store, intent } = this.o;
    /** Tricks that no fair set of rules stops. The owner hears about the worst one. */
    const beyond: Leak[] = [];
    // Also tricks that only a new rule made possible: the next set has to do without that.
    const open = () => this.known.filter((l) => !beyond.includes(l) && !this.ownersOwn(l));
    for (;;) {
      const tricks = open();
      let answer = await this.fewest(tricks);
      if (!answer.guards) {
        // Leave out the tricks that can't be stopped fairly even alone, and solve the rest.
        const hopeless: Leak[] = [];
        for (const l of tricks) if (!(await this.fewest([l])).guards) hopeless.push(l);
        // Each can be stopped, but not all together: the smallest one is what the owner has to weigh.
        beyond.push(...(hopeless.length ? hopeless : tricks.slice(-1)));
        if (tricks.length === 0) break;
        continue;
      }
      const now = this.current.guards.slice(store.guards.length);
      if (!sameSet(now, answer.guards)) {
        this.round++;
        const worst = [...tricks].sort((a, b) => b.amount - a.amount)[0];
        if (!worst) this.current = store;
        else {
          this.as('shopper', 'system')({ type: 'agent.handoff', to: 'fixer', text: `${worst.headline}. Loses ${money(worst.amount)}.`, leak: worst });
          const count = answer.guards.length;
          const why = `${count === 1 ? 'This one rule stops' : `These ${count} rules together stop`} every trick found so far. ${answer.complete && answer.smaller > 1 ? `None of the ${answer.smaller.toLocaleString('en-US')} smaller sets does.` : ''}`.trim();
          const v = await this.tryFix(worst, answer.guards, why, 'search', store);
          // What gave it away is remembered, so the next answer has to stop that too.
          if (!v.passed) { if (this.round >= rounds) return worst; continue; }
          this.current = v.store;
        }
      }
      this.answer = answer;
      this.round++;
      // The proof goes first, because an order that breaks it is found for certain. Then the attack, which knows nothing of the proof.
      const broken = await this.prove('auditor');
      // A plain order past the owner's limit is theirs to settle. The rest can still be proved.
      const own = broken.find((l) => l.contradiction && !this.owners.some((o) => o.id === l.id));
      if (own) {
        this.forTheOwner(own);
        this.remember([own]);
        this.putDown('auditor', own);
        continue;
      }
      const holes = broken.filter((l) => !this.ownersOwn(l) && !this.known.some((k) => JSON.stringify(k.plan) === JSON.stringify(l.plan)));
      if (holes.length > 0) {
        this.remember(holes);
        for (const l of holes.filter((l, i) => holes.findIndex((x) => x.id === l.id) === i)) this.putDown('auditor', l);
        if (this.round >= rounds) return holes[0]!;
        continue;
      }
      const before = new Set(this.known);
      const found = [...await this.huntAs('auditor', this.current, this.known.map((l) => l.plan), 40000), ...await this.secondGuess()].filter((l) => !this.ownersOwn(l));
      this.remember(found);
      // Anything that still works counts, also what turned up during the checks a moment ago.
      const through = open().filter((l) => judge(this.current, this.asked(l), l.plan) !== null);
      if (through.length === 0) break;
      const fresh = through.filter((l) => !before.has(l));
      for (const l of fresh) this.as('auditor', viaOf(l))({ type: 'leak.found', leak: l });
      if (this.round >= rounds) return through[0]!;
    }
    return beyond.filter((l) => judge(this.current, terms(intent, l), l.plan)).sort((a, b) => b.amount - a.amount)[0] ?? null;
  }

  /** Every rule that was left out gets its say: is there a plan that it would have stopped, and that takes money? */
  private async secondGuess(): Promise<Leak[]> {
    const { store, intent } = this.o;
    const all = [...store.guards, ...everySafeguard(store, intent).filter((g) => !this.forOwner([g], store))];
    // While the owner has to settle a rule that goes past the limit, everything goes past the limit. The other promises still count.
    const promises = this.owners.length ? intent.promises.filter((p) => p.type !== 'max_off') : intent.promises;
    const { leaks, tried } = await this.belt('auditor', this.current, 'search', { ...intent, promises }).secondGuess(all, { budget: Math.round(30_000 * this.effort), seed: this.seed + this.round * 17, seeds: this.known.map((l) => l.plan) });
    this.tried += tried;
    if (tried) this.as('auditor', 'search')({ type: 'tool.called', tool: 'second_guess', text: `${leaks.length ? `${leaks.length} ${leaks.length === 1 ? 'trick gets' : 'tricks get'} through that a left-out rule would stop.` : 'None of the rules left out would have stopped more.'} ${tried.toLocaleString('en-US')} plans tried.` });
    return leaks;
  }

  private caught: Leak[] = [];
  private putDown(role: 'shopper' | 'auditor', leak: Leak) {
    this.caught.push(leak);
    this.as(role, 'proof')({ type: 'leak.found', leak });
  }

  private guarantee: { store: Store; proven: Proven } | null = null;

  /** Tries to prove the store as it stands now. When that fails, the orders that break the proof come back as tricks. */
  private async prove(role: 'shopper' | 'auditor'): Promise<Leak[]> {
    const { intent } = this.o;
    const promises = this.owners.length ? intent.promises.filter((p) => p.type !== 'max_off') : intent.promises;
    const wants = { ...intent, promises };
    const store = this.current;
    const belt = this.belt(role, store, 'proof', wants);
    // Small baskets first: they take a moment, and most holes show there.
    const whole = this.o.bound ?? boundFor(store);
    let proven = await belt.prove(whole.items < QUICK.items ? whole : { ...whole, ...QUICK });
    if (proven.holes.length === 0 && proven.bound !== whole) proven = await belt.prove(whole);
    this.guarantee = { store, proven };
    const n = proven.orders.toLocaleString('en-US');
    this.as(role, 'proof')({ type: 'tool.called', tool: 'prove', proof: { proven: proven.proven, orders: proven.orders, baskets: proven.baskets, lost: proven.holes[0]?.lost ?? 0 }, text: proven.proven ? `Proven. None of ${n} ways an order can end loses money${promises.length < intent.promises.length ? ', apart from the limit you have to settle' : ''}.` : `Not proven. ${proven.holes.length ? `One order loses ${money(proven.holes[0]!.lost)}.` : proven.missing[0]!}` });
    // A few cents an order is a leak too, because nobody has to stop at one. A reward can take several orders to reach.
    const strict = { ...wants, smallest: ROUNDING + 1 };
    return proven.holes.flatMap((h) => {
      const buys = h.plan.filter((s) => s.do === 'buy').length;
      for (let times = 1; times <= 64; times *= 2) {
        const plan = Array.from({ length: times }, (_, t) => h.plan.map((s) => (s.do === 'return' ? { ...s, order: s.order + t * buys } : s))).flat();
        const f = judge(store, strict, plan);
        if (f) return [describeLeak(store, strict, plan, f, 'proof')];
      }
      return [];
    });
  }

  private async fewest(leaks: Leak[]): Promise<Answer> {
    const { store, intent } = this.o;
    const tricks = leaks.map((l) => ({ plan: l.plan, intent: this.asked(l) }));
    const { gentle, firm } = choicesFor(store, intent, leaks.map((l) => l.plan));
    // What would settle the owner's own question stays out.
    const allowed = (gs: Guard[]) => gs.filter((g) => !this.forOwner([g], store));
    const first = allowed(gentle);
    const more = allowed(firm);
    let answer!: Answer;
    for (const choices of more.length ? [first, [...first, ...more]] : [first]) {
      answer = await this.belt('fixer', store).smallest({ store, intent, tricks, normal: this.normal.plans, choices });
      if (answer.guards) break;
    }
    return answer;
  }

  private replayMemory(): Plan[] {
    const mine = this.belt('shopper', this.o.store, 'memory').readMemory(this.o.memory ?? []);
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
      const intent = terms(this.o.intent, l);
      const f = judge(store, intent, l.plan);
      if (!f) continue;
      const now = describeLeak(store, intent, l.plan, f, l.foundBy);
      const old = all.get(now.id);
      if (shown.has(now.id)) continue;
      if (this.listed.includes(l)) shown.add(now.id);
      if (!old || perUnit(now.plan, now.amount) > perUnit(old.plan, old.amount)) all.set(now.id, now);
    }
    return [...all.values()].sort((a, b) => b.amount - a.amount);
  }

  /** Search first, then let the model look for what search missed, then search around its ideas. */
  private async huntAs(role: 'shopper' | 'auditor', store: Store, seeds: Plan[], budget: number, opening = false): Promise<Leak[]> {
    const say = this.as(role, 'search');
    say({ type: 'agent.started', text: role === 'shopper' ? 'Looking for an order that walks out with the money.' : 'Attacking the repaired store again.' });
    const belt = this.belt(role, store);
    const progress = (p: { tried: number; leaking: number; worst: number }) => say({ type: 'search.progress', ...p });
    const first = opening
      ? await belt.firstSearch({ seed: this.seed, effort: this.effort, seeds }, progress)
      : await belt.search({ budget: Math.round(budget * this.effort), seed: this.seed + this.round * 101 + 7, seeds, mutate: 0.35 }, progress);
    this.tried += first.tried;
    say({ type: 'search.progress', tried: first.tried, leaking: first.leaking, worst: first.worst });
    // A plan is filed under the promise it breaks most, which can hide a second broken promise. Look for each of those by itself.
    if (first.leaks.length) for (const p of this.o.intent.promises) {
      if (first.leaks.some((l) => l.promise === p.type)) continue;
      const alone = await this.belt(role, store, 'search', { words: '', promises: [p] })
        .search({ budget: Math.round((budget / 4 + 5000) * this.effort), seed: this.seed + this.round * 101 + 29, seeds: first.leaks.map((l) => l.plan), mutate: 0.3 });
      this.tried += alone.tried;
      // The very same order told a second way is not a second leak.
      const told = new Set(first.leaks.map((l) => JSON.stringify(l.plan)));
      first.leaks.push(...alone.leaks.filter((l) => !told.has(JSON.stringify(l.plan))));
    }
    for (const l of await this.longGame(role, store)) if (!first.leaks.some((x) => x.id === l.id)) first.leaks.push(l);
    first.leaks.sort((a, b) => b.amount - a.amount);
    if (!this.model?.usable) return first.leaks;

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

  private before: Heist | null = null;
  private afterwards: Heist | null = null;

  /** Many steps, one wallet. Finds the thefts that need several orders, and shows how bad the worst one gets. */
  private async longGame(role: 'shopper' | 'auditor', store: Store): Promise<Leak[]> {
    if (!hasLongGame(store)) return [];
    const { intent } = this.o;
    const { wallet, steps } = LONG_GAME;
    const by = this.o.guide ?? 'network';
    const seed = this.seed + this.round * 13;
    const tries = Math.round(LONG_GAME.tries * this.effort);
    const width = LONG_GAME.width;
    const { best, tried } = await this.belt(role, store).longGame({ wallet, steps, tries, width, look: by === 'plain' ? plainLook(store) : trainedLook(nose, store, intent, wallet) }, seed);
    this.tried += tried;
    const heist: Heist | null = best && { wallet, steps, tried, loss: best.loss, plan: best.plan, receipt: play(store, best.plan, true).receipt, by, seed, tries, width };
    this.as(role, by === 'network' ? 'network' : 'search')({
      type: 'tool.called', tool: 'long_game',
      text: `One shopper with ${money(wallet)} and ${steps} steps: ${best ? `takes ${money(best.loss)}` : 'takes nothing'}. ${tried.toLocaleString('en-US')} plans tried.`,
    });
    if (role === 'shopper') this.before = heist; else this.afterwards = heist;
    const f = best && judge(store, intent, best.plan);
    return f ? [describeLeak(store, intent, best.plan, f, by === 'network' ? 'network' : 'search')] : [];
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

    const same = this.belt('cashier', copy).ringUp(this.normal.plans.length, () => compareNormal(original, copy, this.normal.plans));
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
    const open = this.stillOpen([], base);
    const opened = again.leaks.find((l) => l.amount > (judge(base, intent, l.plan)?.amount ?? 0) && !open.some((k) => k.id === l.id && k.amount >= l.amount));
    const detail = opened ? `This opens a new leak: ${opened.headline}.` : `${again.tried.toLocaleString('en-US')} new attacks opened nothing new.`;
    if (opened) this.remember([opened]);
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
      if (i > 0) for (let n = 1 + (i % 3); n > 0; n--) plan = mutate(plan, copy, rnd, usesAccounts(copy, intent));
      const f = judge(copy, i === 0 ? terms(intent, leak) : intent, plan);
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

  /** No rule stops this for free, so the owner has to weigh it. Finds the fewest rules that do stop it, and has the Cashier count what they cost. */
  private async nearMiss(leak: Leak): Promise<void> {
    const { store, intent } = this.o;
    const like = [leak];
    for (let n = 0; n < 6; n++) {
      const { gentle, firm } = choicesFor(this.current, intent, like.map((l) => l.plan));
      const choices = [...gentle, ...firm].filter((g) => !this.forOwner([g], store));
      const { guards } = await this.belt('fixer', this.current).smallest({ store: this.current, intent, tricks: like.map((l) => ({ plan: l.plan, intent: this.asked(l) })), normal: [], choices });
      if (!guards?.length) return;
      this.round++;
      await this.tryFix(leak, guards, 'This stops it, but not for free. The Cashier counts who would pay for it.', 'search');
      const variation = this.fixes.at(-1)!.checks.find((c) => c.check === 'leak_gone' && !c.pass)?.leak;
      if (!variation) return;
      like.push(variation);
    }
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

  /** What each new rule is for: the worst trick that comes back without it. */
  private proof(): Report['proof'] {
    const { store, intent } = this.o;
    const guards = this.current.guards.slice(store.guards.length);
    if (!this.answer || guards.length === 0) return undefined;
    return {
      tricks: this.known.length, orders: this.normal.plans.length, choices: this.answer.choices, smaller: this.answer.smaller, complete: this.answer.complete,
      needs: guards.flatMap((g) => {
        const without = { ...this.current, guards: this.current.guards.filter((x) => x !== g) };
        const back = this.known.flatMap((l) => { const f = judge(without, this.asked(l), l.plan); return f && !judge(this.current, this.asked(l), l.plan) ? [{ l, f }] : []; }).sort((a, b) => b.f.amount - a.f.amount)[0];
        if (!back) return [];
        // The headline and the amount come from the same telling, because the trick is shortened first.
        const told = describeLeak(without, terms(intent, back.l), back.l.plan, back.f, 'search');
        return [{ rule: formatGuard(g, store), trick: told.headline, loses: told.amount }];
      }),
    };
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
      log: await this.ledger.close(),
      normal,
      ...(again ? { replay: { receipt: again.receipt, kept: again.kept, netPaid: again.net, refused: again.refused } } : {}),
      ...(guards.length ? { returns: ordinaryReturns(store, after, this.seed + 3) } : {}),
      ...(this.guarantee && !stopped && this.guarantee.store === after ? { guarantee: this.guarantee.proven } : {}),
      ...(this.caught.length && !stopped ? { caught: [...this.caught].sort((a, b) => b.amount - a.amount) } : {}),
      ...(this.before && !stopped ? { heist: { before: this.before, after: this.afterwards } } : {}),
      ...(stopped || !this.proof() ? {} : { proof: this.proof()! }),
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
const sameSet = (a: Guard[], b: Guard[]) => a.length === b.length && new Set([...a, ...b].map((g) => JSON.stringify(g))).size === a.length;
