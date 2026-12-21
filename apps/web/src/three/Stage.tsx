"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { Canvas } from "./Canvas";
import { ContactShadows, Environment, Lightformer, OrbitControls } from "@react-three/drei";
import { Suspense, useEffect, useMemo, useRef, useState, type MutableRefObject, type ReactNode } from "react";
import * as THREE from "three";
import type { Knob, Levels } from "@/graphics/quality";
import { AdaptiveQuality } from "./AdaptiveQuality";
import { CakeModel, specRadius, type Reveal } from "./CakeModel";
import { specHeight, type CakeSpec } from "./spec";

/**
 * A lit, framed stage for one cake. The canvas is transparent: the page behind it (theme colours,
 * textures) is the backdrop. Lighting is built from light panels in code, so nothing is downloaded.
 */

export interface StageLook {
  key: string;
  keyIntensity: number;
  fill: string;
  rim: string;
  environment: number;
  exposure: number;
  floor: string;
}

export interface StageProps {
  spec: CakeSpec;
  look: StageLook;
  label: string;
  cut?: boolean;
  seed?: number;
  /** Drag to turn, scroll or pinch to zoom. */
  interactive?: boolean;
  autoRotate?: boolean;
  /** Camera azimuth in degrees, measured from the cut (45 looks straight into it). */
  azimuth?: number;
  elevation?: number;
  /** Extra space around the cake (1 = snug). */
  zoom?: number;
  reveal?: MutableRefObject<Reveal>;
  /** Called once the first frames have been drawn (used by the picture renderer). */
  onReady?: () => void;
  /** Draw continuously (animations) or only when something changes. */
  continuous?: boolean;
  className?: string;
  children?: ReactNode;
  quality?: "high" | "auto";
  /** Turn the cake slightly towards the pointer. */
  sway?: boolean;
  /** Which stage this is (hero, builder, product): its quality levels are remembered under this name. */
  scene?: string;
}

/*
 * What the adaptive quality may turn down (three/AdaptiveQuality.tsx), least visible first. At its
 * best every knob is what the stage always drew. What each step costs the eye was measured with
 * npm run bench:3d (same camera, SSIM against every knob at its best; docs/TESTING.md): the contact
 * shadow at half size cannot be told apart, the first smaller render size stays within the thresholds,
 * while the smallest render size and the cast shadows can be seen on a product. Those two are kept for
 * real trouble: only when the stage runs below 55 pictures a second, never to chase a 120 Hz screen. A
 * device whose pictures are late for another reason (its script, or the rest of the page) keeps all.
 */
const CONTACT = [512, 256];

/** Render sizes for this screen: the stage's 1.5 at most, never above the screen's own pixel ratio. */
function resolutions(): number[] {
  const screen = typeof window === "undefined" ? 1 : window.devicePixelRatio || 1;
  return [...new Set([1.5, 1.25, 1].map((r) => Math.min(r, Math.max(1, screen))))];
}

function knobsFor(sizes: readonly number[]): Knob[] {
  return [
    { name: "resolution", levels: sizes.length, relieves: ["fragment"], visibility: 1, onlyBelowFps: 55, guardedFrom: 2 },
    { name: "contact", levels: CONTACT.length, relieves: ["fragment", "vertex"], visibility: 2 },
    { name: "shadows", levels: 2, relieves: ["fragment", "vertex"], visibility: 3, onlyBelowFps: 55 },
  ];
}

function displayFont(): string {
  if (typeof window === "undefined") return "Georgia, serif";
  return getComputedStyle(document.documentElement).getPropertyValue("--ff-display").trim() || "Georgia, serif";
}

function Framing({ spec, azimuth, elevation, zoom }: { spec: CakeSpec; azimuth: number; elevation: number; zoom: number }) {
  const { camera, size, invalidate } = useThree();
  const H = spec.frame?.height ?? specHeight(spec);
  const R = spec.frame?.radius ?? specRadius(spec);
  const arranged = spec.form === "assortment" && !spec.frame;
  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera;
    const fovV = THREE.MathUtils.degToRad(cam.fov);
    const aspect = size.width / Math.max(1, size.height);
    const fovH = 2 * Math.atan(Math.tan(fovV / 2) * aspect);
    // The cake's silhouette from this angle: width ≈ 2R, height ≈ H plus the top seen at an angle.
    const el = THREE.MathUtils.degToRad(elevation);
    const tall = arranged ? 1.2 : H + Math.sin(el) * R * 1.6 + 0.25;
    const wide = R * 2.15;
    const dist = Math.max(tall / 2 / Math.tan(fovV / 2), wide / 2 / Math.tan(fovH / 2)) * zoom + R * 0.6;
    const az = THREE.MathUtils.degToRad(azimuth);
    const target = new THREE.Vector3(0, arranged ? 0.3 : H * 0.42, 0);
    cam.position.set(Math.cos(az) * Math.cos(el) * dist, target.y + Math.sin(el) * dist, Math.sin(az) * Math.cos(el) * dist);
    cam.lookAt(target);
    cam.updateProjectionMatrix();
    invalidate();
  }, [camera, size.width, size.height, H, R, azimuth, elevation, zoom, arranged, invalidate]);
  return null;
}

