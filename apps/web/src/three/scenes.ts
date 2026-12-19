import type { CakeSpec, SpecLayer } from "./spec";
import type { StageLook } from "./Stage";

/** Neutral studio light for product pictures: they are shown on every theme's backdrop. */
export const STUDIO_LOOK: StageLook = {
  key: "#FFF6EA",
  keyIntensity: 2.7,
  fill: "#E9D6C8",
  rim: "#FFFFFF",
  environment: 1,
  exposure: 1.02,
  floor: "#5A4334",
};

/*
 * Cakes that are not catalogue products: the wedding cake for the weddings section and the
 * stages of the scroll story. Drawn by the same renderer.
 */

const vanilla = "#EBD3A0";
const cream = "#F6EEDF";
const raspberry = "#B42640";

const weddingTier = (radius: number, layers: SpecLayer[]) => ({
  outline: "round" as const,
  radius,
  layers,
  coating: { kind: "fondant" as const, color: "#F7F2EA", t: 0.02 },
});

const tierLayers = (h: number): SpecLayer[] => [
  { kind: "sponge", color: vanilla, h: h * 0.3 },
  { kind: "cream", color: cream, h: h * 0.08 },
  { kind: "confit", color: raspberry, h: h * 0.04 },
  { kind: "sponge", color: vanilla, h: h * 0.28 },
  { kind: "cream", color: cream, h: h * 0.08 },
  { kind: "sponge", color: vanilla, h: h * 0.22 },
];

export const WEDDING_SPEC: CakeSpec = {
  form: "cake",
  tiers: [weddingTier(0.95, tierLayers(0.62)), weddingTier(0.7, tierLayers(0.55)), weddingTier(0.47, tierLayers(0.5))],
  toppings: [
    { model: "pearl", count: 40 },
    { model: "flower", count: 7, color: "#F1E4E6" },
  ],
  drip: null,
  dusting: null,
  candles: null,
  inscription: "",
  decorColor: "#D9C7A2",
  palette: [],
  metal: true,
};

export const SCENE_SPECS: Record<string, CakeSpec> = {
  "__wedding": WEDDING_SPEC,
};
