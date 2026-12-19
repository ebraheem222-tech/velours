import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client";

export type Db = PrismaClient;
/** The client passed into interactive transactions. */
export type Tx = Parameters<Parameters<PrismaClient["$transaction"]>[0]>[0];

export function createDb(connectionString: string, max = 10): PrismaClient {
  // The local PGlite server runs one Postgres session, so it gets a single connection: that keeps
  // transactions from different requests from interleaving. Real PostgreSQL gets a normal pool.
  const local = /127\.0\.0\.1:545\d|localhost:545\d/.test(connectionString);
  const adapter = new PrismaPg({
    connectionString,
    max: local ? 1 : max,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  });
  return new PrismaClient({ adapter });
}

export { Prisma } from "../generated/prisma/client";
