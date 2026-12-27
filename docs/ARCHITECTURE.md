# Architecture

Ferret looks for shopping plans that break what a store owner wants, writes a rule that stops each one, and shows that ordinary customers still pay the same. This page explains who does what, what each part is allowed to touch, and what happens when something fails.

## The main decision: agents propose, the engine decides

Prices and refunds are arithmetic, and a language model that is almost right about money is wrong. So one engine (`src/core/engine.ts`) prices every basket, takes every return and tracks gift cards and points in whole cents. It has no clock and no randomness. Any plan an agent suggests is played through it, and any rule an agent writes is tested on a copy of the store.

A wrong suggestion therefore costs a little time. It cannot invent a leak, because a leak exists only if the engine can play it.

## What counts as a leak

A discount is only a leak if the owner didn't mean it. Some shops are happy to let a free gift go. The owner chooses from three promises, and can let named deals off the first one:

1. A discount must still be earned after a return.
2. Nobody leaves with more money than they came with.
3. Nobody gets more than a chosen percentage off. This is checked at the checkout, and again on what the shopper keeps after a return.

For returns, `src/core/promises.ts` judges a plan by playing it twice: once as the shopper did it, and once as if the returned items were never bought. The difference is what the store lost. The honest price is the least an honest shopper could have paid, since they may skip a code or keep their points for later. Gift cards get the same treatment, because a gift card in the basket should not change what the goods cost.

If one plain order with one rule already breaks a promise, that is the owner's own rules disagreeing. Ferret says so and lays out the options with what each would cost. It doesn't choose, and until the owner does, the Fixer may not write a rule that settles the question for them.

## The four agents

| Agent | Tools it holds | What it is told | What it hands on |
|---|---|---|---|
| Shopper | try a plan, search, read memory | The store, the promises, leaks already known | The worst leak, as a receipt |
| Fixer | read a leak, propose a rule | One leak at a time, and why its last rule was turned down | A rule in one of eight allowed forms |
| Auditor | try a plan, search, read memory | The repaired store and the promises, but not the Fixer's reasons | Pass, or a new leak |
| Cashier | ring up orders | The store before and after | How many normal orders moved, and by how much |

Tools are allow-listed for each role in `src/agents/tools.ts`. A call outside the list is refused and recorded in the log as `tool.denied`. "Install" is on nobody's list.

### How a run goes

1. **Remember.** Tricks that worked before are tried first.
2. **Hunt.** The Shopper searches and reports each different kind of leak once, in its shortest form, worst first.
3. **Fix.** The Fixer gets the worst leak and writes a rule.
4. **Check, in this order, stopping at the first failure:**
   - *The leak is gone.* The Auditor tries the same trick and a few hundred variations, against the promise that trick broke. If the same order also breaks another promise, that is a separate leak with its own turn.
   - *Normal customers pay the same.* The Cashier rings up normal orders on the store before and after.
   - *No new leak opened.* The Auditor searches the repaired copy.
5. **Repeat.** A rule that fails goes back with the reason. When no known leak is left, the Auditor makes a longer hunt of the whole repaired store. Anything it finds goes back to step 3. If no single rule or small set works, the Fixer has one last resort: it starts over with every safeguard on every rule. That set has to pass the same three checks, and it leaves out anything that would settle the owner's own question.
6. **Trim.** Later rules can make earlier ones pointless, so each new rule is taken away and the store is searched again. After the last resort this is what brings a long list back down. If nothing gets worse, the rule stays out.
7. **Ask.** The person sees the rules, the checks and the before-and-after orders, then approves or declines.

### What "normal customers" means

The Cashier builds its customers from the store's own products and rules: small baskets, baskets that only just earn a deal, and random shoppers who sometimes send something back or come again. An order counts as normal if it kept every promise before the change. A rule fails if even one of these orders would cost more or be refused.

Some plain orders were already past the owner's own limit before any trick. Those are counted and shown separately, because a rule that enforces the limit will make them cost more.

Some returns change too, and they aren't in the count of normal orders. A customer who sends back the item that earned a discount may get a smaller refund or be refused, because the store used to let them keep a discount they no longer qualified for. That follows from the first promise, so the approval screen gives the count first. In the Trailhead sample, 13.6% of simulated one-item returns get less back, typically $6.33, and 1.9% are refused (`npm run demo-numbers`).

All of these orders are simulated, and the screen says so.

## The hunt

`src/core/search.ts` works through a fixed budget of plans with a seed, so the same store gives the same answer:

1. Plans it was handed, such as remembered tricks and a model's ideas.
2. Small baskets, plus baskets that sit right on the edge of a rule, each with ways to send part of it back.
3. The most promising shoppers go on to a second and third order, spending the gift cards and points they gained.
4. Random changes to the best plans so far. The Auditor spends more of its budget here than the Shopper does.

A raw finding can be long and strange. `src/core/leak.ts` shortens it by removing one item, code or step at a time while the theft still pays, then works out which rules are to blame by switching each one off.

## The rules a Fixer may write

The Fixer can't write code. It has eight one-line forms, such as `on return, take back "Boots bring socks" if it is no longer earned`. Each one narrows the store in one specific way, and each can be read by the owner before it goes live. Text that doesn't parse is refused with a sentence saying why.

## Where the AI model fits

This connection has been tested against a stand-in, not yet a real model. All the results in this repository come from the right-hand column.

