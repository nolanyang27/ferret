# Numbers

Every number comes from a command you can run again. Unless a section says otherwise, they were measured on December 27, 2026 (Pacific) with no AI model, on Node 22.24.0 and four 2.10 GHz Intel Xeon cores. Stores, products, shoppers and orders are simulated. Times depend on the machine. Everything else comes out the same each time.

The engine, the search, the prover and the Fixer were frozen at commit `9a8ab8f` before the three one-time tests below. Since then only the wording of one rule has changed.

| Test | Who made the stores | Result |
|---|---|---|
| [24 blind stores](#blind-test-24-stores-ferrets-author-did-not-write) | An AI helper that had not seen Ferret's code | **4 of 5 goals met.** All 18 leaky stores caught, 16 fixed, 2 left to the owner, all 6 safe stores left alone |
| [60 ordinary stores](#60-ordinary-stores) | Ferret's own store maker, new seeds | 38 leaky: **35 closed**, 2 left to the owner, 1 still leaks in a basket larger than the proof covers |
| [60 stores with a long theft in them](#60-stores-with-a-long-theft-in-them) | Ferret's own store maker, new seeds | **60 of 60 closed and proven**, with 137 rules against 539 for the blunt method |

## Blind test: 24 stores Ferret's author did not write

`npm run bench:blind` (about 2 minutes, writes `bench/blind/result.json`)

An AI helper got the rule language and how a till adds up (`bench/blind/FORMAT.md`), and nothing else: no code, no sample stores, no results. It wrote 24 stores, the best theft it could find in each with the loss worked out by hand, and ten normal orders for each. The goals were written first (`bench/blind/GOALS.md`), the stores were saved in commit `1f9ba15`, and then the test ran once.

| Goal | Result | |
|---|---|---|
| A theft at least as large as the helper's in 9 of 10 leaky stores | **12 of 18** | **Missed** |
| In every store Ferret fixed, the helper's theft takes nothing | 16 of 16 | Met |
| None of the helper's normal orders costs more after the fix | 0 of 240 cost more | Met |
| Every safe store is left alone | 6 of 6 | Met |
| 9 of 10 stores end with a proof the second program agrees with | 22 of 24 | Met |

- **The missed goal.** Ferret found a theft in all 18 leaky stores, but in 6 of them a smaller one than the helper's. The gap was under 5% in 3 stores, about a fifth in 2, and in one Ferret found $1.08 where the till says $18.04. Without counting the long game it was 10 of 18. The fixes still stopped the helper's thefts, because the Fixer and the prover don't stop at the first theft.
- **The 2 stores left to the owner** both advertise that points are "kept on return". The rule that stops the theft changes what those normal customers get back, about 1 order in 10, so Ferret asks. The theft stays open until the owner answers.
- **Two tills, one difference.** The helper also wrote its own till. It agrees on every fixed store but two, `garden-card-and-points` and `wine-tidy-but-one`, where it still counts losses of $35.36 and $18.00. Both use the rule "reward cards go back when the spending behind them does". The helper read that as unspent cards only. In Ferret a spent card comes out of the refund. The format hadn't said which, so the rule now ends with "spent or not".
- **By hand and by engine.** The helper's hand-worked loss and Ferret's till differ in 4 stores: $48.40 against $18.04, $41.27 against $34.64, and 1 cent in two more. Goal 1 compares against the till's figure.

The same 24 stores, in the same sitting:

| | Ferret | Ferret's first safe version (`17765f7`) | Every safeguard at once |
|---|---|---|---|
| Leaky stores closed | 16 of 18 | 9 of 18 | **18 of 18** |
| Rules added, on the 16 stores Ferret fixed | **33** | | 81 |
| The helper's normal orders that cost more | 0 of 240 | 0 | 2 of 240 |
| Stores it couldn't read | 0 | 10 | 0 |

The first version had no words for reward cards, invitations and some safeguards, so it could not read 10 of the stores.

## 60 ordinary stores

`npm run bench -- 4001 60` (about 12 minutes, writes `bench/result.json`)

Ferret's own store maker wrote these, from seeds used for nothing else. A store counts as leaky if anyone found a losing order: Ferret, the random shoppers, or a separate look at about 13 million plans over all the stores. 38 leak and 22 don't.

| Who looked | Broken limits found | False alarms |
|---|---|---|
| Ferret | 82 of 83 | **0** |
| Random shoppers, with as many plans as Ferret, judged by Ferret's own replay test | **83 of 83** | 0 |
| A paper checklist, no testing | 59 of 83 | 29 |

**Finding a leak is the easy half.** Random shoppers do as well as Ferret, or one better. What they can't do is write the rule, check it on normal customers, and prove that nothing is left.

"Every safeguard at once" is the blunt method: every kind of rule the Fixer can write, on every deal, plus a cap at the owner's limit. It needs no search and no agents.

| | Ferret | Every safeguard at once | The checklist's remedies |
|---|---|---|---|
| Leaky stores closed | 35 of 38 | **38 of 38** | 5 of 38 |
| Rules added, on the 36 stores Ferret called fixed | **168** | 318 | not counted |
| Normal orders that cost more | 2 of 35,484 | 2 of 35,484 | 1,006 of 35,484 |
| One-item returns that get less back | 9,669 of 76,000 | 9,755 of 76,000 | not counted |
| One-item returns refused | 247 | 251 | not counted |
| Stores proven | 58 of 60 | 60 of 60 | not tried |

- **The blunt method closes every store, and it can be proven too.** Ferret gets there with about half the rules, shows the trick behind each one, and asks when a rule would change what the owner promised. Customers are treated almost the same by both.
- **What went wrong.** `pets-4043` was called fixed and still loses $25.40, in a basket larger than its proof covers. `sport-4008` ended without a proof. One limit in `toys-4039` was broken in a way Ferret didn't see, though its rules closed it.
- **The proof earned its place.** In 6 stores it found a trick that the attack had missed. It went through 282,941,184 orders, the second program agreed on all 59 proofs, and no attack beat one. One of the 59 leaves out the owner's limit, which only the owner can settle there.
- **The smallest set.** On all 36 fixed stores, every smaller set of rules was ruled out: 73,073 of them.
- **The 2 stores left to the owner** close with each answer the app offers.
- **Orders already past the owner's limit** aren't counted as normal. Of 1,426 such plain orders, 1,415 cost more after Ferret's fix. That is what enforcing the limit means.
- A middle run took 7.1 seconds and the slowest 14.9, with four running at once.

## 60 stores with a long theft in them

`npm run bench -- deep 4101 60` (about 24 minutes, writes `bench/result-deep.json`)

These stores have points, reward cards, gift cards and invitations, where a theft can take many orders and more than one account.

| | Ferret | Every safeguard at once | The checklist's remedies |
|---|---|---|---|
| Stores closed and proven | 60 of 60 | 60 of 60 | 0 of 60 closed |
| Rules added | **137** | 539 | not counted |
| Normal orders that cost more | **0 of 45,910** | 1 of 45,910 | 0 of 45,910 |

- One shopper with $500 and eight steps could take $6,770.61 from the 60 stores, at most $596.94 from one. After the fix, nothing from any.
- **What went wrong.** Ferret named 137 of the 142 broken limits, and random shoppers all 142. The 5 it missed were closed by rules it wrote for other tricks.
- The proof found a trick that the attack missed in 6 stores.
- A middle run took 10.0 seconds and the slowest 30.4, with four running at once.

## The trained network

`DEEP=1 npm run bench:heist -- 5001 5060` (about 25 minutes in one piece, results in `bench/result-heist.json`)

Four ways to choose which half-finished theft to follow, with the same search and 20,000 tries each, on 60 new stores. "Best known" is the most that any of them took, or two searches with fifteen times the tries.

| | Share of the best known theft | Took in all | Took the most, or tied |
|---|---|---|---|
| At random | 57.2% | $3,041.00 | 11 of 60 |
| Money already taken, plus cards and points in hand | 59.3% | $4,230.12 | 26 of 60 |
| The same, looking one return ahead | 80.2% | $5,117.44 | 27 of 60 |
| **The network** | **92.0%** | **$6,125.78** | **44 of 60** |

Looking one return ahead still beat the network in 12 stores. The network beat it in 31.

## What a real AI model adds

Gemini 3.5 Flash-Lite, on Google's free tier. A model can answer differently each time, so these can move a little.

`npm run bench:policy -- unseen` (needs a key, 25 calls). 20 made-up policies with 68 facts, written before the reader and kept aside for one test:

| Reading a messy written policy | Facts right | Wrong or made up | Policies with nothing wrong |
|---|---|---|---|
| Text patterns, no AI | 36 of 68 | 17 | 4 of 20 |
| The model's first answer | 59 of 68 | 2 | 12 of 20 |
| **The model, held to the text by code** | **65 of 68** | **2** | **17 of 20** |

- **The 3 misses:** free shipping over $65 was left out, a referral card was marked "taken back on return" when the text says it is kept, and "10% off beans" was tied to one product instead of the category.
- **Reading what an owner wants** (`npm run bench:model -- 0 unseen`): 20 of 20 new sentences.
- **Finding tricks** (`npm run bench:model -- 12`, 72 calls): it adds almost nothing. All 12 practice stores were fixed with 36 rules, with or without the model. It found one trick that Ferret's own search had not.
- **Writing rules:** at the app's 6 calls a run the model wrote none in that test, because it had spent them looking for tricks. The built-in Fixer wrote every rule. In an earlier test with up to 12 calls, before the prover was added, the model did write rules and the stores ended up the same.
- **On the live app** a run also waits at most 12 seconds in all for the model, so on a slow day it makes fewer calls than in this test, which had no such limit.

## The sample stores in the app

`npm run demo-numbers` (about 50 seconds). The same runs the app makes, plus 20,000 simulated shoppers for each store who send one item back with no trick in mind.

| Store | Ends | Worst theft Ferret reported, before and after | Orders the proof went through | Normal orders the same | Returns that get less back |
|---|---|---|---|---|---|
| Trailhead Outfitters | fixed, 4 rules | $18.00, $0 | 822,558 | 719 of 719 | 13.6%, typically $6.33 less, and 1.9% refused |
| Moss Gate Garden | fixed, 5 rules | $29.70, $0 | 7,290,130 | 764 of 764 | 10.8%, typically $2.15 less, and 0.4% refused |
| Night Owl Coffee | fixed, 5 rules | $54.93, $0 | 520,773 | 685 of 685 | none |
| Juniper Street Gifts | fixed, 5 rules | $32.00, $0 | 283,181 | 656 of 656 | 19.9%, typically $7.00 less, and 0.3% refused |
| Harbor Club | fixed, 3 rules | $103.95, $0 | 15,449 | 628 of 628 | 2.7%, typically $10.50 less, and 0.7% refused |
| Plainfield Goods | no leak | none | 349,552 | nothing changed | nothing changed |
| Last Call Outlet | asks the owner | $16.00, $16.00 | 191,550, apart from the owner's limit | 496 of 496 | 0.5%, typically $6.67 less |

- **The app shows larger losses than this table.** Ferret reports each kind of trick in its smallest form, and the table has the largest of those. Before the fix, repeating a trick or using a bigger basket can take more. The hanging orders in the first picture go up to $36 at Trailhead, where the table has $18.00, because one of them keeps free socks twice. The proof's "Before the rules" picture goes higher still, up to $72.72 at Trailhead and $77.67 at Moss Gate, in baskets of two products with up to $500 of each. In the same picture after the fix, no basket takes anything.
- **Moss Gate Garden was built to show one moment.** Ferret's own attack finds at most $10.68 there. The proof then finds a $29.70 theft: buy 10 clay pots and 66 seed packets, and send 1 pot back.
- **The long game,** one shopper with $500 and eight steps: $207.89 from Night Owl, $256.00 from Juniper Street and $129.45 from Harbor Club. After the fixes, nothing.
- Trailhead turned down 3 rules because normal orders would cost more: 42 of 719, then 5, then 82.
- 8 orders at Trailhead, 95 at Night Owl and 40 at Juniper Street were already past the owner's limit, and now cost more.

The app itself checks 2,000 returns, so its figures differ slightly.

## A real Vendure 3.9.0 store

`cd vendure && npm ci && NORMAL=200 RANDOM_PLANS=200 npm start` (about 2 minutes, writes `vendure/result.json`). Vendure, its prices, its promotions and its refunds are real. The products, shoppers and card are simulated.

- **18 of 18 tricks worked** through Vendure's own checkout and refund calls.
- **0 of 18 worked** after the 9 approved rules were installed.
- **200 of 200 normal orders** cost the same, to the cent.
- The repaired store is proven for 6,643,025 orders in 12,752 baskets.
- Ferret's engine against the real store, on 418 plans: 395 matched to the cent, and all 418 within 3 cents. With the rules installed, 405 matched to the cent, and all 418 within 3 cents.

## Long catalogs

`npm run bench:catalog` (about 25 seconds). Trailhead's rules, with more products added.

| Products | Whole run, with the proof | What the proof covers |
|---|---|---|
| 5 | 5.6 s | all 5 products, baskets of up to 4 items |
| 100 | 6.3 s | the 11 products that matter most, up to 4 items |
| 1,000 | 4.1 s | the 12 that matter most, up to 3 items |
| 10,000 | 5.8 s | the 12 that matter most, up to 3 items |

The products that matter most are the ones a deal names, then the cheapest and the dearest of each kind. The random part of the attack still draws from the whole catalog.

## Earlier tests

A set of test stores is fair once. Whenever something was corrected, new stores were used, and every correction was made on practice stores (seeds 1 to 60). Each set holds different stores, so the lines can't be compared one by one.

| Seeds, commit and file | Limits found by Ferret, random shoppers and the checklist | Closed for good by Ferret and every safeguard | What was changed afterward |
|---|---|---|---|
| 1001 to 1060, `5fe97ee`, `bench/result-first-test.json` | 91, 86 and 76 of 92 | 27 of 45, not measured | The owner's limit was checked at checkout, but not on what a shopper keeps after a return |
| 2001 to 2060, `cc88ce4`, `bench/result-second-test.json` | 95, 95 and 77 of 95 | 33 and 40 of 44 | The Fixer now tries every safeguard as a last resort, then drops the rules it can do without |
| 3001 to 3060, `27d65c2`, `bench/result-third-test.json` | 93, 90 and 62 of 93 | 41 and 46 of 47 | The prover, the network and long thefts were added |

## Tests

`npm test`: 246 of 246 pass.
