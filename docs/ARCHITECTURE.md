# Architecture

Ferret looks for shopping plans that break what a store owner wants, writes the rules that stop them, and shows that ordinary customers still pay the same. Then it proves the fix, up to a stated order size. This page explains who does what, what each part is allowed to touch, and what happens when something fails.

## The main decision: agents propose, the engine decides

Prices and refunds are arithmetic, and a language model that is almost right about money is wrong. So one engine (`src/core/engine.ts`) prices every basket, takes every return and tracks gift cards and points in whole cents. It has no clock and no randomness. Any plan an agent suggests is played through it, and any rule an agent writes is tested on a copy of the store.

The same holds for Ferret's own neural network and for a language model, if one is connected. Either can waste some time with a bad suggestion. Neither can invent a leak, because a leak exists only if the engine can play it.

## What counts as a leak

A discount is only a leak if the owner didn't mean it. Some shops are happy to let a free gift go. The owner chooses from four promises, and can let named deals off the first one:

1. A discount must still be earned after a return.
2. Nobody leaves with more money than they came with.
3. Nobody gets more than a chosen percentage off. This is checked at the checkout, and again on what the shopper keeps after a return.
4. One person gets each welcome offer once, however many accounts they open.

For returns, `src/core/promises.ts` judges a plan by playing it twice: once as the shopper did it, and once as if the returned items were never bought. The difference is what the store lost. The honest price is the least an honest shopper could have paid, since they may skip a code or keep their points for later. Gift cards get the same treatment, because a gift card in the basket should not change what the goods cost. For the fourth promise, shopping spread over several accounts is compared with the same shopping done from one.

If one plain order with one rule already breaks a promise, that is the owner's own rules disagreeing. Ferret says so and lays out the options with what each would cost. It doesn't choose, and until the owner does, the Fixer may not write a rule that settles the question for them.

## The four agents

| Agent | Tools it holds | What it is told | What it hands on |
|---|---|---|---|
| Shopper | read memory, search, long game, try a plan, prove | The store, the promises, tricks already known | Each kind of leak, worst first, as a receipt |
| Fixer | propose a rule, find the smallest set | The leak, and why its last rule was turned down | Rules in 13 allowed forms |
| Auditor | search, long game, second guess, try a plan, prove | The repaired store and the promises, but not the Fixer's reasons | Pass, or a new leak |
| Cashier | ring up orders | The store before and after | How many normal orders moved, and by how much |

"Install" is on nobody's list.

An agent reaches the store only through a toolbelt (`src/agents/tools.ts`), and a toolbelt opens only with a pass. One function, `issue`, makes passes. A pass names one agent and its tools, and it can't be changed or copied into a wider one. A request outside the pass is refused. Every request, allowed or not, goes into a tool log in which each line carries the hash of the line before, so a changed line shows up.

These are checks inside one program. They stop an agent, or a language model speaking as one, from going outside its job. They aren't a wall against someone who can edit the code, and the tool log isn't signed.

### How a run goes

1. **Remember.** Tricks that worked before are tried first.
2. **Hunt.** The Shopper searches and reports each different kind of leak once, in its shortest form. If anything carries over from one order to the next, such as points or gift cards, it also plays the long game described below.
3. **Fix.** The Fixer takes the worst leak and writes a rule.
4. **Check, in this order, stopping at the first failure:**
   - *The leak is gone.* The Auditor tries the same trick and a few hundred variations, against the promise that trick broke.
   - *Normal customers pay the same.* The Cashier rings up normal orders on the store before and after.
   - *No new leak opened.* The Auditor searches the repaired copy.
5. **Repeat** until no known trick works. A rule that fails goes back with the reason.
6. **Start over with the fewest rules.** Rules written one trick at a time can be more than the store needs. So the Fixer goes back to the store as it came and looks for the smallest set that stops every trick found so far. That set has to pass the same three checks.
7. **Prove.** The prover works through every order up to a size, and every way each one can come back. If an order still loses money, that exact order joins the list of tricks and step 6 runs again.
8. **Attack again.** The Auditor makes a longer hunt of the repaired store, knowing nothing of the proof, plays the long game there, and then second-guesses the rules that were left out. Whatever it finds also goes back to step 6. The loop ends when the proof holds and the attack comes back empty.
9. **Ask.** The person sees the rules, the checks, the proof and the before-and-after orders, then signs an approval or declines. If no fair set of rules stops a trick, Ferret says so and lays out the choice.

If the Shopper finds nothing in the first place, the prover runs on the store as it came. An order it finds starts a repair like any other trick.

