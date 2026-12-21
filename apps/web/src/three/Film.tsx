"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { Canvas } from "./Canvas";
import { memo, startTransition, Suspense, useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject, type ReactNode } from "react";
import * as THREE from "three";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import { CakeModel, type Reveal, type Serve } from "./CakeModel";
import { AIR, CAKE, SET, type Lens, type Mirror } from "./darkroom";
import type { Lamp } from "./prepare";
import { Projector, type Rig } from "./Projector";
import { specHeight, type CakeSpec } from "./spec";
import { clamp01, Making, smooth, span } from "./StoryScene";

/*
 * "How a cake is made" as a film: a dark stage with a velvet curtain behind, a polished floor, one
 * lamp with dust in its beam, and a camera that moves in, cranes over the pour, circles the cake and
 * pulls focus. The visitor's scrolling is the projector: `progress` runs from 0 to 1.
 */

const rad = THREE.MathUtils.degToRad;

/** Laptops and phones draw with graphics built into the processor: the same film, without pulling focus. */
function builtIn(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  return /Intel(?!.*Arc)|Radeon(\(TM\)|™)? (Vega |R\d |HD )?\d* ?Graphics/i.test(name);
}

/* ——— The camera's path ——— */

interface Shot {
  at: number;
  /** Azimuth and elevation in degrees, distance (1 = the cake fills its part of the frame). */
  az: number;
  el: number;
  far: number;
  /** Height the camera looks at, as a share of the cake's height. */
  look: number;
  /** Depth of field: 0 everything sharp. */
  soft: number;
}

const SHOTS: Shot[] = [
  { at: 0, az: 84, el: 5, far: 1.34, look: 0.75, soft: 0.5 },
  { at: 0.11, az: 70, el: 11, far: 1.0, look: 0.7, soft: 0.9 },
  { at: 0.21, az: 60, el: 21, far: 0.86, look: 0.35, soft: 0.8 },
  { at: 0.31, az: 49, el: 39, far: 0.7, look: 0.3, soft: 1 },
  { at: 0.4, az: 40, el: 22, far: 0.98, look: 0.4, soft: 0.6 },
  { at: 0.5, az: 29, el: 9, far: 0.96, look: 0.6, soft: 0.6 },
  { at: 0.59, az: 37, el: 27, far: 0.84, look: 0.75, soft: 0.6 },
  { at: 0.66, az: 50, el: 39, far: 0.76, look: 0.8, soft: 0.9 },
  { at: 0.75, az: 70, el: 25, far: 0.8, look: 0.85, soft: 0.9 },
  { at: 0.85, az: 88, el: 13, far: 0.92, look: 0.55, soft: 0.5 },
  { at: 0.95, az: 46, el: 20, far: 1.06, look: 0.42, soft: 0.35 },
  { at: 1, az: 42, el: 18, far: 1.02, look: 0.42, soft: 0.35 },
];

/** A smooth path through the shots: no stop at any of them. */
function shotAt(p: number): Omit<Shot, "at"> {
  let i = 0;
  while (i < SHOTS.length - 2 && p > SHOTS[i + 1]!.at) i++;
  const [a, b] = [SHOTS[i]!, SHOTS[i + 1]!];
  const before = SHOTS[i - 1] ?? a;
  const after = SHOTS[i + 2] ?? b;
  const gap = b.at - a.at;
  const t = clamp01((p - a.at) / gap);
  const [t2, t3] = [t * t, t * t * t];
  const value = (k: Exclude<keyof Shot, "at">) => {
    const inward = (b[k] - before[k]) / (b.at - before.at || 1);
    const outward = (after[k] - a[k]) / (after.at - a.at || 1);
    return (2 * t3 - 3 * t2 + 1) * a[k] + (t3 - 2 * t2 + t) * gap * inward + (-2 * t3 + 3 * t2) * b[k] + (t3 - t2) * gap * outward;
  };
  return { az: value("az"), el: value("el"), far: value("far"), look: value("look"), soft: value("soft") };
}

