# What Ferret proves, and why it is enough

An attack that finds nothing shows that nobody found anything. Ferret goes one step further: it goes through **every single order up to a size**, and then argues that any number of orders is no better than one.

**The claim.** In Ferret's model of a store, no number of orders can take money from it, as long as every basket has at most 4 items, or holds any two products in any amount up to $500 of each. "Take money" means breaking one of the promises the owner picked. The report always names the size and the promises, because the claim is only about those.

## Why one order isn't enough by itself

It is easy to build a store where no single order loses a cent and two do. Four examples, all of them tests in `test/prove.test.ts`:

| Store | The trick with two orders | What closes it |
|---|---|---|
| A welcome code, once per shopper | Use it again from a second account | Accounts that pay with the same card count as one shopper |
| A gift card for inviting someone | Invite yourself | The same |
| A gift card for every $150 spent | Reach it with two orders, spend the card, send one back | Reward cards go back when the spending behind them does, spent or not |
| Points | Spend them on the next order, then return the first | Points already spent come out of the refund |

So the prover starts with a list of conditions on the whole store. If one is missing, the answer is "not proven" with that condition named, however good the single orders look.

## The argument

**1. What a shopper carries from one order to the next.** In the model there are four things: codes already used, points, gift cards, and spending that counts toward a reward. Nothing else in the store remembers a shopper.

**2. With the conditions met, each is worth its face value and no more.**
- *Points and gift cards* are counted as money the shopper still has. Paying with them swaps one for the other at the same value. Paying with points also earns fewer new points, so it never helps. The prover can assume nobody does.
- *Rewards.* A $30 card for every $150 is counted as 20 cents for each dollar as soon as it is spent. The real card comes later or not at all, so this can only count too much.
- *Debts.* When something comes back, points and cards earned on it go back too, and if they are already spent, the refund pays for them.
- *Codes.* Every order is allowed to use every code, which is more than the store allows. For that to be true on a return as well, a code that took nothing off at checkout doesn't count when what is kept is priced again. Such a code isn't used up, so it would otherwise help twice.

**3. So the orders add up.** What a shopper pays for everything is at least the sum of what each order costs by itself. If each order costs at least what an honest shopper pays for the same goods, so does the sum.

**4. One order, and every way it can come back.** For each basket and each set of codes, the prover looks at everything that can be left of it after returns. Several returns in a row look endless, but two are enough. A return never leaves the store holding more than before. So the money the store ends up holding was fixed at one moment: either at the last return, or at one earlier leftover. Go straight to that leftover, then straight to the end. Every step on the way was a chance for the store to say no, so skipping steps is always allowed.

**5. What is checked on each of those.**
- *Discounts are earned after a return:* the shopper has paid at least the lowest price of buying only what they kept, free to leave out any code.
- *Nobody makes free money:* the shopper has paid at least the value of gift cards, points and rewards in hand, and gift cards in the basket never make the other goods cheaper.
- *Never more than N% off:* what is paid for the goods, at checkout and after returns, stays above the owner's limit.
- *One per person:* covered by the condition about accounts.

If an order fails, the prover hands back that exact order. The Fixer gets it as the next trick, and the proof starts over on the new rules.

## What it doesn't cover

- **Baskets past the size.** A store with many products or very cheap ones gets a smaller size, so that the proof still takes seconds. The report shows the one that was used. In a store with too many products even for 3 things of any kind, the proof is about 12 of them or so: every product that a deal names, then the cheapest and the dearest of each kind. The report says that too, and the random part of the attack still draws from the whole catalog. A theft can still sit just past it, and that's why the attack also runs after a proof, with no limit on baskets. In one test, a safeguard was taken out of a repaired practice store and the proof still passed, but the attack found a way with 9 kettlebells, 2 vests and a pack of bands. Inside a run, that order goes back to the Fixer like any other.
- **Rounding.** Prices are whole cents. An order may lose up to 2 cents to rounding, and the report shows the most it found. When that isn't 0, the app says "no order can take more than 1¢, which is rounding" and not "no order can take money".
- **The owner's own open question.** If a rule goes past the owner's limit with no trick, only the owner can settle that. Until then the proof covers the other promises, and says so.
- **Two real people working together.** One can invite the other, spend the card, and let the friend send everything back. To the store that looks like any two shoppers.
- **Real life.** Stolen cards, fake returns, or a store that charges something else than its rules say. The proof is about the rules.
- **Some rare stores** are never called proven: a once per shopper deal without a code, points worth a fraction of a cent, and a deal the shopper may keep after a return together with a rule that refuses returns.

## Checking it without trusting Ferret

**Download the proof** in the app, or run `npm run ferret -- fix store.ferret --out fixed.ferret --proof proof.json`. Then:

```
node check/run.js proof.json
```

`check/check.js` is one file of plain JavaScript that uses nothing from the app. It has its own till, its own refund desk and its own list of baskets. It goes through every order again, compares the counts, and compares one number made from every price and every refund. If the two programs differ by one cent anywhere, that number doesn't match. "Check the proof here" in the app runs the same file in your browser.

It was written by the same author from the same rules, so it catches mistakes in the prover's code, not a mistake in the argument above. That is what this page is for.

That happened once. The first version of the argument missed the codes that do nothing at checkout. In one small store, typing such a code made a later refund $11.43 too high, and both programs called that store safe. A plan written by hand to attack a proven store found it, and random strings of orders showed it in other stores. That store is now a test (`test/engine.test.ts`), and so are the random strings.

## How the prover itself is tested

- `test/prove.test.ts` plays every order and every string of returns of small stores in the real engine, with random safeguards on, and compares the worst loss of each kind.
- The same file plays more than 10,000 random strings of orders, by two accounts, in 60 small stores that the prover calls safe. None may lose more than rounding.
- Every order that the prover calls a loss is played and judged by the code the Shopper uses.
- The Auditor attacks after the proof, knowing nothing about it.
- `docs/NUMBERS.md` has the results on whole sets of stores.
