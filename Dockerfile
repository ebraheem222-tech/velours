# syntax=docker/dockerfile:1
# One recipe for the three apps. docker-compose.yml builds each target:
#   api    – the REST API (Express)            port 4050
#   web    – the storefront (Next.js)          port 3050, forwards /api/v1, /media and /admin
#   admin  – the admin (Next.js, under /admin) port 3060
#   tools  – migrations, the seed and the staff command (run once, then exits)

ARG NODE_IMAGE=node:22-bookworm-slim

# ── Every dependency, for building ─────────────────────────────────────────────────────────────
FROM ${NODE_IMAGE} AS deps
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY apps/admin/package.json apps/admin/
RUN npm ci --no-audit --no-fund

# ── Build all three apps ───────────────────────────────────────────────────────────────────────
FROM deps AS build
# The storefront's forwarding of /api/v1, /media and /admin is fixed when it is built, so the
# addresses of the other two containers are needed here, not only at start-up.
ARG API_INTERNAL_URL=http://api:4050
ARG ADMIN_INTERNAL_URL=http://admin:3060
ENV API_INTERNAL_URL=${API_INTERNAL_URL} ADMIN_INTERNAL_URL=${ADMIN_INTERNAL_URL}
COPY . .
RUN npm run build

# ── Only what the apps need to run ─────────────────────────────────────────────────────────────
FROM ${NODE_IMAGE} AS prod-deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY apps/admin/package.json apps/admin/
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force

FROM ${NODE_IMAGE} AS runtime
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
COPY --from=prod-deps /app/node_modules ./node_modules
COPY package.json ./
COPY packages/shared ./packages/shared

# ── API ────────────────────────────────────────────────────────────────────────────────────────
FROM runtime AS api
COPY apps/api/package.json apps/api/
COPY --from=build /app/apps/api/dist apps/api/dist
WORKDIR /app/apps/api
ENV PORT=4050 LOCAL_STORAGE_DIR=/data/uploads
RUN mkdir -p /data/uploads && chown -R node:node /data
USER node
EXPOSE 4050
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD node -e "fetch('http://127.0.0.1:4050/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "dist/server.js"]

# ── Storefront ─────────────────────────────────────────────────────────────────────────────────
FROM runtime AS web
COPY apps/web/package.json apps/web/next.config.ts apps/web/
COPY --from=build /app/apps/web/.next apps/web/.next
WORKDIR /app/apps/web
USER node
EXPOSE 3050
CMD ["node", "/app/node_modules/next/dist/bin/next", "start", "-p", "3050"]

# ── Admin ──────────────────────────────────────────────────────────────────────────────────────
FROM runtime AS admin
COPY apps/admin/package.json apps/admin/next.config.ts apps/admin/
COPY --from=build /app/apps/admin/.next apps/admin/.next
WORKDIR /app/apps/admin
USER node
EXPOSE 3060
CMD ["node", "/app/node_modules/next/dist/bin/next", "start", "-p", "3060"]

# ── Migrations, seed and staff command ─────────────────────────────────────────────────────────
# Keeps the build tools (the Prisma command line) and the demo pictures in assets/.
FROM build AS tools
ENV NODE_ENV=production
WORKDIR /app/apps/api
# --if-new: the seed prepares a brand-new database only, so later deploys never bring back
# something the merchant deleted. SEED_ARGS="--if-new" (without --no-demo) adds the demo catalogue.
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/seed.js ${SEED_ARGS:---if-new --no-demo}"]
