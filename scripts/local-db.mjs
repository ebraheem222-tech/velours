// Local PostgreSQL for development without Docker: PGlite (Postgres compiled to WebAssembly)
// served over the normal Postgres protocol, so Prisma and every other tool connect as usual.
//   port 5450: the development database, saved in .data/pglite
//   port 5451: an empty in-memory database Prisma uses as its "shadow" when creating migrations
// Production and CI use a real PostgreSQL server instead (see docker-compose.yml).
import { mkdirSync } from "node:fs";
import net from "node:net";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";

const root = fileURLToPath(new URL("..", import.meta.url));
const dataDir = process.env.LOCAL_DATABASE_DIR || `${root}.data/pglite`;
const port = Number(process.env.LOCAL_DATABASE_PORT || 5450);

/** True when something already accepts connections on the port. */
function portTaken(p) {
  return new Promise((resolve) => {
    const socket = net.connect({ port: p, host: "127.0.0.1" });
    socket.once("connect", () => (socket.destroy(), resolve(true)));
    socket.once("error", () => resolve(false));
  });
}

export async function startLocalDatabase({ dir = dataDir, mainPort = port, shadow = true, quiet = false } = {}) {
  // Check the port BEFORE opening the data folder: two copies of PGlite on one folder corrupt it
  // (each keeps its own write position in the change log), even if the second exits at once.
  if (await portTaken(mainPort)) {
    throw new Error(`Port ${mainPort} is already in use: the local database is probably running already. Use that one, or stop it first.`);
  }
  if (dir !== "memory") mkdirSync(dir, { recursive: true });
  const db = await PGlite.create(dir === "memory" ? undefined : dir, { extensions: { pg_trgm } });
  const server = new PGLiteSocketServer({ db, port: mainPort, host: "127.0.0.1", maxConnections: 20 });
  await server.start();
  let shadowServer;
  if (shadow) {
    const shadowDb = await PGlite.create({ extensions: { pg_trgm } });
    shadowServer = new PGLiteSocketServer({ db: shadowDb, port: mainPort + 1, host: "127.0.0.1", maxConnections: 5 });
    await shadowServer.start();
  }
  if (!quiet) console.log(`[db] local PostgreSQL (PGlite) on 127.0.0.1:${mainPort}${dir === "memory" ? " (in memory)" : ` (${dir})`}`);
  return {
    async stop() {
      await server.stop();
      await shadowServer?.stop();
      await db.close();
    },
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const handle = await startLocalDatabase();
  const stop = async () => {
    await handle.stop();
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}