| Job | Model | Without a model |
|---|---|---|
| Read the owner's words into the three promises | Yes. It fills in the switches, which the owner can change before running | The owner sets the switches |
| Suggest shopping plans the search didn't try | Yes, through `try_plan`, reading the receipt and adapting | Search only |
| Write a rule | Yes, through `propose_rule`, with failed checks sent back to it | The built-in Fixer goes through the eight forms |
| Price an order, judge a leak, run a check | Never | Never |

The default is Gemini 3.5 Flash-Lite through Google's OpenAI-compatible address. The name, address and key are environment settings, so another service that speaks the same format can take its place (`server/model.ts`).

Search runs first and the model second, so the model spends its calls on what search missed. The Auditor's calls are held back from the Fixer, because a second look at the end is worth more than one more try at a rule. Every step in the log is labeled with who did it: search, model, memory, person or system.

## Memory

Each trick that worked is stored as a plan that can be replayed, with the rule that closed it (`src/agents/memory.ts`). The next run tries it before anything new, and one button replays all of them against the current rules. In the browser it is kept in local storage. On the command line it is a JSON file that can sit in a repository beside the store file.

## Approval

`src/agents/approve.ts` is the only way a rule gets in. The approval names a SHA-256 hash of the store's text and the new rules. If the store has changed since the test, the hashes differ, the approval is refused, and the screen asks for another run. An approved change can be undone.

**What this doesn't do yet:** know who is approving. There are no accounts or sign-in, so anyone at the screen can approve, and the agents' tool lists are checks inside the program. A shared store would need sign-in, a record of who approved what, and the install step on a server that checks both.

## When things go wrong

| Problem | What happens |
|---|---|
| No model key | The app says so and runs on plain search and the built-in Fixer |
| Model call fails or takes over 25 seconds | One retry, then the rest of the run uses plain search. The run carries on either way |
| Model keeps asking | At most 12 calls a run |
| Model sends a plan the store can't play | A plain sentence back, such as "the store does not sell...", so it can correct itself |
| Model proposes an unreadable rule | The parser's message goes back to it |
| Instructions hidden in a product name | The prompt treats the store file as data. The model holds no tool that can change the store, and the engine checks whatever it says |
| Too much traffic or a very large store | 20 runs for each visitor in 10 minutes, 100 seconds a run, 100 KB a request, and 40 products and 25 rules on the server. Each refusal is a plain sentence. The visitor count lives in one server's memory, so it slows abuse down and isn't a guarantee |
| Connection drops during a run | The screen says the run didn't finish and asks for another. Half a run is never joined to a new one |
| No fix leaves normal customers alone | Ferret says so and shows both sides of the trade. Nothing is installed |
| Person presses Stop | The run ends and the store is untouched |

## How the screen stays honest

The run is a stream of typed events (`RunEvent` in `src/core/types.ts`), and the screen is drawn from those events only. The browser and the server produce the same stream. The page shows events at a readable pace, so the animation is slower than the run, and no time on screen is presented as the run's real speed.

## A real store: Vendure

`vendure/` starts a real Vendure 3.9.0 server and reads its live promotions through the Admin API into Ferret's rule language. If a promotion can't be expressed, the import stops with an error, so nothing is guessed. The agents then hunt and write rules as usual.

Next it carries out every leak on two sets of stores, some as they came and some with the guards installed. The orders and refunds go through Vendure's own calls, and the guard runs inside the refund call before money moves. The same normal orders, and a set of odd ones, are rung up on both and compared with what Ferret's engine predicted.

The products, shoppers and card are simulated. All 4 leaks worked for real and none did once the 5 rules were installed. 200 of 200 normal orders cost the same. On 404 plans, Ferret's engine matched Vendure to the cent on 401 and within 3 cents on all of them (`vendure/result.json`).

## How it was tested

The test stores come from a seeded generator that knows nothing about how Ferret searches or fixes (`bench/stores.ts`). Seeds 1 to 60 were practice, used to find and correct mistakes. Every correction was made on those. Results come from three other sets, each used for one test, because a store that has shaped the code is no longer a fair one:

- **Seeds 1001 to 1060.** Afterward a mistake turned up on the practice stores. The owner's discount limit was checked at the checkout, but not on what a shopper keeps after a return, so sending things back was a way around it.
- **Seeds 2001 to 2060.** A review then asked how far every safeguard at once would get, with no search. It closed 40 of 44 leaky stores and Ferret closed 33. That is why the Fixer now has a last resort.
- **Seeds 3001 to 3060.** Run once on the corrected code. The README quotes this one.

"Really leaks" means that anyone found a losing order: Ferret, the random shoppers, or a separate look at about 250,000 plans for each store. The checklist's fixes are the usual advice written down as rules: recheck deals on return, keep discounts off gift cards, and stop deals combining when they add up past the limit. Results and misses from both tests are in [NUMBERS.md](NUMBERS.md).

## Growing it

- The agents take a store and produce events, and they don't know about the page. The browser app, the server, the command line and the Vendure run all use the same code.
- The systematic part of the search works on up to eight products that stand for the whole shelf: the ones the rules mention, then the cheapest and dearest of each category. With Trailhead's rules, a whole run took a few seconds, whether the store had 5 products or 10,000 (`npm run bench:catalog`, no model). A leak that needs one particular product no rule mentions can be missed this way.
- A new platform needs two pieces: a reader that turns its promotions into the rule language, and a place to install a guard. Vendure is the worked example.
