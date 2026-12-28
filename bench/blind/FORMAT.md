# Writing a store

A store is plain text, one line for each thing. Amounts are in dollars.

```
store "Corner Books"
product "Atlas" $60 books
product "Bookmark" $4 paper
product "$25 Gift Card" $25 gift card
shipping: $6
points: earn 5 per $1, worth 1 cents each, taken back on return
reward "Regulars": every $150 spent, get a $15 gift card, kept on return
referral: a new shopper spends $60, whoever invited them gets a $10 gift card, taken back on return
sale "Atlas week": buy 1 Atlas, get 2 Bookmark free
sale "Big order": spend $100, get $15 off
sale "Paper week": spend $20 on any paper, get 25% off any paper, once per order
sale "Free delivery": spend $75, get free shipping
code HELLO: 20% off everything, once per shopper
guard: on return, take back "Big order" if it is no longer earned
```

- Products: 4 to 8, each with a price and a one-word category. The category `gift card` makes it a gift card worth its price.
- `shipping`, `points`, `reward`, `referral` are optional, at most one line each. Points, reward and referral each end in `taken back on return` or `kept on return`.
- Points can be worth 1 or 2 cents each.
- A deal asks for `buy N Product`, `buy N any category`, `spend $X`, `spend $X on any category`, or nothing. It gives `N% off everything`, `N% off Product`, `N% off any category`, `$N off`, `N Product free`, `N any category free` or `free shipping`.
- Name products by their exact name, always in the singular. Every deal needs its own name.
- A deal can end in `once per order` and `once per shopper`. Use `once per shopper` only on codes.

## Safeguards a store may already have

```
guard: on return, take back "Deal" if it is no longer earned
guard: refuse a return that breaks "Deal" if the refund can't cover it
guard: "Deal" ignores gift cards
guard: "Deal" and "Other deal" can't be used together
guard: nobody gets more than 40% off what they keep
guard: gift cards can't be returned
guard: gift cards earn no points
guard: points already spent come out of the refund
guard: gift cards can't be bought with points or other gift cards
guard: reward cards go back when the spending behind them does
guard: reward cards can't be spent until the return window closes
guard: gift cards earn no reward cards
guard: accounts that pay with the same card count as one shopper
```

## How the till adds up

1. Sales come first, in the order they are written. Then codes, also in that order. All that apply are used together.
2. Each deal looks at the prices left after the deals before it. `spend $X` counts what is left to pay at that point, gift cards included. Percentages round to the nearest cent on each line of the receipt.
3. A `$N off` deal is spread over the items by price.
4. For a free item, the dearest matching items earn the deal and the cheapest are given away. No item does both. It repeats as often as the basket allows, unless it says `once per order`.
5. Shipping is added at the end, unless something makes it free. An order of only gift cards has no shipping.
6. Points are earned on what is paid for goods, not on shipping or on the part paid with points.
7. A shopper may pay with points and with gift cards they hold.
8. **Returns.** With no safeguard, a returned item pays back exactly what was paid for it, and nothing else on the receipt changes. Whatever was free stays free. Shipping comes back only when everything does.
9. A gift card that was bought can be returned if it wasn't spent.

## What the owner wants

Pick one to four:

- `earned_after_return`: a discount must still be earned by what the shopper keeps.
- `no_free_money`: nobody ends up with money, points, gift cards or goods for nothing.
- `max_off N`: nobody gets more than N% off the goods they keep.
- `one_each`: one person can't take a welcome twice from a second account.

A theft is any string of orders and returns that ends with the shopper paying less than an honest shopper pays for what they keep, or that breaks one of the owner's wishes. An honest shopper places the same orders without the things that came back, may leave out a code or save their points, and sends nothing back. The loss is the difference, where gift cards, points and reward cards still in hand count as money.
