import * as THREE from "three";

/*
 * Materials for cake layers and coatings. Surface detail (crumb, velvet spray, spatula marks) comes
 * from small noise textures drawn once in a canvas: no image files to download.
 */

const textures = new Map<string, THREE.Texture>();

function noiseTexture(kind: "crumb" | "fine" | "streak" | "flecks"): THREE.Texture {
  const hit = textures.get(kind);
  if (hit) return hit;
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#808080";
  ctx.fillRect(0, 0, size, size);
  let seed = kind.length * 977;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  if (kind === "crumb") {
    for (let i = 0; i < 2600; i++) {
      const r = 0.6 + rnd() * 2.6;
      ctx.fillStyle = `rgb(${rnd() < 0.55 ? 30 : 210},${rnd() < 0.55 ? 30 : 210},${rnd() < 0.5 ? 30 : 210})`;
      ctx.globalAlpha = 0.25 + rnd() * 0.5;
      ctx.beginPath();
      ctx.arc(rnd() * size, rnd() * size, r, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === "fine") {
    const img = ctx.createImageData(size, size);
    for (let i = 0; i < img.data.length; i += 4) {
      img.data[i + 3] = 255;
      const v = 128 + (rnd() - 0.5) * 90;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    }
    ctx.putImageData(img, 0, 0);
  } else if (kind === "streak") {
    for (let i = 0; i < 90; i++) {
      ctx.strokeStyle = rnd() < 0.5 ? "#9a9a9a" : "#6a6a6a";
      ctx.globalAlpha = 0.35;
      ctx.lineWidth = 1 + rnd() * 3;
      const y = rnd() * size;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(size * 0.3, y + (rnd() - 0.5) * 8, size * 0.7, y + (rnd() - 0.5) * 8, size, y + (rnd() - 0.5) * 6);
      ctx.stroke();
    }
  } else {
    for (let i = 0; i < 500; i++) {
      ctx.fillStyle = rnd() < 0.5 ? "#202020" : "#e0e0e0";
      ctx.globalAlpha = 0.5;
      ctx.fillRect(rnd() * size, rnd() * size, 1 + rnd() * 2, 1 + rnd() * 2);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.repeat.set(2, 2);
  textures.set(kind, tex);
  return tex;
}

const cache = new Map<string, THREE.Material>();

function remember<T extends THREE.Material>(key: string, make: () => T): T {
  const hit = cache.get(key);
  if (hit) return hit as T;
  const m = make();
  cache.set(key, m);
  return m;
}

/**
 * What the picture renderer needs beyond a three.js material (see app/render): which grain to draw
 * (`grain`) and how far light travels inside (`depth`, in cake units: cream and fruit glow a little).
 */
export interface PictureNotes {
  grain?: "crumb" | "cream" | "spread" | "velvet" | "crunch" | "fruit" | "toast" | "dust" | "bake" | "shred" | "thin";
  depth?: number;
}

function note<T extends THREE.Material>(m: T, notes: PictureNotes): T {
  m.userData = { ...m.userData, ...notes };
  return m;
}

const LAYER_NOTES: Record<string, PictureNotes> = {
  sponge: { grain: "crumb" },
  biscuit: { grain: "bake" },
  crust: { grain: "bake" },
  kataifi: { grain: "shred" },
  meringue: { grain: "bake" },
  feuilletine: { grain: "crunch" },
  praline: { grain: "crunch" },
  ganache: {},
  cremeux: { depth: 0.012 },
  confit: { grain: "fruit", depth: 0.009 },
  fruit: { grain: "fruit", depth: 0.014 },
  cheesecake: { grain: "cream", depth: 0.02 },
};

const COAT_NOTES: Record<string, PictureNotes> = {
  glaze: {},
  ganache: {},
  velvet: { grain: "velvet" },
  fondant: { depth: 0.012 },
  naked: { grain: "thin" },
  burnt: { grain: "toast" },
};

/** Material for an inside layer, seen on the cut face. */
export function layerMaterial(kind: string, color: string): THREE.Material {
  return remember(`layer:${kind}:${color}`, () => note(drawLayer(kind, color), LAYER_NOTES[kind] ?? { grain: "cream", depth: 0.014 }));
}

function drawLayer(kind: string, color: string): THREE.Material {
  const c = new THREE.Color(color);
  switch (kind) {
    case "sponge":
    case "biscuit":
    case "crust":
    case "kataifi":
    case "meringue":
    case "feuilletine":
    case "praline":
      return new THREE.MeshStandardMaterial({ color: c, roughness: 0.95, bumpMap: noiseTexture("crumb"), bumpScale: kind === "praline" || kind === "feuilletine" ? 3 : 2 });
    case "ganache":
    case "cremeux":
    case "confit":
      return new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.32, clearcoat: 0.3, clearcoatRoughness: 0.4 });
    case "fruit":
      return new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.25, clearcoat: 0.6, clearcoatRoughness: 0.2, bumpMap: noiseTexture("flecks"), bumpScale: 1.5 });
    case "cheesecake":
      return new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, bumpMap: noiseTexture("fine"), bumpScale: 0.6 });
    default:
      // mousse, cream, buttercream, velvet, cream-like layers
      return new THREE.MeshStandardMaterial({ color: c, roughness: 0.62, bumpMap: noiseTexture("fine"), bumpScale: 0.4 });
  }
}