/** The camera on its path, for a cake of this size. */
function rigFor(spec: CakeSpec): Rig {
  const H = specHeight(spec);
  const R = spec.tiers[0]?.radius ?? 0.9;
  const target = new THREE.Vector3();
  return (camera, progress, t, lens) => {
    const s = shotAt(progress);
    const share = Math.min(0.6, 0.86 * camera.aspect);
    const d = ((R * 2) / (2 * Math.tan(rad(camera.fov / 2)) * share)) * s.far;
    // Held, not bolted down.
    const az = rad(s.az + Math.sin(t * 0.31) * 0.5 + Math.sin(t * 0.83) * 0.14);
    const el = rad(Math.max(3, s.el + Math.sin(t * 0.43 + 1) * 0.3));
    target.set(0, H * s.look + Math.sin(t * 0.57) * 0.004, 0);
    camera.position.set(Math.cos(az) * Math.cos(el) * d, target.y + Math.sin(el) * d, Math.sin(az) * Math.cos(el) * d);
    camera.lookAt(target);
    lens.focus = d - R * 0.62;
    lens.soft = s.soft;
  };
}

/* ——— The set ——— */

const NOISE = /* glsl */ `
float bell(float x, float w) { x /= w; return exp(-x * x); }
float haze(vec3 p) { return 0.5 + 0.25 * sin(p.x * 1.7 + p.y * 1.1 + sin(p.z * 1.3)) + 0.25 * sin(p.z * 2.3 - p.y * 1.9 + sin(p.x * 1.1)); }
`;

/** The velvet curtain that closes the stage at the back, lit only where the lamp reaches. */
function Backdrop() {
  const camera = useThree((s) => s.camera);
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        uniforms: { time: { value: 0 }, behind: { value: 0 } },
        vertexShader: "varying vec3 w; void main() { w = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }",
        fragmentShader: /* glsl */ `
varying vec3 w;
uniform float time, behind;
${NOISE}
float height(float a, float y) {
  float s = a * 34.0 + 0.9 * sin(a * 9.0 + 1.0) + 0.35 * sin(a * 23.0 + y) + 0.12 * sin(time * 0.4 + a * 6.0 + y * 1.3) * (3.0 - y) * 0.4;
  float f = sin(s);
  return sign(f) * pow(abs(f), 0.75) + 0.14 * sin(s * 2.1 + y);
}
void main() {
  float a = atan(w.z, w.x), y = w.y;
  float z = height(a, y), dx = (height(a + 0.004, y) - z) / 0.004 * 0.024;
  vec3 n = normalize(vec3(-dx, 0.0, 1.0));
  float off = atan(sin(a - behind), cos(a - behind));
  float lit = max(0.0, dot(n, normalize(vec3(0.5, 0.1, 0.8))));
  float sheen = pow(max(0.0, dot(n, normalize(vec3(0.25, 0.05, 0.95)))), 9.0);
  float pool = bell(off, 0.62) * smoothstep(-0.6, 0.6, y) * bell(y - 1.1, 2.3);
  vec3 deep = vec3(0.010, 0.0012, 0.0042), body = vec3(0.17, 0.012, 0.052), shine = vec3(0.86, 0.20, 0.36);
  vec3 c = mix(deep, body, lit) + shine * sheen * 0.16;
  gl_FragColor = vec4(c * (0.05 + 1.15 * pool), 1.0);
}`,
      }),
    [],
  );
  useFrame(({ clock }) => {
    material.uniforms.time!.value = clock.elapsedTime;
    // The lamp on the curtain stays behind the cake wherever the camera stands.
    material.uniforms.behind!.value = Math.atan2(-camera.position.z, -camera.position.x);
  });
  return (
    <mesh material={material} position={[0, 2.6, 0]} layers={SET}>
      <cylinderGeometry args={[6.2, 6.2, 7, 160, 1, true]} />
    </mesh>
  );
}