### The proof

An attack that finds nothing shows only that nobody found anything. `src/core/prove.ts` answers a harder question: can anyone take money from this store at all?

**What it claims.** In Ferret's model of the store, no number of orders can break the promises the owner picked, as long as every basket has at most 4 items, or holds any two products in any amount up to $500 of each. Every report names the size and the promises, because the claim covers nothing else.

**Why single orders are enough.** One order doesn't stand for many by itself. A welcome code can be used again from a second account, and points can be spent before the order that earned them goes back. In a store like that, each order looks fine and two of them lose money. So the prover first checks conditions on the whole store: accounts that pay with the same card count as one shopper where that matters, and spent points and reward cards come out of a refund. With those in place, whatever a shopper carries from one order to the next is worth its face value and no more. Then the orders add up. If no single order loses money, no number of them does. If a condition is missing, the answer is "not proven" and the missing condition is named, however good the single orders look.

**What it goes through.** For each basket and each set of codes, it looks at everything that can be left after returns. Two returns are enough to reach every possible ending, so the list has an end. For Trailhead's repaired store that is 822,558 endings of 2,647 baskets.

**What happens when it fails.** The prover hands back the order that loses money, and the Fixer gets it like any other trick. Moss Gate Garden, one of the samples, was built to show this. Ferret's attack finds nothing left to steal after three rules. The first proof fails: 10 clay pots and 66 seed packets, with one pot sent back, cost $29.70 less than an honest shopper would pay. The Fixer adds two rules, and the next proof covers 7,290,130 endings. Seeds are so cheap there that this store gets a limit of $400 of each product instead of $500.

**Checking it without trusting Ferret.** The proof can be downloaded, and `node check/run.js proof.json` checks it. `check/check.js` is one file of plain JavaScript that uses nothing from the app. It has its own till, its own refund desk and its own list of baskets. It goes through every order again and compares its counts, and a fingerprint of every price and refund, with the file. The same check runs in the page.

**The exact scope of the claim.**

- **Size.** Baskets up to the size in the report. The Auditor's attack has no such limit and runs after every proof. In one practice store with a safeguard taken out on purpose, the proof passed and that attack found a theft with 12 items, just past the size.
- **Long catalogs.** When there are too many products even for baskets of three, the proof is about 12 or so of them: every product that a deal names, then the cheapest and dearest of each kind. The report says so.
- **Rounding.** An order may lose up to 2 cents to it. When the most found isn't zero, the app reports that amount instead of saying no money can be taken.
- **The rules, not the world.** The claim is about what the store's rules allow. Stolen cards, fake returns and two real people working together are outside it.
- **The argument itself.** The second program has its own code and follows the same reasoning, so an error in the reasoning would pass both. One did during development: both called a store safe where $11.43 could still be taken, because a code that took nothing off an order was still counted when goods came back. A plan written by hand to attack a proven store exposed it. The refund rule is corrected, the store is a permanent test, and random strings of orders are now played against proven stores too.

A few rare kinds of store are always reported as "not proven", with the reason.

[PROOF.md](PROOF.md) has the argument step by step.

### Why these rules and not fewer

`src/agents/smallest.ts` looks for the smallest set of safeguards that stops every known trick and costs no normal customer more:

1. It switches every safeguard on, then takes them off one at a time. If a known trick comes back, that safeguard can't be replaced by the others, so it has to be in the answer.
2. To those it adds one more rule, then two, and so on, until a set works.

So the answer comes with a reason why nothing smaller would do, and the screen shows it: how many smaller sets there are, and for each rule, the trick that comes back without it. In the Trailhead sample there are seven safeguards to pick from and four in the answer. None of the 64 smaller sets works.

The reasoning has limits. Step 1 rules out sets without trying each one, which assumes that switching on one more safeguard never brings a trick back. A test checks one store by going through every set. "Smallest" also means smallest against the tricks Ferret knows, the 13 forms it can write, and simulated customers. This is a separate question from the proof above: one says the rules are enough, the other says fewer wouldn't be. The Fixer first picks from safeguards that leave every sale alone, and only if those aren't enough does it consider ones that can change a sale, such as stopping two deals from combining. If 60,000 sets go by without an answer, it starts from the full set and takes rules away one at a time for as long as the rest still work. That result works too, but it may not be the smallest, and the report says so.

### The second guess

A small set has a weakness: a rule may be left out only because nobody found the trick it would have stopped. So the Auditor plays up to 25,000 plans twice, once in the repaired store and once with every safeguard switched on. Wherever the two answers differ, it looks closer and tries variations. If money gets out, that trick joins the list and the smallest set is worked out again.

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

