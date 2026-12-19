import type { Locale, Permission } from "@velours/shared";
import type { AppEnv } from "../config/env";
import type { Db } from "./db";
import type { Jobs } from "./queue";
import type { Logger } from "./logger";
import type { RateLimiter } from "./rate-limit";
import type { Storage } from "./storage";
import type { PaymentRegistry } from "../modules/payments/registry";

/** Everything a module needs, created once at start-up (and once per test). */
export interface Services {
  env: AppEnv;
  db: Db;
  logger: Logger;
  jobs: Jobs;
  limiter: RateLimiter;
  storage: Storage;
  payments: PaymentRegistry;
  /** Current time; tests replace it to check expiry, lead times and capacity. */
  now: () => Date;
}

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  locale: string;
}

export interface StaffUser extends AuthUser {
  roleKey: string;
  roleName: string;
  permissions: Set<Permission>;
  totpEnabled: boolean;
}

export interface RequestContext {
  requestId: string;
  ip: string;
  locale: Locale;
  customer?: AuthUser;
  customerSessionId?: string;
  staff?: StaffUser;
  staffSessionId?: string;
  staffElevatedUntil?: Date | null;
  /** Anonymous visitor id (cart, wishlist, saved designs before sign-in). */
  guestToken?: string;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      ctx: RequestContext;
      rawBody?: Buffer;
    }
  }
}
