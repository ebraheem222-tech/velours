import { FLAVOURS } from "@velours/shared";
import type { CakeSpec, SpecLayer, SpecTopping, StillLife } from "./spec";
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
    { model: "rose", count: 8, size: 1.2 },
    { model: "flower", count: 10 },
    { model: "leaf", count: 12 },
    { model: "petal", count: 6 },
  ],
  drip: null,
  dusting: null,
  candles: null,
  inscription: "",
  decorColor: "#D9C7A2",
  palette: [],
  metal: true,
  board: true,
};

const still = (what: StillLife): CakeSpec => ({ form: "assortment", assortment: "still", still: what, tiers: [], toppings: [], drip: null, dusting: null, candles: null, inscription: "", decorColor: "#E2B85C", palette: [], metal: false });

/** Single pieces that drift across the homepage. */
export const PIECES: Record<string, { piece: string; color?: string }> = {
  raspberry: { piece: "raspberry" },
  strawberry: { piece: "strawberry" },
  macaron: { piece: "macaron" },
  blossom: { piece: "flower", color: "#F6BFCB" },
  petal: { piece: "petal" },
  kernel: { piece: "kernel" },
  leaf: { piece: "leaf" },
  curl: { piece: "curl" },
};

/** Cakes a visitor might design, for the builder's invitation on the homepage: one per colour. */
const design = (coat: string, sponge: string, filling: string, toppings: SpecTopping[], drip: string | null = null): CakeSpec => ({
  form: "cake",
  tiers: [
    {
      outline: "round",
      radius: 0.86,
      layers: [0, 1, 2, 3, 4].map((i) => (i % 2 === 0 ? { kind: "sponge", color: sponge, h: 0.2 } : { kind: i === 1 ? "confit" : "cream", color: i === 1 ? filling : coat, h: 0.065 })),
      coating: { kind: coat === "#3B1E13" ? "ganache" : "buttercream", color: coat, t: 0.03 },
    },
  ],
  toppings,
  drip,
  dusting: null,
  candles: null,
  inscription: "",
  decorColor: "#E2B85C",
  palette: [],
  metal: false,
  board: true,
});

export const DESIGNS: Record<string, CakeSpec> = {
  rose: design("#F2AFC0", "#F3DDB0", "#B01C3C", [
    { model: "rose", count: 4 },
    { model: "macaron", count: 3, color: "#F0A9B8" },
    { model: "raspberry", count: 7 },
    { model: "leaf", count: 5 },
    { model: "goldleaf", count: 4, size: 0.8 },
  ]),
  ivory: design("#F7EEDF", "#EFD9A6", "#E7B43A", [
    { model: "flower", count: 8 },
    { model: "lime", count: 2, size: 0.9 },
    { model: "leaf", count: 7 },
    { model: "pearl", count: 60 },
  ]),
  pistachio: design("#C7D09B", "#A9B46A", "#A3193A", [
    { model: "raspberry", count: 10 },
    { model: "kiss", count: 5, color: "#E6EACB" },
    { model: "kernel", count: 14 },
    { model: "pistachio", count: 120 },
  ]),
  cocoa: design("#3B1E13", "#4A2716", "#A8531A", [
    { model: "strawberry", count: 4 },
    { model: "strawberry-half", count: 3 },
    { model: "feather", count: 3 },
    { model: "crisp", count: 20 },
    { model: "goldleaf", count: 7 },
  ]),
  lilac: design("#D3BFE4", "#F3DDB0", "#6E3E8E", [
    { model: "kiss", count: 12, color: "#B99AD6", where: "ring" },
    { model: "macaron", count: 3, color: "#D9C6EA" },
    { model: "blueberry", count: 9 },
    { model: "sprinkles", count: 160 },
    { model: "sprinkles", count: 190, where: "foot" },
  ]),
};

const FRAME = { height: 0.765, radius: 0.9 };

/** Scenes for the picture renderer: the wedding cake, each flavour's ingredients and the single pieces. */
export const SCENE_SPECS: Record<string, CakeSpec> = {
  __wedding: WEDDING_SPEC,
  ...Object.fromEntries(FLAVOURS.map((f) => [`__flavour-${f.key}`, still({ flavour: f.key })])),
  ...Object.fromEntries(Object.entries(DESIGNS).map(([k, v]) => [`__design-${k}`, v])),
  ...Object.fromEntries(["podium-light", "podium-dark", "glaze-pour", "glaze-edge"].map((k) => [`__prop-${k}`, { ...still({ prop: k }), frame: FRAME }])),
  ...Object.fromEntries(Object.entries(PIECES).map(([k, v]) => [`__piece-${k}`, still(v)])),
};
