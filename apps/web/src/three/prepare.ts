import * as THREE from "three";
import { ALONE } from "./darkroom";

/*
 * Getting a scene ready without holding up the page. A graphics driver needs up to a tenth of a second
 * for every material it has not seen, and the page stands still when something is drawn before it is
 * done. So everything is asked for in advance, also what appears only later in the film; the driver
 * works in the background, and nothing is drawn until it says that it is finished.
 */

/** Gives the browser a turn: the next piece of work waits for the next picture of the page. */
export const breath = () => new Promise<void>((go) => requestAnimationFrame(() => setTimeout(go)));

/**
 * Waits until the graphics card keeps up again: two pictures of the page in a row on time. A question
 * to the driver that needs an answer makes the page wait for everything the card still has to do,
 * and while the browser prepares programs of its own that can be a second.
 */
export const calm = () =>
  new Promise<void>((go) => {
    const since = performance.now();
    let [last, good] = [0, 0];
    const look = (now: number) => {
      good = last && now - last < 26 ? good + 1 : 0;
      last = now;
      if (good >= 2 || now - since > 1500) go();
      else requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });

/** Does a list of small things, a few thousandths of a second at a time. */
async function littleByLittle<T>(list: Iterable<T>, alive: () => boolean, work: (x: T) => void) {
  let start = performance.now();
  for (const x of list) {
    if (!alive()) return;
    work(x);
    if (performance.now() - start < 3) continue;
    await breath();
    start = performance.now();
  }
}

/** Waits until the driver has finished every program asked for so far. */
async function settled(gl: THREE.WebGLRenderer, alive: () => boolean) {
  const waiting = new Set(gl.info.programs as unknown as { isReady(): boolean }[]);
  while (alive()) {
    await calm();
    for (const p of waiting) if (p.isReady()) waiting.delete(p);
    if (waiting.size === 0) return;
    await new Promise((go) => setTimeout(go, 24));
  }
}

/** A glowing sheet, turned to `to`: what is mirrored in glaze and gold. */
export interface Lamp {
  color: string;
  strength: number;
  at: [number, number, number];
  size: [number, number];
  to: [number, number, number];
}

/** The parts of the light-map maker that it keeps to itself. */
interface Maker {
  _setSize(size: number): void;
  _allocateTarget(): THREE.WebGLCubeRenderTarget;
  _getSourceTarget(depth: boolean): THREE.WebGLCubeRenderTarget;
  _applyPMREM(target: THREE.WebGLCubeRenderTarget): void;
  _renderCube: (target: THREE.WebGLCubeRenderTarget, lod: number, material: THREE.Material) => void;
  _compileMaterial(material: THREE.Material): void;
}

/** The studio around the scene, as light: `lamps` in a dark room. */
export async function studio(gl: THREE.WebGLRenderer, film: THREE.WebGLRenderTarget, lamps: Lamp[], size: number, alive: () => boolean): Promise<THREE.WebGLRenderTarget | null> {
  const room = new THREE.Scene();
  const sheet = new THREE.PlaneGeometry();
  const materials = lamps.map((l) => new THREE.MeshBasicMaterial({ color: new THREE.Color(l.color).multiplyScalar(l.strength), side: THREE.DoubleSide, toneMapped: false }));
  lamps.forEach((l, i) => {
    const m = new THREE.Mesh(sheet, materials[i]);
    m.position.set(...l.at);
    m.scale.set(l.size[0], l.size[1], 1);
    m.lookAt(...l.to);
    room.add(m);
  });
  const maker = new THREE.PMREMGenerator(gl);
  try {
    // First only ask for its programs. This reaches into the library's own parts: if they change, the
    // map is still made, only less smoothly.
    const inside = maker as unknown as Maker;
    const really = inside._renderCube;
    try {
      gl.setRenderTarget(film);
      gl.compile(room, new THREE.PerspectiveCamera());
      inside._setSize(size);
      const draft = inside._allocateTarget();
      inside._getSourceTarget(true);
      inside._renderCube = (_target, _lod, material) => inside._compileMaterial(material);
      inside._applyPMREM(draft);
      draft.dispose();
    } catch {
      /* made below */
    } finally {
      inside._renderCube = really;
      gl.setRenderTarget(null);
    }
    await settled(gl, alive);
    if (!alive()) return null;
    const target = maker.fromScene(room, 0, 0.1, 100, { size });
    gl.setRenderTarget(null);
    return target as unknown as THREE.WebGLRenderTarget;
  } finally {
    maker.dispose();
    sheet.dispose();
    for (const m of materials) m.dispose();
  }
}

type Drawn = THREE.Mesh | THREE.InstancedMesh | THREE.Points;
const isDrawn = (o: THREE.Object3D): o is Drawn => (o as THREE.Mesh).isMesh === true || (o as THREE.Points).isPoints === true;

/** Prepares everything in the scene, hidden things too, and sends it to the graphics card. */
export async function prepare(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, film: THREE.WebGLRenderTarget, alive: () => boolean) {
  const all: Drawn[] = [];
  scene.traverse((o) => {
    if (isDrawn(o)) all.push(o);
  });
  const layers = camera.layers.mask;
  camera.layers.enableAll();
  await littleByLittle(all, alive, (o) => {
    gl.setRenderTarget(film);
    gl.compile(o, camera, scene);
    gl.setRenderTarget(null);
  });

  // Shadows are drawn with a plain material of the library's own; one like it has the same program.
  const turned = { [THREE.FrontSide]: THREE.BackSide, [THREE.BackSide]: THREE.FrontSide, [THREE.DoubleSide]: THREE.DoubleSide } as Record<THREE.Side, THREE.Side>;
  const plain = new Map<string, THREE.Mesh>();
  for (const o of all) {
    if (!o.castShadow) continue;
    const side = turned[(Array.isArray(o.material) ? o.material[0]! : o.material).side];
    const many = (o as THREE.InstancedMesh).isInstancedMesh === true;
    const tinted = many && Boolean((o as THREE.InstancedMesh).instanceColor);
    const key = `${side} ${many} ${tinted}`;
    if (plain.has(key)) continue;
    const material = new THREE.MeshDepthMaterial({ side });
    const double = many ? new THREE.InstancedMesh(o.geometry, material, 1) : new THREE.Mesh(o.geometry, material);
    if (tinted) (double as THREE.InstancedMesh).setColorAt(0, new THREE.Color());
    plain.set(key, double);
  }
  await littleByLittle(plain.values(), alive, (o) => {
    gl.setRenderTarget(film);
    gl.compile(o, camera, scene);
    gl.setRenderTarget(null);
  });
  camera.layers.mask = layers;
  await settled(gl, alive);

  // Shapes and textures travel to the graphics card when they are first drawn: one at a time, unseen.
  const { scissor, scissorTest } = film;
  film.scissor = new THREE.Vector4(0, 0, 1, 1);
  film.scissorTest = true;
  await littleByLittle(all, alive, (o) => {
    const before = { layers: o.layers.mask, culled: o.frustumCulled };
    const hidden: THREE.Object3D[] = [];
    for (let p: THREE.Object3D | null = o; p; p = p.parent)
      if (!p.visible) {
        p.visible = true;
        hidden.push(p);
      }
    o.layers.set(ALONE);
    o.frustumCulled = false;
    camera.layers.set(ALONE);
    gl.setRenderTarget(film);
    gl.render(scene, camera);
    gl.setRenderTarget(null);
    camera.layers.mask = layers;
    o.layers.mask = before.layers;
    o.frustumCulled = before.culled;
    for (const p of hidden) p.visible = false;
  });
  film.scissor = scissor;
  film.scissorTest = scissorTest;
  for (const o of plain.values()) (o.material as THREE.Material).dispose();
}
