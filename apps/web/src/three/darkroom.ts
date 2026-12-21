import * as THREE from "three";
import type { Reflector } from "three/examples/jsm/objects/Reflector.js";

/*
 * Where the film's pictures are made. Drawing the scene takes longer than a screen at 120 pictures a
 * second waits for one, so it is done the way fast games do it. For every pixel the depth and the two
 * cameras tell how far it has moved between two pictures: its motion vector (dx, dy).
 *
 * - Fewer pixels: the scene is taken small, shifted by a part of a pixel every time. RESOLVE finds
 *   along (dx, dy) where each pixel was before and adds the new samples to it, so the full size fills
 *   up within a few pictures.
 * - One picture in pieces: `develop` takes a picture in eight small steps, as many at a time as the
 *   device has time for (Projector.tsx). Nobody waits for a picture that is not finished.
 * - Every picture shown is made: `show` takes the last finished one and moves each pixel along
 *   (dx, dy) to where the camera is at this very moment. That costs next to nothing, so it happens at
 *   every beat of the screen, evenly, however long the next picture takes. It only works for a short
 *   way: what the picture does not show, the side of a cake or the curtain behind it, cannot be made
 *   up. `away` tells how far the camera has gone, and Projector.tsx keeps it close.
 *
 * Between the scene and the screen are also the lens (what is out of focus, the glow around bright
 * things, darker corners) and the grade (tone, colour, grain).
 */

/** What is drawn in one step. Lights are on all of them. */
export const CAKE = 0;
/** The curtain and the floor, after the cake: what it hides need not be drawn. */
export const SET = 1;
/** Light in the air and polish: seen by the visitor, not worth mirroring. */
export const AIR = 2;
/** Nothing is on it; for drawing a single thing (Projector.tsx). */
export const ALONE = 30;

/** Steps of one picture. */
export const STEPS = 8;

/** Points about the cake, near and far, high and low: how they move tells how the picture does. */
const MARKS = [
  [1.1, 0, 0],
  [-1.1, 0, 0],
  [0, 0, 1.1],
  [1.1, 1.1, 0],
  [-1.1, 1.1, 0],
  [0, 1.1, 1.1],
  [0, 1.1, -1.1],
] as const;

/** What the passes need to know about the lens. */
export interface Lens {
  focus: number;
  /** Depth of field: 0 everything sharp. */
  soft: number;
}

const QUAD = "varying vec2 uv0; void main() { uv0 = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }";

