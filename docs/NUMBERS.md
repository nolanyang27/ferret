# Numbers

Every number comes from a command you can run again. All were measured on December 27, 2026, with no AI model, on Node 22.24.0 and four 2.10 GHz Intel Xeon cores. Stores, products, shoppers and orders are simulated. Times depend on the machine. Everything else comes out the same each time.

**What an AI model adds: not yet measured.** No real model has been connected. The same bench measures it when a key is set.

## 60 stores Ferret had never seen

`npm run bench` (about 3 and a half minutes, writes `bench/result.json`, commit `27d65c2`)

Seeds 3001 to 3060, run once, after the code was finished. A store has up to three limits set by its owner, and each is checked by itself. "Really leaks" means that anyone found a losing order: Ferret, the random shoppers, or a separate look at about 250,000 plans for each store. 47 stores leak and 13 don't.

### Finding leaks

| Who looked | Broken limits found | False alarms |
|---|---|---|
| **Ferret** | **93 of 93** | **0** |
| Random shoppers, with as many plans as Ferret, judged by Ferret's own replay test | 90 of 93 | 0 |
| A paper checklist, no testing | 62 of 93 | 1 |

Finding is the easier half. Random shoppers nearly tie with Ferret here, and tied with it on the test before this one.

### Fixing them

"Every safeguard at once" puts every kind of rule the Fixer can write on every deal, plus a cap at the owner's limit, with no search and no agents. It leaves out only what would change a sale by itself: stopping two deals from combining, and refusing to take gift cards back.

| | Ferret | Every safeguard at once | The checklist's remedies |
|---|---|---|---|
| Leaky stores closed, and still closed after about 250,000 fresh plans | 41 of 47 | 46 of 47 | 9 of 47 (attacked with fewer plans) |
| Rules added, on the 42 stores Ferret called fixed | **169** | 347 | not counted |
| Normal orders the run had never seen that cost more, on the 47 leaky stores | **1 of 39,821** | 35 of 39,821 | 619 of 39,821 |
| Ordinary one-item returns that get less money back | 11,878 of 94,000 (12.6%) | 15,508 of 94,000 (16.5%) | not counted |
| Ordinary one-item returns refused | 212 (0.2%) | 231 (0.2%) | not counted |
| Handed to the owner | 5 of 47 | never asks | never asks |

- **The blunt method closes more stores.** Ferret gets nearly as far with half the rules, gives a tested reason for each one, and asks the owner about the rest.
- **On the 42 stores Ferret called fixed, both treat customers the same.** The gaps in the table all come from the 5 stores Ferret handed to the owner. There, the blunt method goes ahead with rules that Ferret held back:

| | Normal orders that cost more: Ferret, blunt | Returns that get less back: Ferret, blunt |
|---|---|---|
| The 42 stores called fixed | 1 and 1 of 35,858 | 11,267 and 11,258 of 84,000 (13.4% each) |
| The 5 handed to the owner | 0 and 34 of 3,963 | 611 and 4,250 of 10,000 |

- All 13 stores with nothing to find were left alone.
- **What went wrong:** one store called "fixed" (`garden-3056`) still had an $11.95 leak.
- Of the 5 stores handed to the owner, 1 has a rule that breaks the owner's own limit with no trick involved. In the other 4, Ferret found no safe set of rules. All 5 still leak until the owner decides.
- **Orders already past the owner's limit** aren't counted as normal. Of 1,068 such plain orders, 1,061 cost more after Ferret's fix. That is what enforcing the limit means.
- **Returns change too.** A shopper with no trick in mind who sends back the item that earned a deal now gets less back, because the store used to let them keep a deal they no longer qualified for.
- 7 of the 39,821 normal orders cost less afterward.
- A middle run took 1.9 seconds and the slowest 5.5, with four running at once.

### Two earlier tests, and why there is a third

A test set is only fair once. Each time something was corrected, 60 new stores were used. Stores 1 to 60 are for practice, and every correction was made on those. The three sets hold different stores, so they can't be compared line by line.

