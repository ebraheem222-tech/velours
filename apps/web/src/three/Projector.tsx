"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef, useState, type MutableRefObject } from "react";
import * as THREE from "three";
import { Darkroom, STEPS, type Lens, type Mirror } from "./darkroom";
import { keepNear } from "./leash";
import { Pacer, SIZES } from "./pacer";
import { breath, prepare, studio, type Lamp } from "./prepare";

/*
 * Runs the film. At every beat of the screen it shows a picture: the last finished one, seen from
 * where the camera is at that moment (darkroom.ts). In the time left over it works on the next one, a
 * few steps at a time; how many is found out while it runs (pacer.ts). The camera therefore moves evenly on
 * a slow laptop too; only what moves in the scene itself is renewed less often there.
 *
 * Somebody who throws the page up or down sends the camera half round the cake in a moment. Then no
 * picture may be stretched to where it is: the view stays near the last one (leash.ts), and the next is
 * finished at once. A few whole pictures look better than many smeared ones.
 */

/** Puts a camera where the story wants it at `progress` (0 to 1), and tells what the lens should do. */
export type Rig = (camera: THREE.PerspectiveCamera, progress: number, seconds: number, lens: Lens) => void;

/** How quickly the film follows the scroll, per second. */
const FOLLOW = 7.5;
const follow = (from: number, to: number, seconds: number) => from + (to - from) * (1 - Math.exp(-seconds * FOLLOW));

/** Fits the darkroom to the screen's picture (`w` by `h` pixels) and the size pictures are taken in. */
function fit(room: Darkroom, w: number, h: number, density: number, size: number) {
  const { scene, picture } = SIZES[size]!;
  room.resize(Math.round(w * picture), Math.round(h * picture), Math.min(1, (density * scene) / picture));
}

