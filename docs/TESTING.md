# Testing and measured results

## Running the checks

| Command | What runs |
| --- | --- |
| `npm run check` | Type checks (all apps), lint, and every unit and API test |
| `npm test` | Unit and API tests only |
| `npm run test:e2e` | Browser tests in Google Chrome (45 seconds against a running production build) |
| `npm run measure` | Loading speed on phone and desktop |

The API tests start their own database in memory (PGlite on port 5470) and prepare it with the
real migrations and seed, so they never touch your development data. With `TEST_DATABASE_URL` set
they use that PostgreSQL instead; its database name must contain `test`, because the tests empty
it first. CI does this with a real PostgreSQL 17.

The browser tests use `npm run dev` when it is running, or start it themselves. To test a
production build, start it first (`npm run build && npm start`); to test another address, set
`E2E_BASE_URL` (and `E2E_OWNER_EMAIL` / `E2E_OWNER_PASSWORD` for the admin test). They place real
orders in that store's database, under "E2E" names and `@velours.test` addresses, paid with the
sandbox provider.

## What the tests cover

282 automatic tests (Vitest) and 65 browser tests (Playwright), all passing on 21 and 22 December 2026. On a
brand-new database the admin test needs one order to open: run the purchase test first.

| File | Tests | What it proves |
| --- | --- | --- |
| `packages/shared/src/cake-builder.test.ts` | 12 | Custom cake prices from servings, tiers and options; lead times; allergens of every chosen part; every rule (unknown or switched-off options, tier limits, supports, incompatible pairs, inscription length) |
| `packages/shared/src/shared.test.ts` | 19 | Hours and days counted as each language does (3 ساعات, 24 ساعة); money without rounding drift, VAT inside prices, shekel formats per language; the order steps staff may take; Israel's time zone across clock changes; permissions; themes and colour overrides; allergen lists; the bakery's own wording laid over the built-in text without changing it (every listed text exists in all three languages) |
| `packages/shared/src/similarity.test.ts` | 4 | Visual comparison: identical pictures pass every measure; a softened outline fails edge preservation; a colour cast fails ΔE; flicker shows as extra change from frame to frame; Lab colours match the standard |
| `packages/shared/src/web-address.test.ts` | 5 | A page's address made from an Arabic, Hebrew or English name: everyday words said in English, two words that are one thing (جوز الهند is coconut, not walnut) also with a letter written onto them, the rest spelled in Latin letters, and never anything an address cannot hold |
| `apps/admin/src/lib/product-kinds.test.ts` | 26 | What the easy product form knows: sizes, trays, boxes and weights named and read back in three languages; prices worked out so that a bigger box is never dearer by the piece; a cake's layers and allergens from what was tapped; the main photo and the one of the inside kept as somebody chose them, and never a video; a ready answer that is written over loses its translations, colour and allergens; what is still missing before publishing |
| `apps/admin/src/lib/selling.test.ts` | 8 | Going from one way of selling to another and back: nothing hidden is saved, nothing written is lost, a cleared discount stays cleared, and several counts never become one |
| `apps/admin/src/lib/format.test.ts` | 1 | Prices read the way people type them, with Arabic digits and commas |
| `apps/web/src/three/spec.test.ts` | 2 | A cake with layers is drawn as that cake whatever its address says; a tray of small things is still known by its address |
| `apps/web/src/graphics/engine.test.ts` | 17 | The graphics engine: frame statistics and the 1% low; the target frame rate from the screen (165 Hz aims at 120); a picture that missed a refresh counts as late, on fast screens too; rests between on-demand pictures are not slow pictures; the cause of late pictures (card, script, page, unknown); the controller lowers render size, not geometry, for shading, script work for the script, nothing when the page is to blame; it undoes a step that did not help, learns, tries an unknown cause, judges by the card's time over several reports against the earlier swing, acts on two late reports in a row, waits longer after each failure and gives up after three, keeps very visible steps for below 55 fps, comes back up only after calm reports |
| `apps/web/src/three/leash.test.ts` | 4 | The film's view stays near its last finished picture: all the way while the picture carries, never further than it does however far and curved the camera's path, and the next picture is hurried only in a rush |
| `apps/web/src/three/pacer.test.ts` | 6 | How the film's work is spread over the screen's beats, on made-up devices: a picture at every beat on a quick card, not slowed by whatever else holds the page up, about 40 a second on laptop graphics, smaller rather than later when the card is busy, and never old pictures for an even screen's sake |
| `apps/web/src/lib/slice.test.ts` | 7 | The cut through a cake's picture: the same piece as on the cards; it comes straight towards the viewer, lower and larger all the way; both cuts run from the middle to the rim and down to the foot with the knife's edge on them; a tart is cut at its filling, not at the meringue on it; photographs, square cakes and cakes without a second picture are left alone |
| `packages/shared/src/themes-contrast.test.ts` | 64 | Every theme's text, secondary text, button and link colours reach 4.5:1 on the surfaces they are used on |
| `apps/api/test/purchase.test.ts` | 4 | A whole purchase: bag, server-side prices, test payment, confirmation; a stranger cannot read the order; empty bag, missing address and unaccepted terms are refused |
| `apps/api/test/pricing.test.ts` | 6 | Discount codes (percentage, minimum order, one use), gift cards (partial use, balance), delivery areas and fees, closed days, and two customers racing for the last kitchen place (one gets it, the other a clear refusal) |
| `apps/api/test/builder.test.ts` | 4 | Designs priced line by line on the server (a price sent by the browser is ignored), impossible designs refused with reasons, the pastry chef's approval, a full refund on rejection |
| `apps/api/test/orders.test.ts` | 5 | Kitchen stages and customer emails, no skipping payment, stock and kitchen space held and given back on cancelling, a payment arriving after cancelling refunded, and baking planned anew when an order moves to another day |
| `apps/api/test/payments.test.ts` | 7 | Webhooks: wrong signatures refused, repeated events applied once, wrong amounts refused, declined cards retried, double payments refunded, late payments after expiry; refunds in parts, never more than paid, once per request |
| `apps/api/test/providers.test.ts` | 11 | The Stripe and PayPlus adapters: signature checks (tampering, wrong keys, replays, key rotation), the exact requests sent (amount, currency, language, callback, repeat-safe keys), reading answers and refusals, refunds. Two deliberately planted bugs (a wrong charged amount, a missing sender check) both made these tests fail |
| `apps/api/test/security.test.ts` | 17 | Forged-request protection (and which addresses may try a store that runs on this computer), cookie flags, every role kept to its permissions, signing out on access changes, protected roles, password re-confirmation, account lockout, rate limits, customers kept apart, no password hashes in answers, uploads (clean re-encoding, fake pictures refused, private reference photos) |
| `apps/api/test/catalog-admin.test.ts` | 21 | Adding a product with a name in one language: its address, one product and not two when the first answer was lost, the cheapest size as its price; appetizers and gifts as kinds of their own, their place in the menus, what a gift holds; a gift's allergens asked again when something in it changes, and nothing deleted from under a gift; one tap to show or hide; nothing on sale without a price; counts by size, unknown until written, and the overview warning by them; the day the kitchen bakes |
| `apps/api/test/media.test.ts` | 7 | Videos: a phone's MOV, MP4 and MKV accepted with the size the admin measured, AVI refused with advice, a HEIC photo refused; videos sent in byte ranges (206, a range past the end 416); a file shown on the website, even in a draft, cannot be deleted; a cinematic scene appears only once it has a video; the bakery's wording reaches the store one language at a time, and only for real text keys |
| `apps/api/test/perceptual.test.ts` | 5 | Pictures judged as the eye sees them: identical is identical and a blurred copy is not; a cut-out is judged where it is drawn, not on its empty background; a smooth picture gets a lower quality setting than a crumbly one, never above the old fixed setting; every uploaded size gets a setting from the list; a customer's reference photo gets no sizes made |
| `apps/api/test/shield.test.ts` | 12 | The shield: addresses and ranges read correctly, the store's own networks recognised; an address probing for weak spots is shut out of everything until staff let it in; wrong passwords add up across accounts; the store's own network is never shut out; bots filling a hidden field get a normal answer and nothing is kept; attack patterns are noted; staff cannot shut out their own address or the store's network; the admin answers only listed addresses, and a list without the saver's own address is refused; an owner without two-step sign-in cannot require it, and staff without it can then only set it up; the security page's checklist; scroll frames added, reordered, repeated and removed (with their files), played by the story, kept while on the website |
| `apps/api/test/staff-cli.test.ts` | 3 | The staff command: add, reset, switch off and on, unlock; the last owner cannot be switched off |
| `apps/api/test/demo-site.test.ts` | 2 | A demo link: test payments work in production only on a demo and never beside real payment keys; the store always says it is a demo and stays out of search engines |
| `apps/api/test/hosted-demo.test.ts` | 3 | The API on Vercel: files kept in the database (whole, in parts, replaced, removed, private ones apart); jobs started by requests and finished by the host; behind a shared address attacks are noted but nobody is shut out |
| `tests/e2e/purchase.spec.ts` | 4 | In Chrome: a guest buys a cake for pickup and pays; a declined card keeps the order open; checkout explains what is missing; a message typed for the cake is carved into its picture and reaches the bag |
| `tests/e2e/products.spec.ts` | 6 | In the admin's easy form: a cake added in Arabic with photos, sizes and what is inside, then seen in the store; a tray of appetizers and a gift holding it added on a phone, and hidden and shown with one tap; a lost answer, or a page closed before it came, adds the product once; nothing hidden, uncounted or without a price is published, also when it was added while a photo travelled; an unfinished product waits for its owner, and one that exists keeps its sizes when edited |
| `tests/e2e/builder.spec.ts` | 1 | The builder's price follows each choice, shows the disclaimer, and puts the design in the bag |
| `tests/e2e/admin.spec.ts` | 5 | A wrong password is refused; the owner signs in and opens an order placed by the test; visitors get no admin data; the owner drops a video (made by the browser itself) on a new cinematic scene, gets a poster made from it, publishes, and the homepage plays it and can pause it, then the scene is removed again; the owner cuts the story's video into 60 frames, deletes a run of five, publishes, and the story plays the frames instead of the 3D film |
| `tests/e2e/sections.spec.ts` | 3 | The homepage arrives with its first screen and fetches the rest while scrolling, without errors; search engines get every section at once; robots asking for `/.env`, `*.php` or `/wp-admin` get nothing |
| `tests/e2e/languages.spec.ts` | 3 | Arabic and Hebrew right to left, English left to right, seven pages each on a phone screen: correct direction, nothing wider than the screen, no errors |
| `tests/e2e/motion.spec.ts` | 11 | The curtain is live on a first visit and after coming from another page; the film of the cake plays on a computer and on a phone (one caption at a time), hides the page's header while it runs and gives it back, without any security-policy error; the hero keeps its picture; a phone gets the sugar dust, the searching lights and the drifting pieces, sees each part of the page arrive with nothing left hidden (also in a browser without scroll-driven animation; without scripts everything is in place), and opens the curtain of the collection in the middle of its screen, also when it was scrolled before the scripts arrived; "reduce motion" gets the still curtain, the still picture and the stages as a list |
| `tests/e2e/basket.spec.ts` | 9 | A cake put in the bag flies from its picture into the small basket, on a computer and a phone: it ends where the cake in the basket stands and is not cut off at the top on the last part of its way; the quick view stays open and has its own basket, and a second cake moves nothing under the visitor's hand; from there to the bag the page behind holds still and the keyboard comes back; of two sizes of one product the one just put in answers; an empty bag shows an empty basket; "Buy now", pressed again and again on a slow line, buys one and goes to the checkout with nothing over it; "reduce motion" gets the cake in the basket at once |
| `tests/e2e/turn.spec.ts` | 13 | From one of a product's pictures to the next, on a computer and a phone: the whole cake is cut open and put together again, other things change under glaze, never without a picture on the stage and never with two to press; the last of several quick choices counts; a slow picture is waited for, but a change of mind is not held up by it, and drumming on the buttons never empties the stage; leaving the page in the middle changes nothing afterwards; the large view shows what was chosen and the keyboard keeps its place; the 3D view is fetched only when it is asked for; the same picture is not offered twice; a message typed letter by letter fits the cake and is the same size on the piece and beside it; "reduce motion" gets the next picture at once |
| `tests/e2e/theme.spec.ts` | 10 | The light and dark switch changes the store and is kept across pages and languages; cards cut their cake open for pointer, keyboard and scrolling on a phone, one at a time, while names and prices stay put; a pressed card opens its product, its cake travels there and the page is drawn while it changes; the hero names every layer of its cake within the screen; the invitation to design a cake changes colour; "reduce motion" opens with the curtain drawn back; no Arabic text under 13.5 px on five phone pages |

