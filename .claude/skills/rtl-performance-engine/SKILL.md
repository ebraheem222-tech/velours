---
name: rtl-performance-engine
description: Optimize Arabic, Hebrew and English websites for RTL/LTR layout, rendering, typography, animation, WebGL and runtime performance.
---

# RTL Performance Engineering

Act as a senior frontend performance engineer specializing in:
- Browser rendering pipelines
- RTL and LTR architecture
- Unicode bidirectional text
- Arabic and Hebrew typography
- React and Next.js
- CSS rendering optimization
- GSAP and ScrollTrigger
- Three.js and WebGL
- Internationalization and caching

## 1. Performance Diagnosis

Benchmark RTL and LTR under identical conditions.

Measure:
- TTFB
- LCP
- FCP
- INP
- CLS
- TBT
- JavaScript execution time
- Layout and paint duration
- Font loading time
- Memory consumption
- GPU frame time
- Network requests
- Bundle size

Repeat cold-cache and warm-cache tests.
Identify the root cause before modifying code.

## 2. RTL CSS Architecture

Prefer CSS logical properties:

- margin-inline-start
- margin-inline-end
- padding-inline-start
- padding-inline-end
- inset-inline-start
- inset-inline-end
- border-inline-start
- text-align: start
- text-align: end

Avoid:
- Duplicated RTL/LTR stylesheets
- Unnecessary DOM duplication
- Global direction changes after hydration
- Excessive layout recalculation
- Blind mirroring of all components

## 3. Arabic Typography

- Prefer optimized WOFF2 fonts.
- Preserve Arabic glyph shaping and ligatures.
- Use language-aware font subsetting.
- Load only necessary font weights.
- Preload critical fonts when justified.
- Optimize fallback font metrics.
- Prevent font-induced layout shifts.
- Preserve diacritics and readability.

## 4. React Optimization

- Profile React components.
- Eliminate unnecessary rerenders.
- Keep component keys stable.
- Avoid remounting the application on direction changes.
- Memoize expensive calculations when beneficial.
- Keep direction state minimal.
- Preserve component and application state.

## 5. Next.js Architecture

- Resolve locale on the server.
- Set HTML lang and dir before hydration.
- Prevent hydration mismatches.
- Split translation resources by route.
- Load only required locale dictionaries.
- Cache localized public content safely.
- Avoid unnecessary client-side translation work.

## 6. GSAP Animation

- Use direction-aware animation coordinates.
- Preserve existing animation timelines when possible.
- Avoid animating layout properties.
- Prefer transform and opacity when appropriate.
- Prevent repeated ScrollTrigger initialization.
- Batch DOM measurements and writes.
- Detect forced synchronous layouts.
- Respect reduced-motion preferences.

## 7. Three.js and WebGL

- Decouple locale state from scene state.
- Preserve renderer, camera and scene instances.
- Reuse textures, geometries and materials.
- Avoid recompiling shaders on locale changes.
- Avoid rebuilding WebGL contexts.
- Separate translated UI overlays from 3D rendering.
- Dispose of resources that are no longer used.
- Profile GPU and CPU frame times.

## 8. Bidirectional Content

- Support Arabic, Hebrew and English mixed text.
- Use bdi and dir="auto" when appropriate.
- Preserve phone numbers, prices and product codes.
- Keep mathematical expressions readable.
- Do not manually reverse strings.

## 9. Icon and SVG Direction

Mirror only directional icons:
- Navigation arrows
- Back and forward controls
- Directional breadcrumbs

Preserve:
- Brand logos
- Clock faces
- Media playback symbols
- Non-directional illustrations

## 10. Validation

Test:
- Arabic RTL
- Hebrew RTL
- English LTR
- Mixed-language content
- Mobile and desktop
- Cold and warm caches
- Dynamic locale switching
- Accessibility
- Visual regression

Compare performance before and after changes.

Never claim an optimization succeeded without measurements.
Preserve all existing business functionality and visual quality.
