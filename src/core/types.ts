/** Every shape that crosses a boundary: engine, agents, server and screens. Money is always whole cents. */

export type Cents = number;

// ---------------------------------------------------------------- store

export interface Product {
  id: string;
  name: string;
  price: Cents;
  category: string;
  /** A gift card is worth its own price as store money. */
  giftCard?: boolean;
}

/** Which items a rule looks at. */
export type Selector =
  | { type: 'any' }
  | { type: 'product'; id: string }
  | { type: 'category'; id: string };

export type Condition =
  | { type: 'buy'; item: Selector; qty: number }
  | { type: 'spend'; min: Cents; on: Selector };

export type Effect =
  | { type: 'percent'; off: number; on: Selector }
  | { type: 'amount'; off: Cents }
  | { type: 'free'; item: Selector; qty: number }
  | { type: 'free_shipping' };

export interface Rule {
  id: string;
  name: string;
  /** Set when the shopper has to type a code. */
  code?: string;
  when: Condition[];
  then: Effect;
  oncePerShopper?: boolean;
  /** A free item is given once, however many times the order earns it. */
  oncePerOrder?: boolean;
}

export interface PointsPolicy {
  /** Points earned for each dollar paid for goods. */
  perDollar: number;
  /** What one point is worth when spent. */
  centsPerPoint: number;
  /** Are points taken back when the goods come back? */
  takenBackOnReturn: boolean;
}

/** Money back for spending over time: every so many dollars, a gift card. */
export interface Reward {
  name: string;
  every: Cents;
  card: Cents;
  takenBackOnReturn: boolean;
}

/** A gift card for whoever invited a new shopper, once that shopper's first order is big enough. */
export interface Referral {
  min: Cents;
  card: Cents;
  takenBackOnReturn: boolean;
}

/** The new rules a Fixer may write. Each one narrows the store in one specific way. */
export type Guard =
  | { type: 'recheck'; rule: string }
  | { type: 'refund_must_cover'; rule: string }
  | { type: 'skip_gift_cards'; rule: string }
  | { type: 'no_combine'; rules: [string, string] }
  | { type: 'cap'; percent: number }
  | { type: 'gift_cards_final' }
  | { type: 'gift_cards_no_points' }
  | { type: 'points_settle' }
  /** Gift cards are paid for with money, not with points or other gift cards. */
  | { type: 'cards_cost_money' }
  /** Gift cards given as thanks are taken back when the spending behind them goes back, out of the refund if they are spent. */
  | { type: 'thanks_settle' }
  /** Gift cards given as thanks can't be spent until nothing can be sent back anymore. */
  | { type: 'thanks_wait' }
  | { type: 'gift_cards_no_thanks' }
  /** Accounts that pay with the same card count as one shopper. */
  | { type: 'one_card_one_shopper' };

export interface Store {
  id: string;
  name: string;
  products: Product[];
  rules: Rule[];
  shipping: Cents;
  points?: PointsPolicy;
  reward?: Reward;
  referral?: Referral;
  guards: Guard[];
}

// ---------------------------------------------------------------- what the owner wants

export type Promise_ =
  /** A discount must still be earned after a return. `except` lists rules the owner is happy to let go. */
  | { type: 'earned_after_return'; except: string[] }
  /** Nobody leaves with more money than they came with. */
  | { type: 'no_free_money' }
  /** Nobody gets more than this much off what they keep. */
  | { type: 'max_off'; percent: number }
  /** One person can't collect a second welcome by opening a second account. */
  | { type: 'one_each' };

export interface Intent {
  /** The owner's own words, kept exactly as typed. */
  words: string;
  promises: Promise_[];
  /** The least worth calling a leak. A dollar, unless a proof turned up something smaller. */
  smallest?: Cents;
}

// ---------------------------------------------------------------- what a shopper does

export type Basket = Record<string, number>;

export type Step =
  | {
      do: 'buy'; items: Basket; codes: string[]; usePoints: boolean; useGiftCard: boolean;
      /** Which account is used. Left out: the shopper's first one. */
      as?: number;
      /** The account that invited this one. Only counts on a new account's first order. */
      invitedBy?: number;
      /** A different person with a card of their own. Only the simulated normal customers use this. */
      friend?: boolean;
    }
  /** `order` counts the buys in this plan from 0. */
  | { do: 'return'; order: number; items: Basket };

export type Plan = Step[];

