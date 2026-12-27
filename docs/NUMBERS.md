# Numbers

Every number comes from a command you can run again. All were measured on December 27, 2026, with no AI model, on Node 22.24.0 and four 2.10 GHz Intel Xeon cores. Stores, products, shoppers and orders are simulated. Times depend on the machine. Everything else comes out the same each time.

**What an AI model adds: not yet measured.** No real model has been connected. The same bench measures it when a key is set.

## 60 stores Ferret had never seen

`npm run bench` (about 3 minutes, writes `bench/result.json`, commit `cc88ce4`)

Seeds 2001 to 2060, run once, after the code was finished. A store has up to three limits set by its owner, and each is checked by itself. "Really leaks" means that anyone found a losing order: Ferret, the random shoppers, or a separate look at about 250,000 plans for each store. 44 stores leak and 16 don't.

| Who looked | Broken limits found | False alarms |
|---|---|---|
| **Ferret** | **95 of 95** | **0** |
| Random shoppers, with as many plans as Ferret, judged by Ferret's own replay test | 95 of 95 | 0 |
| A paper checklist, no testing | 77 of 95 | 2 |

Finding a leak is the easier half. Random shoppers do it as well as Ferret, once they have Ferret's judge. Fixing it without hurting normal customers is where the difference is:

| | Ferret | Standard remedies from the checklist |
|---|---|---|
| Leaky stores closed, and still closed after about 250,000 fresh plans | 33 of 44 (it said "fixed" for 34) | 1 of 44 (attacked with fewer plans) |
| Handed to the owner, because Ferret found no safe rule or the owner's own rule breaks the owner's limit | 10 of 44 | it can't tell |
| Normal orders the run had never seen that cost more afterward, on the 42 stores Ferret changed | 6 of 36,240 | 1,846 of 36,240 |

- All 16 stores with nothing to find were left alone.
- **What went wrong:** one store called "fixed" (`beauty-2022`) still had an $11.40 leak. Of the 10 stores handed to the owner, 9 still leak until the owner decides.
- 8 of the 36,240 normal orders cost less afterward.
- A middle run took 2.0 seconds and the slowest 7.6, with four running at once.

### An earlier test on 60 other stores

This is the second locked test. The first used seeds 1001 to 1060 with commit `5fe97ee` (`bench/result-first-test.json`). Ferret found 91 of 92 broken limits, random shoppers 86 and the checklist 76. It closed 27 of 45 leaky stores for good, against 6 for the checklist.

After that, a mistake turned up on the practice stores (seeds 1 to 60). The owner's discount limit was checked at checkout, but not on what a shopper keeps after a return. Correcting it changed what counts as a leak, so those 60 stores were no longer a fair test, and new ones were used. The two tests can't be compared line by line.

## The sample stores in the app

`npm run demo-numbers` (about 15 seconds, commit `cc88ce4`). These are the same runs the app makes.

| Store | Ends | Worst loss before and after | Normal orders the same | Plans tried |
|---|---|---|---|---|
| Trailhead Outfitters | fixed, 4 rules | $18.00, $0 | 719 of 719, plus 8 that were already past the owner's limit and now cost more | 95,937 |
| Juniper Street Gifts | fixed, 5 rules | $32.00, $0 | 656 of 656, plus 40 already past the limit | 94,903 |
| Harbor Club | fixed, 3 rules | $103.95, $0 | 628 of 628 | 96,617 |
| Plainfield Goods | no leak | none | nothing changed | 20,000 |
| Last Call Outlet | asks the owner | $16.00, $16.00 | 496 of 496 | 178,301 |
| Plainfield Goods with `sale "Boots bring socks": buy 1 Work Boots, get 1 Thermal Socks free` | fixed, 1 rule | $14.00, $0 | 667 of 667 | 88,301 |

Trailhead's rules turned down because normal orders would cost more: 42 of 719, then 5 of 719, then 82 of 719. Before those, one rule was turned down because a close variation of the trick still worked.

## A real Vendure 3.9.0 store

`cd vendure && npm ci && npm start` (about 1 minute, writes `vendure/result.json`, commit `cc88ce4`). Vendure, its prices, its promotions and its refunds are real. The products, shoppers and card are simulated.

- 4 of 4 leaks worked through Vendure's own checkout and refund calls, losing $22.50, $19.89, $18.00 and $17.12.
- 0 of 4 worked after the 5 approved rules were installed.
- 200 of 200 normal orders cost the same, to the cent.
- Ferret's engine against the real store, on 404 plans: 401 matched to the cent and all 404 within 3 cents. With the rules installed, 400 matched to the cent and all 404 within 3 cents.

## Long catalogs

`npm run bench:catalog` (about 10 seconds, commit `cc88ce4`). Trailhead's rules, with more products added.

| Products | Time for a whole run |
|---|---|
| 5 | 1.7 s |
| 100 | 1.6 s |
| 1,000 | 2.4 s |
| 10,000 | 2.4 s |

The systematic part of the search uses up to eight products that stand for the whole shelf, so a leak that needs one particular product no rule mentions can be missed.

## Tests

`npm test`: 116 of 116 passed, commit `cc88ce4`.
