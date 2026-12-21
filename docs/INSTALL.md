# Running Velours on your computer

## What you need

- **Node.js 22.12 or newer** (with npm). Check with `node --version`.
- **Google Chrome**, only for the browser tests and for redrawing the demo pictures.

No database server is needed for development: `npm run dev` starts PGlite, a full PostgreSQL that
runs inside Node.js, and keeps its data in `.data/pglite`.

## First run

```
npm install
npm run dev
```

`npm install` also generates the API's database code from `apps/api/prisma/schema.prisma`. After
changing that file, run `npm run db:generate` again.

`npm run dev` does four things, in order:

1. starts the local database on port 5450 (or uses one already running there),
2. applies the database migrations,
3. on a brand-new database only, runs the seed: staff roles, an owner account, settings, pages,
   and a demo catalogue (16 categories, 38 products with pictures, 5 collections, 12 flavours and
   71 cake builder options),
4. starts the three apps.

| Address | What |
| --- | --- |
| http://localhost:3050 | The store. It sends visitors to their language: `/ar`, `/he` or `/en` |
| http://localhost:3050/admin | The admin (the storefront forwards it, so it shares the store's address) |
| http://localhost:4050 | The API. Its description: http://localhost:4050/api/v1/openapi.json |

**Signing in to the admin:** the seed makes up the owner's password and saves it, with the email
address, in `.data/owner-login.txt`. It is never printed. Change it after signing in (Admin › My
account). To choose the address and password yourself, set `SEED_OWNER_EMAIL` and
`SEED_OWNER_PASSWORD` in `.env.local` before the first run.

Ctrl+C stops everything, the database included.

## Settings

Every setting is optional in development. To change one, copy `.env.example` to `.env.local` in the
repository folder and edit it there; `.env.local` is never committed. The template explains each
setting. The ones you are most likely to touch locally:

| Setting | Why |
| --- | --- |
| `DATABASE_URL` | Use your own PostgreSQL instead of the built-in one |
| `SMTP_URL`, `MAIL_FROM` | Actually send emails. Without them, messages stay in the database's outbox |
| `PAYMENT_PROVIDERS` | Add `stripe` or `payplus` (with their test keys) next to `sandbox` |

## Paying in development

The **sandbox** payment provider is on by default in development and in tests (and refused in
production). At checkout it opens a test page on the store with three choices: pay, simulate a declined
card, or cancel. Paying travels the same path as a real provider (a signed webhook marks the
order paid); a declined card leaves the order open for the customer to try again. No money is involved and no card details are asked for.

To rehearse a real provider, use its test mode: Stripe keys starting `sk_test_`, or PayPlus with
`PAYPLUS_ENV=sandbox`. See [SERVICES.md](SERVICES.md).

## Using your own PostgreSQL

PostgreSQL 15 or newer. The first migration enables the `pg_trgm` extension (used for search), so
the login running migrations must be allowed to create extensions, or a database administrator
must run `CREATE EXTENSION pg_trgm;` once beforehand.

```
# .env.local
DATABASE_URL=postgresql://user:password@localhost:5432/velours
```

Then `npm run dev` as usual: it migrates and, if the database is empty, seeds it.

## Starting again with a fresh store

Stop `npm run dev`, delete the `.data/pglite` folder (and `.data/uploads`, for the uploaded
pictures), and run `npm run dev` again. With your own PostgreSQL, run `npm run db:reset`, which
empties that database and seeds it again.

To prepare a store **without** the demo catalogue: `npm run db:seed -- --no-demo` on an empty
database.

## Redrawing the demo pictures

The demo pictures in `assets/renders` are drawn from the 3D cakes. With `npm run dev` running:

```
npm run assets:render                    # only pictures that are missing
npm run assets:render -- --force         # all of them
npm run assets:render -- noir-velours    # one product
npm run assets:render -- --art           # only the podium, glaze and ingredients of the design
npm run assets:render -- --quick         # rough and fast, for checking shapes
```

This needs Google Chrome and a graphics card with a Vulkan driver (any recent NVIDIA, AMD or Intel
one). Light is traced path by path, so a picture takes 15 to 90 seconds and all of them about an
hour on a mid-range card.

The seed imports the pictures into a new store. To replace the demo pictures in a store that already
exists, run `npm run db:pictures`: it exchanges only pictures marked as demo, never the bakery's own.
It also re-encodes pictures that were imported before the way the store encodes pictures changed
(see "Pictures that look the same at a smaller size" below), so a store set up earlier gets the
smaller files too.

The podium and the small pictures of the design (`apps/web/src/art`) also exist as AVIF, a third of
the size of their WebP. `assets:render` and `assets:drapes` remake them after drawing; to remake them
by hand, or to check that none is missing or out of date:

```
npm run assets:avif                      # make missing and outdated AVIF versions
npm run assets:avif -- --check           # only check (exits with 1 if one is missing or outdated)
```

### Pictures that look the same at a smaller size

Every uploaded picture, and every demo picture, is made in three widths as AVIF and WebP. Instead
of one fixed quality setting for all of them, each version is compared with the picture it was made
from (structural similarity, patch by patch: do brightness, contrast and texture still match?) and
the lowest setting that still looks the same is kept (`apps/api/src/lib/perceptual.ts`). A smooth
cake on an empty background ends up much smaller; a cut face full of crumbs keeps its detail. The
highest setting tried is the old fixed one, so no picture gets larger. On the demo pictures this made
AVIF files 24% and WebP files 30% smaller (3.36 to 2.56 MB and 6.85 to 4.79 MB at 960 px). Encoding takes about two seconds a picture instead of
under one, so preparing a brand-new store with demo pictures takes about three and a half minutes.

## Trying the store on a phone

Both `npm run dev` and `npm run preview` (below) print an address such as
`http://192.168.1.20:3050` when they start. Open it on a phone on the same Wi-Fi. If the page does
not open, allow Node.js through the Windows firewall for private networks. This works only for a
store that runs on your own computer: a live store accepts its own address alone.

## Running the fast version locally

```
npm run build
npm run preview
```

`npm run preview` runs the built storefront and admin with your local data and the test payment
provider. Pages open several times faster than with `npm run dev`; use it to show the store to
others. Stop `npm run dev` first (they use the same ports), and build again after changing code.

## Running in production mode

```
npm run build
npm start
```

`npm start` runs the three built apps on the same ports. It reads `.env.local` unless
`NODE_ENV=production` is already set. Production mode refuses unsafe settings, such as no
`APP_SECRET` or the local development database (see [DEPLOY.md](DEPLOY.md)).

## When something goes wrong

| Message | What to do |
| --- | --- |
| `Port 5450 is already in use` | Another `npm run dev` (or `npm run db:local`) is still running. PGlite allows one program per data folder: stop the other one first |
| `Invalid environment` | A setting in `.env.local` has the wrong format; the message names it |
| `Unsafe production settings` | `NODE_ENV=production` with development settings. Remove `NODE_ENV` from `.env.local`, or set the values the message lists |
| The admin says the password is wrong after many tries | The account locks for 15 minutes after 8 wrong passwords. `npm run staff -- unlock <email>` lifts it at once |
| Lost the owner's password | `npm run staff -- reset <email>` saves a new one in `.data/staff-login.txt` |
