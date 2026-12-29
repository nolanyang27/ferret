# Ferret

**Rob your own store first.**

![Ferret's first screen](docs/images/first-screen.png)

**[Open Ferret](https://ferret-store.vercel.app)** · [Architecture](docs/ARCHITECTURE.md) · [What it proves](docs/PROOF.md) · [Results](docs/NUMBERS.md) · [Credits](CREDITS.md)

A store runs two friendly deals: buy boots and get socks free, and spend $100 and get $20 off. Someone buys the boots and the socks, sends the boots back for everything they paid, and keeps the socks for nothing. Nobody hacked the store. Its rules allowed it.

Ferret finds orders like that one. It's for whoever sets up a store's sales, to run before each one goes live. It reads a store file with the products, sales, codes, gift cards, points, rewards and return rules, along with what has to stay true, such as "a discount must still be earned after a return". The web app has seven sample stores, and you can enter your own. The command line reads one from a file. Then four agents go to work:

| Agent | Job |
|---|---|
| **Shopper** | Hunts for the order that walks out with the store's money, including thefts that take several orders and more than one account |
| **Fixer** | Writes the rules that stop it, then starts over and looks for the fewest that do |
| **Auditor** | Attacks the repaired store, without being told why the Fixer thinks its rules work |
| **Cashier** | Rings up simulated normal orders before and after, and turns a rule down if any of them would cost more |

Then Ferret **proves** the fix. It works through every order up to a stated size, and every way that order can come back. If one still loses money, it goes to the Fixer as the next trick, and the proof starts again. You can download the finished proof and check it with a second program that shares no code with the app.

You make the last decision, and you sign it. No agent has a tool that can turn a rule on.

## Try it in 30 seconds

1. Open [the live app](https://ferret-store.vercel.app), pick **Moss Gate Garden** and press **Watch Ferret try to rob it**. The lights go out. Every strip of paper hanging in the room is an order the Shopper tried, and the red end is money it took.
2. Press **Watch Ferret fix it**. Each new rule goes up as a yellow tape, and all of those orders are rung up again. The small squares below are normal customers, and a rule that charges one of them more is turned down.
3. Watch the end. The attack comes up empty, and then the proof catches a $29.70 theft that it missed: buy 10 clay pots and 66 seed packets, and send 1 pot back. The Fixer answers, and the next proof passes. This sample store was built to show that moment.
4. Scroll down to **Proven, not just tested**. Each red stack is a basket that could take money before the fix. Press **Before the rules**, then **With the rules**, and watch them go flat.

For exactly this run, switch off **Language model** first, under "Who looks for tricks". With it on, the model's ideas can change the order of events.

**Then try your own.** Press **Try your own store policy** to see a language model turn a page of prose into rules, each beside the owner's own words. When no model is available, the example shows a real answer saved earlier and labels it "Recorded answer". **Use your own store** takes up to 40 products and 25 rules, and it stays in your browser unless a language model is connected.

**For a longer con,** pick **Night Owl Coffee**, where the biggest theft Ferret finds takes 8 steps and 3 accounts. **For a store that holds,** pick **Plainfield Goods**. Then add `sale "Boots bring socks": buy 1 Work Boots, get 1 Thermal Socks free` and run it again.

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
        |                Fixer starts over: the fewest rules that stop every trick <---+
        |                                       |                                      |
        |                                       v                                      |
        |                Prover: every order up to a size ---- one still pays ---------+
        |                                       |                                      |
        |                                     proven                                   |
        |                                       v                                      |
        |                Auditor attacks again, knowing nothing of the proof --- trick +
        |                                       |
        +------ you sign or decline <---- nothing found
```

- **A proof with an exact scope.** In Ferret's model of the store, no number of orders can break the promises you picked, as long as each basket has at most 4 items, or any two products up to $500 of each. Stores with many or very cheap products get a smaller size. A long catalog gets a proof about its 12 or so most relevant products. The report shows what was covered. If any order can lose a cent or two to rounding, the report says that instead. If the argument needs a safeguard your store lacks, the answer is "not proven", with the reason. [docs/PROOF.md](docs/PROOF.md) has the whole argument and its exact scope.
- **A second program checks it.** `check/check.js` has its own till and its own refund desk, and goes through every order again, then compares its counts and a fingerprint of every price and refund with the app's. After every proof the Auditor attacks anyway, knowing nothing about it.
- **A neural network of its own.** It has 50,209 weights and was trained from scratch for this project on made-up stores. It steers the hunt for thefts that take many steps, and it runs in your browser. It never decides what counts as a theft.
- **The fewest rules.** Smaller sets are ruled out first, and the screen shows which trick comes back without each rule. "Fewest" means against the tricks Ferret knows and the rules it can write.
- **A second guess.** The Auditor replays thousands of orders with every left-out safeguard switched back on, to see whether one of them would have caught something.
- **Every trick that works is remembered** and tried first on the next run.
- **Passes, not promises.** An agent reaches the store only through a pass that names its tools. Anything else is refused, and every request is logged.
- **Your approval is signed** with a key your browser makes and won't give out. It covers the exact store and the exact rules, so it can't be used on a store that has changed. It ties the approval to that browser's key, and accounts with sign-in are the next step for a store that several people run.
- **Same rules and same seed, same answer,** so a result can be repeated.
- **No key needed.** Everything above runs in your browser, and the screen says that no language model is connected.
- **With a key,** a language model turns a written store policy into rules, each beside the words it came from. Code checks that those words are really in the policy and that they contain every number in the rule. It also reads what the owner wants, and suggests tricks, which the engine tests. It can draft rules too when a run is allowed more calls. The default is Gemini 3.5 Flash-Lite, and any service that speaks the OpenAI chat format will do.

The full design is in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Results

Every store below was new to Ferret. "Blunt" is every safeguard on every rule, the strongest rival, with no agents and no search.

| Test | Leaky stores closed | Rules it took | What it covers |
|---|---|---|---|
| **Thefts that take many orders** | Ferret **60 of 60**, all proven. Blunt 60 of 60 | Ferret **137**, blunt 539 | 60 made-up stores with points, reward cards, gift cards and invitations |
| **Ordinary stores** | Ferret **35 of 38**, blunt 38 of 38 | Ferret **168**, blunt 318, on the 36 stores Ferret called fixed | 60 made-up stores, 22 of them safe, and no false alarms. 2 were left for the owner to decide, and 1 still leaks in a basket larger than its proof covers |
| **Stores written by an AI helper that had not seen the code** | Ferret **16 of 18**, blunt 18 of 18 | Ferret **33**, blunt 81, on the 16 Ferret fixed | 24 stores, 6 of them safe and left alone. 4 of 5 goals set beforehand were met |

The goal it missed: finding a theft at least as large as the helper's in 9 of 10 stores. It did in 12 of 18, and the repairs still stopped every one of the helper's thefts in the 16 stores it fixed.

| Also measured | Result | What it covers |
|---|---|---|
| Normal customers | **81,392 of 81,394** orders cost no more after the fix | Simulated orders inside each owner's own limit, in the first two tests |
| The trained network | **92.0%** of the best theft known, against 80.2%, 59.3% and 57.2% for three other ways to choose | 60 new stores, 20,000 tries each |
| Reading a messy written policy | **65 of 68 facts right**, 2 wrong. Text patterns without AI got 36 right, 17 wrong | 20 made-up policies kept aside for one test, Gemini 3.5 Flash-Lite |
| A real Vendure 3.9.0 server | **18 of 18** thefts worked before the rules, **0 of 18** after. **200 of 200** normal orders cost the same | One store, through Vendure's own checkout and refunds. The products, shoppers and card are simulated |

Full tables, with every miss and the older tests, are in [docs/NUMBERS.md](docs/NUMBERS.md).

**What Ferret adds over the blunt method.** Fewer rules, the trick behind each one, and a question to the owner when a rule would change what the store promised. Finding a leak is the easy half: random shoppers with the same number of tries find as many. Ferret also writes the rule, checks it on normal customers, and proves that nothing is left, up to the stated size. Whenever Ferret changes, it gets new test stores, so it is never graded on stores that shaped it.

**What the language model adds.** It does the reading. On 12 practice stores, the fixes came out the same with or without it: all 12 fixed, with 36 rules. Ferret's own search, network, prover and Fixer do that part.

**Who counts as normal.** Simulated customers whose orders keep the owner's promises. One thing does change for shoppers: someone who sends back the item that earned a discount may get a smaller refund. On the Trailhead sample that is 13.6% of simulated one-item returns, typically $6.33 less, and 1.9% are refused. The app shows this count before you approve.

Products, shoppers and orders are simulated, and the app says so beside its numbers.

## Run it

You need Node 22.18 or later.

```
npm ci
npm run dev          # the app, no key needed
npm test             # engine, search, prover, network, agents, approvals, server and command line
npm run typecheck
```

To use a language model, set `FERRET_MODEL_KEY` in the environment and start the server. Never commit the key. `.env.example` lists the other settings.

```
npm run build
npm start            # http://localhost:8787
```

With a key set, the store you type is sent to that server and to the model's provider. Without one, nothing leaves your browser. The live app has a key, so switch **Language model** off there to keep a run in your browser.

To repeat the numbers:

```
npm run bench -- 4001 60       # ordinary made-up stores, about 12 minutes
npm run bench -- deep 4101 60  # stores with long thefts, about 24 minutes
npm run bench:blind            # the helper's 24 stores, about 2 minutes
DEEP=1 npm run bench:heist -- 5001 5060  # about 25 minutes, the network against hand-written ways of choosing
npm run demo-numbers           # the sample stores in the app
npm run bench:catalog          # long catalogs
npm run bench:model            # what a language model adds, once a key is set
npm run bench:policy           # reading written policies, once a key is set
```

### Check a store file before a sale goes live

```
npm run ferret -- check examples/plainfield.ferret                  # no leak found, exits 0
npm run ferret -- check examples/trailhead.ferret                   # leaks, exits 1
npm run ferret -- fix examples/trailhead.ferret --out fixed.ferret  # writes a new file, never changes yours
npm run ferret -- record <downloaded record>                        # checks the signatures on past approvals

npm run ferret -- fix examples/trailhead.ferret --out fixed.ferret --proof proof.json
node check/run.js proof.json                                        # checks the proof without Ferret's code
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

`vendure/` starts a real [Vendure](https://github.com/vendurehq/vendure) 3.9.0 server, reads its five live promotions, carries out each leak through the store's own checkout and refund calls, installs the new rules and tries again. The products, shoppers and card are simulated. See [vendure/README.md](vendure/README.md).

```
cd vendure
npm ci
npm start
```

## Where things are

| Folder | What is in it |
|---|---|
| `src/core` | Store engine, rule language, promises, search, the prover, the long hunt and the network |
| `check` | The second program, which checks a downloaded proof by itself |
| `src/wall` | The orders hanging in the room, rung up again each time a rule changes |
| `src/agents` | The four agents, their passes and prompts, the run loop, the smallest set, memory, signed approvals, and the policy reader |
| `src/app` | Browser app: saved stores, the background worker, event stream |
| `src/screens` | What you see, drawn only from the run's events. `hall/` holds the 3D pictures |
| `server`, `api` | The model connection, and one API for plain Node or Vercel |
| `cli` | The `ferret` command |
| `examples` | Two store files, one that leaks and one that holds |
| `bench` | The test stores, what Ferret is compared with, and the results |
| `train` | How the network was trained, with the scripts |
| `vendure` | The run against a real store, and the guards installed there |
| `test` | Automated tests |

## Credits and license

Every library, font and tool is in [CREDITS.md](CREDITS.md). The code is under the [MIT license](LICENSE), except the `vendure/` folder, which is under [GPL-3.0-or-later](vendure/LICENSE) because it builds on Vendure.
