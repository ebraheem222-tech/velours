import { z } from "zod";
import { cakeConfigSchema } from "./cake-builder";
import { LOCALES } from "./locales";
import { isDayKey } from "./time";

/** Form and request schemas used by both the browser (instant feedback) and the API (the authority). */

export const emailSchema = z.string().trim().toLowerCase().email("Enter a valid email address").max(200);

export const phoneSchema = z
  .string()
  .trim()
  .max(24)
  .refine((v) => /^\+?[0-9][0-9 \-()]{7,20}$/.test(v) && v.replace(/\D/g, "").length >= 9, {
    message: "Enter a phone number with at least 9 digits",
  });

export const passwordSchema = z
  .string()
  .min(10, "Use at least 10 characters")
  .max(200)
  .refine((v) => new Set(v).size >= 5, { message: "Use a less repetitive password" });

export const nameSchema = z.string().trim().min(2, "Enter your name").max(120);

export const dayKeySchema = z.string().refine(isDayKey, { message: "Choose a date" });

export const localeSchema = z.enum(LOCALES);

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Enter your password").max(200),
});

export const registerSchema = z.object({
  name: nameSchema,
  email: emailSchema,
  password: passwordSchema,
  phone: phoneSchema.optional().or(z.literal("")),
  marketingOptIn: z.boolean().default(false),
  locale: localeSchema.default("ar"),
});

export const staffLoginSchema = loginSchema.extend({
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Enter the 6-digit code")
    .optional(),
});

export const addressSchema = z.object({
  label: z.string().trim().max(40).optional().default(""),
  recipient: nameSchema,
  phone: phoneSchema,
  city: z.string().trim().min(2, "Enter the city").max(80),
  street: z.string().trim().min(2, "Enter the street").max(120),
  building: z.string().trim().max(20).optional().default(""),
  floor: z.string().trim().max(10).optional().default(""),
  apartment: z.string().trim().max(10).optional().default(""),
  notes: z.string().trim().max(300).optional().default(""),
});
export type AddressInput = z.infer<typeof addressSchema>;

export const cartLineSchema = z.object({
  productId: z.string().min(1).max(64),
  variantId: z.string().max(64).optional().nullable(),
  quantity: z.number().int().min(1).max(50),
  /** Option group key → option id (or ids for multi-select groups). */
  options: z.record(z.string().max(40), z.union([z.string().max(64), z.array(z.string().max(64)).max(10)])).default({}),
  inscription: z.string().trim().max(80).optional().default(""),
  /** Only for the custom cake product. */
  cake: cakeConfigSchema.optional(),
});
export type CartLineInput = z.infer<typeof cartLineSchema>;

export const checkoutSchema = z
  .object({
    name: nameSchema,
    email: emailSchema,
    phone: phoneSchema,
    fulfillment: z.enum(["DELIVERY", "PICKUP"]),
    date: dayKeySchema,
    slot: z.string().min(1, "Choose a time").max(40),
    address: addressSchema.optional(),
    giftMessage: z.string().trim().max(300).optional().default(""),
    notes: z.string().trim().max(600).optional().default(""),
    marketingOptIn: z.boolean().default(false),
    paymentProvider: z.string().min(1).max(40),
    acceptTerms: z.literal(true, { message: "Please accept the terms to continue" }),
    locale: localeSchema.default("ar"),
  })
  .superRefine((v, ctx) => {
    if (v.fulfillment === "DELIVERY" && !v.address) {
      ctx.addIssue({ code: "custom", path: ["address"], message: "Enter the delivery address" });
    }
  });
export type CheckoutInput = z.infer<typeof checkoutSchema>;

export const contactSchema = z.object({
  name: nameSchema,
  email: emailSchema,
  phone: phoneSchema.optional().or(z.literal("")),
  subject: z.string().trim().min(2).max(120),
  message: z.string().trim().min(10, "Tell us a little more").max(3000),
  /** Honeypot: real people leave it empty. */
  website: z.string().max(500).optional().default(""),
});

export const inquirySchema = z.object({
  kind: z.enum(["WEDDING", "EVENT", "CORPORATE"]),
  name: nameSchema,
  email: emailSchema,
  phone: phoneSchema,
  eventDate: dayKeySchema,
  guests: z.number().int().min(1).max(5000),
  budget: z.string().trim().max(60).optional().default(""),
  venue: z.string().trim().max(160).optional().default(""),
  message: z.string().trim().min(10, "Tell us about the event").max(3000),
  website: z.string().max(500).optional().default(""),
});

export const newsletterSchema = z.object({
  email: emailSchema,
  locale: localeSchema.default("ar"),
  website: z.string().max(500).optional().default(""),
});

export const reviewSchema = z.object({
  rating: z.number().int().min(1).max(5),
  title: z.string().trim().max(120).optional().default(""),
  body: z.string().trim().min(10, "Write at least a sentence").max(2000),
});

export const couponCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9-]{3,32}$/, "Codes use letters, numbers and dashes");

export const giftCardCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9]{4}-?[A-Z0-9]{4}-?[A-Z0-9]{4}-?[A-Z0-9]{4}$/, "Enter the 16-character gift card code");
