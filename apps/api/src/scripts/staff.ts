/**
 * Staff accounts from the command line, for when nobody can sign in to the admin (a lost password,
 * a lost two-step phone, a locked account) and for scripted set-ups.
 *
 *   npm run staff -- list
 *   npm run staff -- add <email> --role <role-key> [--name "Full name"]
 *   npm run staff -- reset <email> [--clear-two-step]
 *   npm run staff -- unlock <email>
 *   npm run staff -- disable <email>
 *   npm run staff -- enable <email>
 *
 * New passwords are written to .data/staff-login.txt (git-ignored, readable only by you), never
 * printed, unless --print is given (handy inside a container: `node dist/staff.js reset … --print`).
 * Every change is recorded in the security log as done "from the command line".
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { SYSTEM_ROLES } from "@velours/shared";
import { loadEnv } from "../config/env";
import { hashPassword, randomToken } from "../lib/crypto";
import { repoRoot } from "../lib/root";
import { createServices } from "../services";

const ROOT = repoRoot(import.meta.url);
if (process.env.NODE_ENV !== "production") {
  try {
    process.loadEnvFile(resolve(ROOT, ".env.local"));
  } catch {
    // defaults apply
  }
}

const argv = process.argv.slice(2);
const flag = (name: string) => argv.includes(`--${name}`);
const option = (name: string) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : undefined;
};
const [command, rawEmail] = argv.filter((a, i) => !a.startsWith("--") && !argv[i - 1]?.match(/^--(role|name)$/));
const email = rawEmail?.trim().toLowerCase();

const USAGE = `Usage:
  npm run staff -- list
  npm run staff -- add <email> --role <${SYSTEM_ROLES.map((r) => r.key).join("|")}> [--name "Full name"]
  npm run staff -- reset <email> [--clear-two-step]
  npm run staff -- unlock <email>
  npm run staff -- disable <email>
  npm run staff -- enable <email>
Add --print to show a new password instead of saving it to .data/staff-login.txt.`;

const env = loadEnv();
const svc = await createServices(env, {});
const db = svc.db;

/** Easy to read aloud and type: four groups of four letters and digits, no look-alikes. */
function newPassword() {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
  const bytes = Buffer.from(randomToken(24), "base64url");
  const chars = [...bytes].slice(0, 16).map((b) => alphabet[b % alphabet.length]);
  return [0, 4, 8, 12].map((i) => chars.slice(i, i + 4).join("")).join("-");
}

function handOver(address: string, password: string) {
  if (flag("print")) {
    console.log(`New password for ${address}: ${password}`);
    return;
  }
  const file = resolve(ROOT, ".data/staff-login.txt");
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `Admin sign-in\nemail: ${address}\npassword: ${password}\n\nAsk them to change it after signing in (Admin > My account), then delete this file.\n`, { mode: 0o600 });
  console.log(`New password for ${address} saved in .data/staff-login.txt`);
}

async function log(action: string, userId: string, summary: string) {
  await db.auditLog.create({ data: { action, entity: "User", entityId: userId, summary: `${summary} (from the command line)` } });
}

async function findStaff() {
  if (!email) throw new Error(USAGE);
  const user = await db.user.findUnique({ where: { email }, include: { role: true } });
  if (!user || user.kind !== "STAFF") throw new Error(`No staff account with the email ${email}.`);
  return user;
}

async function signOutEverywhere(userId: string) {
  await db.session.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
}

async function main() {
  switch (command) {
    case "list": {
      const staff = await db.user.findMany({ where: { kind: "STAFF" }, include: { role: true }, orderBy: { createdAt: "asc" } });
      if (staff.length === 0) console.log("No staff accounts yet. Run the seed, or: npm run staff -- add <email> --role owner");
      for (const u of staff) {
        const state = [u.isActive ? "active" : "switched off", u.totpEnabledAt ? "two-step on" : null, u.lockedUntil && u.lockedUntil > new Date() ? "locked" : null].filter(Boolean).join(", ");
        console.log(`${u.email.padEnd(36)} ${(u.role?.name ?? "no role").padEnd(22)} ${state}`);
      }
      return;
    }
    case "add": {
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error(USAGE);
      const key = option("role");
      const role = key ? await db.role.findUnique({ where: { key } }) : null;
      if (!role) throw new Error(`Give a role with --role. Roles: ${(await db.role.findMany({ select: { key: true } })).map((r) => r.key).join(", ")}`);
      if (await db.user.findUnique({ where: { email } })) throw new Error(`${email} already has an account.`);
      const password = newPassword();
      const user = await db.user.create({
        data: { kind: "STAFF", email, name: option("name")?.trim() || email.split("@")[0]!, roleId: role.id, passwordHash: await hashPassword(password), passwordChangedAt: new Date() },
      });
      await log("staff.create", user.id, `${email} as ${role.name}`);
      console.log(`Added ${email} (${role.name}).`);
      handOver(email, password);
      return;
    }
    case "reset": {
      const user = await findStaff();
      const password = newPassword();
      await db.user.update({
        where: { id: user.id },
        data: {
          passwordHash: await hashPassword(password),
          passwordChangedAt: new Date(),
          failedLogins: 0,
          lockedUntil: null,
          ...(flag("clear-two-step") ? { totpSecret: null, totpEnabledAt: null } : {}),
        },
      });
      await signOutEverywhere(user.id);
      await log("staff.reset", user.id, flag("clear-two-step") ? "new password, two-step switched off" : "new password");
      console.log(`Reset ${user.email}: signed out everywhere${flag("clear-two-step") ? ", two-step switched off" : ""}.`);
      handOver(user.email, password);
      return;
    }
    case "unlock": {
      const user = await findStaff();
      await db.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: null } });
      await log("staff.unlock", user.id, "unlocked");
      console.log(`${user.email} can sign in again.`);
      return;
    }
    case "disable":
    case "enable": {
      const user = await findStaff();
      const on = command === "enable";
      if (!on && user.role?.key === "owner") {
        const owners = await db.user.count({ where: { kind: "STAFF", isActive: true, role: { key: "owner" } } });
        if (owners <= 1) throw new Error("This is the only active owner: add or enable another owner first.");
      }
      await db.user.update({ where: { id: user.id }, data: { isActive: on } });
      if (!on) await signOutEverywhere(user.id);
      await log(on ? "staff.enable" : "staff.disable", user.id, on ? "access switched on" : "access switched off");
      console.log(`${user.email}: access switched ${on ? "on" : "off"}.`);
      return;
    }
    default:
      throw new Error(USAGE);
  }
}

try {
  await main();
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
} finally {
  await svc.close?.();
}