const RESOLVE = /* glsl */ `
varying vec2 uv0;
uniform sampler2D now, depth, before;
uniform vec2 low, full, shift;
uniform mat4 toBefore;
uniform float fresh, haste;
// Bright points are held back while mixing, or they would flicker.
vec3 hold(vec3 c) { c = min(c, vec3(24.0)); c /= 1.0 + max(c.r, max(c.g, c.b)); return vec3(dot(c, vec3(0.25, 0.5, 0.25)), c.r - c.b, c.g - 0.5 * (c.r + c.b)); }
vec3 free_(vec3 y) { float t = y.x - 0.5 * y.z; vec3 c = max(vec3(0.0), vec3(t + 0.5 * y.y, y.x + 0.5 * y.z, t - 0.5 * y.y)); return c / max(0.04, 1.0 - max(c.r, max(c.g, c.b))); }
// Catmull-Rom in five reads: moving a picture again and again must not soften it.
vec3 was(vec2 uv) {
  vec2 p = uv * full, c = floor(p - 0.5) + 0.5, f = p - c;
  vec2 a = f * (-0.5 + f * (1.0 - 0.5 * f)), b = 1.0 + f * f * (-2.5 + 1.5 * f), d = f * (0.5 + f * (2.0 - 1.5 * f)), e = f * f * (-0.5 + 0.5 * f);
  vec2 m = b + d, at = (c + d / m) / full, l = (c - 1.0) / full, r = (c + 2.0) / full;
  vec4 s = vec4(texture2D(before, at).rgb, 1.0) * m.x * m.y;
  s += vec4(texture2D(before, vec2(at.x, l.y)).rgb, 1.0) * m.x * a.y + vec4(texture2D(before, vec2(at.x, r.y)).rgb, 1.0) * m.x * e.y;
  s += vec4(texture2D(before, vec2(l.x, at.y)).rgb, 1.0) * a.x * m.y + vec4(texture2D(before, vec2(r.x, at.y)).rgb, 1.0) * e.x * m.y;
  return max(s.rgb / s.a, vec3(0.0));
}
void main() {
  vec2 p = uv0 * low - shift, base = floor(p) + 0.5;
  vec3 sum = vec3(0.0), mean = vec3(0.0), square = vec3(0.0);
  float n = 0.0, best = 0.0, z = 1.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
#ifdef LEAN
    // Without the corners: they weigh least, and reading is what this costs on built-in graphics.
    if (x != 0 && y != 0) continue;
#endif
    vec2 s = base + vec2(x, y), d = s - p;
    vec3 c = hold(texture2D(now, s / low).rgb);
    float w = exp(-2.29 * dot(d, d));
    sum += c * w; n += w; best = max(best, w);
    mean += c; square += c * c;
    // An edge moves with what stands in front.
    if (x == 0 || y == 0) z = min(z, texture2D(depth, s / low).r);
  }
#ifdef LEAN
  const float READ = 5.0;
#else
  const float READ = 9.0;
#endif
  mean /= READ;
  vec3 spread = sqrt(max(vec3(0.0), square / READ - mean * mean));
  vec4 q = toBefore * vec4(vec3(uv0, z) * 2.0 - 1.0, 1.0);
  vec2 there = q.xy / q.w * 0.5 + 0.5, move = there - uv0;
  vec3 c = sum / n;
  if (fresh > 0.5 || there != clamp(there, 0.0, 1.0)) { gl_FragColor = vec4(free_(c), 1.0); return; }
  // What was there before counts only as far as it could be there now.
  vec3 h = hold(was(there)), off = (h - mean) / max(spread * mix(mix(1.7, 1.1, clamp(length(move * full) / 16.0, 0.0, 1.0)), 0.7, haste), vec3(0.002));
  float over = max(abs(off.x), max(abs(off.y), abs(off.z)));
  if (over > 1.0) h = mean + (h - mean) / over;
  // Pieces that fall and layers that come down move by themselves, which (dx, dy) does not know: when the
  // film runs fast, building on the last picture would leave see-through copies of them behind.
  float share = mix(mix(0.035, 0.15, best) + 0.12 * clamp(over - 1.0, 0.0, 1.0), 0.85, haste);
  gl_FragColor = vec4(free_(mix(h, c, share)), 1.0);
}`;

const LENS = /* glsl */ `
varying vec2 uv0;
uniform sampler2D picture, depth;
uniform vec2 px;
uniform float focus, soft, near, far;
float away(vec2 uv) { float z = texture2D(depth, uv).r; return near * far / (far - z * (far - near)); }
float blur(float d) { return clamp((1.0 / focus - 1.0 / d) * soft * 62.0, -9.0, 9.0); }
void main() {
  // Golden-angle spiral, turned differently at every pixel; what is sharp does not smear into what is not.
  float here = away(uv0), size = abs(blur(here));
  vec3 sum = texture2D(picture, uv0).rgb;
  float n = 1.0, r = 0.9, a = 6.2832 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  for (int i = 0; i < 34; i++) {
    if (r > 9.0) break;
    vec2 uv = uv0 + vec2(cos(a), sin(a)) * px * r;
    vec3 c = min(texture2D(picture, uv).rgb, vec3(3.0));
    float d = away(uv), s = abs(blur(d));
    if (d > here) s = min(s, size * 2.0);
    float m = smoothstep(r - 0.6, r + 0.6, s);
    sum += mix(sum / n, c, m);
    n += 1.0; a += 2.39996; r += 1.25 / r;
  }
  gl_FragColor = vec4(sum / n, clamp(size / 1.6, 0.0, 1.0));
}`;