### The long game

A theft can be spread over several orders and accounts, with each order looking ordinary. Points, gift cards, spending rewards and invitation rewards all let a shopper carry something from one order into the next. `src/core/heist.ts` looks for the most that one shopper with $500 can take in eight steps.

Trying every eight-step plan is out of reach, so it grows plans one step at a time, keeps the 24 most promising, and stops at 20,000 plans. The hard part is choosing which to keep. The plan that is ahead now isn't always the one that ends up taking the most, and some thefts take nothing for several steps before they pay. That choice is the job of Ferret's own neural network.

### Ferret's network

The network (`src/core/nose.ts`) looks at a half-finished plan and estimates how much could still be taken from there. It sees each order, each deal and each account as a list of numbers, plus 28 numbers for the store as a whole. It has 50,209 weights and runs in the browser.

It was trained from scratch for this project, in three rounds. In each round it played the long game on made-up stores, wrote down the most that was ever taken from every plan it followed, and learned from that. No outside data or model was used, and the training stores share no seeds with the test stores or samples. The scripts and steps are in `train/`.

It only decides where to look next. On 60 new stores, with 20,000 tries each, following the network reached 92.0% of the best theft known. Three other ways to choose were given the same search and the same tries (`DEEP=1 npm run bench:heist -- 5001 5060`):

| Which plans to follow | Share of the best known theft | Took the most, or tied |
|---|---|---|
| At random | 57.2% | 11 of 60 |
| Money already taken, plus cards and points in hand | 59.3% | 26 of 60 |
| The same, looking one return ahead | 80.2% | 27 of 60 |
| The network | 92.0% | 44 of 60 |

Looking one return ahead still beat the network in 12 stores, and the network beat it in 31.

### Making a finding readable

A raw finding can be long and strange. `src/core/leak.ts` shortens it by removing one item, code or step at a time while the theft still pays, then works out which rules are to blame by switching each one off.

## The rules a Fixer may write

The Fixer can't write code. It has 13 one-line forms, such as `on return, take back "Boots bring socks" if it is no longer earned` or `accounts that pay with the same card count as one shopper`. Each one narrows the store in one specific way, and the owner can read it before it goes live. Text that doesn't parse is refused with a sentence saying why.

## Where AI fits

Two kinds of model have a job here, and neither one decides anything about money.

**Ferret's own network** guides the long game in every run on a store where something carries over between orders. It needs no key and no server.

**A language model** reads. A real store's rules are often a page of prose, with deals that ended, numbers that were replaced and jokes in between. The model turns that page into Ferret's rule lines, and it turns the owner's wishes into promises. The default is Gemini 3.5 Flash-Lite.

| Job | Ferret's network | Language model, if connected | Without a language model |
|---|---|---|---|
| Choose which half-finished plans to follow | Yes | No | No change |
| Turn a written policy into rule lines | No | Yes, held to the text by code | The owner enters the rules |
| Read the owner's words into promises | No | Yes. It fills in the switches, which the owner can change before running | The owner sets the switches |
| Suggest shopping plans the search didn't try | No | Yes, through `try_plan`, reading the receipt and adapting | Search only |
| Write a rule | No | If calls are left after the Shopper's, through `propose_rule`, with failed checks sent back to it. At the default 6 calls a run there usually aren't | The built-in Fixer goes through the 13 forms |
| Price an order, judge a leak, run a check, prove a store | Never | Never | No change. The engine and the prover do it |

### Reading a written policy

`src/agents/policy.ts` doesn't trust what the model says it read. The model fills in typed fields and quotes the words each rule came from, and code writes the rule line from those fields. Then code checks three things: the quoted words are in the policy, every number and code in the rule is in those words, and the engine can play the rule. A rule that fails goes back to the model with the reason, up to twice. One that still fails is shown to the owner and not used. Sentences that don't fit the rule language are listed too, so the owner can see what was left out.

These checks stop invented numbers. They don't stop every misreading, so a person still has to read each rule beside its quote.

### What it was worth when measured

Twenty made-up policies with 68 facts were written before the reader and kept aside for one test (`npm run bench:policy`, December 27, 2026, Pacific time):

| | Facts right | Wrong or made up | Policies with nothing wrong |
|---|---|---|---|
| Text patterns, no AI | 36 of 68 | 17 | 4 of 20 |
| The model's first answer | 59 of 68 | 2 | 12 of 20 |
| The model, held to the text by code | 65 of 68 | 2 | 17 of 20 |

