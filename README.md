# Ferret

**Find your store's free money before shoppers do.**

![Ferret's first screen](docs/images/first-screen.png)

[Architecture](docs/ARCHITECTURE.md) · [Credits](CREDITS.md)

A store runs two friendly deals: buy boots and get socks free, and spend $100 and get $20 off. Someone buys the boots and the socks, sends the boots back for everything they paid, and keeps the socks for nothing. Nobody hacked the store. Its rules allowed it.

Ferret finds orders like that one. It reads a store file with the products, sales, codes, gift cards, points and return rules, along with what has to stay true, such as "a discount must still be earned after a return". The web app has five sample stores, and you can enter your own. The command line reads one from a file. Then four agents go to work:

| Agent | Job |
|---|---|
| **Shopper** | Hunts for the order that walks out with the store's money |
| **Fixer** | Writes a new rule that stops it |
| **Auditor** | Attacks the repaired store, without being told why the Fixer thinks its rule works |
| **Cashier** | Rings up simulated normal orders before and after, and turns the rule down if any of them would cost more |

You make the last decision. No agent has a tool that can turn a rule on.

## Try it in 30 seconds

1. Start the app ([two commands](#run-it), no key needed) and press **Try to rob this store**. Watch what leaves in the bag.
2. Press **Write a fix**. When honest customers would pay more, the Cashier turns the rule down and the Fixer tries again.
3. Press **Approve**, then **Add a rule and break it**. Type a deal of your own and see whether it survives. Or press **Use your own store** and enter up to 40 products and 25 rules. It stays in your browser unless a model is connected.

For a store that holds, pick **Plainfield Goods**. Then add `sale "Boots bring socks": buy 1 Work Boots, get 1 Thermal Socks free` and run it again.

## What it is tested on

Finding a loophole is the easier half. The harder half is closing it with few rules, a tested reason for each one, and a question to the owner when their own rules disagree.

**60 made-up stores it had never seen** (`npm run bench`, about 3 and a half minutes). 47 of them leak.

| | Ferret | Every safeguard on every rule, no testing | Fixes from a paper checklist |
|---|---|---|---|
| Leaky stores closed, and still closed after about 250,000 fresh plans each | 41 of 47 | 46 of 47 | 9 of 47, attacked with fewer plans |
| Rules added, on the 42 stores Ferret called fixed | **169** | 347 | not counted |
| Fresh normal orders that cost more, on the 47 leaky stores | 1 of 39,821 | 35 of 39,821 | 619 of 39,821 |
| Handed to the owner to decide | 5 of 47 | never asks | never asks |

**The blunt method in the middle closes more stores.** Ferret gets nearly as far with half the rules, and it keeps a rule only if the store leaks without it. On the 42 stores Ferret called fixed, the two treat customers the same: 1 normal order costs more, and about 13% of ordinary returns get less back.

Of the 5 stores it handed over, 1 has a rule that breaks the owner's own limit with no trick involved. In the other 4, Ferret found no safe set of rules, and all 5 still leak until the owner decides. One store it called fixed still had an $11.95 leak. All 13 stores with nothing to find were left alone.

**Who counts as normal:** simulated customers whose orders keep the owner's promises. Ordinary returns can change. A customer who sends back the item that earned a discount may get a smaller refund or be refused, because the store used to let them keep a discount they no longer qualified for. In the Trailhead sample that is 13.6% of simulated one-item returns, typically $6.33 less, and another 1.9% are refused. The app shows this count before you approve.

| Finding the leaks | Broken limits found | False alarms |
|---|---|---|
| Ferret | 93 of 93 | 0 |
| Random shoppers, given as many plans and Ferret's own judge | 90 of 93 | 0 |
| Checklist | 62 of 93 | 1 |

Random shoppers nearly tie, so the search isn't the hard part. "Of 93" means the broken limits that anyone found, not proof that there are no others.

This was the third test. Each time something was corrected, 60 new stores were used, so Ferret was never graded on stores that had shaped it. All three results are in [docs/NUMBERS.md](docs/NUMBERS.md).

**A real Vendure 3.9.0 server** (`cd vendure && npm start`, about a minute). All 4 leaks worked through its own checkout and refunds, and none did once the new rules were installed. 200 of 200 normal orders cost the same, to the cent.

These runs used no AI model. What a model adds hasn't been measured yet. Products, shoppers and orders are simulated, and the app says so beside its numbers.

## How it works

One rule engine prices every basket, takes every return and follows every cent. The agents propose, and the engine decides.

```
your rules + what must stay true
        |
     Shopper ---- worst leak ----> Fixer ---- new rule ----> three checks
        ^                            ^                         1. Auditor: is the leak gone?
        |                            |                         2. Cashier: do normal orders cost the same?
     memory of every                 +------ turned down ----  3. Auditor: did a new leak open?
     trick that worked                                                   |
        ^                                                              passed
        |                                                                v
        +---- you approve or decline <---- nothing left to steal ---- Auditor hunts again
```

- **Every rule passes three checks** on a copy of the store before you're asked to approve it.
- **Every trick that works is remembered** and tried first on the next run.
- **Your approval is tied to the exact change.** It names a SHA-256 hash of the store and the new rules. If either has changed since the test, the approval is refused. It doesn't check who is approving, because Ferret has no sign-in yet.
- **Same rules and same seed, same answer** in the plain search, so a result can be repeated.
- **Runs without an AI model.** With no key, plain search and a built-in Fixer do the work in your browser, and the screen says so.
- **With a model key,** a language model reads the owner's own words, suggests tricks the search didn't try, and writes candidate rules. The engine tests everything it says. The default is Gemini 3.5 Flash-Lite, and any service that speaks the OpenAI chat format will do. So far this connection has been tested only against a stand-in, not a real model.

The full design is in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Run it

You need Node 22.18 or later.

```
npm ci
npm run dev          # the app, no key needed
npm test             # engine, language, search, agents, memory, server and command line
npm run typecheck
```

To use a model, set `FERRET_MODEL_KEY` in the environment and start the server. Never commit the key. `.env.example` lists the other settings.

```
npm run build
npm start            # http://localhost:8787
```

With a key set, the store you type is sent to that server and to the model's provider. Without one, nothing leaves your browser.

To repeat the numbers above:

```
npm run bench          # 60 stores, about 3 and a half minutes on four cores
npm run demo-numbers   # the sample stores in the app
npm run bench:catalog  # long catalogs
```

### Check a store file before a sale goes live

```
npm run ferret -- check examples/plainfield.ferret                  # no leak found, exits 0
npm run ferret -- check examples/trailhead.ferret                   # leaks, exits 1
npm run ferret -- fix examples/trailhead.ferret --out fixed.ferret  # writes a new file, never changes yours
```

Because `check` exits with an error on a leak, it can block a promotion in the same place tests block code. `fix` exits with an error only if a leak is still open.

A store file is plain text. This is part of `examples/trailhead.ferret`:

```
store "Trailhead Outfitters"
product "Trail Boots" $120 shoes
product "Wool Socks" $18 basics
sale "Boots bring socks": buy 1 Trail Boots, get 1 Wool Socks free
sale "Big basket": spend $100, get $20 off
code WELCOME15: 15% off everything, once per shopper
```

### Try it on a real Vendure store

`vendure/` starts a real [Vendure](https://github.com/vendurehq/vendure) 3.9.0 server, reads its live promotions, carries out each leak through the store's own checkout and refund calls, installs the guards and tries again. The products, shoppers and card are simulated. See [vendure/README.md](vendure/README.md).

```
cd vendure
npm ci
npm start
```

## Where things are

| Folder | What is in it |
|---|---|
| `src/core` | Store engine, rule language, promises, search |
| `src/agents` | The four agents, their tools and prompts, the run loop, memory, approval |
| `src/app` | Browser app: saved stores, the background worker, event stream |
| `src/screens` | What you see, drawn only from the run's events |
| `server`, `api` | The model connection, and one API for plain Node or Vercel |
| `cli` | The `ferret` command |
| `examples` | Two store files, one that leaks and one that holds |
| `bench` | The test stores, what Ferret is compared with, and the results |
| `vendure` | The run against a real store, and the return guard installed there |
| `test` | Automated tests |

## Credits and license

Every library, font and tool is in [CREDITS.md](CREDITS.md). The code is under the [MIT license](LICENSE), except the `vendure/` folder, which is under [GPL-3.0-or-later](vendure/LICENSE) because it builds on Vendure.