| Test | Limits found: Ferret, random, checklist | Closed for good: Ferret, checklist | What was changed afterward |
|---|---|---|---|
| Seeds 1001 to 1060, commit `5fe97ee`, `bench/result-first-test.json` | 91, 86 and 76 of 92 | 27 and 6 of 45 | The owner's limit was checked at checkout, but not on what a shopper keeps after a return |
| Seeds 2001 to 2060, commit `cc88ce4`, `bench/result-second-test.json` | 95, 95 and 77 of 95 | 33 and 1 of 44 | A review asked how far every safeguard at once would get. It closed 40 of 44, so the Fixer now tries it as a last resort and then drops the rules it can do without. A fix is also judged on the trick it was written for, not on everything the same order does |

The split between the 42 and the 5 stores was added to the summary in `bench/result.json` afterward, from the rows that same run had saved. The stores were not run again.

The second file was written again after "every safeguard at once" was added to the bench. Everything it had measured before came out the same, apart from times.

## The sample stores in the app

`npm run demo-numbers` (about 15 seconds, commit `27d65c2`). These are the same runs the app makes, plus 20,000 simulated shoppers for each store who send one item back with no trick in mind.

| Store | Ends | Worst loss before and after | Normal orders the same | Ordinary returns that get less back | Refused | Plans tried |
|---|---|---|---|---|---|---|
| Trailhead Outfitters | fixed, 4 rules | $18.00, $0 | 719 of 719, plus 8 that were already past the owner's limit and now cost more | 13.6%, typically $6.33 less | 1.9% | 95,937 |
| Juniper Street Gifts | fixed, 5 rules | $32.00, $0 | 656 of 656, plus 40 already past the limit | 19.9%, typically $7.00 less | 0.3% | 94,903 |
| Harbor Club | fixed, 3 rules | $103.95, $0 | 628 of 628 | 2.7%, typically $10.50 less | 0.7% | 96,617 |
| Plainfield Goods | no leak | none | nothing changed | nothing changed | none | 20,000 |
| Last Call Outlet | asks the owner | $16.00, $16.00 | 496 of 496 | 0.5%, typically $6.67 less | 0% | 178,301 |
| Plainfield Goods with `sale "Boots bring socks": buy 1 Work Boots, get 1 Thermal Socks free` | fixed, 1 rule | $14.00, $0 | 667 of 667 | 3.9%, typically $14.00 less | 0% | 88,301 |

The app itself checks 2,000 returns, so its figures differ slightly.

Trailhead's rules turned down because normal orders would cost more: 42 of 719, then 5 of 719, then 82 of 719. Before those, one rule was turned down because a close variation of the trick still worked.

## A real Vendure 3.9.0 store

`cd vendure && npm ci && npm start` (about 1 minute, writes `vendure/result.json`, commit `27d65c2`). Vendure, its prices, its promotions and its refunds are real. The products, shoppers and card are simulated.

- 4 of 4 leaks worked through Vendure's own checkout and refund calls, losing $22.50, $19.89, $18.00 and $17.12.
- 0 of 4 worked after the 5 approved rules were installed.
- 200 of 200 normal orders cost the same, to the cent.
- Ferret's engine against the real store, on 404 plans: 401 matched to the cent and all 404 within 3 cents. With the rules installed, 400 matched to the cent and all 404 within 3 cents.

## Long catalogs

`npm run bench:catalog` (about 10 seconds, commit `27d65c2`). Trailhead's rules, with more products added.

| Products | Time for a whole run |
|---|---|
| 5 | 1.6 s |
| 100 | 1.6 s |
| 1,000 | 2.3 s |
| 10,000 | 2.3 s |

The systematic part of the search uses up to eight products that stand for the whole shelf, so a leak that needs one particular product no rule mentions can be missed.

## Tests

`npm test`: 131 of 131 passed, commit `27d65c2`.