const BRIGHT = /* glsl */ `
varying vec2 uv0;
uniform sampler2D picture;
uniform vec2 px;
void main() {
  vec3 c = vec3(0.0);
  for (int x = -1; x <= 1; x += 2) for (int y = -1; y <= 1; y += 2) c += min(texture2D(picture, uv0 + vec2(x, y) * px).rgb, vec3(12.0));
  c *= 0.25;
  float l = max(c.r, max(c.g, c.b));
  gl_FragColor = vec4(c * smoothstep(1.0, 3.0, l), 1.0);
}`;

const DOWN = /* glsl */ `
varying vec2 uv0;
uniform sampler2D picture;
uniform vec2 px;
void main() {
  vec3 c = texture2D(picture, uv0).rgb * 4.0;
  c += texture2D(picture, uv0 - px).rgb + texture2D(picture, uv0 + px).rgb + texture2D(picture, uv0 + vec2(px.x, -px.y)).rgb + texture2D(picture, uv0 - vec2(px.x, -px.y)).rgb;
  gl_FragColor = vec4(c / 8.0, 1.0);
}`;

const UP = /* glsl */ `
varying vec2 uv0;
uniform sampler2D picture;
uniform vec2 px;
void main() {
  vec3 c = vec3(0.0);
  c += texture2D(picture, uv0 + vec2(-px.x * 2.0, 0.0)).rgb + texture2D(picture, uv0 + vec2(px.x * 2.0, 0.0)).rgb;
  c += texture2D(picture, uv0 + vec2(0.0, px.y * 2.0)).rgb + texture2D(picture, uv0 + vec2(0.0, -px.y * 2.0)).rgb;
  c += (texture2D(picture, uv0 + vec2(-px.x, px.y)).rgb + texture2D(picture, uv0 + px).rgb + texture2D(picture, uv0 + vec2(px.x, -px.y)).rgb + texture2D(picture, uv0 - px).rgb) * 2.0;
  gl_FragColor = vec4(c / 12.0, 1.0);
}`;

/** Lens, glow and colour put together: the finished picture, kept in ordinary screen colours. */
const GRADE = /* glsl */ `
varying vec2 uv0;
uniform sampler2D sharp, lens, glow;
uniform float withLens, crisp;
uniform vec2 px, one;
vec3 neutral(vec3 c) {
  const float start = 0.76, desat = 0.15;
  float x = min(c.r, min(c.g, c.b));
  c -= x < 0.08 ? x - 6.25 * x * x : 0.04;
  float peak = max(c.r, max(c.g, c.b));
  if (peak < start) return c;
  float d = 1.0 - start, top = 1.0 - d * d / (peak + d - start);
  c *= top / peak;
  return mix(c, vec3(top), 1.0 - 1.0 / (desat * (peak - top) + 1.0));
}
void main() {
  vec3 c = texture2D(sharp, uv0).rgb;
  vec3 a1 = texture2D(sharp, uv0 + vec2(one.x, 0.0)).rgb, a2 = texture2D(sharp, uv0 - vec2(one.x, 0.0)).rgb, a3 = texture2D(sharp, uv0 + vec2(0.0, one.y)).rgb, a4 = texture2D(sharp, uv0 - vec2(0.0, one.y)).rgb;
  vec3 low = min(c, min(min(a1, a2), min(a3, a4))), high = max(c, max(max(a1, a2), max(a3, a4)));
  c = clamp(c + (c - 0.25 * (a1 + a2 + a3 + a4)) * crisp, low, high);
  if (withLens > 0.5) {
    vec4 l = 0.25 * (texture2D(lens, uv0 + px) + texture2D(lens, uv0 - px) + texture2D(lens, uv0 + vec2(px.x, -px.y)) + texture2D(lens, uv0 + vec2(-px.x, px.y)));
    c = mix(c, l.rgb, smoothstep(0.1, 0.75, l.a));
  }
  c += texture2D(glow, uv0).rgb * vec3(0.46, 0.38, 0.39);
  // Shadows lean to plum, lights to candle.
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(c, c * vec3(1.1, 0.94, 1.02), 1.0 - smoothstep(0.0, 0.25, l));
  c = mix(c, c * vec3(1.03, 1.0, 0.95), smoothstep(0.3, 1.0, l));
  c = neutral(c * 1.08);
  c = mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  // A little noise, or the dark velvet would show steps.
  c += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
  gl_FragColor = vec4(c, 1.0);
}`;

