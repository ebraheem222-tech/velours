import { z } from "zod";
import { LAYER_KINDS } from "./anatomy";
import { localizedText } from "./localized-schema";

export const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a colour like #A3243B");

export const cakeLayerSchema = z.object({
  kind: z.enum(LAYER_KINDS),
  color: hexColor,
  mm: z.number().min(1).max(120),
  name: localizedText(80).optional(),
});

export const anatomySchema = z.object({
  shape: z.enum(["round", "square", "heart", "dome", "loaf", "ring", "tart", "piece"]).default("round"),
  layers: z.array(cakeLayerSchema).max(14),
  coating: cakeLayerSchema.optional(),
  toppings: z.array(z.string().max(40)).max(12).default([]),
});
export type CakeAnatomy = z.infer<typeof anatomySchema>;