/** One line of the story a leak tells, ready to show. */
export interface ReceiptLine {
  step: number;
  text: string;
  /** Money leaving (+) or entering (-) the shopper's pocket. */
  cash: Cents;
  /** Everything paid so far, after refunds. */
  cashTotal: Cents;
  discounts: { rule: string; name: string; amount: Cents }[];
  giftCardBalance: Cents;
  points: number;
}

export interface Leak {
  id: string;
  promise: Promise_['type'];
  /** What the store loses each time. */
  amount: Cents;
  plan: Plan;
  receipt: ReceiptLine[];
  kept: Basket;
  /** Cash paid, minus gift card money and points still held. Negative: the shopper made money. */
  netPaid: Cents;
  /** What the promise says it should have cost. */
  shouldPay: Cents;
  rules: string[];
  /** One plain sentence. */
  headline: string;
  foundBy: 'search' | 'network' | 'model' | 'memory' | 'proof';
  /** True when one honest order with one rule already breaks the promise: the owner's rules disagree with each other. */
  contradiction: boolean;
  /** Set when one order takes less than a dollar, so it only pays when it is done over and over. */
  smallest?: Cents;
}

// ---------------------------------------------------------------- agents

export type AgentName = 'shopper' | 'fixer' | 'auditor' | 'cashier';
export type Actor = AgentName | 'person' | 'system';
/** Who or what did it. `network` is Ferret's own trained network, `model` is a language model. */
export type Via = 'search' | 'network' | 'model' | 'memory' | 'proof' | 'person' | 'system';

export type CheckName = 'leak_gone' | 'no_new_leak' | 'normal_same';

export interface NormalOrder {
  id: string;
  text: string;
  before: Cents;
  after: Cents;
}

export interface NormalCounts {
  /** Normal orders rung up, and how many cost the same, more or less with the change. */
  orders: number;
  same: number;
  more: number;
  less: number;
  /** Plain orders, no trick involved, that were already past the owner's limit and now cost more. Not part of `orders`. */
  overLimit: number;
}

/** Ordinary shoppers who send one item back, before and after the change. */
export interface Returns {
  tried: number;
  same: number;
  /** Get a smaller refund, because a deal they no longer earn is taken back. */
  less: number;
  refused: number;
  /** The middle amount among those who get less. */
  typicalLess: Cents;
}

/** Something the owner can press. `guards` comes with its own hash and goes through the same approval. */
export type Pick_ =
  | { kind: 'limit'; percent: number }
  | { kind: 'guards'; guards: Guard[]; text: string[]; hash: string }
  | { kind: 'leave' };

export interface CheckResult {
  check: CheckName;
  pass: boolean;
  /** Plain sentence with the count in it. */
  detail: string;
  tried: number;
  /** For normal_same: the full counts. `changed` and `sample` only list some of them. */
  counts?: NormalCounts;
  /** For normal_same: orders whose price moved. At most 5 are listed. */
  changed?: NormalOrder[];
  /** For normal_same: up to 60 orders with real prices, changed ones first. */
  sample?: NormalOrder[];
  /** For no_new_leak: what the Auditor found. */
  leak?: Leak;
}

export interface Fix {
  id: string;
  round: number;
  guards: Guard[];
  /** One line per guard, in the rule language. */
  text: string[];
  why: string;
  via: 'search' | 'model';
  forLeak: string;
  status: 'proposed' | 'rejected' | 'passed';
  checks: CheckResult[];
}

/** The long game: the most one shopper with a limited wallet took in a few steps. */
export interface Heist {
  wallet: Cents;
  steps: number;
  tried: number;
  loss: Cents;
  plan: Plan;
  receipt: ReceiptLine[];
  /** Who chose where to look: Ferret's trained network, or the plain rule of thumb. */
  by: 'network' | 'plain';
  /** With these the same search can be played again, step for step. */
  seed: number;
  tries: number;
  width: number;
}

/** One request by an agent for a tool. Each line carries the hash of the line before it. */
export interface LogLine {
  n: number;
  agent: AgentName;
  tool: string;
  target: string;
  allowed: boolean;
  prev: string;
  hash: string;
}

/** Why the change is as small as it is. */
export interface Proof {
  /** Tricks and normal orders replayed against every set. */
  tricks: number;
  orders: number;
  /** Safeguards there were to choose from. */
  choices: number;
  /** Sets with fewer rules. None of them works. */
  smaller: number;
  /** False when there were too many sets to go through them all. */
  complete: boolean;
  /** For each new rule, the worst trick that comes back without it. */
  needs: { rule: string; trick: string; loses: Cents }[];
}

