import { z } from "zod";

/*
 * Validation for texts stored in several languages. Kept apart from locales.ts so that pages which
 * only show text do not download the validation library.
 */

export const localizedText = (max = 2000) =>
  z
    .object({
      ar: z.string().trim().max(max).optional(),
      he: z.string().trim().max(max).optional(),
      en: z.string().trim().max(max).optional(),
    })
    .strict();

export const requiredLocalizedText = (max = 2000) =>
  localizedText(max).refine((v) => Object.values(v).some((s) => s && s.length > 0), {
    message: "Enter the text in at least one language",
  });
