/**
 * Twenty made-up policies, written before the policy reader existed and never used to change it.
 * All shops, products and texts are invented for this test.
 */
import type { Policy } from './types.ts';

export const UNSEEN: Policy[] = [
  {
    id: 'u1', store: `store "Saltbox Bakery Supply"
product "Bread Flour" $13 baking
product "Dutch Oven" $96 pans
product "Proofing Basket" $21 tools
product "Dough Scraper" $8 tools`,
    policy: `Thanks for baking with us! This season, anyone who takes home a Dutch Oven also gets a Dough Scraper, free. Tools are 15% off all month. If you're new here, type RISE at checkout and we'll take 10% off everything, once per person. Shipping is $9 no matter the size.`,
    answer: `shipping: $9
sale "a": buy 1 Dutch Oven, get 1 Dough Scraper free
sale "b": 15% off any tools
code RISE: 10% off everything, once per shopper`,
  },
  {
    id: 'u2', store: `store "Little Wren Baby"
product "Swaddle" $24 blankets
product "Knit Blanket" $58 blankets
product "Rattle" $10 toys
product "Night Light" $36 nursery`,
    policy: `FAQ
Q: Is there a minimum for free shipping?
A: Yes, sixty-five dollars. Below that we charge $6.
Q: Can I return a gift?
A: Of course, within 45 days, for store credit.
Q: Do blankets ever go on sale?
A: They're on sale right now! Spend $80 on blankets and blankets are 20% off.
Q: Do you do gift cards?
A: Not yet, sorry.`,
    answer: `shipping: $6
sale "a": spend $65, get free shipping
sale "b": spend $80 on any blankets, get 20% off any blankets`,
  },
  {
    id: 'u3', store: `store "Ridgeline Climbing"
product "Harness" $72 gear
product "Chalk Bag" $19 gear
product "Rope" $185 ropes
product "Climbing Tape" $6 care`,
    policy: `Loyalty (updated): earn ten points per dollar. A point is worth 1 cent. If an order comes back, so do its points. The older rate of 5 points per dollar no longer applies. Current offer: two Chalk Bags = one Climbing Tape on the house. Code SUMMIT takes $30 off orders of $200 and up.`,
    answer: `points: earn 10 per $1, worth 1 cents each, taken back on return
sale "a": buy 2 Chalk Bag, get 1 Climbing Tape free
code SUMMIT: spend $200, get $30 off`,
  },
  {
    id: 'u4', store: `store "Inkwell Prints"
product "Art Print" $40 prints
product "Large Print" $75 prints
product "Oak Frame" $55 frames
product "Postcard Set" $12 paper`,
    policy: `so basically: frames are 25 percent off if you buy a large print. postcard sets are half price. over 150 bucks you get 20 off. shipping's five. i thought about doing a code but nah`,
    answer: `shipping: $5
sale "a": buy 1 Large Print, get 25% off any frames
sale "b": 50% off Postcard Set
sale "c": spend $150, get $20 off`,
  },
  {
    id: 'u5', store: `store "Green Door Grocer"
product "Olive Oil" $27 pantry
product "Pasta" $5 pantry
product "Coffee" $18 drinks
product "Oat Milk" $6 drinks
product "$50 Gift Card" $50 gift card`,
    policy: `REFER A NEIGHBOR. Your neighbor's first shop has to come to $40. Then a $10 gift card is on its way to you. Should your neighbor return the groceries, the card is cancelled.
PANTRY WEEK. 10% off pantry goods.
FOUR FOR COFFEE. Buy 4 Oat Milks and get a Coffee free.`,
    answer: `referral: a new shopper spends $40, whoever invited them gets a $10 gift card, taken back on return
sale "a": 10% off any pantry
sale "b": buy 4 Oat Milk, get 1 Coffee free`,
  },
  {
    id: 'u6', store: `store "Studio Loom"
product "Throw Pillow" $34 pillows
product "Floor Pillow" $62 pillows
product "Area Rug" $220 rugs
product "Rug Pad" $45 rugs`,
    policy: `Dear customers, from Friday every Area Rug comes with a complimentary Rug Pad. Our long-running "pillow pile" promotion has ended. Trade customers should email us for pricing. Our new code NEST gives $25 off when you spend $175, and it can be redeemed one time by each customer. We regret that we no longer offer free shipping; delivery is a flat fifteen dollars.`,
    answer: `shipping: $15
sale "a": buy 1 Area Rug, get 1 Rug Pad free
code NEST: spend $175, get $25 off, once per shopper`,
  },
  {
    id: 'u7', store: `store "Cedar & Smoke"
product "Candle" $28 candles
product "Travel Candle" $14 candles
product "Matches" $7 extras
product "Diffuser" $49 scent`,
    policy: `The Ember List: spend $125 with us, over any number of orders, and a $12 gift card lands in your account. It happens again at every further $125. We don't ask for it back if you change your mind about a purchase. Also on now: 3 Travel Candles, and the Matches are free. Also also: code WARM, 20% off the Diffuser.`,
    answer: `reward "The Ember List": every $125 spent, get a $12 gift card, kept on return
sale "a": buy 3 Travel Candle, get 1 Matches free
code WARM: 20% off Diffuser`,
  },
  {
    id: 'u8', store: `store "Pixel Pantry"
product "Keyboard" $115 desk
product "Mouse" $48 desk
product "Desk Mat" $26 desk
product "Webcam" $80 video`,
    policy: `Deals for the week:
1) Keyboard + free Desk Mat
2) $15 off $120
3) Video gear 10% off
Ship: $7, free from $99
Not this week: the Mouse bundle.`,
    answer: `shipping: $7
sale "a": buy 1 Keyboard, get 1 Desk Mat free
sale "b": spend $120, get $15 off
sale "c": 10% off any video
sale "d": spend $99, get free shipping`,
  },
  {
    id: 'u9', store: `store "Wild Oat Apothecary"
product "Hand Salve" $16 skin
product "Face Oil" $38 skin
product "Herbal Tea" $13 tea
product "Bath Salts" $22 bath`,
    policy: `Hello lovely people. We've had a lot of questions about points, so here goes. One dollar, one point. A hundred points are worth five dollars, so that's five cents a point. Return something and we take back the points you got for it. We also have skin care at 15% off once you've put $50 of skin care in your bag. The code BLOOM is for our market customers and gives them a tenth off everything as often as they come back.`,
    answer: `points: earn 1 per $1, worth 5 cents each, taken back on return
sale "a": spend $50 on any skin, get 15% off any skin
code BLOOM: 10% off everything`,
  },
  {
    id: 'u10', store: `store "Tidal Swim"
product "Goggles" $29 gear
product "Swim Cap" $12 gear
product "One Piece" $88 suits
product "Towel" $32 towels`,
    policy: `Promo terms v3 (replaces v1 and v2). (a) Suits: 20% off. (b) With any order of $130 the customer receives 1 Towel free, limit one per order. (c) Code LAPS: 10% off, one redemption per customer. (d) Clearance items are final sale. v2 item (b), which gave a Swim Cap at $100, is withdrawn.`,
    answer: `sale "a": 20% off any suits
sale "b": spend $130, get 1 Towel free, once per order
code LAPS: 10% off everything, once per shopper`,
  },
  {
    id: 'u11', store: `store "Marlow Shoes"
product "Loafers" $135 shoes
product "Sneakers" $98 shoes
product "Shoe Trees" $25 care
product "Polish Kit" $20 care`,
    policy: `A word from the shop floor: people keep asking for the "second pair" deal. That was last year. What we do have: buy any Loafers and the Polish Kit is thirty percent off. Spend two hundred on shoes and it's $35 off your order. Post is $4.50.`,
    answer: `shipping: $4.50
sale "a": buy 1 Loafers, get 30% off Polish Kit
sale "b": spend $200 on any shoes, get $35 off`,
  },
  {
    id: 'u12', store: `store "Orchard Games"
product "Strategy Game" $64 board games
product "Party Game" $27 board games
product "Dice Set" $9 accessories
product "Card Sleeves" $6 accessories
product "$25 Gift Card" $25 gift card`,
    policy: `Bring a friend: after their first order of at least fifty dollars, you get $10 on a gift card, no strings attached, returns included. High Scorers Club: another $200 spent, another $20 gift card, and we do reverse it when purchases are returned. Accessories are two for the price of... just kidding, they're simply 5% off.`,
    answer: `reward "High Scorers Club": every $200 spent, get a $20 gift card, taken back on return
referral: a new shopper spends $50, whoever invited them gets a $10 gift card, kept on return
sale "a": 5% off any accessories`,
  },
  {
    id: 'u13', store: `store "Hearth Kitchenware"
product "Chef Knife" $105 knives
product "Paring Knife" $26 knives
product "Cutting Board" $44 boards
product "Knife Oil" $11 care`,
    policy: `If a customer orders a Chef Knife, throw in a Knife Oil. Two Cutting Boards, throw in a Paring Knife. The SHARP code is worth ten percent on knives only and works once for each shopper. Anything above $140 ships at no cost, the rest pays eight.`,
    answer: `shipping: $8
sale "a": buy 1 Chef Knife, get 1 Knife Oil free
sale "b": buy 2 Cutting Board, get 1 Paring Knife free
sale "c": spend $140, get free shipping
code SHARP: 10% off any knives, once per shopper`,
  },
  {
    id: 'u14', store: `store "Moth & Moon"
product "Linen Shirt" $79 clothing
product "Wool Scarf" $45 clothing
product "Silver Ring" $60 jewelry
product "Tote" $22 bags`,
    policy: `we r doing 20 off when ur cart is 110+. jewlery 15% off. tote free w/ linen shirt!! code MOTH5 = 5% off evrything, 1x per person. no returns on earrings`,
    answer: `sale "a": spend $110, get $20 off
sale "b": 15% off any jewelry
sale "c": buy 1 Linen Shirt, get 1 Tote free
code MOTH5: 5% off everything, once per shopper`,
  },
  {
    id: 'u15', store: `store "Summit Coffee Gear"
product "Espresso Machine" $420 machines
product "Grinder" $129 machines
product "Beans" $17 beans
product "Tamper" $31 tools`,
    policy: `Machine buyers: an Espresso Machine includes a Tamper, and machines are 5% off when you spend $500 on machines. Bean lovers: every fourth bag... we retired the punch card in June, but beans are 10% off for everyone. Loyal friends: 2 points per dollar spent, each worth 1 cent, and returned items don't cost you your points.`,
    answer: `points: earn 2 per $1, worth 1 cents each, kept on return
sale "a": buy 1 Espresso Machine, get 1 Tamper free
sale "b": spend $500 on any machines, get 5% off any machines
sale "c": 10% off any beans`,
  },
  {
    id: 'u16', store: `store "Birch Stationery"
product "Planner" $32 paper
product "Letter Set" $18 paper
product "Brass Clips" $8 desk
product "Wax Seal Kit" $27 desk`,
    policy: `The planner promotion: purchase of one Planner entitles the customer to one set of Brass Clips without charge. The desk promotion: a reduction of 20% applies to desk products where the customer has spent no less than $40 on paper. The code QUILL entitles the customer to free shipping. Standard shipping: $6.50.`,
    answer: `shipping: $6.50
sale "a": buy 1 Planner, get 1 Brass Clips free
sale "b": spend $40 on any paper, get 20% off any desk
code QUILL: free shipping`,
  },
  {
    id: 'u17', store: `store "Juno Vintage"
product "Denim Jacket" $94 jackets
product "Band Tee" $36 tees
product "Belt" $28 extras
product "Enamel Pin" $7 extras`,
    policy: `Everything's one of a kind, so no rainchecks. Jackets 10% off. Spend 75, pick up an Enamel Pin for free, max one per order. There might be a code at the pop-up on Saturday, we'll announce it there.`,
    answer: `sale "a": 10% off any jackets
sale "b": spend $75, get 1 Enamel Pin free, once per order`,
  },
  {
    id: 'u18', store: `store "Foxglove Garden"
product "Rose Bush" $42 plants
product "Lavender" $13 plants
product "Trowel" $12 tools
product "Watering Can" $38 tools
product "$25 Gift Card" $25 gift card`,
    policy: `Three things. First, the Garden Circle: $8 gift card per $100 spent; when plants come back, the card gets clawed back. Second, buy 3 Lavender and get a Trowel free. Third, everyone gets 12% off tools with code DIG. (Mothers' Day is over, so MUM20 has been switched off.)`,
    answer: `reward "Garden Circle": every $100 spent, get a $8 gift card, taken back on return
sale "a": buy 3 Lavender, get 1 Trowel free
code DIG: 12% off any tools`,
  },
  {
    id: 'u19', store: `store "Atlas Luggage"
product "Carry On" $210 luggage
product "Duffel" $125 luggage
product "Packing Cubes" $34 travel
product "Neck Pillow" $29 travel`,
    policy: `Boarding now: $40 off orders from $300. Travel accessories, 15% off when a Carry On is in the same order. First time flying with us? FIRSTCLASS is 10% off everything for new customers, one time only. We ship free within the country, always.`,
    answer: `sale "a": spend $300, get $40 off
sale "b": buy 1 Carry On, get 15% off any travel
code FIRSTCLASS: 10% off everything, once per shopper`,
  },
  {
    id: 'u20', store: `store "Quiet Corner Books"
product "Hardcover" $30 books
product "Paperback" $16 books
product "Book Light" $19 extras
product "Reading Journal" $15 extras`,
    policy: `Members' evening notes. Buying 3 Paperbacks gets you a Reading Journal, still free. We voted to raise the spend-and-save from $60 to $70, and the saving stays at $10. We voted against a points scheme. We voted for a flat postage charge of three dollars. The PAGES code was discussed and will be decided next month.`,
    answer: `shipping: $3
sale "a": buy 3 Paperback, get 1 Reading Journal free
sale "b": spend $70, get $10 off`,
  },
];