const LAMP = new THREE.Vector3(-1.7, 5.4, -0.5);

/** The lamp's beam, seen because there is dust in the air. */
function Beam() {
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: { time: { value: 0 } },
        vertexShader: "varying vec3 n, v, w; varying float h; void main() { h = uv.y; vec4 m = modelViewMatrix * vec4(position, 1.0); w = (modelMatrix * vec4(position, 1.0)).xyz; n = normalMatrix * normal; v = -m.xyz; gl_Position = projectionMatrix * m; }",
        fragmentShader: /* glsl */ `
varying vec3 n, v, w;
varying float h;
uniform float time;
${NOISE}
void main() {
  float edge = pow(abs(dot(normalize(n), normalize(v))), 2.6);
  float smoke = haze(w * 1.6 + vec3(time * 0.11, -time * 0.16, time * 0.07)) * 0.6 + 0.4 * haze(w * 4.1 - vec3(time * 0.2, 0.0, 0.0));
  gl_FragColor = vec4(vec3(1.0, 0.72, 0.76) * edge * (0.35 + 0.65 * smoke) * smoothstep(0.0, 0.35, h) * 0.11, 1.0);
}`,
      }),
    [],
  );
  useFrame(({ clock }) => (material.uniforms.time!.value = clock.elapsedTime));
  const [position, quaternion, length] = useMemo(() => {
    const foot = new THREE.Vector3(0, -0.4, 0);
    const way = LAMP.clone().sub(foot);
    return [foot.clone().addScaledVector(way, 0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.clone().normalize()), way.length()] as const;
  }, []);
  return (
    <mesh material={material} position={position} quaternion={quaternion} layers={AIR}>
      <cylinderGeometry args={[0.16, 1.75, length, 72, 1, true]} />
    </mesh>
  );
}

/** Flour and sugar in the air: bright in the beam, nearly nothing outside it. */
function Dust({ count }: { count: number }) {
  const size = useThree((s) => s.size);
  const dpr = useThree((s) => s.viewport.dpr);
  const [geometry, material] = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const at = new Float32Array(count * 3);
    const own = new Float32Array(count * 2);
    let seed = 41;
    const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < count; i++) {
      at.set([(r() - 0.5) * 5, r() * 3.6, (r() - 0.5) * 5], i * 3);
      own.set([r(), r()], i * 2);
    }
    g.setAttribute("position", new THREE.BufferAttribute(at, 3));
    g.setAttribute("own", new THREE.BufferAttribute(own, 2));
    const m = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { time: { value: 0 }, scale: { value: 1 }, lamp: { value: LAMP } },
      vertexShader: /* glsl */ `
attribute vec2 own;
uniform float time, scale;
uniform vec3 lamp;
varying float lit;
void main() {
  vec3 p = position;
  p.y = mod(p.y - time * (0.02 + 0.045 * own.x), 3.6);
  p.x += 0.16 * sin(time * 0.23 + own.y * 40.0 + p.y); p.z += 0.16 * cos(time * 0.19 + own.x * 40.0 + p.y);
  vec3 axis = normalize(lamp + vec3(0.0, 0.4, 0.0));
  vec3 q = p + vec3(0.0, 0.4, 0.0);
  float along = dot(q, axis), away = length(q - axis * along), wide = mix(1.75, 0.16, clamp(along / 6.0, 0.0, 1.0));
  lit = smoothstep(wide, wide * 0.55, away) * (0.55 + 0.45 * sin(time * (0.7 + own.x) + own.y * 50.0)) + 0.025;
  vec4 m = viewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * m;
  gl_PointSize = clamp(scale * (0.006 + 0.016 * own.y * own.y) / -m.z, 1.0, 26.0);
}`,
      fragmentShader: "varying float lit; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vec3(1.0, 0.8, 0.8) * lit * smoothstep(1.0, 0.2, d) * 1.5, 1.0); }",
    });
    return [g, m] as const;
  }, [count]);
  useFrame(({ clock }) => {
    material.uniforms.time!.value = clock.elapsedTime;
    material.uniforms.scale!.value = size.height * dpr * 1.87;
  });
  return <points geometry={geometry} material={material} frustumCulled={false} layers={AIR} />;
}