On 20 new sentences saying what an owner wants, it read all 20 correctly. For finding tricks and writing rules it added almost nothing. Twelve practice stores were all fixed with or without it, with 36 rules in total both times, and it found one trick that nothing else had. At the default 6 calls a run it wrote none of those rules, because the Shopper used the calls first. The same author wrote the policies, the stores and the methods, and a model can answer a little differently each time.

The other results in this repository were made without a language model. The name, address and key are environment settings, so another service that speaks the same format can take its place (`server/model.ts`).

Search runs first and the language model second, so the model spends its calls on what search missed. The Auditor's calls are held back from the Fixer, because a second look at the end is worth more than one more try at a rule. Every step in the log is labeled with who did it: search, network, model, memory, person or system.

## Memory

Each trick that worked is stored as a plan that can be replayed, with the rule that closed it (`src/agents/memory.ts`). The next run tries it before anything new, and one button replays all of them against the current rules. In the browser it is kept in local storage. On the command line it is a JSON file that can sit in a repository beside the store file.

## Approval

A rule gets in only through `install` in `src/agents/approvals.ts`, and only with a person's signed yes.

The browser makes a signing key the first time it's needed (ECDSA, P-256) and won't give out the private half, not even to the page. The person types a name and signs. The signature covers the name, the time, the rules, and SHA-256 hashes of the exact store and the exact change. If the signature doesn't check out, or the store has changed since the test, nothing is installed and the screen asks for another run. Agents have no key. An approved change can be undone, and that is signed too.

Each decision carries the hash of the one before. The record can be downloaded, and `npm run ferret -- record <file>` checks every line. It catches a line that was edited, reordered or taken out of the middle.

**What a signature doesn't show:** who really typed the name, since there are no accounts or sign-in. The check also can't tell if the newest lines were cut off, or if someone replaced the whole record with one signed by another key. A shared store would need sign-in, a server that keeps the record, and the install step on that server.

## When things go wrong

| Problem | What happens |
|---|---|
| No language model key | The app says so and runs on search, Ferret's own network and the built-in Fixer |
| Language model call fails | One retry, then the rest of the run goes on without it |
| The model's free allowance runs out | The server leaves the model alone for a minute, and the page runs Ferret in the visitor's own browser without it |
| Language model keeps asking | Each run has a fixed number of calls, set in `.env.example` |
| Language model is slow | A run waits at most 12 seconds in all for its answers. Then the page says so, and Ferret's own search and Fixer carry on |
| Model sends a plan the store can't play | A plain sentence back, such as "the store does not sell...", so it can correct itself |
| Model misreads a policy | Code refuses a rule whose quote or numbers aren't in the text. The owner sees every rule beside its quote before using it |
| Model proposes an unreadable rule | The parser's message goes back to it |
| Instructions hidden in a product name | The prompt treats the store file as data. The model holds no tool that can change the store, and the engine checks whatever it says |
| Too much traffic or a very large store | 20 runs for each visitor in 10 minutes, with a daily total of 40 runs, 40 policies and 10 owner requests with the language model, 100 seconds a run, 100 KB a request, and 40 products and 25 rules on the server. Each refusal is a plain sentence. Past the daily limit, the page runs Ferret in the visitor's own browser without the language model. The counts live in one server's memory, so they slow abuse down and aren't a guarantee |
| Connection drops during a run | The screen says the run didn't finish and asks for another. Half a run is never joined to a new one |
| The store can't be proven | The report says "not proven" and names the condition or the order that stands in the way |
| No fix leaves normal customers alone | Ferret says so and shows both sides of the trade. Nothing is installed |
| Too many sets of rules to go through | Ferret stops at 60,000, takes rules away from the full set one at a time instead, and marks the answer as not proven smallest |
| Person presses Stop | The run ends and the store is untouched |

## How the screen stays honest

The run is a stream of typed events (`RunEvent` in `src/core/types.ts`), and the screen is drawn from those events only. The browser and the server produce the same stream. The page shows events at a readable pace, so the animation is slower than the run, and no time on screen is presented as the run's real speed.

The two large pictures are drawn from real data as well:

- **The room** (`src/screens/hall/scene.ts`). Each strip of paper is one order from the Shopper's first hunt, and its red end is the money the store lost. Each new rule is a yellow tape across the room. A background worker repeats that hunt with the same seed and rings up every order again each time a rule goes up or comes down (`src/wall/`).
- **The proof** (`src/screens/hall/relief.ts`). Each sheet is a pair of products, each square is one basket, and a red stack is a basket that can take money in one order. The rules press the stacks flat.