### Not covered by automatic tests

- **The payment providers' own test environments.** The Stripe and PayPlus adapters are tested
  against a stand-in that answers in each provider's documented format. A rehearsal against the
  real test environments needs the bakery's test keys: set them, then follow the rehearsal in
  [DEPLOY.md](DEPLOY.md#5-payments).
- **Sending real email and text messages** (needs the bakery's SMTP and Twilio accounts). Without
  them, messages are queued in the outbox and marked as not delivered, which the tests check.
- **The Docker images.** Docker was not available on the development computer. The steps each
  container runs were run by hand with production-only packages (API, storefront, admin,
  migrations and seed, all in production mode); the images themselves are first built by the
  `docker` job in CI.

## Measured loading speed

`npm run measure` loads each page in Google Chrome three times and keeps the middle result. The
phone runs are slowed down like Lighthouse's phone test: a 4× slower processor, 150 ms round trips
and 1.6 Mbit/s downloads. Measured on 21 December 2026 on the production build in the Rose
Velours theme, on the development computer (that morning's measure in brackets where it changed). Targets: LCP
under 2.5 s, CLS under 0.1, INP under 200 ms.

| Page | Phone LCP | Phone CLS | Phone INP | Desktop LCP | Desktop CLS | Desktop INP | JavaScript |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Home, English | 924 ms (988) | 0.000 | 112 ms | 296 ms (340) | 0.000 | 48 ms | 192 KB; on computers the film follows once the page is quiet (281 KB, was 316) |
| Home, Arabic | 1180 ms (1352) | 0.000 | 112 ms | 344 ms (368) | 0.000 | 56 ms | same |
| Home, Hebrew | 1104 ms (1156) | 0.000 | – | 296 ms (340) | 0.000 | – | same |
| Shop | 1188 ms (1204) | 0.000 | 136 ms | 308 ms | 0.000 | 40 ms | 178 KB |
| Product | 1148 ms | 0.000 | 56 ms | 292 ms (300) | 0.000 | 24 ms | 181 KB |
| Cake builder | 932 ms | 0.000 | 56 ms | 260 ms | 0.000 | 24 ms | 483 KB (518) |
| Flavours | 1120 ms (1232) | 0.000 | 64 ms | 280 ms (428) | 0.000 | 24 ms | 183 KB |
| Bag, empty | 896 ms | 0.005 | – | 268 ms | 0.000 | – | 178 KB |
| Bag, one cake | 924 ms | 0.000 | – | 244 ms | 0.000 | – | 178 KB |

On a phone on ordinary 4G (70 ms round trips, 12 Mbit/s, the same slower processor) every page
paints its main picture or words within 0.4 to 0.7 s (flavours 1.0 s), Arabic as fast as English.

What changed on 21 December, in the evening (the film stood still between jumps on a laptop):

- The film showed only 13 to 17 new pictures a second on Intel UHD graphics (10 to 14 with other windows
  using the card) and 18 to 36 on an RTX 2060, although the cards need 16 and 2.4 ms for one. Its pace
  keeper took every late beat of the page for its own fault and spread each picture over up to eight
  beats. It now counts pictures first (`apps/web/src/three/pacer.ts`): 34 to 44 on Intel, 25 to 30 on a
  busy one, 132 to 157 on the RTX (165 Hz screen, 1900×940, a scroll through the film in 6 s). On Intel
  the camera moves with those pictures, about 41 times a second instead of 50 to 160.
- Blending pictures reads five samples instead of nine on built-in graphics: a third less time for the
  dearest step, the same look side by side.
- Thrown up or down, the page no longer smears the cake (`three/leash.ts`).

What changed on 21 December, second round (pictures and the 3D film):

- Pictures are compressed as far as they still look the same (`apps/api/src/lib/perceptual.ts`):
  each size is compared with its original patch by patch (structural similarity) and the lowest
  quality setting that passes is kept, never above the old fixed one. The demo pictures became 24%
  smaller as AVIF (3.36 to 2.56 MB at 960 px) and 30% as WebP (6.85 to 4.79 MB). The thresholds were set by eye on the
  store's own pictures, side by side at one and a half times their size.
- The podium, the homepage's largest picture on a phone, and the small pictures of flavours, designs
  and drifting pieces also come as AVIF (`npm run assets:avif`): 1193 KB of WebP became 462 KB, the
  phone's podium 18 to 7 KB. The quality floor is 40: at 30 the drips of the podium softened. The
  other stage pictures stay WebP: they are named in stylesheets, and this version of Next.js leaves
  addresses inside `image-set()` unresolved and drops the fallback, which broke them when tried.
- The flavour page's picture faded in from nothing, so it counted as shown only when the page next
  repainted, after its scripts (1.9 s on the slow phone once the picture itself arrived sooner). The
  picture the page opens with is now there at once; a flavour the visitor picks still arrives moving.
- The 3D: the library's `<Canvas>` registered all of three.js, so animation, sound and loaders
  travelled too. A lean canvas (`apps/web/src/three/Canvas.tsx`) registers only what the scenes use:
  three.js went from 151 to 124 KB (compressed), the film's scripts from 909 to 764 KB unpacked.
- The cake's shapes: the hidden top and bottom of each layer have 10 rings instead of 24, the flat top
  of a coating 4 instead of 12 (its texture laid as before), and creased shapes share their corners
  again. The heaviest picture of the film draws 171,000 triangles instead of 244,000, the shapes take
  1.8 MB of the graphics card instead of 2.6, and on the slow phone the pauses while the film gets
  ready fell from 255 to about 130 ms (starting three.js alone from 115 to 85 ms). Screenshots of the
  film, the hero and the builder before and after are the same to the eye; the builder's were
  identical to the pixel.

What changed on 21 December, first round:

- The homepage is sent with its first screen only (and the film, whose height the page depends on);
  the other sections are fetched two screens ahead. The page itself went from 54 to 35 KB
  (compressed), 288 to 122 KB of HTML.
- A section on its way keeps its real height (measured per type, phones and computers). With
  guessed heights the film seemed nearer on a Hebrew phone, which then fetched its 316 KB at once.
- The first picture of the shop, a product and the flavours is asked for in the page's first bytes.
- Tried and left out: styles inside the page (Next.js `inlineCss`). The homepage, the bag and the
  builder painted 0.2 to 0.6 s sooner on the slow phone, but the shop and product pages 0.3 to 0.4 s
  later: the styles travel twice in the page (once more in the data that wakes it up), Arabic text
  moved when its typeface arrived (CLS 0.07), and the browser's cache of style files is lost. On 4G
  the two ways were within 0.07 s of each other on every page.
- Arabic is the slowest homepage on the slow phone, and the reason was its typefaces, measured on
  21 December 2026 (same build, same data, every variant served the same way, middle of three runs;
  the typefaces were made smaller the same evening, see the next point):
  - English asks for one typeface at once (the headline's, 11 KB); Arabic asks for two (headline and
    text, 22 KB each), because the phone's own Arabic letters are much wider or narrower than the
    store's and lines would wrap again when the typeface arrives. The page paints once they are in.
  - Arabic text also needs each typeface's Latin file (31 and 23 KB, after the first paint): spaces,
    digits and punctuation are in it. In all, Arabic fetches 100 KB of typefaces, English 31 KB.
  - Without the two early typefaces, Arabic paints at 0.83 s, as fast as English (0.83 s), instead
    of 1.14 s, but its lines move when they arrive (CLS 0.07); with only the headline's, 1.08 s and
    CLS 0.06. Asking for them at low priority made no difference (1.16 s).
  - Not the cause: the page itself (37.9 KB against 35.6: Arabic letters take two bytes each, yet
    it arrives at 0.36 s against 0.34 s) and the work of shaping Arabic letters (about 20 ms of main
    thread before the first paint, as in English).
- Smaller Arabic typefaces (`scripts/arabic-fonts.py`, `apps/web/src/fonts/arabic`): Readex Pro and
  El Messiri cut to what an Arabic line is made of (letters, spaces, digits, punctuation) in the
  weights the store draws. An Arabic page on a phone now fetches two files, 31 KB, instead of four,
  99 KB (43 KB where a customer's review is quoted in the headline typeface). Old and new build side
  by side, taking turns, middle of 9 to 23 runs on the slow phone; two copies of the same build
  differ by up to 0.1 s this way, so only the first three rows are a difference:

  | Page | First paint before | after | Lines moved (CLS) before | after |
  | --- | --- | --- | --- | --- |
  | Home, Arabic | 1312 ms (1296 to 1452) | 1168 ms (1048 to 1272) | 0.000 | 0.000 |
  | Shop, Arabic | 1372 ms | 1256 ms | up to 0.068 | 0.000 |
  | Product, Arabic | 1516 ms | 1344 ms | 0.000 | 0.000 |
  | Cake builder, Arabic | 1052 ms | 1064 ms | 0.008 | 0.000 |
  | Home, English (not changed) | 944 ms | 932 ms | 0.000 | 0.000 |
  | Home, Hebrew (not changed) | 1112 ms | 1032 ms | 0.000 | 0.000 |

  The text looks the same: over seven Arabic pages on a phone and a computer, none of 1,568 pieces of
  text changed its width, its place or where it wraps; screenshots compare at SSIM 0.9998 to 1.0000;
  the outlines differ from Google's by at most 2 thousandths of the letter size, from rounding.

The bag's earliest date used to be worked out in the browser and kept its last sentence back until
2.4 seconds; the server now sends it with the page.

The homepage no longer loads the 3D library for the hero: it arrives only when the visitor nears the
scroll story, which took the desktop homepage from 509 to 228 KB of JavaScript. What keeps it there:

- The hero's podium and drapes are asked for in the first bytes, the podium first.
- Parts of a page that are far from the screen sleep (`content-visibility` in `motion.css`).
- A card's second picture is fetched only after the page itself has loaded (`data-warm`).
- The headline's typeface is asked for in the first bytes; in Arabic the text typeface too, because
  lines wrap differently in the system's Arabic (the Arabic shop moved by 0.19 without it).
- The live curtain's program is prepared by the graphics driver in the background; the still curtain
  stays closed until it is ready. Waiting for it cost 0.26 seconds of LCP on the slow phone, now 0.02.
- The shekel sign comes from the device's own typeface: in the web typefaces it is in a 27 KB file of
  rare letters that nothing else needs.
- Links of the shop fetch their page when the pointer, a finger or the focus reaches them.
- The bag's requests finish even if the visitor leaves the page at once (`keepalive`).
- `@velours/shared` is split so that the validation library (zod) no longer reaches the browser.

INP is measured from the script's own taps: opening the bag and menus, a shop filter, "Add to bag",
builder choices and flavours; "–" means no tap was made on that page. JavaScript is the compressed
amount downloaded.

### Graphics lab

`npm run bench:3d` measures the live scenes the same way every time (`scripts/bench-3d.mts`): each
twice, with every quality knob held at its best (`?gfx=fixed`) and with the adaptive quality, then
photographs each knob level against the best at the same camera. Run on 21 December 2026 on the
production build; Chrome used the laptop graphics (Intel UHD) on a 165 Hz screen, so the engine aims
at 120 pictures a second (8.3 ms). "Phone" is a 390×844 screen at pixel ratio 2.625 with the processor
slowed four times. Card time is the 75th percentile from WebGL timer queries.

| Scene | Profile | Fixed: fps / p99 / dropped | Adaptive: fps / p99 / dropped | Card time | Triangles (median / heaviest) | Same picture? |
| --- | --- | --- | --- | --- | --- | --- |
| Cake builder (turned by mouse) | computer | 165 / 6.2 ms / 0 of 831 | 165 / 6.2 ms / 0 of 828 | 4.6 ms | 93,442 / 187,466 | identical |
| Product 3D view | computer | 118 / 12.4 ms / 230 of 595 | 118 / 12.3 ms / 234 of 594 | 9.9 ms | 147,826 / 296,234 | identical |
| Cake builder | phone | 165 / 6.2 ms / 0 of 834 | 165 / 6.2 ms / 0 of 832 | 2.7 ms | 93,442 / 187,466 | identical |
| Product 3D view | phone | 154 / 12.2 ms / 55 of 776 | 155 / 12.2 ms / 51 of 783 | 4.6 ms | 147,826 / 296,234 | SSIM 0.9999 |
| Story film (scrolled through) | computer | 160 / 12.2 ms / 4 of 117 | 164 / 6.2 ms / 1 of 117 | – | 602 / 171,498 | see below |
| Story film | phone | 136 / 18.3 ms / 17 of 106 | 136 / 18.2 ms / 20 of 105 | – | 20 / 171,106 | see below |
| Live curtain (opening, wind) | computer | 156 / 18.1 ms / 24 of 763 | 157 / 12.2 ms / 24 of 765 | – | 4 / 4 | moves, not compared |

What it shows:

- Where a device keeps up, the adaptive quality changes nothing: same speed, the same picture to the
  pixel. No long tasks in any scene.
- The product's 3D view on the laptop graphics is held back by the card (9.9 ms a picture against
  8.3). The engine says so (cause: the card), but none of the steps it may take would help this
  device: the render size cannot go below the screen's own pixel ratio of 1, the contact shadow at
  half size was tried in a longer session and made the card no faster (judged over three reports
  against the earlier swing), and the cast shadows are kept above 55 pictures a second. So it leaves
  the view as it is, at 118 pictures a second. An earlier version of the controller kept that useless
  step after one lucky report and stuttered at every change (1% low 75 → 40 fps); the judging was
  made statistical because of it.
- The film and the curtain keep their own pacing (the film's `Pacer`, the curtain's own), so
  their two runs differ only by chance: the film's pictures of the two runs differ by SSIM 0.92 to
  0.96 because its dust and light move with time. That is the noise between two identical runs, not
  an effect of the engine.

What each step costs the eye (SSIM mean / worst patches, against every knob at its best, same camera;
the thresholds are SSIM 0.97, worst 0.85, edges 0.95, ΔE 2.3):

| Step | Builder | Product |
| --- | --- | --- |
| Contact shadow 512 → 256 | 1.0000 / 0.998: cannot be told apart | 1.0000 / 0.999 |
| Render size 1.5 → 1.25 (phone) | 0.9973 / 0.949, within | 0.9919 / 0.864, within |
| Render size 1.5 → 1 (phone) | 0.9954 / 0.904, within | 0.9853 / 0.764, edges 0.955: visible |
| Cast shadows off | 1.0000 (this design casts none) | 0.9935 / 0.768: visible |

So the smallest render size and switching shadows off are used only when a stage runs below 55
pictures a second.

The film's polished floor was meant to mirror the cake, but its mirror camera is a copy made at the
first reflection, when the film's camera saw only the set: it mirrored the curtain and never the
cake (found while writing the graphics skills). Since 21 December 2026 it mirrors the cake as well.
On the laptop graphics this draws up to 64 calls a picture instead of 49; frame times stayed within
run-to-run noise (p50 6.3–6.6 ms against 6.2–6.6, p99 15–18 ms against 14–18). Phones have no
mirror, so nothing changed there. Pictures before and after differ only on the floor (0.1–0.3% of
the pixels).

### Smoothness

Every single picture timed while the whole homepage is scrolled at an even 900 px a second, in
Chrome on the development computer (165 Hz screen, so 165 is the most there can be). "Worst" is the
longest single picture: anything above about 50 ms is seen as a jerk.

| | Pictures per second, by part of the page | Worst picture |
| --- | --- | --- |
| Before (laptop graphics, Intel UHD) | top 49, film 52, rest 48–157 | 1.6 s |
| Laptop graphics, first visit | top 144, film 124–141, rest 152–160 | 73 ms |
| Laptop graphics, later visits | 160–165 everywhere | 18 ms |
| Graphics card (RTX 2060), first visit | film 160–165, rest 113–156 | 0.3 s |
| Graphics card, later visits | 163–165 everywhere | 12 ms |
| Phone-size screen, later visits | 155–165 everywhere | 37 ms |

The 1.6 s were the page waiting for the graphics driver to prepare the film's materials. On a first
visit the browser still prepares programs for its own drawing (on the graphics card, through Dawn,
about a quarter of a second each); most are done while the visitor looks at the top of the page
(see BRAND.md), and browsers keep them for later visits. The phone figures come from a phone-size
window on a computer: try the film on the phones your customers use.

### Fixed while measuring

Fixed while measuring: two pages shifted after loading (CLS 0.30 and 0.48 on desktop), the
flavour page was wider than phone screens, and the bag took 2.6 s to show on phones; all three are
within the targets above. Real visitors' numbers depend on their devices and the server: measure the
live store with `BASE=https://your-domain npm run measure`, or with Chrome's Lighthouse.

## Accessibility scan

axe-core (WCAG 2.2 A and AA rules) on eight pages of the Rose themes, light and dark, on phone and
desktop: no open problems. The tool cannot judge text over pictures and gradients. On the homepage
that text (hero, large card, flavours, story, seasonal cards, weddings) was measured against what is
really behind it, in both modes and on both screens: at least 4.5:1, and 3:1 for large headings.

## Security checks

Done on the finished store, in addition to the security tests above:

| Check | Result |
| --- | --- |
| `npm audit` (all packages, including development tools) | 0 known vulnerabilities |
| Secrets in the browser bundles: the storefront's and admin's built JavaScript searched for every server setting and secret name | None found; no setting is exposed to the browser (`NEXT_PUBLIC_` is not used at all) |
| Hard-coded keys in the source | None |
| Security headers, production build | Storefront and admin: a content security policy with a fresh nonce per page and `strict-dynamic`, no `unsafe-eval`, `frame-ancestors 'none'`; `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`; HSTS. API: the same through Helmet |
| Raw database queries | Only parameterised; no `$queryRawUnsafe` |
| Data written into pages | Structured data for search engines escapes `<`; theme colours and fonts are checked against strict patterns before reaching CSS |
| Uploads | Recognised by their content, not their name; pictures re-encoded (removing hidden metadata such as location); a fake picture, an SVG with script and an HTML file are refused |
| Open redirects | No address taken from a request is used as a redirect |
| Pages wider than the screen | 28 pages × 3 languages at 390 px and 820 px: none |

Fixed during these checks: a staff member without any settings permission received "invalid
input" instead of "not allowed"; a cancelled unpaid order could still be paid without the money
being returned; a broken picture caused a server error instead of a clear message; picture CDN
addresses were blocked by the security policy; and in one theme the accent colour was slightly
below the contrast minimum for text.
