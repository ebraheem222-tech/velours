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
    const img = ctx.getImageData(0, 0, size, size);
    for (let i = 0; i < img.data.length; i += 4) {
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

/** Material for an inside layer, seen on the cut face. */
export function layerMaterial(kind: string, color: string): THREE.Material {
  return remember(`layer:${kind}:${color}`, () => {
    const c = new THREE.Color(color);
    switch (kind) {
      case "sponge":
      case "biscuit":
      case "crust":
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
  });
}

/** Material for the outside coating of a cake. */
export function coatingMaterial(kind: string, color: string): THREE.Material {
  return remember(`coat:${kind}:${color}`, () => {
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
      case "naked":
        return new THREE.MeshStandardMaterial({ color: c, roughness: 0.85, transparent: true, opacity: 0.55, bumpMap: noiseTexture("streak"), bumpScale: 1.5 });
      default:
        return new THREE.MeshStandardMaterial({ color: c, roughness: 0.68, bumpMap: noiseTexture("streak"), bumpScale: 0.9 });
    }
  });
}

export function plainMaterial(color: string, opts: { roughness?: number; metalness?: number; clearcoat?: number; emissive?: string; transparent?: boolean; opacity?: number } = {}): THREE.Material {
  return remember(`plain:${color}:${JSON.stringify(opts)}`, () => {
    const common = {
      color: new THREE.Color(color),
      roughness: opts.roughness ?? 0.5,
      metalness: opts.metalness ?? 0,
      ...(opts.transparent ? { transparent: true, opacity: opts.opacity ?? 1 } : {}),
    };
    if (opts.clearcoat) return new THREE.MeshPhysicalMaterial({ ...common, clearcoat: opts.clearcoat });
    if (opts.emissive) return new THREE.MeshStandardMaterial({ ...common, emissive: new THREE.Color(opts.emissive), emissiveIntensity: 2.2 });
    return new THREE.MeshStandardMaterial(common);
  });
}

export function metalMaterial(color: string): THREE.Material {
  return remember(`metal:${color}`, () => new THREE.MeshStandardMaterial({ color: new THREE.Color(color), metalness: 1, roughness: 0.28, side: THREE.DoubleSide }));
}

export function dustTexture(): THREE.Texture {
  return noiseTexture("flecks");
}