Both use three.js and load after the words. On a device with no graphics card, or one that falls behind, the page switches to a flat drawing of the same data. With reduced motion switched on, each movement goes straight to its end.

## A real store: Vendure

`vendure/` starts a real Vendure 3.9.0 server with twelve products and five promotions, and reads those promotions through the Admin API into Ferret's rule language. If a promotion can't be expressed, the import stops with an error, so nothing is guessed. The agents then hunt and write rules as usual, with all four promises on.

Next it carries out every leak on two sets of stores, some as they came and some with the rules installed. The orders and refunds go through Vendure's own calls. Return rules run inside the refund call, before money moves. The owner's limit is installed as a promotion that always runs last, and the same-card rule declines a payment when that card already used the code from another account.

The same normal orders, and a set of odd ones, are rung up on both and compared with what Ferret's engine predicted. The products, shoppers and card are simulated. The latest result is in `vendure/result.json`:

- All 18 leaks worked on the store as it came, and none worked with the 9 approved rules installed.
- 200 of 200 normal orders cost the same, to the cent.
- The repaired store is proven for 6,643,025 endings of 12,752 baskets.
- On 418 plans, Ferret's engine matched Vendure to the cent on 395, and within 3 cents on all of them.

## How it was tested

**The prover** is tested against the engine. On small stores, a test plays every order and every string of returns in the real engine, with random safeguards on, and compares the worst loss of each kind with what the prover says. Another plays more than 10,000 random strings of orders, by two accounts, in 60 small stores that the prover calls safe, and none may lose more than rounding. Every order it calls a loss is played and judged by the same code the Shopper uses. The Auditor's attack after each proof is one more check.

**The whole run** is tested on made-up stores.

The test stores come from two seeded generators that know nothing about how Ferret searches or fixes: `bench/stores.ts` for everyday stores, and `bench/deep.ts` for stores whose deals already have the usual safeguards, where most of what is left to steal takes several orders. A small range of seeds was for practice, used to find and correct mistakes. Results come from other seeds, because a store that has shaped the code is no longer a fair one.

New stores were needed each time something changed:

- **Seeds 1001 to 1060.** Afterward a mistake turned up on the practice stores. The owner's discount limit was checked at the checkout, but not on what a shopper keeps after a return, so sending things back was a way around it.
- **Seeds 2001 to 2060.** A review then asked how far every safeguard at once would get, with no search. It closed 40 of 44 leaky stores and Ferret closed 33.
- **Seeds 3001 to 3060.** With a last resort added, Ferret closed 41 of 47, and every safeguard at once closed 46. After that, the smallest set and the second guess replaced the last resort.
- **The current version** was frozen before its tests, and each ran once on stores none of the others used. After them, only the wording of one rule changed.

| Test of the current version | Closed by Ferret | Closed by every safeguard at once |
|---|---|---|
| 60 stores with a long theft, seeds 4101 to 4160 | 60 of 60, all proven, 137 rules | 60 of 60, 539 rules |
| 60 ordinary stores, seeds 4001 to 4060 | 35 of 38, with 2 left to the owner | 38 of 38 |
| 24 stores by an AI helper that had not seen the code | 16 of 18, with 2 left to the owner | 18 of 18 |

On the 36 ordinary stores Ferret called fixed, it used 168 rules and every safeguard at once used 318. One of the 36 still loses $25.40 in a basket larger than its proof covers. The proof caught a trick that the attack had missed in 6 of the 60 ordinary stores and 6 of the 60 with a long theft.

The helper's test had five goals, written down before the stores were. Four were met. The fifth asked for a theft at least as large as the helper's in 9 of 10 stores, and Ferret managed 12 of 18. Its rules still stopped the helper's thefts in all 16 stores it fixed.

"Really leaks" means that anyone found a losing order: Ferret, the random shoppers, or a separate, longer look at each store. All results and misses are in [NUMBERS.md](NUMBERS.md).

## Growing it

- The agents take a store and produce events, and they don't know about the page. The browser app, the server, the command line and the Vendure run all use the same code.
- The systematic part of the search works on up to eight products that stand for the whole shelf: the ones the rules mention, then the cheapest and dearest of each category. With Trailhead's rules, a whole run took 4 to 7 seconds, whether the store had 5 products or 10,000 (`npm run bench:catalog`). The random part draws from the whole catalog. The proof on a long catalog covers only about 12 products, so a leak that needs one particular product no rule mentions can still be missed.
- A new platform needs two pieces: a reader that turns its promotions into the rule language, and a place to install a guard. Vendure is the worked example.
