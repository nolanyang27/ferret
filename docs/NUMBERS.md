# Numbers

Every number comes from a command you can run again. All were measured on December 27, 2026, with no AI model, on Node 22.24.0 and four 2.10 GHz Intel Xeon cores. Stores, products, shoppers and orders are simulated. Times depend on the machine. Everything else comes out the same each time.

**What an AI model adds: not yet measured.** No real model has been connected. The same bench measures it when a key is set.

## 60 stores Ferret had never seen

`npm run bench` (about 3 minutes, writes `bench/result.json`, commit `5fe97ee`)

Seeds 1001 to 1060, run once, after the code was finished. Seeds 1 to 60 were the practice stores used to find and correct mistakes. A store's three limits are checked one by one, so 60 stores hold 180 checks. "Really leaks" means that anyone found a losing order: Ferret, the random shoppers, or a separate look at about 250,000 plans for each store.

| Who looked | Broken limits found | False alarms |
|---|---|---|
| **Ferret** | **91 of 92** | **0** |
| Random shoppers, with as many plans as Ferret, judged by Ferret's own replay test | 86 of 92 | 0 |
| A paper checklist, no testing | 76 of 92 | 1 |

Finding a leak is the easier half, and random shoppers come close once they have a judge. Fixing it safely is where the difference is:

| Of the 45 stores that leak | Ferret | Standard remedies from the checklist |
|---|---|---|
| Closed, and still closed after about 250,000 fresh plans | 27 (it said "fixed" for 28) | 6 (attacked with fewer plans) |
| Handed to the owner, because every fix found would charge normal customers more or the rule itself breaks the limit | 17 | it can't tell |
| Normal orders the run had never seen that cost more afterward | 4 of 39,812 | 2,024 of 51,578 |

- The 15 stores with nothing to find were all left alone.
- **What went wrong:** one store called "fixed" (`kitchen-1014`) still had an $8.00 leak. One broken limit was missed in `sport-1005`.
- A middle run took 1.7 seconds and the slowest 8.8, with four running at once.

## The sample stores in the app

`npm run demo-numbers` (about 15 seconds, commit `bc5a603`). These are the same runs the app makes.

| Store | Ends | Worst loss before and after | Normal orders the same | Plans tried |
|---|---|---|---|---|
| Trailhead Outfitters | fixed, 4 rules | $18.00, $0 | 719 of 719, plus 8 that were already past the owner's limit and now cost more | 95,937 |
| Juniper Street Gifts | fixed, 5 rules | $32.00, $0 | 656 of 656, plus 40 already past the limit | 94,903 |
| Harbor Club | fixed, 3 rules | $103.95, $0 | 628 of 628 | 96,617 |
| Plainfield Goods | no leak | none | nothing changed | 20,000 |
| Last Call Outlet | asks the owner | $16.00, $16.00 | 503 of 503 | 178,903 |
| Plainfield Goods with `sale "Boots bring socks": buy 1 Work Boots, get 1 Thermal Socks free` | fixed, 1 rule | $14.00, $0 | 667 of 667 | 88,301 |

Trailhead's rules turned down because normal orders would cost more: 42 of 719, then 5 of 719, then 82 of 719. Before those, one rule was turned down because a close variation of the trick still worked.

## A real Vendure 3.9.0 store

`cd vendure && npm ci && npm start` (about 1 minute, writes `vendure/result.json`, commit `5fe97ee`). Vendure, its prices, its promotions and its refunds are real. The products, shoppers and card are simulated.

- 4 of 4 leaks worked through Vendure's own checkout and refund calls, losing $22.50, $19.89, $18.00 and $17.12.
- 0 of 4 worked after the 5 approved rules were installed.
- 200 of 200 normal orders cost the same, to the cent.
- Ferret's engine against the real store, on 404 plans: 401 matched to the cent and all 404 within 3 cents. With the rules installed, 400 matched to the cent and all 404 within 3 cents.

## Long catalogs

`npm run bench:catalog` (about 10 seconds, commit `bc5a603`). Trailhead's rules, with more products added.

| Products | Time for a whole run |
|---|---|
| 5 | 1.6 s |
| 100 | 1.5 s |
| 1,000 | 2.1 s |
| 10,000 | 2.2 s |

The systematic part of the search uses up to eight products that stand for the whole shelf, so a leak that needs one particular product no rule mentions can be missed.

## Tests

`npm test`: 113 of 113 passed, commit `bc5a603`.
