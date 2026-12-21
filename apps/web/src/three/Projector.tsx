"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef, useState, type MutableRefObject } from "react";
import * as THREE from "three";
import { Darkroom, STEPS, type Lens, type Mirror } from "./darkroom";
import { keepNear } from "./leash";
import { breath, prepare, studio, type Lamp } from "./prepare";

/*
 * Runs the film. At every beat of the screen it shows a picture: the last finished one, seen from
 * where the camera is at that moment (darkroom.ts). In the time left over it works on the next one, a
 * few steps at a time. How many is found out while it runs: more where there is time to spare, fewer
 * as soon as the screen has to wait. The camera therefore moves evenly on a slow laptop too; only what
 * moves in the scene itself is renewed less often there.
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

/** From a picture at every beat down to one in eight; the last ones also take it smaller. */
const PACES = [
  { steps: STEPS, size: 1 },
  { steps: 4, size: 1 },
  { steps: 2, size: 1 },
  { steps: 2, size: 0.8 },
  { steps: 1, size: 0.8 },
];

/** Finds the fastest pace at which the screen does not have to wait for the film. */
class Metronome {
  pace: number;
  private times: number[] = [];
  /** How late the screen was before the pace was slowed down, while that is being tried out. */
  private before = 0;
  private hold = 0;
  private calm = 0;
  private patience = 12;

  constructor(
    /** Seconds between two beats of this screen. */
    public beat: number,
    strong: boolean,
  ) {
    const quick = beat < 0.012;
    this.pace = strong ? (quick ? 1 : 0) : quick ? 2 : 1;
  }

  /** Takes the time since the last beat; true when the pace changes. */
  tick(dt: number): boolean {
    if (dt > 0.004) this.beat = Math.min(this.beat, dt * 1.02);
    this.times.push(dt);
    if (this.times.length < 48) return false;
    const late = this.times.filter((t) => t > this.beat * 1.6).length / this.times.length;
    this.times = [];
    if (this.hold > 0) this.hold--;
    const { before } = this;
    this.before = 0;
    if (late > 0.1) {
      this.calm = 0;
      if (before && late > before * 0.7) {
        // It did not help, so it is something else that keeps the computer busy: back, and leave it.
        this.hold = 30;
        this.pace--;
        return true;
      }
      if (this.hold || this.pace === PACES.length - 1) return false;
      this.before = late;
      this.pace++;
      return true;
    }
    this.calm = late < 0.03 ? this.calm + 1 : 0;
    if (this.calm < this.patience || this.pace === 0) return false;
    // Time to spare: one faster, and the next try only after twice as long.
    this.calm = 0;
    this.patience *= 2;
    this.pace--;
    return true;
  }
}

export function Projector({ running, rig, progress, shown, lens, lamps, strong, density, mirror, place, onReady }: { running: boolean; rig: Rig; /** Where the visitor has scrolled to. */ progress: MutableRefObject<number>; /** Where the film is: it follows with a little weight. Everything in the scene goes by it. */ shown: MutableRefObject<number>; lens: MutableRefObject<Lens>; lamps: Lamp[]; /** A graphics card of its own: the lens pulls focus, too. */ strong: boolean; /** Pixels of the scene for one of the page's, in each direction. */ density: number; mirror: Mirror | null; place: [number, number]; onReady: () => void }) {
  const { gl, scene, size, advance } = useThree();
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const dpr = useThree((s) => s.viewport.dpr);
  const dark = useRef<Darkroom | null>(null);
  /** The camera of the pictures shown; the scene's own takes the next one. */
  const eye = useRef<THREE.PerspectiveCamera | null>(null);
  const job = useRef<Generator<void, void> | null>(null);
  const beat = useRef(1 / 60);
  const shrink = useRef(1);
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
      c.aspect = size.width / Math.max(1, size.height);
      // The cake stands beside the words on wide screens and above them on phones.
      c.setViewOffset(size.width, size.height, (0.5 - place[0]) * size.width, (0.5 - place[1]) * size.height, size.width, size.height);
      c.updateProjectionMatrix();
    }
    job.current = null;
    dark.current?.resize(Math.round(size.width * dpr), Math.round(size.height * dpr), Math.min(1, (density * shrink.current) / dpr));
  }, [camera, size.width, size.height, dpr, density, place]);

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
      room.resize(Math.round(size.width * dpr), Math.round(size.height * dpr), Math.min(1, density / dpr));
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
    const metronome = new Metronome(beat.current, strong);
    let last = performance.now();
    let finished = 0;
    /** The camera is further away than the last picture reaches. */
    let hurry = false;
    /** Beats until the screen has got over it. */
    let calming = 0;
    /** Seconds between two beats as they really come. */
    let pulse = beat.current;
    /** Where in the film the picture in the making and the finished one were taken. */
    let making = { progress: 0, seconds: 0 };
    let made = making;
    shown.current = progress.current;

    /** Sets the scene for a little later, when the picture will be seen, and begins to take it. */
    const begin = () => {
      const beats = hurry ? 1 : STEPS / PACES[metronome.pace]!.steps;
      // The middle of the time it will be on the screen: it is seen from a little before to a little after.
      const ahead = pulse * beats * 1.5;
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
      pulse += (Math.min(dt, 0.05) - pulse) * 0.15;
      clock.current += step;
      shown.current = follow(shown.current, progress.current, step);
      calming = hurry ? 4 : Math.max(0, calming - 1);
      // The first pictures are taken whole, behind the still one.
      for (let n = finished < 2 || hurry ? STEPS : PACES[metronome.pace]!.steps; n > 0; n--) {
        job.current ??= begin();
        if (!job.current.next().done) continue;
        job.current = null;
        made = making;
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
      // Beats in which whole pictures were made say nothing about the pace.
      if (finished > 2 && !calming && metronome.tick(dt) && PACES[metronome.pace]!.size !== shrink.current) {
        shrink.current = PACES[metronome.pace]!.size;
        job.current = null;
        room.resize(Math.round(size.width * dpr), Math.round(size.height * dpr), Math.min(1, (density * shrink.current) / dpr));
      }
    });
    return () => {
      cancelAnimationFrame(frame);
      job.current = null;
    };
  }, [ready, running, primed, rig, scene, camera, advance, strong, density, dpr, size.width, size.height, mirror, lens, progress, shown]);

  return null;
}
