/*
 * What the visitor's device can do, and what worked on it before. The quality controller starts a
 * scene at the levels that held on this device last time (per scene, graphics card and pixel
 * density), instead of starting high and stuttering until it has stepped down again, or starting
 * low on a device that can do more. Stored in this browser only, for 30 days.
 */

export interface DeviceProfile {
  /** The graphics card's name as the browser gives it. */
  gpu: string;
  /** Graphics built into the processor (shares memory and power with it). */
  integrated: boolean;
  /** Drawn by the processor without a graphics card (SwiftShader, llvmpipe…). */
  software: boolean;
  tier: "high" | "mid" | "low";
  maxTextureSize: number;
  cores: number;
  memoryGb: number | null;
  pixelRatio: number;
  saveData: boolean;
  reducedMotion: boolean;
  webgpu: boolean;
}

/** Laptop and phone graphics built into the processor, by name. */
export function isIntegratedGpu(name: string): boolean {
  return /Intel(?!.*Arc)|Radeon(\(TM\)|™)? (Vega |R\d |HD )?\d* ?Graphics|Adreno|Mali|PowerVR|Apple A\d/i.test(name);
}

export function gpuName(gl: WebGLRenderingContext | WebGL2RenderingContext): string {
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  return String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
}

export function detectDevice(gl: WebGLRenderingContext | WebGL2RenderingContext): DeviceProfile {
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean }; gpu?: unknown };
  const gpu = gpuName(gl);
  const software = /SwiftShader|llvmpipe|Software|Basic Render/i.test(gpu);
  const integrated = !software && isIntegratedGpu(gpu);
  const cores = nav.hardwareConcurrency || 4;
  const memoryGb = nav.deviceMemory ?? null;
  const tier = software || (memoryGb !== null && memoryGb < 4) || cores <= 4 ? "low" : integrated ? "mid" : "high";
  return {
    gpu,
    integrated,
    software,
    tier,
    maxTextureSize: Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 4096,
    cores,
    memoryGb,
    pixelRatio: window.devicePixelRatio || 1,
    saveData: Boolean(nav.connection?.saveData),
    reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    webgpu: Boolean(nav.gpu),
  };
}

const STORE = "velours.graphics.v1";
const DAYS_30 = 30 * 24 * 3600 * 1000;

interface Stored {
  levels: Record<string, number>;
  at: number;
}

const keyOf = (scene: string, device: DeviceProfile) => `${scene}|${device.gpu}|${Math.round(device.pixelRatio * 4) / 4}`;

function readAll(): Record<string, Stored> {
  try {
    const raw = localStorage.getItem(STORE);
    return raw ? (JSON.parse(raw) as Record<string, Stored>) : {};
  } catch {
    return {};
  }
}

/** The levels that held for this scene on this device, if known and recent. */
export function recallLevels(scene: string, device: DeviceProfile): Record<string, number> | null {
  const hit = readAll()[keyOf(scene, device)];
  if (!hit || Date.now() - hit.at > DAYS_30) return null;
  return hit.levels;
}

/** Remembers levels that held for a while. Fails quietly where storage is not allowed. */
export function rememberLevels(scene: string, device: DeviceProfile, levels: Readonly<Record<string, number>>): void {
  try {
    const all = readAll();
    for (const [k, v] of Object.entries(all)) if (Date.now() - v.at > DAYS_30) delete all[k];
    all[keyOf(scene, device)] = { levels: { ...levels }, at: Date.now() };
    localStorage.setItem(STORE, JSON.stringify(all));
  } catch {
    // private browsing or storage full: the next visit starts from the defaults
  }
}