export function Projector({ running, rig, progress, shown, lens, lamps, strong, density, mirror, place, onReady }: { running: boolean; rig: Rig; /** Where the visitor has scrolled to. */ progress: MutableRefObject<number>; /** Where the film is: it follows with a little weight. Everything in the scene goes by it. */ shown: MutableRefObject<number>; lens: MutableRefObject<Lens>; lamps: Lamp[]; /** A graphics card of its own: the lens pulls focus, too. */ strong: boolean; /** Pixels of the scene for one of the page's, in each direction. */ density: number; mirror: Mirror | null; place: [number, number]; onReady: () => void }) {
  const { gl, scene, advance } = useThree();
  const { width, height } = useThree((s) => s.size);
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const dpr = useThree((s) => s.viewport.dpr);
  const dark = useRef<Darkroom | null>(null);
  /** The camera of the pictures shown; the scene's own takes the next one. */
  const eye = useRef<THREE.PerspectiveCamera | null>(null);
  const job = useRef<Generator<void, void> | null>(null);
  const beat = useRef(1 / 60);
  /** Which of SIZES the pictures are taken in. */
  const size = useRef(0);
  const clock = useRef(0);
  const [ready, setReady] = useState(false);
  /** The first pictures are taken at once, also off screen, so that it can begin without a wait. */
  const [primed, setPrimed] = useState(false);
  const told = useRef(onReady);
  told.current = onReady;

  // Having a subscriber with a rank of its own keeps the library from drawing by itself.
  useFrame(() => undefined, 1);

  useEffect(() => {
    eye.current ??= new THREE.PerspectiveCamera();
    for (const c of [camera, eye.current]) {
      c.fov = 30;
      c.near = 0.3;
      c.far = 30;
      c.aspect = width / Math.max(1, height);
      // The cake stands beside the words on wide screens and above them on phones.
      c.setViewOffset(width, height, (0.5 - place[0]) * width, (0.5 - place[1]) * height, width, height);
      c.updateProjectionMatrix();
    }
    job.current = null;
    if (dark.current) fit(dark.current, width * dpr, height * dpr, density / dpr, size.current);
  }, [camera, width, height, dpr, density, place]);

  useEffect(() => {
    let alive = true;
    const still = () => alive;
    const room = new Darkroom(gl, strong);
    dark.current = room;
    let light: THREE.WebGLRenderTarget | null = null;
    gl.autoClear = true;
    gl.shadowMap.autoUpdate = false;
    // Reading the driver's remarks makes the page wait for it: only while developing.
    gl.debug.checkShaderErrors = process.env.NODE_ENV !== "production";
    // Meanwhile: how long is a beat of this screen?
    let last = 0;
    let least = 1;
    let listening = requestAnimationFrame(function listen(now) {
      if (last && now - last > 3) least = Math.min(least, (now - last) / 1000);
      last = now;
      listening = requestAnimationFrame(listen);
    });
    void (async () => {
      await breath();
      if (!alive) return;
      fit(room, width * dpr, height * dpr, density / dpr, size.current);
      light = await studio(gl, room.film, lamps, strong ? 256 : 128, still);
      if (!alive) return light?.dispose();
      scene.environment = light?.texture ?? null;
      scene.environmentIntensity = 0.8;
      await breath();
      if (!alive) return;
      room.compile();
      await breath();
      await prepare(gl, scene, camera, room.film, still);
      if (!alive) return;
      cancelAnimationFrame(listening);
      beat.current = least < 0.05 ? least : 1 / 60;
      setReady(true);
    })();
    return () => {
      alive = false;
      cancelAnimationFrame(listening);
      setReady(false);
      setPrimed(false);
      scene.environment = null;
      light?.dispose();
      room.dispose();
      dark.current = null;
      job.current = null;
    };
    // Size and density are followed by the effect above.
  }, [gl, scene, camera, strong, lamps]);

  useEffect(() => {
    const room = dark.current;
    const live = eye.current;
    if (!ready || !(running || !primed) || !room || !live) return;
    const pacer = new Pacer(beat.current, strong);
    size.current = pacer.size;
    fit(room, width * dpr, height * dpr, density / dpr, size.current);
    let madeAt = 0;
    let last = performance.now();
    let finished = 0;
    /** The camera is further away than the last picture reaches. */
    let hurry = false;
    /** Beats until the screen has got over it. */
    let calming = 0;
    /** Where in the film the picture in the making and the finished one were taken. */
    let making = { progress: 0, seconds: 0 };
    let made = making;
    shown.current = progress.current;

    /** Sets the scene for a little later, when the picture will be seen, and begins to take it. */
    const begin = () => {
      // The middle of the time it will be on the screen: it is seen from a little before to a little after.
      const ahead = pacer.pulse * (hurry ? 1 : pacer.beats) * 1.5;
      const [now, seconds] = [shown.current, clock.current + ahead];
      const then = follow(now, progress.current, ahead);
      rig(camera, then, seconds, lens.current);
      camera.updateMatrixWorld();
      shown.current = then;
      advance(seconds, false);
      shown.current = now;
      making = { progress: then, seconds };
      return room.develop(scene, camera, { ...lens.current }, mirror, THREE.MathUtils.smoothstep(Math.abs(then - made.progress), 0.004, 0.025));
    };

    let frame = requestAnimationFrame(function beatOfTheScreen(now) {
      frame = requestAnimationFrame(beatOfTheScreen);
      const dt = Math.max(0, (now - last) / 1000);
      last = now;
      const step = Math.min(dt, 0.1);
      let resized = false;
      clock.current += step;
      shown.current = follow(shown.current, progress.current, step);
      calming = hurry ? 4 : Math.max(0, calming - 1);
      // Beats in which whole pictures were made say nothing about the pace.
      pacer.tick(dt, finished > 2 && !calming);
      // The first pictures are taken whole, behind the still one.
      for (let n = finished < 2 || hurry ? STEPS : Math.ceil(STEPS / pacer.beats); n > 0; n--) {
        job.current ??= begin();
        if (!job.current.next().done) continue;
        job.current = null;
        made = making;
        if (finished > 2 && pacer.made((now - madeAt) / 1000)) {
          size.current = pacer.size;
          resized = true;
        }
        madeAt = now;
        if (++finished === 2) {
          setPrimed(true);
          told.current();
        }
        break;
      }
      hurry = keepNear((part) => {
        rig(live, made.progress + (shown.current - made.progress) * part, made.seconds + (clock.current - made.seconds) * part, { focus: 0, soft: 0 });
        live.updateMatrixWorld();
        return room.away(live);
      });
      room.show(live, clock.current);
      if (resized) fit(room, width * dpr, height * dpr, density / dpr, size.current);
    });
    return () => {
      cancelAnimationFrame(frame);
      job.current = null;
    };
  }, [ready, running, primed, rig, scene, camera, advance, strong, density, dpr, width, height, mirror, lens, progress, shown]);

  return null;
}
