import type { AllergenKey, BuilderCatalog, BuilderOption } from "@velours/shared";
import { isAllergen } from "@velours/shared";
import type { Db, Tx } from "../../lib/db";
import { getSetting } from "../../lib/settings";

/** The builder catalogue as the shared price engine expects it, read from the database. */
export async function loadBuilderCatalog(db: Db | Tx, includeInactive = false): Promise<BuilderCatalog> {
  const [rows, settings] = await Promise.all([
    db.builderOption.findMany({ where: includeInactive ? {} : { active: true }, orderBy: [{ group: "asc" }, { sortOrder: "asc" }] }),
    getSetting(db, "builder"),
  ]);
  const options: BuilderOption[] = rows.map((r) => ({
    id: r.id,
    group: r.group as BuilderOption["group"],
    key: r.key,
    name: r.name as BuilderOption["name"],
    description: (r.description as BuilderOption["description"]) ?? null,
    active: r.active,
    sortOrder: r.sortOrder,
    priceMinor: r.priceMinor,
    perServingMinor: r.perServingMinor,
    perTierMinor: r.perTierMinor,
    leadTimeHours: r.leadTimeHours,
    capacityUnits: r.capacityUnits,
    allergens: r.allergens.filter(isAllergen) as AllergenKey[],
    color: r.color,
    render: (r.render as BuilderOption["render"]) ?? null,
    rules: (r.rules as BuilderOption["rules"]) ?? null,
    size: (r.size as BuilderOption["size"]) ?? null,
  }));
  return { settings, options };
}