/** Polish on the floor: what stands on it, upside down, softer than it is and stronger at a low angle. */
const POLISH = {
  name: "Polish",
  uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null } },
  vertexShader: "uniform mat4 textureMatrix; varying vec4 at; varying vec3 w; void main() { at = textureMatrix * vec4(position, 1.0); w = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
  fragmentShader: /* glsl */ `
uniform vec3 color;
uniform sampler2D tDiffuse;
varying vec4 at;
varying vec3 w;
void main() {
  vec2 uv = at.xy / at.w;
  vec3 c = vec3(0.0);
  float n = 0.0;
  for (int x = -1; x <= 1; x++) for (int y = -3; y <= 3; y++) {
    float k = exp(-float(x * x) * 0.5 - float(y * y) * 0.16);
    c += min(texture2D(tDiffuse, uv + vec2(float(x) * 0.0022, float(y) * 0.0042)).rgb, vec3(2.5)) * k;
    n += k;
  }
  float flat_ = 1.0 - abs(normalize(cameraPosition - w).y);
  gl_FragColor = vec4(c / n * color * (0.16 + 1.1 * flat_ * flat_ * flat_) * smoothstep(5.5, 1.5, length(w.xz)), 1.0);
}`,
};

/** The polish and its mirror, which the projector draws in a step of its own. */
function usePolish(width: number): (Mirror & { mesh: THREE.Object3D }) | null {
  const polish = useMemo(() => {
    if (!width) return null;
    const mesh = new Reflector(new THREE.CircleGeometry(5.6, 64), { color: 0xffe3ea, textureWidth: width, textureHeight: Math.round(width * 0.625), clipBias: 0.002, shader: POLISH, multisample: 0 });
    const m = mesh.material as THREE.ShaderMaterial;
    m.transparent = true;
    m.blending = THREE.AdditiveBlending;
    m.depthWrite = false;
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = -0.0148;
    mesh.renderOrder = -1;
    mesh.layers.set(AIR);
    const draw = mesh.onBeforeRender as unknown as (gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) => void;
    mesh.onBeforeRender = () => undefined;
    const ready = new WeakSet<THREE.Camera>();
    const reflect: Mirror["reflect"] = (gl, scene, camera) => {
      if (!ready.has(camera)) {
        // The mirror's camera is a copy of the film's, made at its first reflection: by then the film's
        // camera sees only the set (darkroom.ts draws one layer at a time), so the copy would mirror the
        // curtain and the floor without the cake. It is told to see both, and not the light in the air.
        const mirrored = (mesh as unknown as { getReflectionCamera(c: THREE.Camera): THREE.Camera }).getReflectionCamera(camera).layers;
        mirrored.set(CAKE);
        mirrored.enable(SET);
        ready.add(camera);
      }
      draw.call(mesh, gl, scene, camera);
    };
    return { mesh, reflector: mesh, reflect };
  }, [width]);
  useEffect(() => () => polish?.reflector.dispose(), [polish]);
  return polish;
}

function Floor({ polish }: { polish: THREE.Object3D | null }) {
  return (
    <>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.0155, 0]} receiveShadow layers={SET}>
        <circleGeometry args={[6.4, 72]} />
        <meshLambertMaterial color="#21060f" />
      </mesh>
      {polish ? <primitive object={polish} /> : null}
    </>
  );
}

/**
 * One lamp from above and behind, a pink edge from both sides, and a soft light beside the camera.
 * That last one travels with the camera and comes up for the finale, when the layers are shown.
 */