/** The picture on the screen: the last finished one, seen from where the camera is now. */
const SHOW = /* glsl */ `
varying vec2 uv0;
uniform sampler2D done, depth;
uniform float time, ratio;
uniform mat4 toNow;
float grain(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233)) + time) * 43758.5453); }
void main() {
  // Which point of it has come to lie here?
  vec2 at = uv0;
  for (int i = 0; i < 2; i++) {
    vec4 q = toNow * vec4(vec3(at, texture2D(depth, at).r) * 2.0 - 1.0, 1.0);
    at = clamp(at + uv0 - (q.xy / q.w * 0.5 + 0.5), 0.0, 1.0);
  }
  vec3 c = texture2D(done, at).rgb;
  vec2 e = (uv0 - 0.5) * vec2(mix(1.0, ratio, 0.35), 1.0);
  c *= mix(1.0, 0.67, smoothstep(0.36, 0.98, length(e)));
  c += (grain(gl_FragCoord.xy) - 0.5) * 0.032 * (1.0 - 0.6 * smoothstep(0.45, 0.95, c.r));
  gl_FragColor = vec4(c, 1.0);
}`;

const pass = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>) => new THREE.ShaderMaterial({ vertexShader: QUAD, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false });
const value = (v: unknown = null): THREE.IUniform => ({ value: v });
const pair = () => value(new THREE.Vector2());

/** Even spread of points in a pixel: the small shifts of one picture after another. */
const halton = (i: number, base: number) => {
  let [f, r] = [1, 0];
  for (let n = i; n > 0; n = Math.floor(n / base)) r += (f /= base) * (n % base);
  return r - 0.5;
};

const colour = (type: THREE.TextureDataType = THREE.HalfFloatType) => new THREE.WebGLRenderTarget(1, 1, { type, depthBuffer: false, generateMipmaps: false });
const withDepth = () => {
  const t = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 0 });
  t.depthTexture = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);
  return t;
};

/** The floor's mirror: it is drawn in a step of its own, not whenever the floor is. */
export interface Mirror {
  reflector: Reflector;
  reflect: (gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) => void;
}

