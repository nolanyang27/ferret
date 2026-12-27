# Credits

Checked against `package.json`, the installed packages' own license fields and `design/DESIGN.md` on December 27, 2026. Check again after the freeze.

## In the app people use

| What | Version | License | Used for |
|---|---|---|---|
| [React](https://react.dev) and React DOM | 19.3.1 | MIT | The screens |
| Scheduler (comes with React DOM) | 0.28.0 | MIT | React's timing |
| [Archivo](https://github.com/Omnibus-Type/Archivo) typeface | variable, Latin | SIL Open Font License 1.1, copyright 2020 The Archivo Project Authors | All text. The license is in `src/screens/fonts/OFL.txt` |
| [Gemini 3.5 Flash-Lite](https://ai.google.dev/gemini-api/docs/models/gemini-3.5-flash-lite), Google, only when a key is set | `gemini-3.5-flash-lite` | Google's Gemini API terms. Not part of this repository | The model connection's default setting, for reading the owner's words, suggesting plans and writing rules. Not used for any result here |

The server uses Node's own modules and no libraries.

## For building and testing

| What | Version | License |
|---|---|---|
| [TypeScript](https://www.typescriptlang.org) | 7.1.2 | Apache-2.0 |
| [Vite](https://vite.dev) | 8.4.6 | MIT |
| @vitejs/plugin-react | 6.4.0 | MIT |
| [Vitest](https://vitest.dev) | 5.1.2 | MIT |
| [Playwright](https://playwright.dev) (playwright-core) | 1.66.1 | Apache-2.0 |
| DefinitelyTyped types for Node, React and React DOM | see `package-lock.json` | MIT |
| [axe-core](https://github.com/dequelabs/axe-core), accessibility checks during design | 4.14.1 | MPL-2.0 |

## In the `vendure/` folder only

Downloaded by npm when you run it. None of it is copied into this repository or used by the app.

| What | Version | License |
|---|---|---|
| [Vendure](https://github.com/vendurehq/vendure) core and testing packages | 3.9.0 | GPL-3.0-or-later |
| graphql | 16.15.0 | MIT |
| graphql-tag | 2.13.0 | MIT |
| [sql.js](https://github.com/sql-js/sql.js) | 1.17.0 | MIT |
| tsx, TypeScript | 4.23.16, 5.9.3 | MIT, Apache-2.0 |

The files in that folder are offered under GPL-3.0-or-later too (`vendure/LICENSE`).

## Made for this project

- The ferret mark, product drawings and bag are original SVG, drawn for this project in December 2026.
- The sample stores, their products and their prices are made up. Any likeness to a real shop is accidental.
- No starter template was used.
- No outside dataset is used. Customers and orders are simulated.

## Ideas and facts this draws on

- [x17.ai](https://x17.ai/), which attacks online stores for promotion, pricing and return exploits, is the closest product found.
- CouponFence's article on [returns that keep their discount](https://couponfence.com/blog/partial-return-discount-clawback/) explains the problem on Shopify.
- National Retail Federation and Happy Returns, [2025 returns figures](https://nrf.com/media-center/press-releases/consumers-expected-to-return-nearly-850-billion-in-merchandise-in-2025).
- Adobe, [2026 holiday forecast](https://news.adobe.com/news/2026/09/adobe-us-holiday-shopping-season-to-hit-record).
