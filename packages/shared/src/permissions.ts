/**
 * Granular staff permissions. Roles are sets of these keys; the owner role always has all of them.
 * The admin hides what a member cannot do and the API refuses it.
 */
export const PERMISSIONS = {
  "dashboard.view": "See the dashboard and reports",
  "orders.view": "See orders and customer contact details",
  "orders.update": "Change order status, schedule and notes",
  "orders.refund": "Issue refunds",
  "orders.message": "Message customers about their orders",
  "production.view": "See the production calendar and tasks",
  "production.manage": "Assign tasks, change production status and daily limits",
  "production.approve": "Approve or reject custom cake designs",
  "products.view": "See products, categories and collections",
  "products.edit": "Create and edit products, categories, collections and ingredients",
  "products.delete": "Archive and delete products",
  "inventory.edit": "Adjust stock",
  "builder.edit": "Edit custom cake builder options and prices",
  "delivery.edit": "Edit delivery zones, time slots, opening hours and closed days",
  "customers.view": "See customers",
  "customers.edit": "Edit and block customers",
  "marketing.edit": "Manage coupons, gift cards, promotions and newsletter",
  "reviews.moderate": "Publish or hide reviews",
  "content.edit": "Edit homepage, pages and banners (drafts)",
  "content.publish": "Publish content and theme changes",
  "settings.edit": "Edit store settings, currency, tax and payments",
  "staff.manage": "Invite staff, change roles and permissions",
  "audit.view": "See the audit log and staff sessions",
  "messages.view": "See contact messages, event inquiries and the message outbox",
} as const;

export type Permission = keyof typeof PERMISSIONS;
export const ALL_PERMISSIONS = Object.keys(PERMISSIONS) as Permission[];

export function isPermission(v: string): v is Permission {
  return v in PERMISSIONS;
}

/** Roles created on first setup. The merchant can edit all but the owner, and add more. */
export const SYSTEM_ROLES: { key: string; name: string; permissions: Permission[] }[] = [
  { key: "owner", name: "Owner", permissions: ALL_PERMISSIONS },
  {
    key: "manager",
    name: "Store manager",
    permissions: ALL_PERMISSIONS.filter((p) => p !== "staff.manage" && p !== "settings.edit"),
  },
  {
    key: "pastry-chef",
    name: "Pastry chef",
    permissions: [
      "dashboard.view",
      "orders.view",
      "production.view",
      "production.manage",
      "production.approve",
      "products.view",
      "inventory.edit",
    ],
  },
  { key: "baker", name: "Baker / decorator", permissions: ["production.view", "orders.view", "products.view"] },
  {
    key: "customer-service",
    name: "Customer service",
    permissions: [
      "orders.view",
      "orders.update",
      "orders.message",
      "customers.view",
      "reviews.moderate",
      "messages.view",
      "products.view",
      "production.view",
    ],
  },
  { key: "delivery", name: "Delivery", permissions: ["orders.view", "production.view"] },
  {
    key: "marketing",
    name: "Marketing and content",
    permissions: ["dashboard.view", "products.view", "marketing.edit", "content.edit", "reviews.moderate", "customers.view"],
  },
];

/** Actions that ask staff to confirm their password again before they run. */
export const SENSITIVE_PERMISSIONS: Permission[] = ["orders.refund", "staff.manage", "settings.edit", "products.delete"];
