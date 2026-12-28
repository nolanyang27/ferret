# The blind test: goals

Written before the stores were. Ferret is frozen at commit `9a8ab8f`, and nothing in its engine, search, prover or Fixer changes between these goals and the result.

An AI helper that has not seen Ferret's code, its other stores or its results writes 24 stores by hand. For each one it writes down, before Ferret runs, whether the store can be robbed, the best theft it can find with the loss worked out by hand, and ten normal orders. It knows only the rule language and how the till adds up (`FORMAT.md`). The test runs once.

| | Goal |
|---|---|
| 1 | Ferret finds a theft at least as big as the helper's in 9 of 10 stores that can be robbed |
| 2 | In every store Ferret calls fixed, the helper's theft no longer takes $1 |
| 3 | None of the helper's normal orders costs more in a repaired store |
| 4 | Every store the helper calls safe is left alone, unless Ferret shows an order that really robs it |
| 5 | 9 of 10 stores end with a proof, and the second program agrees with every proof |

The first safe version of Ferret (commit `17765f7`) takes the same test in the same sitting. So does "every safeguard at once", the simple method that adds every kind of rule everywhere.

Where the helper's hand-worked loss and Ferret's till disagree, both numbers go in the result.
