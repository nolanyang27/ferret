# Ferret on a real store

This folder runs the whole loop against [Vendure](https://github.com/vendurehq/vendure) 3.9.0, an open-source shop server. Nothing here is needed by the main app.

```
cd vendure
npm ci
npm start
```

It takes about a minute on four cores and needs no key. It:

1. starts a Vendure server, sets up four products and three promotions with Vendure's own built-in deal types, and reads them back through the Admin API;
2. lets the agents find leaks and write guards;
3. starts fresh copies of the shop, some as it came and some with the guards installed (`refund-guard.ts`);
4. carries out every leak on both, through Vendure's own cart, checkout and refund calls;
5. rings up the same 200 normal orders on both, plus 200 odd ones, and compares each with what Ferret's engine predicted.

The result is written to `result.json`.

**What is simulated:** the products, the shoppers and the card. `ferret-test-card` takes and returns pretend money. Vendure, its prices, its promotions and its refund records are real.

**How the guards are installed:** `withRefundGuards` wraps the shop's payment handler, so the check runs inside Vendure's refund call, before money moves. What is left of the order is priced again by Vendure's own calculator. It can enforce "take back if no longer earned" and "refuse a return the refund can't cover". It stops with an error on any other kind of guard instead of skipping it.

**Licence:** Vendure is GPL-3.0-or-later. It is downloaded by npm and is not copied into this repository. Because the two files that import it (`shop.ts` and `refund-guard.ts`) are built on it, this folder is offered under GPL-3.0-or-later too.

**Two things the real store taught us:** Vendure rounds each line of a refund, so returning a whole order can add up to a cent more than was paid and then fails; the run sends back what is left of the payment instead, as staff would. And an early version of the guard kept $10 when an order came back in two parcels. The comparison with the real store caught it.


**Usage reports are off:** Vendure normally sends anonymous version and platform details to its makers. `shop.ts` turns that off.
