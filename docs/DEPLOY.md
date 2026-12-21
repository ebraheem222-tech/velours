# Going live

Two ways to run the store for real customers:

- **Docker Compose on one server** (below). Everything in one place: HTTPS, the three apps,
  PostgreSQL and Redis. Suits a single bakery well.
- **A hosting platform** that runs Node.js apps, with a managed PostgreSQL. See
  [Without Docker](#without-docker).

To show the store to somebody first, free of charge: [a demo link](#a-demo-link).

Either way, have these ready first (details and costs in [SERVICES.md](SERVICES.md)):

| You need | Why |
| --- | --- |
| A domain name | The store's address. HTTPS is set up automatically |
| A payment provider account (Stripe or PayPlus) | Taking card payments. The sandbox is refused in production |
| An email sending service (any SMTP) | Order confirmations, password resets, newsletter confirmations |
| A plan for backups | The database and the uploaded pictures (see [Backups](#backups)) |

## Docker Compose

### 1. The server

Any Linux server with Docker Engine and the Compose plugin
([install guide](https://docs.docker.com/engine/install/)). Two CPU cores and 4 GB of memory is a
comfortable start; building the images is the heaviest step, and the build downloads the web
fonts from Google Fonts, so it needs internet access. Point your domain's DNS (an `A` record, and
`AAAA` for IPv6) at the server, and let ports 80 and 443 through its firewall.

### 2. Settings

```
git clone <your repository> velours && cd velours
cp .env.example .env
```

Fill in `.env`. Compose sets `NODE_ENV`, the database and Redis addresses and `TRUST_PROXY` itself.

| Setting | Value |
| --- | --- |
| `SITE_ADDRESS` | Your domain, e.g. `cakes.example.com` |
| `PUBLIC_WEB_URL` | `https://` and the same domain |
| `APP_SECRET` | 32+ random characters (the template shows a command). Set once, keep it |
| `POSTGRES_PASSWORD` | A long random password of letters and digits (it becomes part of a URL) |
| `PAYMENT_PROVIDERS` | `stripe`, `payplus` or `stripe,payplus`, plus that provider's keys |
| `SMTP_URL`, `MAIL_FROM` | Your email service, and the sender customers see |
| `SEED_OWNER_EMAIL` | The owner's email address for the first admin account |

`STORAGE_DRIVER=local` keeps uploaded pictures in a Docker volume on this server (included in the
backups below). For storage that survives the server, use `s3` (see [SERVICES.md](SERVICES.md)).

### 3. Start

```
docker compose up -d --build
docker compose logs -f tools api
```

The order is fixed: PostgreSQL and Redis start; `tools` applies the database migrations and, on a
new database, prepares the store (roles, settings, pages; no demo products) and exits; then the
API starts, then the admin and storefront, then Caddy, which fetches the HTTPS certificate. The
API refuses to start with unsafe settings and says which, e.g. a short `APP_SECRET` or the
sandbox payment provider.

Only Caddy is reachable from outside. PostgreSQL, Redis, the API and the admin listen on Docker's
private network only.

To include the demo catalogue (for a rehearsal), set `SEED_ARGS=--if-new` in `.env` before the
first start.

### 4. The owner's first sign-in

If `SEED_OWNER_PASSWORD` was left empty, give the owner a new password and print it in your own
terminal:

```
docker compose run --rm tools node dist/staff.js reset owner@your-domain.com --print
```

Then sign in at `https://your-domain/admin`, change the password (My account), and switch on
two-step sign-in. The seed also writes the password to `.data/owner-login.txt` on the server
(readable by root); delete that file once you have signed in.

### 5. Payments

- **Stripe:** in the Stripe dashboard, add a webhook endpoint
  `https://your-domain/api/v1/payments/webhooks/stripe` for the events
  `checkout.session.completed`, `checkout.session.async_payment_succeeded`,
  `checkout.session.async_payment_failed` and `checkout.session.expired`. Put its signing secret
  in `STRIPE_WEBHOOK_SECRET` and the secret key in `STRIPE_SECRET_KEY`.
- **PayPlus:** set `PAYPLUS_API_KEY`, `PAYPLUS_SECRET_KEY`, `PAYPLUS_PAGE_UID` and
  `PAYPLUS_ENV=production`. The store gives PayPlus its callback address with each payment link,
  so nothing has to be entered in PayPlus.

Rehearse with test keys first (`sk_test_…`, or `PAYPLUS_ENV=sandbox`): place an order, pay, refund
it from the admin, and check the order history shows each step.

After changing `.env`: `docker compose up -d` (no rebuild needed).

### Trying it on your own computer

With Docker Desktop: `SITE_ADDRESS=:80`, `PUBLIC_WEB_URL=http://localhost`, and test payment keys
(the sandbox is refused in production mode). Then open http://localhost. Plain http works only on
`localhost` itself; anywhere else, use a domain so Caddy can serve HTTPS.

### Updating

```
git pull
docker compose up -d --build
```

`tools` runs any new migrations before the new API starts. Back up first.

### Useful commands

| Command | What |
| --- | --- |
| `docker compose ps` | What is running, and whether it is healthy |
| `docker compose logs -f api` | The API's log (one JSON line per event) |
| `docker compose run --rm tools node dist/staff.js list` | Staff accounts |
| `docker compose run --rm tools node dist/staff.js unlock <email>` | Lift a sign-in lock |
| `docker compose run --rm tools node dist/staff.js reset <email> --clear-two-step --print` | New password, two-step off (lost phone) |
| `docker compose exec postgres psql -U velours velours` | The database console |

## Backups

What to keep: the **database** (orders, customers, catalogue, settings) and the **uploaded
pictures** (the `uploads` volume, unless they live in S3 storage). A backup that has never been
restored is a hope, not a backup: restore one to a spare machine now and then.

```
# database: a compressed dump
docker compose exec -T postgres pg_dump -U velours -Fc velours > velours-$(date +%F).dump

# uploaded pictures
docker run --rm -v velours_uploads:/data -v "$PWD":/backup alpine \
  tar czf /backup/uploads-$(date +%F).tgz -C /data .
```

Run both every night (cron) and copy the files off the server. To restore a dump (it replaces
what is in the database): stop the API with `docker compose stop api web admin`, then
`docker compose exec -T postgres pg_restore -U velours -d velours --clean --if-exists < file.dump`,
then `docker compose up -d`.

After replacing the whole database, also start the storefront from a fresh container or delete
`apps/web/.next/cache/fetch-cache`: it keeps copies of catalogue pages on disk, and the first visitor
could otherwise be offered products of the old database that the new one refuses.

Managed PostgreSQL services usually include daily backups and point-in-time restore; check that
yours does and for how long it keeps them.

## A demo link

To show the store to somebody before going live: a public address with the demo catalogue and test
payments, on free plans. Not for selling: the "demo store" notice stays on, search engines are asked
to leave it out, and the API refuses to start with real payment keys. Vercel's free plan is for
non-commercial use only; a store that sells needs a paid plan there, or one of the two other ways.

Everything runs on [Vercel](https://vercel.com), as three projects of the same GitHub repository, with
a PostgreSQL database at [Neon](https://neon.com) (region *Frankfurt*). A push to the repository's
main branch publishes all three.

| Project | Root Directory | Environment Variables |
| --- | --- | --- |
| API | `apps/api` | `DATABASE_URL` (Neon > Connect, the pooled address), `PUBLIC_WEB_URL`, `SEED_OWNER_EMAIL`, `SEED_OWNER_PASSWORD` |
| Admin | `apps/admin` | `API_INTERNAL_URL`, `PUBLIC_WEB_URL` |
| Storefront | `apps/web` | `API_INTERNAL_URL`, `ADMIN_INTERNAL_URL`, `PUBLIC_WEB_URL` |

`PUBLIC_WEB_URL` is the storefront's address everywhere (`https://<its project>.vercel.app`), the other
two are the addresses of the API and admin projects. Addresses are fixed when a project is built:
after changing one, redeploy. Import the API first: its first build makes the tables, the demo
catalogue with its pictures and the owner's account (about ten minutes; later builds only bring the
tables up to date). The admin is then at `<storefront>/admin`.

What is different from a server (`apps/api/src/vercel.ts`):

- Files are kept in the database, and a request can carry 4.5 MB at most: phone photos usually fit,
  videos do not.
- Vercel hides visitors' addresses from the API, so the shield notes attacks but shuts nobody out.
- Emails wait in the outbox unless `SMTP_URL` is set.
- Changing the database's password signs everybody out (or set `APP_SECRET` to a fixed random value).

## Without Docker

Any host that runs Node.js 22.12+ works. The store is three processes:

| Process | Command (from the repository folder) | Port |
| --- | --- | --- |
| API | `npm run start --workspace @velours/api` | `PORT`, default 4050 |
| Storefront | `npm run start --workspace @velours/web` | 3050 |
| Admin | `npm run start --workspace @velours/admin` | 3060 |

1. Build: `npm ci && npm run build`. **Set `API_INTERNAL_URL` and `ADMIN_INTERNAL_URL` before
   building**: the storefront's forwarding of `/api/v1`, `/media` and `/admin` is fixed at build
   time.
2. Before each start of a new version: `npm run db:migrate:deploy`. The first time only:
   `npm run db:seed -- --if-new --no-demo`.
3. Route the public domain to the storefront only. It forwards the API and admin paths itself.
   Keep `LOCAL_STORAGE_DIR` an absolute path (or use S3): a relative one is read from the API's
   folder, `apps/api`.

Things to get right on a platform:

- **`TRUST_PROXY`:** set `1` only when a proxy in front **replaces** the visitor's
  `X-Forwarded-For` header (Caddy does; most platform routers append the visitor's address, which
  also works with `1`). Rate limits and the shield (which shuts out attacking addresses) use that
  address: with `0` behind a proxy, all visitors share one limit, and the shield, which never shuts
  out private-network addresses, cannot shut anybody out. The security page warns about this.
- **Disk:** many platforms wipe the disk on every deploy. Use `STORAGE_DRIVER=s3` there.
- **Videos:** the admin uploads videos of up to 250 MB. A proxy in front must let a request that
  large through (Caddy does by default; nginx needs `client_max_body_size 260m;`, and many platform
  routers have their own limit). Uploads are written to the system's temporary folder while they
  arrive, so keep a few hundred MB free there. Videos are sent to visitors in byte ranges (what
  Safari needs to play them at all); a CDN in front of S3 storage does this by itself.
- **Several API copies:** give them Redis (`REDIS_URL`) and set `RUN_WORKER=false` on all but one.

## What production mode refuses

With `NODE_ENV=production` the API stops at start-up, naming the problem, when:

- `APP_SECRET` is missing or shorter than 32 characters,
- `DATABASE_URL` points at the local development database,
- `PAYMENT_PROVIDERS` includes `sandbox`,
- `STORAGE_DRIVER=s3` is missing its bucket or keys.

It also turns on secure cookies, HSTS (browsers then insist on HTTPS for a year), and the strict
content security policy without development exceptions.

## Security checklist

- Every staff member has their own account with the smallest role that fits (Admin › Staff and
  roles). Owners and managers switch on two-step sign-in.
- Refunds, staff changes and other sensitive actions ask for the password again; every change is
  in the security log (Admin › Security log).
- `.env` is readable only by the server's administrators, and never committed or sent by email.
- Keep the server updated, and rebuild the images monthly (`docker compose build --pull`) for
  security fixes in Node.js and the base system.
- If `APP_SECRET` leaks, change it: staff then set up two-step sign-in again, and links in old
  newsletter emails stop working.