/**
 * Which baskets a proof covers: every one of up to `items` things, and any amount of any two products, up to `pair` cents of each.
 * In a store with too many products for that, only baskets made of the products in `among`.
 */
export interface Bound { items: number; pair: Cents; among?: string[] }
/** One order that loses money, and what for: a return, free money, a gift card in the basket, or the owner's limit. */
export interface Hole { kind: 'return' | 'free' | 'cards' | 'limit'; plan: Plan; lost: Cents }
export interface Proven {
  /** No plan made of these baskets takes anything, however many orders and accounts it has, apart from rounding. */
  proven: boolean;
  /** Ways orders can still touch each other. */
  missing: string[];
  holes: Hole[];
  bound: Bound;
  baskets: number;
  /** Every order and everything that can be left of it after returns. */
  orders: number;
  /** The most cents that rounding gives away on one order. */
  rounding: Cents;
  /** One number made from every price and every refund, so another program can tell whether it got them all the same. */
  digest: number;
  /** The promises it is about. The owner's limit is left out while they still have to settle a rule that goes past it. */
  promises: Promise_['type'][];
}

export interface Report {
  status: 'no_leak' | 'fixed' | 'needs_choice' | 'stopped';
  storeBefore: Store;
  /** The repaired store. Nothing uses it until a person approves. */
  storeAfter: Store;
  intent: Intent;
  leaks: Leak[];
  fixes: Fix[];
  /** Guards waiting for a person, with the hash an approval must name. */
  patch: { guards: Guard[]; text: string[]; hash: string } | null;
  worstBefore: Cents;
  worstAfter: Cents;
  plansTried: number;
  normal: NormalCounts & { changed: NormalOrder[]; sample: NormalOrder[] };
  /** Set with a patch: what it does to ordinary returns. */
  returns?: Returns;
  /** The worst leak's same plan, run in storeAfter. `refused` is the store's reason if it said no. */
  replay?: { receipt: ReceiptLine[]; kept: Basket; netPaid: Cents; refused: string | null };
  /** The worst the long game took before and after. Set when a store has points, rewards, invitations or gift cards. */
  heist?: { before: Heist; after: Heist | null };
  /** Set with a patch. */
  proof?: Proof;
  /** Whether the store as it now stands was proved safe, and for which baskets. Left out when a run was stopped. */
  guarantee?: Proven;
  /** Orders that broke a proof on the way and that no attack had found, worst first. Each one led to the rules that stop it. */
  caught?: Leak[];
  /** What every agent asked to do, in order. */
  log: LogLine[];
  /** Set with needs_choice: what the owner has to decide. */
  choice?: { leak: Leak; reason: string; options: { text: string; effect: string; pick?: Pick_ }[]; bestFix?: Fix };
  model: { used: boolean; name: string | null; calls: number; note: string };
  ms: number;
}

// ---------------------------------------------------------------- the event stream

export interface EventBase {
  seq: number;
  /** Milliseconds since the run began. */
  t: number;
  agent: Actor;
  via: Via;
  round: number;
}

export type EventBody =
  | { type: 'run.started'; storeName: string; model: string | null; note: string }
  | { type: 'agent.started'; text: string }
  | { type: 'agent.handoff'; to: Actor; text: string; leak: Leak }
  | { type: 'search.progress'; tried: number; leaking: number; worst: Cents }
  | { type: 'leak.found'; leak: Leak }
  | { type: 'fix.proposed'; fix: Fix }
  | { type: 'check.result'; fixId: string; result: CheckResult }
  | { type: 'fix.rejected'; fixId: string; reason: string }
  | { type: 'fix.passed'; fixId: string; /** The most a shopper can still take, over every known leak. */ worstLeft: Cents }
  | { type: 'memory.replayed'; total: number; stillWork: number }
  | { type: 'tool.called'; tool: string; text: string; /** With tool 'prove': what came of it. `lost` is the most one order still loses. */ proof?: { proven: boolean; orders: number; baskets: number; lost: Cents } }
  | { type: 'tool.denied'; tool: string; text: string }
  | { type: 'model.problem'; text: string }
  | { type: 'run.finished'; report: Report };

export type RunEvent = EventBase & EventBody;

// ---------------------------------------------------------------- memory

export interface MemoryEntry {
  id: string;
  storeId: string;
  plan: Plan;
  promise: Promise_['type'];
  amount: Cents;
  headline: string;
  firstSeen: string;
  closedBy: string[] | null;
}