/**
 * In on-demand mode the canvas only draws when asked. After the cake changes, keep drawing for a
 * few frames so textures, shadows and instanced decorations settle; then report ready once.
 */
function Settle({ token, onReady }: { token: string; onReady?: () => void }) {
  const frames = useRef(0);
  const reported = useRef(false);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    frames.current = 0;
    invalidate();
  }, [token, invalidate]);
  useFrame(() => {
    frames.current += 1;
    if (frames.current < 8) invalidate();
    else if (!reported.current && onReady) {
      reported.current = true;
      onReady();
    }
  });
  return null;
}

/** Keeps the exposure in step with the look when it changes after the first frame. */
function Exposure({ value }: { value: number }) {
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    gl.toneMappingExposure = value;
  }, [gl, value]);
  return null;
}

function Lights({ look, shadows, hiRes }: { look: StageLook; shadows: boolean; hiRes: boolean }) {
  const env = look.environment;
  return (
    <>
      <ambientLight intensity={0.18} color={look.fill} />
      <directionalLight
        position={[-2.6, 4.4, 2.2]}
        intensity={look.keyIntensity}
        color={look.key}
        castShadow={shadows}
        shadow-mapSize={[1024, 1024]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
        shadow-camera-left={-2}
        shadow-camera-right={2}
        shadow-camera-top={2}
        shadow-camera-bottom={-2}
        shadow-camera-near={0.5}
        shadow-camera-far={12}
      />
      <directionalLight position={[4, 1.6, 1]} intensity={look.keyIntensity * 0.4} color={look.fill} />
      {/* Soft light from the viewer's side so both cut faces read. */}
      <directionalLight position={[3, 1.2, 3.2]} intensity={look.keyIntensity * 0.28} color="#ffffff" />
      <directionalLight position={[0.5, 2.4, -3.6]} intensity={look.keyIntensity * 0.55} color={look.rim} />
      <Environment key={look.key + look.fill} resolution={hiRes ? 1024 : 512} frames={1} environmentIntensity={env}>
        {/* A wide soft panel behind and above: the long sheen across a glazed top. */}
        <Lightformer form="rect" intensity={2.2} color={look.key} position={[-3.4, 1.7, -3.1]} scale={[6, 0.45, 1]} target={[0, 0.3, 0]} />
        <Lightformer form="rect" intensity={1.2} color={look.key} position={[-3.4, 2.9, -3.1]} scale={[6, 0.18, 1]} target={[0, 0.3, 0]} />
        {/* Tall strips either side: highlights running down the sides. */}
        <Lightformer form="rect" intensity={3} color={look.key} position={[-4, 1.2, 2.4]} scale={[0.8, 4, 1]} target={[0, 0.3, 0]} />
        <Lightformer form="rect" intensity={1.6} color={look.rim} position={[3.6, 1.2, -2.6]} scale={[0.8, 4, 1]} target={[0, 0.3, 0]} />
        <Lightformer form="rect" intensity={1.4} color={look.fill} position={[4, 1.2, 2.5]} scale={[3, 3, 1]} target={[0, 0.4, 0]} />
        <Lightformer form="rect" intensity={1.5} color="#ffffff" position={[0, 6, 0]} rotation-x={Math.PI / 2} scale={[5, 5, 1]} />
        <Lightformer form="rect" intensity={0.4} color={look.floor} position={[0, -2, 0]} rotation-x={-Math.PI / 2} scale={[10, 10, 1]} />
      </Environment>
    </>
  );
}

export default function Stage({
  spec,
  look,
  label,
  cut = true,
  seed = 1,
  interactive = false,
  autoRotate = false,
  azimuth = 42,
  elevation = 24,
  zoom = 1.08,
  reveal,
  onReady,
  continuous = false,
  className,
  children,
  quality = "auto",
  sway = false,
  scene = "stage",
}: StageProps) {
  const holder = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(true);
  const [levels, setLevels] = useState<Levels>({});
  const sizes = useMemo(resolutions, []);
  const knobs = useMemo(() => knobsFor(sizes), [sizes]);
  const dpr = sizes[Math.min(levels.resolution ?? 0, sizes.length - 1)]!;
  const shadows = (levels.shadows ?? 0) === 0;
  const contact = CONTACT[levels.contact ?? 0]!;
  const font = useMemo(() => displayFont(), []);

  // Stop drawing while the canvas is off screen or the tab is hidden.
  useEffect(() => {
    const el = holder.current;
    if (!el || quality === "high") return;
    // Near the screen (as the observer last said) and in a tab that is shown. Coming back to the tab,
    // a canvas far below the screen stays asleep until the observer says otherwise.
    let near = false;
    const io = new IntersectionObserver(
      (reports) => {
        near = Boolean(reports.at(-1)?.isIntersecting);
        setVisible(near && document.visibilityState === "visible");
      },
      { rootMargin: "120px" },
    );
    io.observe(el);
    const vis = () => setVisible(near && document.visibilityState === "visible");
    document.addEventListener("visibilitychange", vis);
    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", vis);
    };
  }, [quality]);

  const animate = continuous || autoRotate;
  const frameloop = !visible ? "never" : animate || quality === "high" ? "always" : "demand";
  const specKey = useMemo(() => JSON.stringify(spec) + (cut ? "c" : ""), [spec, cut]);
  const az = THREE.MathUtils.degToRad(azimuth);

  return (
    <div ref={holder} className={className} role="img" aria-label={label}>
      <Canvas
        frameloop={frameloop}
        dpr={quality === "high" ? 2 : [1, dpr]}
        shadows={shadows ? "percentage" : false}
        gl={{ alpha: true, antialias: true, preserveDrawingBuffer: quality === "high", powerPreference: "high-performance" }}
        camera={{ fov: 28, near: 0.1, far: 50, position: [Math.cos(az) * 6, 2.5, Math.sin(az) * 6] }}
        onCreated={({ gl }) => {
          gl.toneMapping = THREE.NeutralToneMapping;
          gl.toneMappingExposure = look.exposure;
          gl.setClearColor(0x000000, 0);
        }}
        style={{ touchAction: interactive ? "none" : "auto" }}
      >
        {quality === "auto" ? <AdaptiveQuality scene={scene} knobs={knobs} onChange={setLevels} /> : null}
        <Framing spec={spec} azimuth={azimuth} elevation={elevation} zoom={zoom} />
        <Exposure value={look.exposure} />
        <Lights look={look} shadows={shadows} hiRes={quality === "high"} />
        <Suspense fallback={null}>
          <Spin on={autoRotate && !interactive} sway={sway && !interactive}>
            <CakeModel spec={spec} cut={cut} seed={seed} reveal={reveal} font={font} />
          </Spin>
          {children}
        </Suspense>
        <ContactShadows
          key={specKey}
          position={[0, -0.001, 0]}
          opacity={0.55}
          // Ingredients in the scroll story float well beyond the cake: their shadows need more floor.
          scale={animate ? Math.max(8, specRadius(spec) * 8) : Math.max(3, specRadius(spec) * 3.4)}
          blur={animate ? 1.1 : 2.6}
          far={1.6}
          resolution={quality === "high" ? 512 : contact}
          frames={animate ? Infinity : 1}
          color={look.floor}
        />
        {interactive ? (
          <OrbitControls
            makeDefault
            enablePan={false}
            minDistance={2.2}
            maxDistance={9}
            minPolarAngle={0.25}
            maxPolarAngle={Math.PI / 2 - 0.04}
            target={[0, specHeight(spec) * 0.42, 0]}
            autoRotate={autoRotate}
            autoRotateSpeed={0.6}
            enableDamping
          />
        ) : null}
        <Settle token={specKey + look.key} onReady={onReady} />
      </Canvas>
    </div>
  );
}

