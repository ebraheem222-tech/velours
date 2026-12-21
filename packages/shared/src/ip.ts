/*
 * Addresses and ranges, for the store's shield: the API shuts out addresses that keep attacking, and
 * the storefront keeps the same addresses off its pages. No Node.js modules: it runs in both.
 */

/** "::ffff:1.2.3.4" (an IPv4 address seen through IPv6) is 1.2.3.4. */
export function plainIp(ip: string): string {
  const m = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip.trim());
  return (m ? m[1]! : ip.trim()).toLowerCase();
}

function v4(ip: string): number | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  let n = 0;
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p) || Number(p) > 255) return null;
    n = n * 256 + Number(p);
  }
  return n;
}

const isV6 = (ip: string) => ip.includes(":") && /^[0-9a-f:.]+$/i.test(ip) && ip.split(":").length <= 8;

/** An address ("1.2.3.4", "2001:db8::1") or an IPv4 range ("1.2.3.0/24", from /8 to /32); null when it is neither. */
export function parseRule(rule: string): { ip: string; bits: number } | null {
  const [raw, len, extra] = rule.trim().split("/");
  if (!raw || extra !== undefined) return null;
  const ip = plainIp(raw);
  const four = v4(ip) !== null;
  if (!four && !isV6(ip)) return null;
  if (len === undefined) return { ip, bits: four ? 32 : 128 };
  if (!four || !/^\d{1,2}$/.test(len) || Number(len) > 32 || Number(len) < 8) return null;
  return { ip, bits: Number(len) };
}

export function ipMatches(ip: string, rule: string): boolean {
  const r = parseRule(rule);
  if (!r) return false;
  const addr = plainIp(ip);
  const a = v4(addr);
  const b = v4(r.ip);
  if (a === null || b === null) return addr === r.ip;
  const mask = r.bits === 32 ? 0xffffffff : (0xffffffff << (32 - r.bits)) >>> 0;
  return ((a & mask) >>> 0) === ((b & mask) >>> 0);
}

const PRIVATE = ["10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "127.0.0.0/8", "169.254.0.0/16", "100.64.0.0/10"];

/** This computer, a private network, or the address of a container next to the server. */
export function isInternal(ip: string): boolean {
  const addr = plainIp(ip);
  if (addr === "" || addr === "::1" || addr === "0.0.0.0" || addr === "::" || /^f[cd][0-9a-f]{0,2}:/.test(addr) || addr.startsWith("fe80:")) return true;
  return v4(addr) !== null && PRIVATE.some((r) => ipMatches(addr, r));
}

/** Paths nothing in this store has, which robots try on every website looking for a way in. */
export const PROBE_PATH =
  /(\.php\d?$|\.asp|\.aspx|\.jsp|\.cgi$|\/\.env|\/\.git|\/\.svn|\/\.ht|\/\.aws|\/\.ssh|\/\.ds_store|wp-(admin|login|content|includes|config)|xmlrpc|phpmyadmin|\/pma\/|\/cgi-bin|\/vendor\/phpunit|\/etc\/passwd|\/boaform|\/actuator|\/solr\/|\/server-status|\.sql$|\.bak$|\.old$|\.swp$)/i;