function FilmLights({ shown, strong }: { shown: MutableRefObject<number>; strong: boolean }) {
  const all = useRef<THREE.Group>(null);
  const spot = useRef<THREE.SpotLight>(null);
  const beside = useRef<THREE.SpotLight>(null);
  const camera = useThree((s) => s.camera);
  useEffect(() => {
    for (const l of [spot.current, beside.current]) {
      if (!l) continue;
      l.target.position.set(0, 0.3, 0);
      l.target.updateMatrixWorld();
    }
    // The picture is drawn layer by layer; the lights belong to every one of them.
    all.current?.traverse((l) => l.layers.enableAll());
    spot.current?.shadow.camera.layers.enableAll();
  }, []);
  useFrame(() => {
    const l = beside.current;
    if (!l) return;
    const az = Math.atan2(camera.position.z, camera.position.x) - 0.5;
    l.position.set(Math.cos(az) * 4.2, 2.5, Math.sin(az) * 4.2);
    const p = shown.current;
    l.intensity = 46 + 34 * smooth(span(p, 0.58, 0.64)) * (1 - smooth(span(p, 0.72, 0.8))) + 52 * smooth(span(p, 0.8, 0.93));
  });
  const map = strong ? 2048 : 1024;
  return (
    <group ref={all}>
      <hemisphereLight args={["#fff0e8", "#3a1520", 0.5]} />
      <spotLight ref={spot} position={LAMP} angle={0.36} penumbra={0.8} intensity={118} decay={2} color="#ffe6d6" castShadow shadow-mapSize={[map, map]} shadow-bias={-0.0016} shadow-normalBias={0.03} shadow-radius={5} shadow-camera-near={2} shadow-camera-far={9} />
      <spotLight ref={beside} position={[3, 2.5, 3]} angle={0.95} penumbra={1} intensity={34} decay={2} color="#fff0e6" />
      <directionalLight position={[-3.2, 1.5, -2.6]} intensity={0.3} color="#ff9db8" />
      <directionalLight position={[1.2, 1.2, -4]} intensity={0.25} color="#ffc4cf" />
    </group>
  );
}

/** What is mirrored in the glaze and the gold. */
const LAMPS: Lamp[] = [
  { color: "#ffdcd6", strength: 1.7, at: [-3.6, 1.85, -2.8], size: [5, 0.34], to: [0, 0.3, 0] },
  { color: "#ffe0e4", strength: 3, at: [-4, -0.4, 2.4], size: [0.55, 6], to: [0, 0.3, 0] },
  { color: "#ff9dbb", strength: 2, at: [3.6, -0.4, -2.6], size: [0.6, 6], to: [0, 0.3, 0] },
  { color: "#ffffff", strength: 1.1, at: [3.8, 1.5, 2.8], size: [2.6, 2.2], to: [0, 0.4, 0] },
  { color: "#ffffff", strength: 1.2, at: [0, 6, 0.001], size: [4, 4], to: [0, 0, 0] },
  { color: "#7d2348", strength: 0.45, at: [0, -2, 0.001], size: [10, 10], to: [0, 0, 0] },
];

/** Builds what is inside a piece at a time, between the page's own pictures, so that scrolling goes on. */
function Gently({ children }: { children: ReactNode }) {
  const [on, setOn] = useState(false);
  useEffect(() => startTransition(() => setOn(true)), []);
  return on ? children : null;
}

