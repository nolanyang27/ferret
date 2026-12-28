# Ferret on a real store

This folder runs the whole loop against [Vendure](https://github.com/vendurehq/vendure) 3.9.0, an open-source shop server. Nothing here is needed by the main app.

```
cd vendure
npm ci
npm start
```

It takes about two minutes on four cores and needs no key. It:

1. starts a Vendure server, sets up twelve products and five promotions with Vendure's own built-in deal types, and reads them back through the Admin API;
2. lets the agents find leaks and write guards;
3. starts fresh copies of the shop, some as it came and some with the guards installed (`refund-guard.ts`);
4. carries out every leak on both, through Vendure's own cart, checkout and refund calls;
5. rings up the same 200 normal orders on both, plus 200 odd ones, and compares each with what Ferret's engine predicted.

The result is written to `result.json`.

**What is simulated:** the products, the shoppers and the card. `ferret-test-card` takes and returns pretend money. Vendure, its prices, its promotions and its refund records are real.

**How the guards are installed:**

- `refund-guard.ts` wraps the shop's payment handler, so the check runs inside Vendure's refund call, before money moves. What is left of the order is priced again by Vendure's own calculator. It enforces "take back if no longer earned" and "refuse a return the refund can't cover".
- `checkout-guards.ts` adds the owner's limit as a promotion that always runs last, and gives part of the last deals back when together they go too far. The refund call holds what is kept to the same limit.
- With "accounts that pay with the same card count as one shopper", a payment is declined when its code is meant for once per customer and the same card already used it from another account. The test shopper then takes the code off and pays the normal price. A real shop would compare the card number's fingerprint from its payment company; here the simulated card carries a made-up one.

It stops with an error on any other kind of guard instead of skipping it.

**Licence:** Vendure is GPL-3.0-or-later. It is downloaded by npm and is not copied into this repository. Because the files that import it (`shop.ts`, `refund-guard.ts` and `checkout-guards.ts`) are built on it, this folder is offered under GPL-3.0-or-later too.

**Two things the real store taught us:** Vendure rounds each line of a refund, so returning a whole order can add up to a cent more than was paid and then fails; the run sends back what is left of the payment instead, as staff would. And an early version of the guard kept $10 when an order came back in two parcels. The comparison with the real store caught it.


**Usage reports are off:** Vendure normally sends anonymous version and platform details to its makers. `shop.ts` turns that off.
