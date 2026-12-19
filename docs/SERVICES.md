# Outside services

Everything the store needs to **run in development** is included and free: the local database,
the sandbox payment provider, and an email outbox that keeps messages in the database. A live store
needs some outside services. This page lists each one, whether it is required, what it needs from
you, and whether it costs money. Prices change, so none are quoted here: check each provider's
current pricing page before choosing.

No feature uses a paid AI service, and the store loads nothing from other websites in visitors'
browsers: no fonts, analytics, maps or tracking scripts.

## Required for a live store

| Service | Used for | What you provide | Cost |
| --- | --- | --- | --- |
| **A server or hosting platform** | Running the three apps | A Linux server with Docker, or a Node.js platform ([DEPLOY.md](DEPLOY.md)) | Paid, monthly |
| **A domain name** | The store's address | DNS pointing at the server | Paid, yearly |
| **HTTPS certificate** | Encryption | Nothing: Caddy gets one from Let's Encrypt and renews it | Free |
| **PostgreSQL 15+** | All store data | Runs inside Docker Compose, or a managed database (`DATABASE_URL`) | Free in Compose; managed services are paid, some with small free plans |
| **A payment provider** | Card payments and refunds | An approved merchant account and its keys (below) | A fee per payment, set by the provider or your contract |
| **Email sending (SMTP)** | Order confirmations and updates, password resets, newsletter confirmations | `SMTP_URL` and a sender address on your domain (`MAIL_FROM`), with the provider's SPF/DKIM DNS records so mail is not marked as spam | Most providers have a small free allowance, then paid |

### Payment providers

The store talks to each provider through an adapter (`apps/api/src/modules/payments`). Customers
pay on the provider's own page, so card numbers never reach the store. Each adapter checks the
signature of every webhook before believing it, and refunds go through the provider's API.
Payments are charged in shekels (ILS), the store's currency.

| Provider | Settings | Test mode | Notes |
| --- | --- | --- | --- |
| **PayPlus** (Israel) | `PAYPLUS_API_KEY`, `PAYPLUS_SECRET_KEY`, `PAYPLUS_PAGE_UID`, `PAYPLUS_ENV` | `PAYPLUS_ENV=sandbox` with sandbox keys from PayPlus | Needs a merchant agreement with PayPlus |
| **Stripe** | `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Keys starting `sk_test_` | Stripe opens accounts only for businesses registered in the countries listed at [stripe.com/global](https://stripe.com/global). Check that the bakery's country is listed before choosing it |
| **Sandbox** | `PAYMENT_PROVIDERS=sandbox` | Always | Pretend payments for development and tests. Refused in production |

Whichever you choose, rehearse with its test mode first: an order, a payment, a refund from the
admin, and a declined card.

## Optional

| Service | Used for | Settings | Cost |
| --- | --- | --- | --- |
| **Redis 7** | Background jobs that survive restarts; needed when running several API copies | `REDIS_URL` | Free in Docker Compose; managed Redis is paid |
| **S3-compatible storage** (Amazon S3, Cloudflare R2, Backblaze B2, MinIO) | Pictures and customers' reference photos, off the server | `STORAGE_DRIVER=s3`, `S3_*`; two buckets, the second private | Paid by storage and traffic |
| **A CDN for pictures** | Faster pictures far from the server | `MEDIA_PUBLIC_URL` (the public bucket's CDN address) | Often included with the storage |
| **Twilio** | A text message to customers when an order arrives (switched on in Admin › Settings) | `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM` | Paid per message, plus a monthly number |
| **Off-server backups** | Copies of the nightly dumps ([DEPLOY.md](DEPLOY.md#backups)) | Any storage you trust | Paid by storage |

## Used while building, not while running

| Service | Used for | Cost |
| --- | --- | --- |
| **Google Fonts** | The typefaces are downloaded once when the storefront is built and then served by the store itself | Free, no account. The build needs internet access |
| **npm registry** | Installing packages (`npm ci`) | Free |
| **GitHub Actions** | The automatic checks in `.github/workflows/ci.yml` | Free minutes each month on GitHub's plans, then paid |
| **Docker Hub** | The base images: `node`, `postgres`, `redis`, `caddy` | Free for this use |

## Where each secret goes

Secrets live only in the server's environment (`.env` for Docker, `.env.local` in development, or
the platform's settings screen). None is in the source code, and the browser never receives one:
the storefront and admin containers are not even given them. The admin shows which providers are
connected, never their keys.
