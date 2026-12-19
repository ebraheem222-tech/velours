# The Velours API

One REST API serves the storefront and the admin. Its complete reference, every path with its
request and response schemas, is **`docs/openapi.json`** (OpenAPI 3.1: 136 paths, 174 operations).
Open it in any OpenAPI viewer (for example the Swagger Editor or Redocly), or import it into
Postman or Insomnia. A running API also serves it at `/api/v1/openapi.json`.

The reference is generated from the same declarations that validate requests at run time, so it
cannot drift from the code. After changing a route:

```
npm run openapi --workspace @velours/api
```

## Where it lives

All paths start with `/api/v1`. Browsers reach the API through the storefront's own address
(`https://your-store/api/v1/...`), which forwards the requests; cookies therefore stay
first-party and the API's own address is never exposed. `GET /api/health` (outside `/api/v1`,
reachable on the API itself) answers `{"ok":true,"db":"up",...}` or 503 when the database is down.

## Conventions

| Topic | Rule |
| --- | --- |
| **Money** | Whole numbers in the currency's smallest unit (agorot): `24000` is ₪240.00. Fields end in `Minor` |
| **Language** | Set by the `X-Locale` header (`ar`, `he`, `en`), else `Accept-Language`, else Arabic. Text fields in requests are objects with one value per language: `{"ar": "…", "he": "…", "en": "…"}` |
| **Lists** | `?page=1&pageSize=24` (at most 100). Answers carry `items`, `total`, `page`, `pageSize`, `pages` |
| **Dates** | ISO 8601 in UTC; delivery days are plain dates (`2026-12-24`) in the store's time zone |
| **Prices** | Always worked out by the server. A price sent by a client (in the bag, the cake builder or checkout) is ignored |

## Signing in

Sessions are cookies, set by the API and never readable by page scripts (`HttpOnly`,
`SameSite=Lax`, and `Secure` in production):

- **Customers:** `POST /api/v1/auth/login` sets `vl_sid`. Guests get a bag without signing in.
- **Staff:** `POST /api/v1/admin/auth/login` sets `vl_staff`. When two-step sign-in is on, the
  first try answers 401 `code_required`; send the same request again with the 6-digit `code`.
  Setting it up: `/api/v1/admin/auth/totp/setup`, then `/totp/enable`. Each admin route requires a
  permission (see `packages/shared/src/permissions.ts`); without it the answer is 403 `forbidden`.
- **Sensitive actions** (refunds, deleting products, store settings, staff and roles) answer 403
  `confirm_password` until the person confirms their password with
  `POST /api/v1/admin/auth/confirm`, which allows them for 10 minutes.

## Protection against forged requests

Every `POST`, `PUT`, `PATCH` and `DELETE` under `/api/` must send the header `X-Velours: 1`, and,
when the browser sends an `Origin`, it must be the store's own address. A form on another website
cannot add the header, so it cannot act with a visitor's cookies. Answer when missing: 403 `csrf`.
Payment webhooks are exempt: they are checked by their signatures instead.

## Repeating a request safely

Placing an order (`POST /api/v1/checkout`) and refunding (`POST /api/v1/admin/orders/{id}/refund`)
need an `Idempotency-Key` header: 16 to 100 letters, digits, `-` or `_`, new for each intended
action. Sending the same request again with the same key (after a lost connection, a double
click) returns the first answer instead of ordering or refunding twice. The same key with a
different request answers 409 `idempotency_mismatch`. Keys are remembered for 24 hours.

## Errors

Every error has the same shape:

```json
{ "error": { "code": "capacity_full", "message": "This date is fully booked" } }
```

`code` is stable and meant for programs (the storefront words its messages from it in each
language); `message` is English for developers. Invalid input answers 400 `invalid_input`, with
`details` listing each field: `[{"path": "address.city", "message": "…", "code": "…"}]`.

| Status | Meaning |
| --- | --- |
| 400 | The request is wrong; `code` says what (`invalid_input`, `cake_required`, `no_delivery_zone`…) |
| 401 | Not signed in, or the session ended |
| 403 | Not allowed: `forbidden`, `csrf`, `confirm_password` |
| 404 | No such thing, or not yours (another customer's order answers 404, not 403) |
| 409 | The state does not allow it: `capacity_full`, `day_closed`, `bad_transition`, `payment_closed`… |
| 413 | The body or file is too large |
| 429 | Too many requests (`rate_limited`) or a locked staff account (`locked`) |

## Rate limits

Counted per signed-in person, or per visitor address. Over the limit: 429 `rate_limited`.

| Group | Limit | Used by |
| --- | --- | --- |
| login | 10 per 10 minutes | Customer and staff sign-in, two-step codes |
| register | 5 per hour | New accounts |
| passwordReset | 5 per hour | Password reset requests |
| checkout | 20 per 10 minutes | Placing orders |
| forms | 6 per 10 minutes | Contact, events, newsletter, discount codes, gift cards |
| tracking | 30 per 10 minutes | Looking up an order by number |
| search, cart | 120 per minute | Search, the bag |
| quote | 240 per minute | Cake builder prices |
| general | 600 per minute | Everything else for visitors |
| staff | 1200 per minute | Everything else in the admin |

Uploads have their own limits: 60 per 10 minutes for each staff member, 10 per 10 minutes for
customers' reference photos. Staff accounts also lock for 15 minutes after 8 wrong passwords
(429 `locked`).

## Payment webhooks

`POST /api/v1/payments/webhooks/{provider}` (`stripe`, `payplus`, `sandbox`). Each adapter checks
the provider's signature on the raw body (Stripe: `Stripe-Signature`, with a 5-minute tolerance;
PayPlus: the `hash` header; sandbox: an HMAC with `APP_SECRET`). A repeated event is recognised and
acknowledged without acting twice. A payment whose amount or currency differs from the order is
marked failed rather than accepted.

## Main paths

| Area | Examples |
| --- | --- |
| Storefront and catalogue | `GET /bootstrap`, `GET /products`, `GET /products/{slug}`, `GET /search/suggest` |
| Cake builder | `GET /builder`, `POST /builder/quote`, `POST /builder/availability`, `POST /builder/reference` (a photo) |
| Bag and checkout | `GET /cart`, `POST /cart/items`, `POST /cart/coupon`, `GET /checkout/options`, `GET /checkout/availability`, `POST /checkout` |
| Orders | `GET /orders/{number}?t=…` (the customer's link), `POST /orders/{number}/pay` |
| Account | `POST /auth/register`, `POST /auth/login`, `GET /account/orders` |
| Admin | `/admin/orders`, `/admin/production/calendar`, `/admin/products`, `/admin/settings`, `/admin/staff`, `/admin/audit` … |

All under `/api/v1`. The reference lists every one with its fields and answers.
