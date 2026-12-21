"use client";

import { createRoot, events as pointerEvents, extend, type ReconcilerRoot, type RenderProps, type RootState } from "@react-three/fiber";
import { Component, Suspense, useEffect, useInsertionEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import {
  AmbientLight,
  BoxGeometry,
  CircleGeometry,
  CubeCamera,
  CylinderGeometry,
  DirectionalLight,
  DodecahedronGeometry,
  Group,
  HemisphereLight,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshStandardMaterial,
  OrthographicCamera,
  PlaneGeometry,
  PointLight,
  Points,
  RingGeometry,
  SphereGeometry,
  SpotLight,
  TorusGeometry,
} from "three";

/*
 * The 3D canvas, made lean. The library's own <Canvas> registers every class of three.js, so the
 * whole library, animation, sound and loaders included, travels to every visitor who sees a cake:
 * about a fifth more script to download and run than the scenes use. This one registers only the
 * parts the store's scenes are made of (and those the drei helpers in Stage.tsx draw), and works
 * like the original otherwise: size follows the element, pointer events reach the scene, an error
 * inside reaches the page's own error handling.
 *
 * A scene that uses an element not listed here fails with "R3F: X is not part of the THREE
 * namespace": add the class to the list.
 */
extend({
  AmbientLight,
  BoxGeometry,
  CircleGeometry,
  CubeCamera,
  CylinderGeometry,
  DirectionalLight,
  DodecahedronGeometry,
  Group,
  HemisphereLight,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshStandardMaterial,
  OrthographicCamera,
  PlaneGeometry,
  PointLight,
  Points,
  RingGeometry,
  SphereGeometry,
  SpotLight,
  TorusGeometry,
});

type Size = { width: number; height: number; top: number; left: number };

export interface CanvasProps extends Omit<RenderProps<HTMLCanvasElement>, "size"> {
  children?: ReactNode;
  style?: CSSProperties;
  className?: string;
}

/** Hands an error thrown inside the scene to the page, where React's error handling sees it. */
class Catch extends Component<{ set: (e: unknown) => void; children: ReactNode }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch(error: unknown) {
    this.props.set(error);
  }
  override render() {
    return this.state.failed ? null : this.props.children;
  }
}

export function Canvas({ children, style, className, onCreated, ...config }: CanvasProps) {
  const outer = useRef<HTMLDivElement>(null);
  const holder = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const root = useRef<ReconcilerRoot<HTMLCanvasElement> | null>(null);
  const created = useRef(onCreated);
  created.current = onCreated;
  const [size, setSize] = useState<Size | null>(null);
  const [error, setError] = useState<unknown>(null);
  // Renders again once the renderer is ready (the first time, it is made asynchronously).
  const [, setReady] = useState(0);
  if (error) throw error;

  // The size of the element, as it changes.
  useLayoutEffect(() => {
    const el = holder.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      setSize((s) => (s && s.width === r.width && s.height === r.height && s.top === r.top && s.left === r.left ? s : { width: r.width, height: r.height, top: r.top, left: r.left }));
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  // Released only when the canvas really goes: insertion effects are not replayed by React's
  // development checks, which would otherwise take the graphics context away and give it back dead.
  useInsertionEffect(
    () => () => {
      root.current?.unmount();
      root.current = null;
    },
    [],
  );
  useEffect(() => {
    const el = canvas.current;
    return () => {
      if (el && !el.isConnected) {
        root.current?.unmount();
        root.current = null;
      }
    };
  }, []);

  useLayoutEffect(() => {
    const el = canvas.current;
    if (!el || !size || size.width === 0 || size.height === 0) return;
    if (!root.current) root.current = createRoot(el);
    const r = root.current;
    r.configure({
      ...config,
      events: pointerEvents,
      size,
      onCreated: (state: RootState) => {
        if (outer.current) state.events.connect?.(outer.current);
        created.current?.(state);
      },
    }).catch(setError);
    if (r.ready.status === "fulfilled") {
      r.render(
        <Catch set={setError}>
          <Suspense fallback={null}>{children ?? null}</Suspense>
        </Catch>,
      );
    } else if (r.ready.status === "pending") {
      r.ready.then(() => setReady((n) => n + 1)).catch(setError);
    }
  });

  return (
    <div ref={outer} className={className} style={{ position: "relative", width: "100%", height: "100%", overflow: "hidden", ...style }}>
      <div ref={holder} style={{ width: "100%", height: "100%" }}>
        <canvas ref={canvas} style={{ display: "block" }} />
      </div>
    </div>
  );
}
