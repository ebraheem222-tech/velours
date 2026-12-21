import type { FlavourKey } from "@velours/shared";
import { Art, type ArtImage } from "./Art";
import caramelWebp from "@/art/flavour-caramel.webp";
import caramelAvif from "@/art/flavour-caramel.avif";
import coconutWebp from "@/art/flavour-coconut.webp";
import coconutAvif from "@/art/flavour-coconut.avif";
import coffeeWebp from "@/art/flavour-coffee.webp";
import coffeeAvif from "@/art/flavour-coffee.avif";
import darkChocolateWebp from "@/art/flavour-dark-chocolate.webp";
import darkChocolateAvif from "@/art/flavour-dark-chocolate.avif";
import hazelnutWebp from "@/art/flavour-hazelnut.webp";
import hazelnutAvif from "@/art/flavour-hazelnut.avif";
import lemonWebp from "@/art/flavour-lemon.webp";
import lemonAvif from "@/art/flavour-lemon.avif";
import milkChocolateWebp from "@/art/flavour-milk-chocolate.webp";
import milkChocolateAvif from "@/art/flavour-milk-chocolate.avif";
import pistachioWebp from "@/art/flavour-pistachio.webp";
import pistachioAvif from "@/art/flavour-pistachio.avif";
import raspberryWebp from "@/art/flavour-raspberry.webp";
import raspberryAvif from "@/art/flavour-raspberry.avif";
import redVelvetWebp from "@/art/flavour-red-velvet.webp";
import redVelvetAvif from "@/art/flavour-red-velvet.avif";
import strawberryWebp from "@/art/flavour-strawberry.webp";
import strawberryAvif from "@/art/flavour-strawberry.avif";
import vanillaWebp from "@/art/flavour-vanilla.webp";
import vanillaAvif from "@/art/flavour-vanilla.avif";

const ART: Record<FlavourKey, ArtImage> = {
  "dark-chocolate": { avif: darkChocolateAvif, webp: darkChocolateWebp },
  "milk-chocolate": { avif: milkChocolateAvif, webp: milkChocolateWebp },
  vanilla: { avif: vanillaAvif, webp: vanillaWebp },
  pistachio: { avif: pistachioAvif, webp: pistachioWebp },
  strawberry: { avif: strawberryAvif, webp: strawberryWebp },
  raspberry: { avif: raspberryAvif, webp: raspberryWebp },
  caramel: { avif: caramelAvif, webp: caramelWebp },
  coconut: { avif: coconutAvif, webp: coconutWebp },
  hazelnut: { avif: hazelnutAvif, webp: hazelnutWebp },
  coffee: { avif: coffeeAvif, webp: coffeeWebp },
  lemon: { avif: lemonAvif, webp: lemonWebp },
  "red-velvet": { avif: redVelvetAvif, webp: redVelvetWebp },
};

/** A flavour's ingredients: drawn by the store's own renderer, like the cakes (scripts/render-assets.mjs). */
export function FlavourArt({ flavour, className, priority }: { flavour: FlavourKey; className?: string; priority?: boolean }) {
  return <Art art={ART[flavour]} className={className} priority={priority} />;
}