export class Darkroom {
  /** Two of everything that is shown while the next picture is still in the making. */
  private taken = [withDepth(), withDepth()] as const;
  private done = [colour(THREE.UnsignedByteType), colour(THREE.UnsignedByteType)] as const;
  private cameras = [new THREE.Matrix4(), new THREE.Matrix4()] as const;
  /** Which of the two is on the screen; -1 before the first. */
  private shown = -1;
  private kept: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget] = [colour(), colour()];
  private soft = colour();
  private chain = [colour(), colour(), colour(), colour(), colour()];
  private count = 0;

  private stage = new THREE.Scene();
  private quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  private eye = new THREE.Camera();
  private way = new THREE.Matrix4();
  private here = new THREE.Vector3();
  private there = new THREE.Vector3();
  private passes = {
    resolve: pass(RESOLVE, { now: value(), depth: value(), before: value(), low: pair(), full: pair(), shift: pair(), toBefore: value(new THREE.Matrix4()), fresh: value(1), haste: value(0) }),
    lens: pass(LENS, { picture: value(), depth: value(), px: pair(), focus: value(4), soft: value(0), near: value(0.1), far: value(50) }),
    bright: pass(BRIGHT, { picture: value(), px: pair() }),
    down: pass(DOWN, { picture: value(), px: pair() }),
    up: pass(UP, { picture: value(), px: pair() }),
    grade: pass(GRADE, { sharp: value(), lens: value(), glow: value(), withLens: value(0), crisp: value(0.3), px: pair(), one: pair() }),
    show: pass(SHOW, { done: value(), depth: value(), time: value(0), ratio: value(1), toNow: value(new THREE.Matrix4()) }),
  };

  constructor(
    private gl: THREE.WebGLRenderer,
    /** Whether the lens pulls focus. */
    private focusing: boolean,
  ) {
    if (!focusing) this.passes.resolve.defines = { LEAN: "" };
    this.quad.frustumCulled = false;
    this.stage.add(this.quad);
  }

  /** The kind of picture the scene is drawn into: materials are prepared for it. */
  get film(): THREE.WebGLRenderTarget {
    return this.taken[0];
  }

  /** Size of the screen's picture, and of the scene's as a part of it. */
  resize(w: number, h: number, part: number) {
    const low = [Math.max(2, Math.round(w * part)), Math.max(2, Math.round(h * part))] as const;
    if (this.done[0].width === w && this.done[0].height === h && this.taken[0].width === low[0]) return;
    for (const t of this.taken) t.setSize(low[0], low[1]);
    for (const t of [...this.kept, ...this.done]) t.setSize(w, h);
    this.soft.setSize(w >> 1, h >> 1);
    this.chain.forEach((t, i) => t.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1))));
    // Nothing to build on any more.
    this.count = 0;
    this.shown = -1;
  }

  /** Asks the driver to prepare every pass; it does so in the background. */
  compile() {
    const targets: Record<string, THREE.WebGLRenderTarget | null> = { resolve: this.kept[0], lens: this.soft, bright: this.chain[0]!, down: this.chain[1]!, up: this.chain[0]!, grade: this.done[0], show: null };
    for (const [name, m] of Object.entries(this.passes)) {
      this.quad.material = m;
      this.gl.setRenderTarget(targets[name]!);
      this.gl.compile(this.stage, this.eye);
    }
    this.gl.setRenderTarget(null);
  }

  dispose() {
    for (const t of [...this.taken, ...this.done, ...this.kept, this.soft, ...this.chain]) {
      t.depthTexture?.dispose();
      t.dispose();
    }
    for (const m of Object.values(this.passes)) m.dispose();
    this.quad.geometry.dispose();
  }

  private draw(m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null) {
    const { gl } = this;
    const clear = gl.autoClear;
    gl.autoClear = false;
    this.quad.material = m;
    gl.setRenderTarget(to);
    gl.render(this.stage, this.eye);
    gl.autoClear = clear;
  }

  /**
   * One picture of the scene, in STEPS steps. It is shown from the last step on. `haste`: how much has
   * happened in the scene since the last one, from 0 (nothing) to 1 (too much to build on it).
   */
  *develop(scene: THREE.Scene, camera: THREE.PerspectiveCamera, lens: Lens, mirror: Mirror | null, haste: number): Generator<void, void> {
    const { gl, passes } = this;
    const next = this.shown === 0 ? 1 : 0;
    const taken = this.taken[next];
    const now = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const texel = (u: THREE.IUniform, t: THREE.WebGLRenderTarget, k = 1) => (u.value as THREE.Vector2).set(k / t.width, k / t.height);
    const turn = this.count % 16;
    const [dx, dy] = [halton(turn + 1, 2), halton(turn + 1, 3)];
    const [a, b] = [camera.projectionMatrix.elements[8]!, camera.projectionMatrix.elements[9]!];
    const take = (layer: number, clear: boolean) => {
      camera.projectionMatrix.elements[8] = a + (2 * dx) / taken.width;
      camera.projectionMatrix.elements[9] = b + (2 * dy) / taken.height;
      camera.layers.set(layer);
      gl.autoClear = clear;
      gl.setRenderTarget(taken);
      gl.render(scene, camera);
      gl.autoClear = true;
      camera.projectionMatrix.elements[8] = a;
      camera.projectionMatrix.elements[9] = b;
    };

    gl.shadowMap.needsUpdate = true;
    take(CAKE, true);
    yield;
    take(SET, false);
    yield;
    if (mirror) mirror.reflect(gl, scene, camera);
    yield;
    take(AIR, false);
    yield;

    this.kept.reverse();
    const [full, before] = this.kept;
    const r = passes.resolve.uniforms;
    r.now!.value = taken.texture;
    r.depth!.value = taken.depthTexture;
    r.before!.value = before.texture;
    (r.low!.value as THREE.Vector2).set(taken.width, taken.height);
    (r.full!.value as THREE.Vector2).set(full.width, full.height);
    (r.shift!.value as THREE.Vector2).set(dx, dy);
    if (this.shown >= 0) (r.toBefore!.value as THREE.Matrix4).multiplyMatrices(this.cameras[this.shown]!, this.way.copy(now).invert());
    r.fresh!.value = this.count === 0 || this.shown < 0 ? 1 : 0;
    r.haste!.value = haste;
    this.draw(passes.resolve, full);
    yield;

    if (this.focusing) {
      const u = passes.lens.uniforms;
      u.picture!.value = full.texture;
      u.depth!.value = taken.depthTexture;
      u.focus!.value = lens.focus;
      u.soft!.value = lens.soft;
      u.near!.value = camera.near;
      u.far!.value = camera.far;
      texel(u.px!, this.soft);
      this.draw(passes.lens, this.soft);
    }
    yield;

    // The glow: bright parts, made smaller and softer step by step, then brought back up.
    const from = this.focusing ? this.soft : full;
    const { chain } = this;
    passes.bright.uniforms.picture!.value = from.texture;
    texel(passes.bright.uniforms.px!, from);
    this.draw(passes.bright, chain[0]!);
    for (let i = 1; i < chain.length; i++) {
      passes.down.uniforms.picture!.value = chain[i - 1]!.texture;
      texel(passes.down.uniforms.px!, chain[i]!, 0.5);
      this.draw(passes.down, chain[i]!);
    }
    for (let i = chain.length - 1; i > 0; i--) {
      passes.up.uniforms.picture!.value = chain[i]!.texture;
      texel(passes.up.uniforms.px!, chain[i]!, 0.5);
      this.draw(passes.up, chain[i - 1]!);
    }
    yield;

    const g = passes.grade.uniforms;
    g.sharp!.value = full.texture;
    g.lens!.value = this.soft.texture;
    g.glow!.value = chain[0]!.texture;
    g.withLens!.value = this.focusing ? 1 : 0;
    g.crisp!.value = full.width > taken.width ? 0.55 : 0.3;
    texel(g.px!, this.soft, 0.9);
    texel(g.one!, full);
    this.draw(passes.grade, this.done[next]);
    gl.setRenderTarget(null);
    this.cameras[next].copy(now);
    this.shown = next;
    this.count++;
  }

  /** How far things have moved on the screen since the picture shown was taken, in parts of its height. */
  away(camera: THREE.PerspectiveCamera): number {
    if (this.shown < 0) return 0;
    const now = this.way.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    let most = 0;
    for (const [x, y, z] of MARKS) {
      const a = this.here.set(x, y, z).applyMatrix4(now);
      const b = this.there.set(x, y, z).applyMatrix4(this.cameras[this.shown]!);
      most = Math.max(most, Math.hypot((a.x - b.x) * camera.aspect, a.y - b.y) / 2);
    }
    return most;
  }

  /** Shows the last finished picture from where the camera is now. */
  show(camera: THREE.PerspectiveCamera, seconds: number) {
    if (this.shown < 0) return;
    const u = this.passes.show.uniforms;
    u.done!.value = this.done[this.shown]!.texture;
    u.depth!.value = this.taken[this.shown]!.depthTexture;
    u.time!.value = (seconds * 24) % 61;
    u.ratio!.value = camera.aspect;
    const to = u.toNow!.value as THREE.Matrix4;
    to.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(this.way.copy(this.cameras[this.shown]!).invert());
    this.draw(this.passes.show, null);
  }
}
