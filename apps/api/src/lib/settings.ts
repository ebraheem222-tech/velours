import { DEFAULT_HOURS, SETTING_SCHEMAS, type SettingKey, type SettingValue } from "@velours/shared/settings";
import type { Db, Tx } from "./db";

/**
 * Typed store settings with defaults. Values are cached for a few seconds per process and the
 * cache is cleared whenever this process saves a setting.
 */
const cache = new Map<string, { at: number; value: unknown }>();
const TTL = 5_000;

export async function getSetting<K extends SettingKey>(db: Db | Tx, key: K): Promise<SettingValue<K>> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.value as SettingValue<K>;
  const row = await db.setting.findUnique({ where: { key } });
  const fallback = key === "hours" ? DEFAULT_HOURS : {};
  const parsed = SETTING_SCHEMAS[key].safeParse(row?.value ?? fallback);
  const value = (parsed.success ? parsed.data : SETTING_SCHEMAS[key].parse(fallback)) as SettingValue<K>;
  cache.set(key, { at: Date.now(), value });
  return value;
}

export async function saveSetting<K extends SettingKey>(db: Db | Tx, key: K, value: unknown, actorId?: string) {
  const parsed = SETTING_SCHEMAS[key].parse(value) as SettingValue<K>;
  await db.setting.upsert({
    where: { key },
    create: { key, value: parsed as never, updatedById: actorId },
    update: { value: parsed as never, updatedById: actorId },
  });
  cache.delete(key);
  return parsed;
}

export function clearSettingsCache() {
  cache.clear();
}