/**
 * Turns the cake (not the lights): slowly and continuously with `on`, or a little towards the
 * pointer with `sway`, easing back when the pointer leaves the window.
 */
function Spin({ on, sway, children }: { on: boolean; sway: boolean; children: ReactNode }) {
  const g = useRef<THREE.Group>(null);
  const target = useRef({ x: 0, y: 0 });
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    if (!sway) return;
    const move = (e: PointerEvent) => {
      target.current = { x: (e.clientX / window.innerWidth) * 2 - 1, y: (e.clientY / window.innerHeight) * 2 - 1 };
      invalidate();
    };
    const leave = () => {
      target.current = { x: 0, y: 0 };
      invalidate();
    };
    window.addEventListener("pointermove", move, { passive: true });
    document.documentElement.addEventListener("pointerleave", leave);
    return () => {
      window.removeEventListener("pointermove", move);
      document.documentElement.removeEventListener("pointerleave", leave);
    };
  }, [sway, invalidate]);
  useFrame((_, dt) => {
    const grp = g.current;
    if (!grp) return;
    if (on) grp.rotation.y += dt * 0.12;
    else if (sway) {
      const ty = target.current.x * 0.32;
      const tx = target.current.y * 0.05;
      grp.rotation.y += (ty - grp.rotation.y) * Math.min(1, dt * 3);
      grp.rotation.x += (tx - grp.rotation.x) * Math.min(1, dt * 3);
      if (Math.abs(ty - grp.rotation.y) > 0.0005 || Math.abs(tx - grp.rotation.x) > 0.0005) invalidate();
    }
  });
  return <group ref={g}>{children}</group>;
}