/** Remembered: the page around it changes with every stage, and nothing in here has to follow that. */
export default memo(function Film({ spec, progress, label, place, phone, rtl, className, onReady }: { spec: CakeSpec; progress: MutableRefObject<number>; label: string; /** Where the cake stands in the frame, 0 to 1 from the left and the top. */ place: [number, number]; phone: boolean; rtl: boolean; className?: string; onReady: () => void }) {
  const holder = useRef<HTMLDivElement>(null);
  const reveal = useRef<Reveal>({ layers: 0, coating: 0, toppings: 0, open: 0 });
  const lens = useRef<Lens>({ focus: 4, soft: 0 });
  const shown = useRef(0);
  const [visible, setVisible] = useState(true);
  /** Known once there is a graphics card to ask. */
  const [strong, setStrong] = useState<boolean | null>(phone ? false : null);
  const rig = useMemo(() => rigFor(spec), [spec]);
  const polish = usePolish(phone ? 0 : strong ? 1024 : 640);
  const layerCount = spec.tiers.reduce((n, t) => n + t.layers.length, 0);

  // Nothing is drawn while the film is off screen or the tab is hidden.
  useEffect(() => {
    const el = holder.current;
    if (!el) return;
    let near = true;
    const update = () => setVisible(near && document.visibilityState === "visible");
    const io = new IntersectionObserver((reports) => {
      near = Boolean(reports.at(-1)?.isIntersecting);
      update();
    }, { rootMargin: "80px" });
    io.observe(el);
    document.addEventListener("visibilitychange", update);
    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", update);
    };
  }, []);

  // The slice comes out towards the camera, then is set down beside the cake, turned to show its layers.
  const wide = !phone;
  const serve = useCallback<Serve>(
    (open, slice) => {
      const out = smooth(span(open, 0, 0.45));
      const aside = smooth(span(open, 0.32, 1));
      const side = wide ? (rtl ? 1 : -1) : 1;
      const view = rad(42);
      const [rx, rz] = [Math.sin(view), -Math.cos(view)];
      const [fx, fz] = [Math.cos(view), Math.sin(view)];
      const forward = out * 0.62 + aside * (wide ? -0.42 : 0.2);
      const across = aside * side * (wide ? 1.06 : 0.4);
      const lift = Math.sin(clamp01(open / 0.9) * Math.PI) * 0.16;
      slice.position.set(fx * forward + rx * across, lift - aside * 0.0145, fz * forward + rz * across);
      // Turned about its own middle, not about the cake's.
      const turn = aside * side * rad(wide ? 100 : 84);
      const middle = 0.5;
      const [mx, mz] = [fx * middle, fz * middle];
      const [c, s] = [Math.cos(turn), Math.sin(turn)];
      slice.rotation.y = turn;
      slice.position.x += mx - (mx * c + mz * s);
      slice.position.z += mz - (-mx * s + mz * c);
    },
    [wide, rtl],
  );

  return (
    <div ref={holder} className={className} role="img" aria-label={label}>
      <Canvas
        frameloop="never"
        dpr={strong ? [1, 1.75] : [1, phone ? 1.75 : 1.25]}
        shadows="percentage"
        gl={{ alpha: false, antialias: false, depth: false, stencil: false, powerPreference: "high-performance" }}
        camera={{ manual: true, fov: 30, near: 0.3, far: 30, position: [3, 2, 5] }}
        onCreated={({ gl }) => {
          gl.setClearColor("#0d0207", 1);
          setStrong((known) => known ?? !builtIn(gl.getContext()));
        }}
      >
        {strong === null ? null : (
          <Gently>
            <FilmLights shown={shown} strong={strong} />
            <Backdrop />
            <Floor polish={polish?.mesh ?? null} />
            <Suspense fallback={null}>
              <CakeModel spec={spec} cut seed={11} reveal={reveal} serve={serve} />
              <Making progress={shown} reveal={reveal} spec={spec} layerCount={layerCount} />
            </Suspense>
            <Beam />
            <Dust count={strong ? 420 : 190} />
            <Projector running={visible} rig={rig} progress={progress} shown={shown} lens={lens} lamps={LAMPS} strong={strong} density={strong ? 1.2 : phone ? 0.95 : 0.74} mirror={polish} place={place} onReady={onReady} />
          </Gently>
        )}
      </Canvas>
    </div>
  );
});
