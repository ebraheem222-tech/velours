import { z } from "zod";
import { CURRENCIES } from "./money";
import { LOCALES } from "./locales";
import { localizedText } from "./localized-schema";

/** Store settings edited in the admin and applied immediately (with an audit entry). */
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM");

export const storeSettingsSchema = z.object({
  currency: z.enum(CURRENCIES).default("ILS"),
  locales: z.array(z.enum(LOCALES)).min(1).default(["ar", "he", "en"]),
  defaultLocale: z.enum(LOCALES).default("ar"),
  timezone: z.string().min(3).max(60).default("Asia/Jerusalem"),
  /** Shown on the site while demo content is still in place. */
  demoMode: z.boolean().default(true),
  orderNumberPrefix: z.string().regex(/^[A-Z]{1,4}$/).default("VL"),
});
export type StoreSettings = z.infer<typeof storeSettingsSchema>;

export const taxSettingsSchema = z.object({
  enabled: z.boolean().default(false),
  ratePercent: z.number().min(0).max(50).default(0),
  /** Prices in the catalogue already include the tax (usual for shops selling to consumers in Israel). */
  pricesIncludeTax: z.boolean().default(true),
  label: localizedText(60).default({ en: "VAT", ar: "ضريبة القيمة المضافة", he: "מע״מ" }),
  registrationNumber: z.string().max(40).default(""),
});
export type TaxSettings = z.infer<typeof taxSettingsSchema>;

export const hoursSettingsSchema = z.object({
  weekly: z
    .array(z.object({ weekday: z.number().int().min(0).max(6), open: hhmm, close: hhmm, closed: z.boolean() }))
    .length(7),
  /** Production capacity units per day when no day override exists. */
  defaultCapacityUnits: z.number().int().min(0).max(10_000).default(40),
  /** Optional capacity per weekday (Sunday first); null uses the default. */
  capacityByWeekday: z.array(z.number().int().min(0).max(10_000).nullable()).length(7).nullable().default(null),
  /** How many days ahead customers can book. */
  bookingWindowDays: z.number().int().min(1).max(365).default(60),
  pickupAddress: localizedText(300).default({}),
});
export type HoursSettings = z.infer<typeof hoursSettingsSchema>;

export const checkoutSettingsSchema = z.object({
  deliveryEnabled: z.boolean().default(true),
  pickupEnabled: z.boolean().default(true),
  /** Minutes an unpaid order holds its production slot before it expires. */
  pendingPaymentMinutes: z.number().int().min(5).max(240).default(30),
  minOrderMinor: z.number().int().min(0).default(0),
  giftMessages: z.boolean().default(true),
  guestCheckout: z.boolean().default(true),
  termsVersion: z.string().max(20).default("1"),
});
export type CheckoutSettings = z.infer<typeof checkoutSettingsSchema>;

export const notificationSettingsSchema = z.object({
  ownerEmail: z.string().email().or(z.literal("")).default(""),
  newOrderAlert: z.boolean().default(true),
  customerEmails: z.boolean().default(true),
  customerSms: z.boolean().default(false),
});
export type NotificationSettings = z.infer<typeof notificationSettingsSchema>;

export const builderSettingsSchema = z.object({
  currency: z.string().default("ILS"),
  basePerServingMinor: z.number().int().min(0).default(0),
  tierStructureMinor: z.number().int().min(0).default(6000),
  inscriptionMinor: z.number().int().min(0).default(1500),
  inscriptionMaxLength: z.number().int().min(0).max(80).default(40),
  minLeadTimeHours: z.number().int().min(0).max(24 * 60).default(48),
  extraLeadHoursPerTierAbove2: z.number().int().min(0).max(240).default(24),
  maxTiers: z.number().int().min(1).max(6).default(4),
  maxToppings: z.number().int().min(0).max(10).default(4),
  maxFruits: z.number().int().min(0).max(10).default(3),
  maxChocolates: z.number().int().min(0).max(10).default(3),
  servingsPerCapacityUnit: z.number().int().min(1).max(200).default(10),
  allowReferenceImage: z.boolean().default(true),
});

/** How the store defends itself (the admin's security page). */
export const securitySettingsSchema = z.object({
  /** Addresses that keep doing what attackers do are shut out for a while. */
  autoBan: z.boolean().default(true),
  /** Points within ten minutes before an address is shut out (a wrong password is 1, a probe 4). */
  banThreshold: z.number().int().min(4).max(200).default(15),
  /** How long an address stays shut out. */
  banMinutes: z.number().int().min(5).max(60 * 24 * 30).default(120),
  /** Every staff member must use two-step sign-in. */
  requireStaffTwoStep: z.boolean().default(false),
  /** When not empty, the admin answers only these addresses or ranges ("1.2.3.4", "1.2.3.0/24"). */
  adminAllowlist: z.array(z.string().trim().min(3).max(64)).max(50).default([]),
  /** The owner gets an email when a staff member signs in from a new device. */
  alertNewDevice: z.boolean().default(true),
});
export type SecuritySettings = z.infer<typeof securitySettingsSchema>;

export const SETTING_SCHEMAS = {
  store: storeSettingsSchema,
  tax: taxSettingsSchema,
  hours: hoursSettingsSchema,
  checkout: checkoutSettingsSchema,
  notifications: notificationSettingsSchema,
  builder: builderSettingsSchema,
  security: securitySettingsSchema,
} as const;
export type SettingKey = keyof typeof SETTING_SCHEMAS;
export type SettingValue<K extends SettingKey> = z.infer<(typeof SETTING_SCHEMAS)[K]>;

export const DEFAULT_HOURS: HoursSettings = {
  weekly: [
    { weekday: 0, open: "08:00", close: "20:00", closed: false },
    { weekday: 1, open: "08:00", close: "20:00", closed: false },
    { weekday: 2, open: "08:00", close: "20:00", closed: false },
    { weekday: 3, open: "08:00", close: "20:00", closed: false },
    { weekday: 4, open: "08:00", close: "20:00", closed: false },
    { weekday: 5, open: "08:00", close: "15:00", closed: false },
    { weekday: 6, open: "08:00", close: "20:00", closed: true },
  ],
  defaultCapacityUnits: 40,
  capacityByWeekday: null,
  bookingWindowDays: 60,
  pickupAddress: {},
};
