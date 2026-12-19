import pino from "pino";

/**
 * Structured JSON logs. Secrets, passwords, cookies, card data and authorisation headers are
 * removed before a line is written.
 */
export function createLogger(level: string, pretty = false) {
  return pino({
    level,
    base: { service: "velours-api" },
    timestamp: pino.stdTimeFunctions.isoTime,
    redact: {
      paths: [
        "req.headers.cookie",
        "req.headers.authorization",
        "req.headers['x-api-key']",
        "*.password",
        "*.passwordHash",
        "*.token",
        "*.secret",
        "*.totpSecret",
        "*.cardNumber",
      ],
      censor: "[redacted]",
    },
    ...(pretty
      ? {
          formatters: { level: (label: string) => ({ level: label }) },
        }
      : {}),
  });
}

export type Logger = ReturnType<typeof createLogger>;
