# Testing and measured results

## Running the checks

| Command | What runs |
| --- | --- |
| `npm run check` | Type checks (all apps), lint, and every unit and API test |
| `npm test` | Unit and API tests only |
| `npm run test:e2e` | Browser tests in Google Chrome (35 seconds against a running store) |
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

131 automatic tests (Vitest) and 13 browser tests (Playwright), all passing on 19 December 2026.

| File | Tests | What it proves |
| --- | --- | --- |
| `packages/shared/src/cake-builder.test.ts` | 12 | Custom cake prices from servings, tiers and options; lead times; allergens of every chosen part; every rule (unknown or switched-off options, tier limits, supports, incompatible pairs, inscription length) |
| `packages/shared/src/shared.test.ts` | 16 | Money without rounding drift, VAT inside prices, shekel formats per language; the order steps staff may take; Israel's time zone across clock changes; permissions; themes and colour overrides; allergen lists |
| `packages/shared/src/themes-contrast.test.ts` | 48 | Every theme's text, secondary text, button and link colours reach 4.5:1 on the surfaces they are used on |
| `apps/api/test/purchase.test.ts` | 4 | A whole purchase: bag, server-side prices, test payment, confirmation; a stranger cannot read the order; empty bag, missing address and unaccepted terms are refused |
| `apps/api/test/pricing.test.ts` | 6 | Discount codes (percentage, minimum order, one use), gift cards (partial use, balance), delivery areas and fees, closed days, and two customers racing for the last kitchen place (one gets it, the other a clear refusal) |
| `apps/api/test/builder.test.ts` | 4 | Designs priced line by line on the server (a price sent by the browser is ignored), impossible designs refused with reasons, the pastry chef's approval, a full refund on rejection |
| `apps/api/test/orders.test.ts` | 4 | Kitchen stages and customer emails, no skipping payment, stock and kitchen space held and given back on cancelling, a payment arriving after cancelling refunded |
| `apps/api/test/payments.test.ts` | 7 | Webhooks: wrong signatures refused, repeated events applied once, wrong amounts refused, declined cards retried, double payments refunded, late payments after expiry; refunds in parts, never more than paid, once per request |
| `apps/api/test/providers.test.ts` | 11 | The Stripe and PayPlus adapters: signature checks (tampering, wrong keys, replays, key rotation), the exact requests sent (amount, currency, language, callback, repeat-safe keys), reading answers and refusals, refunds. Two deliberately planted bugs (a wrong charged amount, a missing sender check) both made these tests fail |
| `apps/api/test/security.test.ts` | 16 | Forged-request protection, cookie flags, every role kept to its permissions, signing out on access changes, protected roles, password re-confirmation, account lockout, rate limits, customers kept apart, no password hashes in answers, uploads (clean re-encoding, fake pictures refused, private reference photos) |
| `apps/api/test/staff-cli.test.ts` | 3 | The staff command: add, reset, switch off and on, unlock; the last owner cannot be switched off |
| `tests/e2e/purchase.spec.ts` | 3 | In Chrome: a guest buys a cake for pickup and pays; a declined card keeps the order open; checkout explains what is missing |
| `tests/e2e/builder.spec.ts` | 1 | The builder's price follows each choice, shows the disclaimer, and puts the design in the bag |
| `tests/e2e/admin.spec.ts` | 3 | A wrong password is refused; the owner signs in and opens an order; visitors get no admin data |
| `tests/e2e/languages.spec.ts` | 3 | Arabic and Hebrew right to left, English left to right, seven pages each on a phone screen: correct direction, nothing wider than the screen, no errors |
| `tests/e2e/motion.spec.ts` | 3 | The 3D cake appears on large screens without any security-policy error; phones and "reduce motion" keep the still picture |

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
and 1.6 Mbit/s downloads. Measured on 19 December 2026 on the production build (storefront) with
the development API, on the development computer. Targets: LCP under 2.5 s, CLS under 0.1, INP
under 200 ms.

| Page | Phone LCP | Phone CLS | Phone INP | Desktop LCP | Desktop CLS | Desktop INP | JavaScript |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Home, English | 1176 ms | 0.000 | 104 ms | 292 ms | 0.000 | 32 ms | 214 KB (phone) / 545 KB (desktop, with 3D) |
| Home, Arabic | 1248 ms | 0.000 | 88 ms | 296 ms | 0.012 | 32 ms | same |
| Home, Hebrew | 1132 ms | 0.000 | – | 292 ms | 0.000 | – | same |
| Shop | 1096 ms | 0.024 | 104 ms | 272 ms | 0.001 | 24 ms | 211 KB |
| Product | 1108 ms | 0.000 | 56 ms | 288 ms | 0.000 | 16 ms | 214 KB |
| Cake builder | 964 ms | 0.000 | 64 ms | 264 ms | 0.000 | 16 ms | 506 KB |
| Flavours | 1048 ms | 0.001 | 32 ms | 252 ms | 0.000 | – | 213 KB |
| Bag, empty | 856 ms | 0.000 | – | 244 ms | 0.000 | – | 211 KB |
| Bag, one cake | 848 ms | 0.002 | – | 248 ms | 0.001 | – | 211 KB |

INP is measured from the script's own taps: opening the bag and menus, a shop filter, "Add to bag",
builder choices and flavours; "–" means no tap was made on that page. JavaScript is the compressed
amount downloaded.

Fixed while measuring: two pages shifted after loading (CLS 0.30 and 0.48 on desktop), the
flavour page was wider than phone screens, and the bag took 2.6 s to show on phones; all three are
within the targets above. Real visitors' numbers depend on their devices and the server: measure the
live store with `BASE=https://your-domain npm run measure`, or with Chrome's Lighthouse.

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
