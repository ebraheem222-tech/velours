"use client";

import { SYSTEM_ROLES } from "@velours/shared";
import { staffT } from "@/i18n/staff";
import { useT } from "./locale";

/** Built-in roles have names in every admin language; roles the merchant made or renamed keep their own name. */
export function useRoleName() {
  const t = useT(staffT);
  return (role: { key: string; name: string } | null | undefined) => {
    if (!role) return "—";
    const builtIn = SYSTEM_ROLES.find((r) => r.key === role.key);
    return builtIn && builtIn.name === role.name ? (t.roleNames[role.key] ?? role.name) : role.name;
  };
}

/** Permission groups, in the order the menu shows them. */
export const PERMISSION_GROUPS = {
  today: ["dashboard.view", "orders.view", "orders.update", "orders.refund", "orders.message", "production.view", "production.manage", "production.approve"],
  catalogue: ["products.view", "products.edit", "products.delete", "inventory.edit", "builder.edit"],
  selling: ["delivery.edit", "customers.view", "customers.edit", "marketing.edit", "reviews.moderate", "messages.view"],
  site: ["content.edit", "content.publish"],
  admin: ["settings.edit", "staff.manage", "audit.view"],
} as const;
