# Ferret's network

A small neural network that looks at a half-finished shopping plan and guesses how much of the shopper's $500 could still be taken from there. The long game (`src/core/heist.ts`) follows the plans it likes best. It never says what is a theft. The engine does, by playing the plan.

It was trained from scratch for this project, on stores made up by `bench/deep.ts` and `bench/stores.ts` with seeds from 100000 up. No test store and no sample store is in that range. No outside data or model was used.

**What it sees.** Three lists and the totals, all in units of the shopper's cash: each order (what it still holds, gift cards, points, how much is kept), each deal (its kind, size, safeguards, how often it was used) and each account (spent, rewards, points), then 28 numbers for the whole store. Each list goes through its own two layers and is summed up twice, added together and strongest signal, so any number of orders fits. 50,209 weights.

**What it learns.** `practice.ts` plays the long game with a wide beam, half of it chosen by chance, and writes down for every plan it followed the most that was ever taken from there on.

```
mkdir -p /tmp/p1
node train/practice.ts /tmp/p1 100100 100199                  # one file of 100 stores, a few minutes
python3 train/fit.py /tmp/w1.json 12 /tmp/p1                  # needs numpy and jax, CPU is enough
node train/practice.ts /tmp/p1 103000 103099 /tmp/w1.json     # the next round plays with what it learned so far
```

`src/core/nose-weights.json` holds the result. `npm run bench:heist -- <first> <last>` compares it with three hand-written ways to pick, on the same number of tries.
