/** Ten made-up policies to write and fix the policy reader on. Scores on these don't count. */
import type { Policy } from './types.ts';

export const PRACTICE: Policy[] = [
  {
    id: 'p1', store: `store "Fern & Fable"
product "Monstera" $48 plants
product "Snake Plant" $26 plants
product "Clay Pot" $14 pots
product "Plant Food" $9 care`,
    policy: `Hi all! Quick recap of what's running this month. Every Monstera goes home with a Clay Pot on us. If your basket hits a hundred dollars we knock fifteen bucks off. And newsletter folks can use GREEN10 for ten percent off the whole order (one use each please!). Delivery is a flat $8.`,
    answer: `shipping: $8
sale "a": buy 1 Monstera, get 1 Clay Pot free
sale "b": spend $100, get $15 off
code GREEN10: 10% off everything, once per shopper`,
  },
  {
    id: 'p2', store: `store "Northside Cycles"
product "City Bike" $540 bikes
product "Helmet" $65 safety
product "Bell" $12 accessories
product "Floor Pump" $39 tools`,
    policy: `PROMOTIONS
- Helmets: 20% off (was 15% until last week)
- Buy a City Bike, get a Bell free
- Free delivery on orders over $75, otherwise $10
RETURNS
30 days, unused, with receipt. Bikes that have been ridden can't come back.`,
    answer: `shipping: $10
sale "a": 20% off Helmet
sale "b": buy 1 City Bike, get 1 Bell free
sale "c": spend $75, get free shipping`,
  },
  {
    id: 'p3', store: `store "Loop Yarn Co"
product "Merino Skein" $22 yarn
product "Cotton Skein" $11 yarn
product "Bamboo Needles" $16 tools
product "Pattern Book" $30 books`,
    policy: `ok so for the points thing: you get 5 points for every dollar, and each point is worth a penny. if you return stuff the points for it go away again. yarn is 10% off when you spend at least 60 on yarn. thats it, no codes right now, the SPRING one is finished`,
    answer: `points: earn 5 per $1, worth 1 cents each, taken back on return
sale "a": spend $60 on any yarn, get 10% off any yarn`,
  },
  {
    id: 'p4', store: `store "Maple Street Toys"
product "Train Set" $88 sets
product "Puzzle" $18 games
product "Card Game" $13 games
product "$25 Gift Card" $25 gift card`,
    policy: `What happens if I refer a friend?
When someone you invited places a first order of $60 or more, we email you a $15 gift card. It's yours to keep, even if your friend sends the order back.

Do you have a frequent buyer program?
Yes, it's called Playtime Perks. Each time your spending reaches another $150 you receive a $15 gift card. If you return the purchases, we cancel the card.

Any deals on games?
Take 2 Puzzles and we'll add a Card Game at no charge.`,
    answer: `reward "Playtime Perks": every $150 spent, get a $15 gift card, taken back on return
referral: a new shopper spends $60, whoever invited them gets a $15 gift card, kept on return
sale "a": buy 2 Puzzle, get 1 Card Game free`,
  },
  {
    id: 'p5', store: `store "Harbor Tea"
product "Earl Grey" $12 tea
product "Sencha" $15 tea
product "Glass Teapot" $44 teaware
product "Tea Towel" $9 linen`,
    policy: `Staff note, please read!! The STEEP code takes $12 off once the order is at $80. Customers may use it as often as they like. The Glass Teapot is thirty percent off until we run out. DON'T give the student discount any more, we stopped that in the fall.`,
    answer: `code STEEP: spend $80, get $12 off
sale "a": 30% off Glass Teapot`,
  },
  {
    id: 'p6', store: `store "Bright Desk"
product "Notebook" $14 paper
product "Fountain Pen" $52 pens
product "Gel Pen" $4 pens
product "Desk Lamp" $70 lamps`,
    policy: `Our offers stack, so go wild. Anything in pens is a tenth off. Spend $90 altogether and a Notebook is included for nothing (one per order). Welcome code HELLO15 gives newcomers 15% off everything, a single time per customer. Shipping costs six dollars.`,
    answer: `shipping: $6
sale "a": 10% off any pens
sale "b": spend $90, get 1 Notebook free, once per order
code HELLO15: 15% off everything, once per shopper`,
  },
  {
    id: 'p7', store: `store "Paws & Co"
product "Dog Bed" $85 beds
product "Dry Food" $46 food
product "Treats" $11 food
product "Leash" $23 walks`,
    policy: `We price match local shops and gift wrap for free. Senior customers get a small discount at the till, ask us. Online: three bags of Dry Food gets you one Treats free. Reward points: 1 per dollar, 2 cents a point, and you keep them whatever happens.`,
    answer: `points: earn 1 per $1, worth 2 cents each, kept on return
sale "a": buy 3 Dry Food, get 1 Treats free`,
  },
  {
    id: 'p8', store: `store "Velvet Room Records"
product "New Vinyl" $32 vinyl
product "Used Vinyl" $12 vinyl
product "Turntable" $210 audio
product "Record Brush" $15 audio`,
    policy: `Spend $50 on vinyl and get 20% off vinyl. Buy a Turntable and get 25% off vinyl too. Orders of one hundred and twenty dollars ship free; everything else is $7 to ship. Codes: SIDEB = five dollars off, no minimum.`,
    answer: `shipping: $7
sale "a": spend $50 on any vinyl, get 20% off any vinyl
sale "b": buy 1 Turntable, get 25% off any vinyl
sale "c": spend $120, get free shipping
code SIDEB: $5 off`,
  },
  {
    id: 'p9', store: `store "Alder Outdoor"
product "Tent" $240 camping
product "Lantern" $35 camping
product "Wool Hat" $24 clothing
product "Rain Shell" $130 clothing`,
    policy: `From: owner
Re: Re: sale
Change of plan. Forget the 25% on camping I mentioned yesterday, make it 15%. The lantern with every tent stays as it is (free). Clothing: buy two Wool Hats, 10% off clothing. No code this time.`,
    answer: `sale "a": 15% off any camping
sale "b": buy 1 Tent, get 1 Lantern free
sale "c": buy 2 Wool Hat, get 10% off any clothing`,
  },
  {
    id: 'p10', store: `store "Copper Kettle"
product "Kettle" $89 kitchen
product "Mug" $12 kitchen
product "Apron" $30 linen
product "$50 Gift Card" $50 gift card`,
    policy: `Members of the Copper Club receive a ten dollar gift card for each hundred dollars they spend, and it stays with them if items are returned. Code COZY: spend $70 and an Apron is free. Holiday hours: closed on the 24th and 25th.`,
    answer: `reward "Copper Club": every $100 spent, get a $10 gift card, kept on return
code COZY: spend $70, get 1 Apron free`,
  },
];
