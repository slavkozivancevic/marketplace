# Changelog

## [0.3.1](https://github.com/slavkozivancevic/marketplace/compare/v0.3.0...v0.3.1) (2026-12-19)


### Bug Fixes

* storefront slug lookups seek the (locale, slug) index instead of reading every translation row, and DEPLOYMENT.md gets a database restore runbook ([#75](https://github.com/slavkozivancevic/marketplace/issues/75)) ([f62a458](https://github.com/slavkozivancevic/marketplace/commit/f62a4585cd67574acac42db328316d6e3588fb96))


### Build & Maintenance

* a SlowQueries alarm fires when slow queries stay at 25 or more per 15 minutes for half an hour, so a regressed query plan on a busy page is caught before a complaint - one more alarm on the existing metric, 9 of the free 10 ([#77](https://github.com/slavkozivancevic/marketplace/issues/77)) ([ca9d37b](https://github.com/slavkozivancevic/marketplace/commit/ca9d37be599ef066120a9519fa9d194f5d73d9ea))
* build, CI and previews run on Node 24, the same runtime the Lambdas already use ([#72](https://github.com/slavkozivancevic/marketplace/issues/72)) ([63f8dcf](https://github.com/slavkozivancevic/marketplace/commit/63f8dcf4514a9389b404f372bb7484a263a0c265))
* product video processing streams the upload from S3 straight to disk instead of holding the whole file in memory twice, so a 50 MB video uses ~64 KB of Lambda memory instead of ~100 MB ([#74](https://github.com/slavkozivancevic/marketplace/issues/74)) ([0b7d0a6](https://github.com/slavkozivancevic/marketplace/commit/0b7d0a638e5e1408f9c4af6a53658588106113a1))
* the anyLocaleSlug plan tests seed a catalogue and ANALYZE it, so the planner chooses as it does in production instead of flipping a coin on empty tables ([#76](https://github.com/slavkozivancevic/marketplace/issues/76)) ([365b49d](https://github.com/slavkozivancevic/marketplace/commit/365b49d4ec16336f02bfad02af87140d24602509))

## [0.3.0](https://github.com/slavkozivancevic/marketplace/compare/v0.2.0...v0.3.0) (2026-12-05)


### Features

* **chat:** full-page inbox at /messages, one socket for drawer and page ([#23](https://github.com/slavkozivancevic/marketplace/issues/23)) ([74e92ef](https://github.com/slavkozivancevic/marketplace/commit/74e92efae53036fd17997f8113c15488cf59a8c0))
* **chat:** pick many conversations and messages, reply with a quote, mark read or unread, scroll into older history ([#38](https://github.com/slavkozivancevic/marketplace/issues/38)) ([1e88f36](https://github.com/slavkozivancevic/marketplace/commit/1e88f36164aaf9aa31b9a55bd4d3769dc148d958))
* **chat:** show when the other side is typing, without moving the page under you ([#19](https://github.com/slavkozivancevic/marketplace/issues/19)) ([d487d5e](https://github.com/slavkozivancevic/marketplace/commit/d487d5e09fd3ff9351ab844d3373314dee001852))
* demo sign-in returns where you were, WhatsApp-style chat actions, no image counter on cards ([#36](https://github.com/slavkozivancevic/marketplace/issues/36)) ([dbfbff7](https://github.com/slavkozivancevic/marketplace/commit/dbfbff7be43f2b8d92a2521b4914b51b33efab66))
* **demo:** one-click public demo accounts, view-only seller and admin, cheaper build ([#25](https://github.com/slavkozivancevic/marketplace/issues/25)) ([3263342](https://github.com/slavkozivancevic/marketplace/commit/3263342de4515541f9c94dee94780dd9c13ce1a8))
* **infra:** grant Grafana Cloud read-only CloudWatch access ([#7](https://github.com/slavkozivancevic/marketplace/issues/7)) ([47a83a2](https://github.com/slavkozivancevic/marketplace/commit/47a83a2db816eee7fe04789827ff8feb072ebf2f))
* **money:** store one exact amount per currency and stop prices drifting ([#14](https://github.com/slavkozivancevic/marketplace/issues/14)) ([739bdea](https://github.com/slavkozivancevic/marketplace/commit/739bdea31c5e54de8675bbc5ae2d7a4594365cd6))
* **observability:** request-scoped logging, CloudWatch metrics and alarms ([#6](https://github.com/slavkozivancevic/marketplace/issues/6)) ([60fdaf6](https://github.com/slavkozivancevic/marketplace/commit/60fdaf6b01d6d1a3a08312c4e558fe97db556266))
* **orders:** one sub-order per seller, and refunds that close the books exactly ([#16](https://github.com/slavkozivancevic/marketplace/issues/16)) ([59b4935](https://github.com/slavkozivancevic/marketplace/commit/59b4935812f28fe48f73fa8b2ca8f01fa93f593a))
* **pricing:** a price calendar you can read without a legend ([#27](https://github.com/slavkozivancevic/marketplace/issues/27)) ([0538bac](https://github.com/slavkozivancevic/marketplace/commit/0538bac348fbb6ad97f95f012cf5a8dd9640349a))
* **pricing:** scheduled and per-country price rules with Omnibus-safe strike-through, plus one scrollbar everywhere ([#24](https://github.com/slavkozivancevic/marketplace/issues/24)) ([7a72a80](https://github.com/slavkozivancevic/marketplace/commit/7a72a806adcc442ad7671a43826ce28ef7c30dd0))
* product warranty and origin, full loading-skeleton coverage ([#12](https://github.com/slavkozivancevic/marketplace/issues/12)) ([1f67617](https://github.com/slavkozivancevic/marketplace/commit/1f676176ab02d96b5a8cde6cec2049073d17b951))
* **storefront:** seller delivery and return promises, cart page, trust points, resilient images ([#22](https://github.com/slavkozivancevic/marketplace/issues/22)) ([dba5550](https://github.com/slavkozivancevic/marketplace/commit/dba5550134bb0c804bf021905f13e440703961b3))
* **ui:** real products on the landing page, hover that works on touch, presence in chat ([#20](https://github.com/slavkozivancevic/marketplace/issues/20)) ([2aef194](https://github.com/slavkozivancevic/marketplace/commit/2aef194fb435b58d5554ad2c243920bab4427895))


### Bug Fixes

* a product page and quick-add open on the first color and size in the order the buyer reads them, so the gallery starts at its first photo ([#55](https://github.com/slavkozivancevic/marketplace/issues/55)) ([61bfc58](https://github.com/slavkozivancevic/marketplace/commit/61bfc580e26b318e50a91fc325f15af128113d03))
* **admin:** refuse deletes that lose data, unify confirmation dialogs ([#18](https://github.com/slavkozivancevic/marketplace/issues/18)) ([3724419](https://github.com/slavkozivancevic/marketplace/commit/3724419326f803f79be73f0f5baa0b884e8735ff))
* **audit:** an ordinary payout no longer says it netted 0,00 against the COD balance ([#41](https://github.com/slavkozivancevic/marketplace/issues/41)) ([3ffaf07](https://github.com/slavkozivancevic/marketplace/commit/3ffaf071a0b48e6122c7412542862d6ccede85e8))
* **audit:** COD netting reads in words, old fee rows show their currency, and every truncated table cell shows its full text on hover and long press ([#42](https://github.com/slavkozivancevic/marketplace/issues/42)) ([aed9d5a](https://github.com/slavkozivancevic/marketplace/commit/aed9d5a1a2e12d1b918f0851331d587d7c939147))
* **chat:** a conversation you deleted comes back to your inbox with the next message ([#37](https://github.com/slavkozivancevic/marketplace/issues/37)) ([d0a5f43](https://github.com/slavkozivancevic/marketplace/commit/d0a5f43bb93c2bf4b71e3feb3928bc381682715e))
* **chat:** on a phone the emoji bar opens with the held press and lives exactly as long as that selection, and a deleted account reads "Deleted account" everywhere and is never found by its old name ([#49](https://github.com/slavkozivancevic/marketplace/issues/49)) ([7739229](https://github.com/slavkozivancevic/marketplace/commit/7739229d9e519c2d8456e5d5ce59cb6c444c0baf))
* **chat:** one tap on an emoji reacts after a held press on a phone, and typing "Deleted account" in the inbox search finds conversations with deleted accounts ([#50](https://github.com/slavkozivancevic/marketplace/issues/50)) ([65fb411](https://github.com/slavkozivancevic/marketplace/commit/65fb4113e7f822051a100550ecee230c3da33eb0))
* **chat:** reactions work while a message is selected, every message and conversation action lives in the selection bar, a message shows on hover that a click selects it, and the header keeps one height and position in every state ([#48](https://github.com/slavkozivancevic/marketplace/issues/48)) ([4025bcd](https://github.com/slavkozivancevic/marketplace/commit/4025bcd9945126807bd2ce284c7c8f3c07a78c4b))
* **chat:** remove a staged file on touch, keep the newest message clear of the file panel, and keep the chat above the phone keyboard ([#39](https://github.com/slavkozivancevic/marketplace/issues/39)) ([30f1afd](https://github.com/slavkozivancevic/marketplace/commit/30f1afd8c6e38944c42b2dfbe5677b2d36bb1b39))
* **chat:** unread badge belongs to the account that collected it ([#32](https://github.com/slavkozivancevic/marketplace/issues/32)) ([e668e28](https://github.com/slavkozivancevic/marketplace/commit/e668e28efddebcec8f7d53c03e83eb9507a0ea4c))
* demo seller and admin only look, chat and demo hardening, image counter in every gallery ([#35](https://github.com/slavkozivancevic/marketplace/issues/35)) ([9400adb](https://github.com/slavkozivancevic/marketplace/commit/9400adb6ac48946a6e6ae3fc06172e1b34c8a78c))
* **demo:** a buyer per visitor, a locked demo admin, and a sign-in without the flicker ([#28](https://github.com/slavkozivancevic/marketplace/issues/28)) ([#28](https://github.com/slavkozivancevic/marketplace/issues/28)) ([cccbbe3](https://github.com/slavkozivancevic/marketplace/commit/cccbbe3c77e6fd77647eafa718257e69bc8c45ba))
* **demo:** a demo link no longer signs the visitor straight back out ([#30](https://github.com/slavkozivancevic/marketplace/issues/30)) ([f48b49e](https://github.com/slavkozivancevic/marketplace/commit/f48b49e250efea6da5a4a65408f755d3925b9a75))
* every clickable answers a press and holds it until the page loads, the demo admin sees the catalog, and the demo notice sits 16px under Message seller ([#51](https://github.com/slavkozivancevic/marketplace/issues/51)) ([cf13a78](https://github.com/slavkozivancevic/marketplace/commit/cf13a78f141eae10ce05b46ea301bfa237bde1fb))
* every loading skeleton matches its page at every width - real headers, labels and cards, the clicked row, card or checkout hands over what the next page shows, the brand directory draws one tile per listed brand, the price calendar shows its real dates, image shimmer no longer hides card badges or gallery arrows, edit forms show a saved slug as available at once, and a category can no longer be moved under itself or one of its own subcategories (that used to drop the whole branch from the storefront) ([#65](https://github.com/slavkozivancevic/marketplace/issues/65)) ([5ae1184](https://github.com/slavkozivancevic/marketplace/commit/5ae1184fc1f692915cc9b16cc0227c80d90c696f))
* every storefront skeleton now matches its page - product gallery thumbnails, a rating row on every card, filters, category and brand headers, directories, wishlist and cart ([#59](https://github.com/slavkozivancevic/marketplace/issues/59)) ([83204a7](https://github.com/slavkozivancevic/marketplace/commit/83204a7617437bdbe95b48be71da8aba206848d8))
* every way into the demo - header, sign-up, a buyer action while signed out - lands on the sign-in page with only the accounts that can do it, and a signed-in visitor never sees that page flash ([#47](https://github.com/slavkozivancevic/marketplace/issues/47)) ([ebd49bf](https://github.com/slavkozivancevic/marketplace/commit/ebd49bff3244a503aa838f1e98d1f4de33642fb2))
* **forms:** the leave-without-saving dialog stays until the next page is on screen ([#33](https://github.com/slavkozivancevic/marketplace/issues/33)) ([62fd2f5](https://github.com/slavkozivancevic/marketplace/commit/62fd2f57dcee0156cffc785962ee2cfb6b3cf1ed))
* harden cold-start and unmatched-path handling ([#9](https://github.com/slavkozivancevic/marketplace/issues/9)) ([2cf4fc4](https://github.com/slavkozivancevic/marketplace/commit/2cf4fc4c95a531c58788bdfbb32a28d77d9ecf3c))
* **header:** auth cluster grouping and mobile panel dismissal ([#13](https://github.com/slavkozivancevic/marketplace/issues/13)) ([aea1250](https://github.com/slavkozivancevic/marketplace/commit/aea12507a6cca9b51febedf628e02bdfeca4cef7))
* lists no longer shrink and refill while they load - Received orders, My orders, My products, admin Products, Payouts, Audit log, Coupons and Reviews keep the full skeleton table until their rows arrive ([#66](https://github.com/slavkozivancevic/marketplace/issues/66)) ([d69c1da](https://github.com/slavkozivancevic/marketplace/commit/d69c1da4641bc4c69a4bbaf67a43733300ad50ba))
* navigating between the admin panel and the dashboard no longer hangs, the sticky variants header is opaque, variant images show which one is main, and the demo seller and admin get no emails ([#43](https://github.com/slavkozivancevic/marketplace/issues/43)) ([051d924](https://github.com/slavkozivancevic/marketplace/commit/051d924c5da78d2e9209864611981e6133362027))
* **observability:** separate database wake-ups from slow queries ([#8](https://github.com/slavkozivancevic/marketplace/issues/8)) ([459459c](https://github.com/slavkozivancevic/marketplace/commit/459459c6b189dad7f16e4aee4db45dff8270251c))
* order detail pages no longer jump when they load - the seller's and the buyer's skeleton now draw that order's own cards (action required, shipping form or details, payment history, every seller, returns), handed over from the list ([#64](https://github.com/slavkozivancevic/marketplace/issues/64)) ([b6e77d0](https://github.com/slavkozivancevic/marketplace/commit/b6e77d00d0ef9c5beb26162ed933f17341688914))
* order, payout and product lists show changes made in another session the moment you return to them ([#45](https://github.com/slavkozivancevic/marketplace/issues/45)) ([cb01d29](https://github.com/slavkozivancevic/marketplace/commit/cb01d291433b8c21d1d2188fefe4191897995f44))
* **orders:** a COD part collected before a return still counted as unpaid ([#17](https://github.com/slavkozivancevic/marketplace/issues/17)) ([033f9c5](https://github.com/slavkozivancevic/marketplace/commit/033f9c5c9d60e210d51cdfad0bd871d6e06c4ee3))
* **orders:** stop losing coupon and payout work, and quiet the staging alarms ([#15](https://github.com/slavkozivancevic/marketplace/issues/15)) ([5e2667a](https://github.com/slavkozivancevic/marketplace/commit/5e2667aea5e7b56ac7b19285e5ce19efe8e980ba))
* **org:** switching the organization no longer hangs on the loader for 10 seconds, and a save from a tab left on an old organization shows why it was refused instead of "Something went wrong" ([#58](https://github.com/slavkozivancevic/marketplace/issues/58)) ([b06dd7e](https://github.com/slavkozivancevic/marketplace/commit/b06dd7e7d12d895e18e5cde0458cc6bd44570f8b))
* **org:** switching the organization no longer snaps back or fills the list with the other org's rows, and a tab left on an old organization refreshes onto the current one instead of showing or saving into the wrong one ([#57](https://github.com/slavkozivancevic/marketplace/issues/57)) ([6e868d5](https://github.com/slavkozivancevic/marketplace/commit/6e868d51a79b4150046e6e4be819f4b8eef54d08))
* payouts that include a COD credit say so, the audit log reads in words and money, numbers follow the app locale, and the demo checkout email is prefilled ([#40](https://github.com/slavkozivancevic/marketplace/issues/40)) ([fd1e73f](https://github.com/slavkozivancevic/marketplace/commit/fd1e73f1b3bcd207d7f90b4ce5e493b2d160940e))
* **pwa:** "Install app" no longer shows on desktop, or in an Android browser tab once the app is installed ([#53](https://github.com/slavkozivancevic/marketplace/issues/53)) ([df1e8f6](https://github.com/slavkozivancevic/marketplace/commit/df1e8f6d7f21fa74d214c99fa862d451f7f2e4c7))
* **pwa:** the installed app's icon shows a light bag on its dark tile, the status bar follows the theme picked in the app, the splash matches the icon, and the preferences menu offers "Install app" (with Share steps on iPhone) ([#52](https://github.com/slavkozivancevic/marketplace/issues/52)) ([0fb0463](https://github.com/slavkozivancevic/marketplace/commit/0fb04630115e47106ddab17795d309a6a0aa1c4f))
* **quick-view:** Add to Cart no longer flashes an empty panel with a broken image while the dialog closes ([#56](https://github.com/slavkozivancevic/marketplace/issues/56)) ([e7abb32](https://github.com/slavkozivancevic/marketplace/commit/e7abb3210c8b405853462f7ad8c561c0882b386e))
* **seo:** return 404 for unknown routes outside the storefront ([#11](https://github.com/slavkozivancevic/marketplace/issues/11)) ([a79bb3b](https://github.com/slavkozivancevic/marketplace/commit/a79bb3bcea5611b09ae7eedff22e75b07e4e8357))
* **seo:** return a real 404 for unservable storefront URLs ([#10](https://github.com/slavkozivancevic/marketplace/issues/10)) ([229690d](https://github.com/slavkozivancevic/marketplace/commit/229690dfc09eaf6ca7d567e9475fb93fae03851a))
* skeletons draw the data the page will show - a long product description, the org's free delivery, lead time and members, a seller's outstanding COD balance, the gallery's arrows and "1 of N", and the catalog's real filter and sort widths ([#67](https://github.com/slavkozivancevic/marketplace/issues/67)) ([f535163](https://github.com/slavkozivancevic/marketplace/commit/f5351630d0d9fa98d16a573735122927d16526f7))
* skeletons that match their pages to the pixel, order times in the viewer's zone ([#31](https://github.com/slavkozivancevic/marketplace/issues/31)) ([c6b5ad2](https://github.com/slavkozivancevic/marketplace/commit/c6b5ad22c5d13558d95595bf5185e7c5d0e79086))
* the cart drawer opens whole instead of pushing its lines down, and the product detail page loads with its real title and first card ([#60](https://github.com/slavkozivancevic/marketplace/issues/60)) ([af79094](https://github.com/slavkozivancevic/marketplace/commit/af79094eb0fb4b207b4574bd14fce28ff81acc0f))
* the cart drawer shows a spinner instead of an empty sheet when the first delivery pass is slow ([#61](https://github.com/slavkozivancevic/marketplace/issues/61)) ([1aa5d2c](https://github.com/slavkozivancevic/marketplace/commit/1aa5d2c6cf5ead6114a468fa1dd0c8c1b8bc545b))
* the demo seller sees its payouts, a buyer's street and name are masked for demo viewers, a missing product's price rules show not-found, the mega menu holds its department on a diagonal, and the inbox button clears staged attachments on a phone ([#54](https://github.com/slavkozivancevic/marketplace/issues/54)) ([d232e41](https://github.com/slavkozivancevic/marketplace/commit/d232e419597fbaac63fa4a637bbd21503447a97b))
* the demo sign-in offers only the accounts that can open the page you were going to, and Back no longer flashes the sign-in panel ([#46](https://github.com/slavkozivancevic/marketplace/issues/46)) ([440c604](https://github.com/slavkozivancevic/marketplace/commit/440c604d7d7e1121dcda1e6e2560245758b5117b))
* the product media section shows what changed, a reordered gallery no longer opens a color on the wrong image, and header icons and the avatar share one 8px spacing at every width ([#44](https://github.com/slavkozivancevic/marketplace/issues/44)) ([d0af747](https://github.com/slavkozivancevic/marketplace/commit/d0af747647eb9adc3fb56a6bccb102ad589bc9f2))
* the product page skeleton draws its reviews section - the rating beside the heading and one card per approved review, so the page no longer jumps under a product that has reviews ([#70](https://github.com/slavkozivancevic/marketplace/issues/70)) ([0a30632](https://github.com/slavkozivancevic/marketplace/commit/0a30632d14883b42e93035ddbba4a18900949297))
* the product page skeleton draws the product it opens - its variant options and pills, the opening variant's price and stock line, the price range, its tags and its own description, so nothing below them jumps when the page loads ([#68](https://github.com/slavkozivancevic/marketplace/issues/68)) ([a639083](https://github.com/slavkozivancevic/marketplace/commit/a639083695216e1d62881323d9382eb1e56c48a1))
* the product page skeleton shows the buyer's market price - the opening variant priced for their country, the "price for {country}" note and a range built from the same prices, so nothing jumps for a product with a market rule ([#69](https://github.com/slavkozivancevic/marketplace/issues/69)) ([8ae7083](https://github.com/slavkozivancevic/marketplace/commit/8ae7083298b473ac9c70e9b606b5ac46a1b3e844))
* two buyers checking out the same goods no longer deadlock (one order used to fail), a price-rule edit no longer aborts a checkout, an empty country says "required", and redirects behind a tunnel keep the right host ([#63](https://github.com/slavkozivancevic/marketplace/issues/63)) ([c137137](https://github.com/slavkozivancevic/marketplace/commit/c137137398653b1243195e164d99619193a23647))
* **ui:** fit the brand strip to the room it actually has, and hold the avatar's place while Clerk mounts ([#21](https://github.com/slavkozivancevic/marketplace/issues/21)) ([0bf5246](https://github.com/slavkozivancevic/marketplace/commit/0bf5246a3e70d457b68d20c280f1f7e41236e281))


### Build & Maintenance

* **actions:** bump all actions to node24 runtimes ([#3](https://github.com/slavkozivancevic/marketplace/issues/3)) ([840da23](https://github.com/slavkozivancevic/marketplace/commit/840da23780498b66f81a1b2d9caa6d6108a0a405))
* **db:** drop 19 redundant indexes already covered by a unique, id or wider index ([#62](https://github.com/slavkozivancevic/marketplace/issues/62)) ([5bd69b5](https://github.com/slavkozivancevic/marketplace/commit/5bd69b50ff89178f0c40f5612f42d755479010d6))
* deploy migrations give up after 3s when a long query holds their table's lock instead of freezing every customer query behind them, and are marked rolled back and retried so the next deploy is never blocked ([#71](https://github.com/slavkozivancevic/marketplace/issues/71)) ([5d935ea](https://github.com/slavkozivancevic/marketplace/commit/5d935eae43c1d010a77f161bbf241ec44e97f72e))
* live demo, zero-cost design and recent features in the README ([#26](https://github.com/slavkozivancevic/marketplace/issues/26)) ([3367f54](https://github.com/slavkozivancevic/marketplace/commit/3367f541fd62e4032b87edd74741636ec3f34a9a))
* **observability:** report soft navigations that never finish ([#34](https://github.com/slavkozivancevic/marketplace/issues/34)) ([1a3ef3b](https://github.com/slavkozivancevic/marketplace/commit/1a3ef3b9448226b8d39c521d61587a204de8e93e))
* **release:** author Release PRs with a PAT so their checks run ([#5](https://github.com/slavkozivancevic/marketplace/issues/5)) ([8f9dda7](https://github.com/slavkozivancevic/marketplace/commit/8f9dda7d790978db94f786f72e19f9a11ad223da))
* the demo buyer is a fresh account per visitor ([#29](https://github.com/slavkozivancevic/marketplace/issues/29)) ([f83c77b](https://github.com/slavkozivancevic/marketplace/commit/f83c77b11f21c73c231e4b6fe627a94418300dcc))

## [0.2.0](https://github.com/slavkozivancevic/marketplace/compare/v0.1.0...v0.2.0) (2026-08-22)


### Features

* **audit:** add date-range filter and reset list scroll on filter change ([5452232](https://github.com/slavkozivancevic/marketplace/commit/5452232daa65e0b2063c707765e6e7326948753e))
* **brand:** MarketVerse rebrand - logo, cosmos palette, Geist, Stripe assets ([cdf4e90](https://github.com/slavkozivancevic/marketplace/commit/cdf4e905ef15bcf8be67745164cb07242b57425f))
* **brand:** theme-aware mark/wordmark, header star strips, invoice brand band ([c2e5f83](https://github.com/slavkozivancevic/marketplace/commit/c2e5f83e40f606a33de7ddb85ccb9d932666ddd6))
* **cart:** quantity stepper on add-to-cart + per-customer coupon limits ([323b00f](https://github.com/slavkozivancevic/marketplace/commit/323b00f494149a01632295dc3660736a5d96519c))
* **infra:** map marketverseapp.com custom domain to staging stage ([d2f1950](https://github.com/slavkozivancevic/marketplace/commit/d2f1950b3b22d45a0481bd9dce1fd8091c190b2d))
* **infra:** wire marketverseapp.com domain + lock CORS to it on staging ([06c8aad](https://github.com/slavkozivancevic/marketplace/commit/06c8aad7143bd8b1d28e1a2afd1c8586365fbda0))
* **mobile,ui:** pull-to-refresh gesture on touch widths, grab cursor on swipeable toasts ([dc6502c](https://github.com/slavkozivancevic/marketplace/commit/dc6502ce076acd395714b0253c33563e2654aa68))
* **payments:** net COD commission debt against Stripe payouts + admin settlement UI ([1fa372c](https://github.com/slavkozivancevic/marketplace/commit/1fa372cab1eb500a8588b970037851a4585e7696))
* **products,tags:** add tag system + bestseller badge ([bffb8cc](https://github.com/slavkozivancevic/marketplace/commit/bffb8ccc05b8a7b2674f12d5e10c3f89ab4dce9d))


### Bug Fixes

* admin form UX polish + mobile viewport fixes ([d1354e3](https://github.com/slavkozivancevic/marketplace/commit/d1354e380107b0d4d95b8290527c0d6bb7f554e3))
* admin i18n/duplicate flow, locale-switch overlay, image shimmers + assorted UI polish ([0e12205](https://github.com/slavkozivancevic/marketplace/commit/0e122056ccb5803534fde25b39a9bc3c493d4ab7))
* **admin,i18n,ui:** unsaved-changes and slug handling, blank-translation fallback, destructive button contrast ([9b6b273](https://github.com/slavkozivancevic/marketplace/commit/9b6b2734ef7224c920d607fcc14d5b1315c6bcbd))
* **admin,ui:** image fallback placeholder, responsive tables, dropdown-based condition menu ([359db68](https://github.com/slavkozivancevic/marketplace/commit/359db68843c3463555bc57747ab54a88791bd1c4))
* **admin:** currency-aware price hints, split history date/time, responsive action rows ([63c6cfb](https://github.com/slavkozivancevic/marketplace/commit/63c6cfb19dc1f11fa1d36cae45e289fb78bd515e))
* **admin:** remove back arrow icon from bulk products header ([f8c1d87](https://github.com/slavkozivancevic/marketplace/commit/f8c1d87e1917d29106609edd4900328c3458e257))
* **filters:** independent sidebar scroll, animate pills, reset list scroll on filter change ([401b5f8](https://github.com/slavkozivancevic/marketplace/commit/401b5f87e0b4388681d79769311f5e7ef1d9cb36))
* **filters:** responsive toolbar layout on narrow screens ([2a9fb14](https://github.com/slavkozivancevic/marketplace/commit/2a9fb14b0b1857bae9d3eab1bcc9dbc0e4edf987))
* **home,header,product:** dismissable menus, instant zoom lens, no sign-up CTA when signed in ([75d095d](https://github.com/slavkozivancevic/marketplace/commit/75d095d779077bcde894e4684e88b445effe4036))
* **images:** retry cold image fetches + finish carousel loop/mobile-header pass ([fdb0376](https://github.com/slavkozivancevic/marketplace/commit/fdb03768bcb0c0cc8455ed08b4e9b01e18ee7eea))
* **infra:** stop sst shell from silently skipping/misrouting migrations ([8357422](https://github.com/slavkozivancevic/marketplace/commit/83574222f0fdcabc3a2b6e0358617acf073dfd6c))
* keep orgs running through Clerk account deletion + close Stripe refund gaps ([3768a05](https://github.com/slavkozivancevic/marketplace/commit/3768a0569e1d296e43ec7b1a34a4b020c77a01d7))
* **layout,mobile:** remove full-bleed header overshoot that let the page scroll into a blank void ([b3dbfe7](https://github.com/slavkozivancevic/marketplace/commit/b3dbfe769f77f26df343410a4e3530d09bc24e0d))
* **layout,ui:** anchor page backdrop to the app shell, align skeletons with their real tables ([f861f13](https://github.com/slavkozivancevic/marketplace/commit/f861f135fed123b3eebc433e012cc1491ce837d9))
* **layout:** consistent header icon sizing, always-visible avatar, no duplicate mobile avatar ([e5d9361](https://github.com/slavkozivancevic/marketplace/commit/e5d936110692b0d781732e929bed9bff53e84803))
* **layout:** remove full-bleed header overshoot that let the page scroll into a blank void ([84ab6f9](https://github.com/slavkozivancevic/marketplace/commit/84ab6f921a552198bdd531664235c158cd8cad9b))
* **mobile:** touch-driven image cycling and layout polish ([984c237](https://github.com/slavkozivancevic/marketplace/commit/984c237da51bad75ca9305279825341a80ac9a8b))
* **product:** row-based touch focus cycling, double-tap zoom fix, nested-anchor buttons ([2330484](https://github.com/slavkozivancevic/marketplace/commit/23304841646976584657c17da434f90cd693fc0a))
* **products,audit:** block self-messaging on own products, improve audit log readability ([00d4879](https://github.com/slavkozivancevic/marketplace/commit/00d48795ad2751e6fe8be6526a9bd21f5dfc22a0))
* **products,chat,auth:** created-by filter, seller-message routing, prefetch crash fix ([169e5f8](https://github.com/slavkozivancevic/marketplace/commit/169e5f8c0736099d0b36a40e31ab1ad6c50a130e))
* **products:** instant filter checkboxes, kill facet flash, fix pill spacing ([69940dc](https://github.com/slavkozivancevic/marketplace/commit/69940dc9dabd7baa1fe7024fd24639861c0174e3))
* **products:** revalidate history cache on bulk status/price updates ([64ec1fe](https://github.com/slavkozivancevic/marketplace/commit/64ec1feaf045074581e47ecb4f6bd671f8c7d377))
* **products:** stop premature S3 delete on media discard, fix dirty-section flag ([851eb16](https://github.com/slavkozivancevic/marketplace/commit/851eb163d24ade90200a85304f482437560d444a))
* **test:** repair stale next/cache stub and next-intl server resolution in integration config ([8f3857e](https://github.com/slavkozivancevic/marketplace/commit/8f3857ec980a38c2a8c042542e8af66f64ebf8f6))
* **theme:** suppress transitions during theme swap to kill color flash ([a9ea6bb](https://github.com/slavkozivancevic/marketplace/commit/a9ea6bb48f4d511691073c09bce6164fc7f89cbe))
* **touch:** gate button hover behind pointer-fine, add double-tap image zoom ([3155cf4](https://github.com/slavkozivancevic/marketplace/commit/3155cf479a7efaff5bb44baf4be6c139902c1e58))
* **ui,admin,loading:** visible skeletons, co-located table placeholders, loading.tsx for every list route ([88990d9](https://github.com/slavkozivancevic/marketplace/commit/88990d98abcb890f1447c0048e5d6f0faf24ca8a))
* **ui:** default Select to popper positioning, add required-field asterisk convention ([86eaf0a](https://github.com/slavkozivancevic/marketplace/commit/86eaf0adc476999bcf3af81f20036cd445d43102))
* **ui:** row-link navigation, collapsible payouts panel, pixel-matched loading skeletons ([204348f](https://github.com/slavkozivancevic/marketplace/commit/204348fa5ce1e1d0a7e4ac87d7744dbcb014b229))


### Build & Maintenance

* **ci:** pin release-please bootstrap-sha to stop full-history scans ([c7a974a](https://github.com/slavkozivancevic/marketplace/commit/c7a974ae884073c73656a3a4f3c4761023aecb64))
* enforce conventional PR titles, surface app version in footer ([6e95717](https://github.com/slavkozivancevic/marketplace/commit/6e95717854f486ce3f6fd8e7b7934c1fbf8cf1a7))
* **readme:** add Deployment & CI/CD (AWS) section for the storefront ([32354ee](https://github.com/slavkozivancevic/marketplace/commit/32354ee31d8db0c4f2ed62617a59b1ed05ee9648))
* remove unused Next.js starter SVG assets ([fba293e](https://github.com/slavkozivancevic/marketplace/commit/fba293e6d790416d33f827679ba257de50133b98))
* switch release versioning to plain semver ([#2](https://github.com/slavkozivancevic/marketplace/issues/2)) ([0518294](https://github.com/slavkozivancevic/marketplace/commit/0518294f4245d59e3354e42b0adb3c2bdb07a39b))
* wire PR title lint + Playwright e2e into CI ([489b19e](https://github.com/slavkozivancevic/marketplace/commit/489b19e5722c9d49e614947eaa49309beb3ab663))
