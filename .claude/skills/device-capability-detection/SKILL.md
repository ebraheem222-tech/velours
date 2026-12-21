---
name: device-capability-detection
description: Decide what a visitor's device can draw (graphics card, integrated or software rendering, memory, cores, pixel ratio, reduced motion, save-data) and reuse the quality levels that held on it before. Use when gating 3D or heavy effects, choosing defaults for a new scene, or debugging why a device gets a lower quality in this project.
---

# Device capability detection

## Mathematical foundations

There is no reliable "speed" number a page can read; the browser exposes hints, each weak alone:

- the card's name (`WEBGL_debug_renderer_info` → `UNMASKED_RENDERER_WEBGL`): built-in laptop and
  phone graphics (Intel UHD/Iris, Radeon Vega Graphics, Adreno, Mali, PowerVR) share memory
  bandwidth and power with the processor; software renderers (SwiftShader, llvmpipe, Microsoft
  Basic Render) are an order of magnitude slower;
- `navigator.hardwareConcurrency` and `navigator.deviceMemory` (Chromium only, rounded, at most 8);
- `devicePixelRatio`: shading cost grows with its square (2.625² ≈ 6.9 times the pixels of 1);
- `prefers-reduced-motion` and `navigator.connection.saveData`: the visitor's own choices, which
  always win.

So hints set a starting tier, and measurement decides (`frame-budget-management`). The strongest
hint is history: the levels that held on this exact card and pixel ratio last time.

## How this project does it

- `apps/web/src/graphics/device.ts`: `detectDevice(gl)` → `DeviceProfile` (gpu, integrated,
  software, tier high/mid/low, max texture size, cores, memory, pixel ratio, saveData, reducedMotion,
  webgpu); `isIntegratedGpu(name)`; `recallLevels(scene, device)` / `rememberLevels(…)` in
  `localStorage` (`velours.graphics.v1`, key = scene | gpu | pixel ratio rounded to quarters, 30 days).
- `apps/web/src/three/AdaptiveQuality.tsx` starts a stage at the recalled levels and remembers the
  levels after 10 calm reports without a change.
- `useRich3D` in `apps/web/src/lib/motion.ts` gates the live 3D: reduced motion, narrow screens
  (unless the theatre theme), save-data, `deviceMemory` < 4, no WebGL; then waits for the page to be
  idle.
- The film decides `strong` with its own `builtIn()` rule in `apps/web/src/three/Film.tsx` (desktop
  built-in graphics get a gentler film). It deliberately does not count Apple M-series as built-in.

## Supported technologies

WebGL1/2 for the card's name (Firefox and Safari may return a generic name); `navigator.gpu` tells
whether WebGPU exists, not how fast it is. `deviceMemory` is Chromium only.

## Optimization strategies

- Start from history, then hints, then defaults; let measurement correct all three.
- Respect the visitor's choices first (reduced motion: still pictures; save-data: no live 3D).
- Never block the page on detection: create the probe context lazily, after load and idle.

## Common mistakes

- Treating the user agent string as a capability.
- Creating an extra WebGL context only to read the card's name (contexts are limited, about 16):
  read it from the scene's own context.
- Deciding forever from one slow start (a cold cache, a busy tab): remembered levels are a start,
  and the controller still raises them when there is time to spare.
- Forgetting that storage can throw (private browsing): `rememberLevels` fails quietly.

## Validation rules

- `window.__graphics[scene].device` shows what was detected; the lab prints the card's name per run.
- Test the low path with Chrome's `--force_low_power_gpu` (dual-GPU machines) and with
  `Emulation.setCPUThrottlingRate`.

## Benchmarks

No device-detection timing has been measured separately; `detectDevice` reads a handful of
parameters once per scene. Measure with the performance panel if it ever matters.

## Example

```ts
import { detectDevice, recallLevels } from "@/graphics/device";

const device = detectDevice(renderer.getContext());
const start = recallLevels("builder", device) ?? (device.tier === "low" ? { resolution: 2, shadows: 1 } : {});
```
