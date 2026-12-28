/** Made-up stores to try. Each is written in the rule language, exactly as an owner would type it. */
import { parseStore } from './language.ts';
import type { Intent, Store } from './types.ts';

export interface Sample { id: string; title: string; blurb: string; store: Store; intent: Intent }

const promise = (percent: number, words: string): Intent => ({
  words,
  promises: [{ type: 'earned_after_return', except: [] }, { type: 'no_free_money' }, { type: 'max_off', percent }],
});

const read = (text: string): Store => {
  const { store, problems } = parseStore(text);
  if (problems.length) throw new Error(`Sample "${store.name}", line ${problems[0]!.line}: ${problems[0]!.message}`);
  return store;
};

export const samples: Sample[] = [
  {
    id: 'trailhead',
    title: 'Trailhead Outfitters',
    blurb: 'An outdoor shop with two sales and a welcome code.',
    intent: promise(35, 'A discount must still be earned after a return, and nobody gets more than 35% off.'),
    store: read(`store "Trailhead Outfitters"
product "Trail Boots" $120 shoes
product "Wool Socks" $18 basics
product "Rain Jacket" $95 clothing
product "Field Cap" $28 clothing
product "Camp Mug" $16 gear
sale "Boots bring socks": buy 1 Trail Boots, get 1 Wool Socks free
sale "Big basket": spend $100, get $20 off
code WELCOME15: 15% off everything, once per shopper
`),
  },
  {
    id: 'mossgate',
    title: 'Moss Gate Garden',
    blurb: 'Sells seeds by the handful. Ferret\'s attack misses one theft here. The proof catches it.',
    intent: promise(50, 'A discount must still be earned after a return, and nobody gets more than half off.'),
    store: read(`store "Moss Gate Garden"
product "Raised Bed" $140 planters
product "Clay Pot" $9 planters
product "Seed Packet" $6 seeds
product "Pruning Shears" $34 tools
product "Work Gloves" $17 tools
sale "Spend and save": spend $75, get $11 off
sale "Shears bring seeds": buy 1 Pruning Shears, get 1 Seed Packet free
sale "Planter week": spend $80 on any planters, get 10% off any seeds
code WELCOME: 20% off everything, once per shopper
`),
  },
  {
    id: 'nightowl',
    title: 'Night Owl Coffee',
    blurb: 'The owner already added five safeguards. The big theft takes several orders and extra accounts.',
    intent: { ...promise(40, 'One welcome per person, and thanks are for money we keep.'), promises: [...promise(40, '').promises, { type: 'one_each' }] },
    store: read(`store "Night Owl Coffee"
product "Pour-over Kettle" $70 gear
product "Burr Grinder" $95 gear
product "Bean Crate" $48 coffee
product "Sampler Box" $26 coffee
product "Night Owl Mug" $16 gear
product "$50 Gift Card" $50 gift card
points: earn 5 per $1, worth 1 cents each, taken back on return
reward "Night Shift": every $150 spent, get a $15 gift card, taken back on return
referral: a new shopper spends $60, whoever invited them gets a $15 gift card, taken back on return
sale "Slow Sunday": spend $100, get $15 off
code FIRSTCUP: 15% off everything, once per shopper
guard: on return, take back "Slow Sunday" if it is no longer earned
guard: refuse a return that breaks "Slow Sunday" if the refund can't cover it
guard: "Slow Sunday" ignores gift cards
guard: "FIRSTCUP" ignores gift cards
guard: nobody gets more than 40% off what they keep
`),
  },
  {
    id: 'juniper',
    title: 'Juniper Street Gifts',
    blurb: 'Sells gift cards, takes a code, and ships free over $75.',
    intent: promise(50, 'Gift cards are money. Nobody should get money for less than it is worth.'),
    store: read(`store "Juniper Street Gifts"
product "Linen Shirt" $64 clothing
product "Market Tote" $38 bags
product "Stoneware Mug" $22 home
product "Candle Box" $30 home
product "$50 Gift Card" $50 gift card
shipping: $7
sale "Free delivery": spend $75, get free shipping
code SAVE25: spend $100, get $25 off
`),
  },
  {
    id: 'harbor',
    title: 'Harbor Club',
    blurb: 'A points program where points can be spent right away.',
    intent: promise(60, 'If the goods come back, the points come back.'),
    store: read(`store "Harbor Club"
product "Deck Shoes" $88 shoes
product "Canvas Jacket" $140 clothing
product "Striped Shirt" $42 clothing
product "Rope Tote" $34 bags
points: earn 10 per $1, worth 1 cents each, taken back on return
sale "Shirt pair": buy 2 Striped Shirt, get 25% off any clothing
`),
  },
  {
    id: 'plainfield',
    title: 'Plainfield Goods',
    blurb: 'Simple rules that hold up. Ferret should leave it alone.',
    intent: promise(40, 'A discount must still be earned after a return.'),
    store: read(`store "Plainfield Goods"
product "Work Boots" $135 shoes
product "Thermal Socks" $14 basics
product "Barn Jacket" $110 clothing
product "Knit Hat" $24 clothing
shipping: $5
sale "Jacket week": 20% off Barn Jacket
code HELLO10: 10% off everything, once per shopper
`),
  },
  {
    id: 'lastcall',
    title: 'Last Call Outlet',
    blurb: 'A clearance rule that breaks the owner\'s own limit.',
    intent: promise(50, 'Never go below half price.'),
    store: read(`store "Last Call Outlet"
product "Court Shoes" $70 shoes
product "Track Jacket" $80 clothing
product "Crew Socks" $10 basics
product "Gym Bag" $45 bags
sale "Clearance": 60% off Court Shoes
sale "Three socks": buy 2 Crew Socks, get 1 Crew Socks free
`),
  },
];
