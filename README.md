# Velours

An online store for a patisserie: cakes, bakery, chocolate and desserts, with a custom cake
builder, delivery and pickup slots planned against the kitchen's capacity, and an admin for orders,
the kitchen, the catalogue and the website. Arabic and Hebrew (right to left) and English; prices
in shekels (ILS).

- **Storefront** (`apps/web`, Next.js): eight themes (one a light and dark pair visitors
  can switch between), a live satin curtain, a film of a cake being made and a cake builder in 3D, all with still-picture fallbacks, catalogue and search, flavour explorer, bag and checkout as a guest or with an
  account, order tracking, wishlist, weddings, events and gift pages.
- **Admin** (`apps/admin`, Next.js, served at `/admin`): today's work, orders, kitchen sheets,
  catalogue, stock, delivery and hours, discounts and gift cards, pages with draft and publish,
  cinematic scenes from the bakery's own videos, the wording of every button and message, staff
  roles, two-step sign-in and a security log.
- **API** (`apps/api`, Express 5, Prisma, PostgreSQL): one REST API for both, described in OpenAPI
  (`docs/openapi.json`). Payments go through adapters: Stripe, PayPlus, and a sandbox for testing.
- **Shared** (`packages/shared`): schemas, prices, themes, permissions and order rules used by all three.

## Try it on your computer

You need Node.js 22.12 or newer. Nothing else: the database runs inside Node for development.

```
npm install
npm run dev
```

Open http://localhost:3050 for the store and http://localhost:3050/admin for the admin. The first
run prepares a demo store and saves the owner's sign-in in `.data/owner-login.txt`. Details, and how
to use your own PostgreSQL: [docs/INSTALL.md](docs/INSTALL.md).

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Store, admin and API in development mode, with the local database |
| `npm run build` / `npm start` | Build everything for production / run the build |
| `npm run check` | Type checks, lint, and all unit and API tests |
| `npm run test:e2e` | Browser tests in Google Chrome (starts the store if it is not running) |
| `npm run measure` | Measures loading speed (LCP, CLS, INP) on phone and desktop |
| `npm run bench:3d` | The graphics lab: measures the live 3D scenes (frames, triangles, graphics card time) with adaptive and fixed quality, and compares how they look |
| `npm run db:migrate` / `npm run db:seed` | Database changes / prepare roles, settings and demo data |
| `npm run staff -- list` | Staff accounts from the command line (reset, unlock, add) |
| `npm run assets:render` | Draws the demo pictures from the 3D cakes |
| `npm run cloud:setup` | Fills the cloud demo (Supabase) with tables, catalogue and pictures ([docs/DEPLOY.md](docs/DEPLOY.md#a-demo-link)) |
| `npm run db:pictures` | Puts redrawn or better-encoded demo pictures into a store that already exists |
| `npm run assets:avif` | Makes the AVIF versions of the podium and the design's small pictures |
| `docker compose up -d --build` | The whole store with PostgreSQL, Redis and HTTPS ([docs/DEPLOY.md](docs/DEPLOY.md)) |

## Guides

| Guide | For |
| --- | --- |
| [INSTALL.md](docs/INSTALL.md) | Running it locally, settings, resetting the database |
| [DEPLOY.md](docs/DEPLOY.md) | Going live with Docker or a hosting platform, backups, updates, recovering access |
| [SERVICES.md](docs/SERVICES.md) | Outside services that need accounts, keys or a paid plan |
| [MERCHANT-GUIDE.md](docs/MERCHANT-GUIDE.md) | The bakery's staff: daily use of the admin |
| [BRAND.md](docs/BRAND.md) | Themes, colours, typefaces, contrast, motion and writing style |
| [API.md](docs/API.md) | How the API works; the full reference is `docs/openapi.json` |
| [TESTING.md](docs/TESTING.md) | Automatic checks, and the measured speed and security results |
| [ASSETS.md](docs/ASSETS.md) | Where every picture and typeface comes from, and its licence |
| [.claude/skills](.claude/skills) | 20 graphics skills for Claude Code: how the 3D, pictures and frame budget work here, with the maths, the pitfalls and how to prove a change |

## Layout

```
apps/api        REST API, database schema (prisma/) and migrations, seed, staff command
apps/web        storefront
apps/admin      admin
packages/shared code shared by all three
assets/renders  demo product pictures (drawn from the 3D cakes, see ASSETS.md)
scripts/        dev, start, local database, picture rendering, speed measurement
tests/e2e       browser tests
docs/           guides and the OpenAPI file
```
