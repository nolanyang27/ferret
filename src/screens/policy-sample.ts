import type { PolicySample } from './policy-types';

/**
 * A made-up store and policy, and the model's own answer to it, saved as it came. Copied from
 * model-test/recordings/u6.json, one of 20 policies the model had never seen. Never edit the reading by hand.
 */
export const POLICY_SAMPLE: PolicySample = {
  store: `store "Studio Loom"
product "Throw Pillow" $34 pillows
product "Floor Pillow" $62 pillows
product "Area Rug" $220 rugs
product "Rug Pad" $45 rugs`,
  policy: "Dear customers, from Friday every Area Rug comes with a complimentary Rug Pad. Our long-running \"pillow pile\" promotion has ended. Trade customers should email us for pricing. Our new code NEST gives $25 off when you spend $175, and it can be redeemed one time by each customer. We regret that we no longer offer free shipping; delivery is a flat fifteen dollars.",
  promises: [{ type: 'earned_after_return', except: [] }, { type: 'max_off', percent: 50 }, { type: 'no_free_money' }],
  recorded: {
    model: 'gemini-3.5-flash-lite', at: '2026-12-28T00:04:21.104Z', ms: 4223,
    reading: {
      "lines": [
        {
          "line": "shipping: $15",
          "quotes": [
            "We regret that we no longer offer free shipping; delivery is a flat fifteen dollars."
          ]
        },
        {
          "line": "sale \"Area Rug promotion\": buy 1 Area Rug, get 1 Rug Pad free",
          "quotes": [
            "from Friday every Area Rug comes with a complimentary Rug Pad."
          ]
        },
        {
          "line": "code NEST: spend $175, get $25 off, once per shopper",
          "quotes": [
            "Our new code NEST gives $25 off when you spend $175, and it can be redeemed one time by each customer."
          ]
        }
      ],
      "leftOut": [
        {
          "quote": "Our long-running \"pillow pile\" promotion has ended.",
          "why": "ended"
        },
        {
          "quote": "Trade customers should email us for pricing.",
          "why": "trade pricing rule"
        }
      ],
      "refused": []
    },
  },
};

/** The test this model took before anyone saw the answers: model-test/RESULTS.md. */
export const POLICY_TEST = { policies: 20, facts: 68, right: 65, wrong: 2 };