/** Material for the outside coating of a cake. */
export function coatingMaterial(kind: string, color: string): THREE.Material {
  return remember(`coat:${kind}:${color}`, () => note(drawCoating(kind, color), COAT_NOTES[kind] ?? { grain: "spread", depth: 0.014 }));
}

function drawCoating(kind: string, color: string): THREE.Material {
  const c = new THREE.Color(color);
  switch (kind) {
    case "glaze":
      return new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.14, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.08, reflectivity: 0.6 });
    case "ganache":
      return new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.25, clearcoat: 0.5, clearcoatRoughness: 0.2 });
    case "velvet":
      return new THREE.MeshPhysicalMaterial({
        color: c,
        roughness: 1,
        sheen: 1,
        sheenRoughness: 0.55,
        sheenColor: c.clone().lerp(new THREE.Color("#ffffff"), 0.35),
        bumpMap: noiseTexture("fine"),
        bumpScale: 1.4,
      });
    case "fondant":
      return new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.42, clearcoat: 0.15 });
    case "burnt":
      return new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.5, clearcoat: 0.2, bumpMap: noiseTexture("streak"), bumpScale: 1.2 });
    case "naked":
      return new THREE.MeshStandardMaterial({ color: c, roughness: 0.85, transparent: true, opacity: 0.55, bumpMap: noiseTexture("streak"), bumpScale: 1.5 });
    default:
      return new THREE.MeshStandardMaterial({ color: c, roughness: 0.68, bumpMap: noiseTexture("streak"), bumpScale: 0.9 });
  }
}

/**
 * A coating while it is being poured: it spreads from the middle of the top, over the edge and down
 * the side in fingers, with a thick rounded front. `flow` goes from 0 (none) to 1 (all of it).
 */
export function pouring(base: THREE.Material, radius: number, height: number): { material: THREE.Material; flow: { value: number } } {
  const material = base.clone();
  const flow = { value: 0 };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uFlow = flow;
    shader.uniforms.uSize = { value: new THREE.Vector2(radius, height) };
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vAt;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvAt = position;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
varying vec3 vAt;
uniform float uFlow;
uniform vec2 uSize;
/* How far the front has already passed this point; below 0 it has not arrived. */
float passed() {
  float r = length(vAt.xz), a = atan(vAt.z, vAt.x);
  float way = min(r, uSize.x) + max(0.0, uSize.y - vAt.y);
  float side = smoothstep(uSize.x * 0.92, uSize.x * 1.04, way);
  float finger = 0.5 + 0.5 * sin(a * 17.0 + 2.2 * sin(a * 5.0 + 1.0));
  finger = finger * finger * (3.0 - 2.0 * finger);
  float late = (1.0 - finger) * 0.36 * uSize.y * side + 0.045 * sin(a * 3.0 + 1.0) * r / uSize.x * (1.0 - side);
  return uFlow * (uSize.x + 1.45 * uSize.y) - late - way;
}`,
      )
      .replace("#include <clipping_planes_fragment>", "#include <clipping_planes_fragment>\nfloat lead = passed();\nif (lead < 0.0) discard;")
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
if (uFlow < 0.999) {
  vec2 slope = vec2(dFdx(lead), dFdy(lead));
  float lip = 1.0 - smoothstep(0.0, 0.055, lead);
  normal = normalize(normal - vec3(slope / max(1e-5, length(slope)), 0.0) * lip * 1.15);
}`,
      );
  };
  material.customProgramCacheKey = () => "pouring";
  return { material, flow };
}

interface PlainOptions extends PictureNotes {
  roughness?: number;
  metalness?: number;
  clearcoat?: number;
  emissive?: string;
  transparent?: boolean;
  opacity?: number;
  /** The shape brings its own colours; `color` tints them. */
  painted?: boolean;
  /** Thin shapes (petals, leaves, chocolate rolls) show both sides. */
  thin?: boolean;
}

export function plainMaterial(color: string, opts: PlainOptions = {}): THREE.Material {
  return remember(`plain:${color}:${JSON.stringify(opts)}`, () => {
    const common = {
      color: new THREE.Color(color),
      roughness: opts.roughness ?? 0.5,
      metalness: opts.metalness ?? 0,
      ...(opts.transparent ? { transparent: true, opacity: opts.opacity ?? 1 } : {}),
      ...(opts.painted ? { vertexColors: true } : {}),
      ...(opts.thin ? { side: THREE.DoubleSide } : {}),
    };
    const notes = { grain: opts.grain, depth: opts.depth };
    if (opts.clearcoat) return note(new THREE.MeshPhysicalMaterial({ ...common, clearcoat: opts.clearcoat, clearcoatRoughness: 0.12 }), notes);
    if (opts.emissive) return note(new THREE.MeshStandardMaterial({ ...common, emissive: new THREE.Color(opts.emissive), emissiveIntensity: 2.2 }), notes);
    return note(new THREE.MeshStandardMaterial(common), notes);
  });
}

export function metalMaterial(color: string, roughness = 0.28): THREE.Material {
  return remember(`metal:${color}:${roughness}`, () => new THREE.MeshStandardMaterial({ color: new THREE.Color(color), metalness: 1, roughness, side: THREE.DoubleSide }));
}

export function dustTexture(): THREE.Texture {
  return noiseTexture("flecks");
}
