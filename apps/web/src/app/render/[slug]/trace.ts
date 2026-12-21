import * as THREE from "three";
import { BVHShaderGLSL, FloatVertexAttributeTexture, MeshBVH, MeshBVHUniformStruct, SAH } from "three-mesh-bvh";
import type { PictureNotes } from "@/three/materials";

/*
 * Draws a cake the way a camera in a photo studio would see it. The scene that three/Stage.tsx built
 * is handed to a small path tracer: light leaves three soft boxes and a white dome, bounces between
 * berries, cream and the gold card, and sinks into anything creamy or fruity before it comes out
 * again. Used only to make the demo pictures (scripts/render-assets.mjs); it needs a graphics card
 * and takes some seconds per picture, so visitors never run it.
 */

const GRAINS: NonNullable<PictureNotes["grain"]>[] = ["crumb", "cream", "spread", "velvet", "crunch", "fruit", "toast", "dust", "bake", "shred", "thin"];
const COLUMNS = 4; // texels per material

interface Collected {
  geometry: THREE.BufferGeometry;
  materials: THREE.DataTexture;
}

/** Everything the cake is made of, in world space, as one mesh with a colour and a material number per corner. */
function collect(scene: THREE.Object3D): Collected {
  const found: { mesh: THREE.Mesh; material: THREE.MeshPhysicalMaterial; matrices: THREE.Matrix4[]; tints: (THREE.Color | null)[] }[] = [];
  scene.updateMatrixWorld(true);
  let verts = 0;
  let corners = 0;
  scene.traverseVisible((o) => {
    const mesh = o as THREE.InstancedMesh;
    const material = mesh.material as THREE.MeshPhysicalMaterial;
    if (!mesh.isMesh || Array.isArray(mesh.material) || !material.isMeshStandardMaterial || material.map) return;
    const n = mesh.isInstancedMesh ? mesh.count : 1;
    const matrices: THREE.Matrix4[] = [];
    const tints: (THREE.Color | null)[] = [];
    for (let i = 0; i < n; i++) {
      const m = new THREE.Matrix4();
      if (mesh.isInstancedMesh) mesh.getMatrixAt(i, m);
      matrices.push(m.premultiply(mesh.matrixWorld));
      const c = mesh.isInstancedMesh && mesh.instanceColor ? new THREE.Color() : null;
      if (c) mesh.getColorAt(i, c);
      tints.push(c);
    }
    const pos = mesh.geometry.attributes.position!;
    verts += pos.count * n;
    corners += (mesh.geometry.index?.count ?? pos.count) * n;
    found.push({ mesh, material, matrices, tints });
  });

  const position = new Float32Array(verts * 3);
  const normal = new Float32Array(verts * 3);
  const color = new Float32Array(verts * 4);
  const index = new Uint32Array(corners);
  const table = new Map<THREE.Material, number>();
  let v = 0;
  let k = 0;
  const p = new THREE.Vector3();
  const q = new THREE.Vector3();
  const nm = new THREE.Matrix3();
  // Greens come out louder than real mint and pistachio once light has bounced between them.
  const calm = (i: number) => {
    const [r, g, b] = [color[i]!, color[i + 1]!, color[i + 2]!];
    if (g <= b || g < r * 0.92) return;
    const l = 0.3 * r + 0.59 * g + 0.11 * b;
    const k = 0.3 * Math.min(1, (g - b) / (g + 1e-4));
    color[i] = r + (l * 1.06 - r) * k;
    color[i + 1] = g + (l - g) * k;
    color[i + 2] = b + (l * 0.85 - b) * k;
  };
  for (const f of found) {
    if (!table.has(f.material)) table.set(f.material, table.size);
    const id = table.get(f.material)!;
    const g = f.mesh.geometry;
    const P = g.attributes.position!;
    const N = g.attributes.normal!;
    const C = f.material.vertexColors ? g.attributes.color : undefined;
    f.matrices.forEach((m, i) => {
      nm.getNormalMatrix(m);
      const start = v;
      const t = f.tints[i];
      for (let j = 0; j < P.count; j++, v++) {
        p.fromBufferAttribute(P, j).applyMatrix4(m).toArray(position, v * 3);
        q.fromBufferAttribute(N, j).applyMatrix3(nm).normalize().toArray(normal, v * 3);
        color[v * 4] = f.material.color.r * (t?.r ?? 1) * (C?.getX(j) ?? 1);
        color[v * 4 + 1] = f.material.color.g * (t?.g ?? 1) * (C?.getY(j) ?? 1);
        color[v * 4 + 2] = f.material.color.b * (t?.b ?? 1) * (C?.getZ(j) ?? 1);
        color[v * 4 + 3] = id;
        calm(v * 4);
      }
      const I = g.index;
      const count = I?.count ?? P.count;
      for (let j = 0; j < count; j++) index[k++] = start + (I ? I.getX(j) : j);
    });
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(position, 3));
  geometry.setAttribute("normal", new THREE.BufferAttribute(normal, 3));
  geometry.setAttribute("color", new THREE.BufferAttribute(color, 4));
  geometry.setIndex(new THREE.BufferAttribute(index, 1));

  const data = new Float32Array(Math.max(1, table.size) * COLUMNS * 4);
  for (const [m, id] of table) {
    const mat = m as THREE.MeshPhysicalMaterial;
    const notes = mat.userData as PictureNotes;
    const at = id * COLUMNS * 4;
    data.set([mat.roughness, mat.metalness, mat.clearcoat ?? 0, mat.clearcoatRoughness ?? 0], at);
    data.set([notes.grain ? GRAINS.indexOf(notes.grain) + 1 : 0, notes.depth ?? 0, mat.transparent ? mat.opacity : 1, mat.side === THREE.DoubleSide ? 1 : 0], at + 4);
    const e = mat.emissiveIntensity * (mat.emissive.r + mat.emissive.g + mat.emissive.b > 0 ? 1 : 0);
    data.set([mat.emissive.r * e, mat.emissive.g * e, mat.emissive.b * e, 0], at + 8);
  }
  const materials = new THREE.DataTexture(data, COLUMNS, Math.max(1, table.size), THREE.RGBAFormat, THREE.FloatType);
  materials.needsUpdate = true;
  return { geometry, materials };
}

const SHADER = /* glsl */ `
precision highp float;
precision highp int;
precision highp isampler2D;
precision highp usampler2D;
${BVHShaderGLSL.common_functions}
${BVHShaderGLSL.bvh_struct_definitions}
${BVHShaderGLSL.bvh_ray_functions}

uniform BVH bvh;
uniform sampler2D tNormal;
uniform sampler2D tColor;
uniform sampler2D tMat;
uniform mat4 camWorld;
uniform mat4 camInv;
uniform vec2 res;
uniform uint frame;
uniform int mode;         // 0 picture, 1 light on an empty floor
uniform float floorY;
uniform bool hasFloor;
uniform float openFloor;  // brightness of the empty floor
uniform float lens;       // radius of the lens opening
uniform float focus;
layout(location = 0) out vec4 outColor;
layout(location = 1) out vec4 outBody;   // colour of the surface, brightness squared
layout(location = 2) out vec4 outShape;  // its direction and distance
vec3 seenBody, seenShape; float seenAt;

const float PI = 3.14159265;

/* ---- chance ---- */
uvec4 seed;
float rnd() {
  seed = seed * 1664525u + 1013904223u;
  seed.x += seed.y * seed.w; seed.y += seed.z * seed.x; seed.z += seed.x * seed.y; seed.w += seed.y * seed.z;
  seed ^= seed >> 16u;
  seed.x += seed.y * seed.w; seed.y += seed.z * seed.x; seed.z += seed.x * seed.y; seed.w += seed.y * seed.z;
  return float(seed.x >> 8u) * (1.0 / 16777216.0);
}

void frameOf(vec3 n, out vec3 t, out vec3 b) {
  float s = n.z >= 0.0 ? 1.0 : -1.0;
  float a = -1.0 / (s + n.z);
  float c = n.x * n.y * a;
  t = vec3(1.0 + s * n.x * n.x * a, s * c, -s * n.x);
  b = vec3(c, s + n.y * n.y * a, -n.y);
}
vec3 cosine(vec3 n) {
  float r = sqrt(rnd()), a = 6.2831853 * rnd();
  vec3 t, b; frameOf(n, t, b);
  return normalize(t * r * cos(a) + b * r * sin(a) + n * sqrt(max(0.0, 1.0 - r * r)));
}

/* ---- the studio: soft boxes far away, and a dome ---- */
const int BOXES = 4;
// azimuth, elevation (degrees), half width, half height
const vec4 boxAt[BOXES] = vec4[](vec4(168.0, 48.0, 0.62, 0.55), vec4(224.0, 9.0, 1.0, 0.24), vec4(2.0, 34.0, 0.7, 0.6), vec4(92.0, 22.0, 0.6, 0.5));
const vec3 boxLight[BOXES] = vec3[](vec3(8.6, 8.1, 7.5), vec3(4.2, 4.1, 4.0), vec3(3.0, 2.85, 2.8), vec3(1.25, 1.2, 1.2));
const float boxSoft[BOXES] = float[](0.55, 0.85, 0.7, 0.8);
const float boxPick[BOXES] = float[](0.5, 0.17, 0.2, 0.13);

vec3 dome(vec3 d) {
  float up = d.y;
  vec3 sky = mix(vec3(0.44, 0.425, 0.43), vec3(0.95, 0.95, 0.97), smoothstep(0.05, 0.95, up));
  vec3 low = vec3(0.40, 0.37, 0.37);
  return mix(low, sky, smoothstep(-0.25, 0.1, up)) * 0.82;
}
void boxFrame(int i, out vec3 a, out vec3 t, out vec3 b) {
  float az = radians(boxAt[i].x), el = radians(boxAt[i].y);
  a = vec3(cos(az) * cos(el), sin(el), sin(az) * cos(el));
  t = vec3(-sin(az), 0.0, cos(az));
  b = cross(t, a);
}
/* Light arriving from direction d, and how likely sampling the boxes would have picked it. */
vec3 boxes(vec3 d, out float pdf) {
  vec3 L = vec3(0.0); pdf = 0.0;
  for (int i = 0; i < BOXES; i++) {
    vec3 a, t, b; boxFrame(i, a, t, b);
    float k = dot(d, a);
    if (k <= 0.05) continue;
    float u = abs(dot(d, t)) / (k * boxAt[i].z), v = abs(dot(d, b)) / (k * boxAt[i].w);
    if (u > 1.0 || v > 1.0) continue;
    float s = 1.0 - boxSoft[i];
    L += boxLight[i] * smoothstep(1.0, s, u) * smoothstep(1.0, s, v);
    pdf += boxPick[i] / (4.0 * boxAt[i].z * boxAt[i].w * k * k * k);
  }
  return L;
}
vec3 pickLight(out vec3 L, out float pdf) {
  float r = rnd(); int i = 0;
  for (int j = 0; j < BOXES - 1; j++) { if (r < boxPick[j]) break; r -= boxPick[j]; i = j + 1; }
  vec3 a, t, b; boxFrame(i, a, t, b);
  vec3 d = normalize(a + t * (rnd() * 2.0 - 1.0) * boxAt[i].z + b * (rnd() * 2.0 - 1.0) * boxAt[i].w);
  L = boxes(d, pdf);
  return d;
}

/* ---- grain ---- */
float h31(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
vec3 h33(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
float noise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h31(i), h31(i + vec3(1, 0, 0)), f.x), mix(h31(i + vec3(0, 1, 0)), h31(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(h31(i + vec3(0, 0, 1)), h31(i + vec3(1, 0, 1)), f.x), mix(h31(i + vec3(0, 1, 1)), h31(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float fbm(vec3 p) { return noise(p) * 0.5 + noise(p * 2.03 + 7.1) * 0.27 + noise(p * 4.1 + 3.3) * 0.15 + noise(p * 8.2 + 1.7) * 0.08; }
float cells(vec3 p) {
  vec3 i = floor(p), f = fract(p); float d = 1.0;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
    vec3 g = vec3(x, y, z); vec3 r = g + h33(i + g) - f; d = min(d, dot(r, r));
  }
  return sqrt(d);
}
/* Height of the surface relief, per grain. */
float relief(int g, vec3 p) {
  if (g == 1) return smoothstep(0.05, 0.42, cells(p * 46.0 + fbm(p * 12.0) * 1.8)) * 0.0062 + smoothstep(0.1, 0.5, cells(p * 112.0)) * 0.0028;
  if (g == 2) return fbm(p * 52.0) * 0.0022 + smoothstep(0.0, 0.16, cells(p * 27.0)) * 0.0022;
  if (g == 3) return fbm(vec3(p.x * 7.0, p.y * 58.0, p.z * 7.0)) * 0.0046 + fbm(p * 40.0) * 0.0012;
  if (g == 4) return fbm(p * 260.0) * 0.0016 + noise(p * 120.0) * 0.0007;
  if (g == 5) return smoothstep(0.1, 0.75, cells(p * 30.0)) * -0.005 + fbm(p * 60.0) * 0.003;
  if (g == 6) return fbm(p * 34.0) * 0.005;
  if (g == 7) return fbm(p * 15.0) * 0.011 + fbm(p * 60.0) * 0.0016;
  if (g == 9) return fbm(p * 46.0) * 0.0045 + smoothstep(0.0, 0.3, cells(p * 42.0)) * 0.002;
  if (g == 10) return fbm(vec3(p.x * 70.0 + 5.0 * noise(p * 9.0), p.y * 12.0, p.z * 16.0)) * 0.014 + fbm(vec3(p.x * 14.0, p.y * 16.0, p.z * 80.0 + 5.0 * noise(p * 8.0))) * 0.014;
  if (g == 11) return fbm(vec3(p.x * 6.0, p.y * 46.0, p.z * 6.0)) * 0.006;
  return 0.0;
}
/* Changes a surface's colour and roughness where its grain calls for it; returns how solid it is there. */
float season(int g, vec3 p, vec3 n, inout vec3 col, inout float rough) {
  float solidity = 1.0;
  if (g == 1) { float c = cells(p * 46.0 + fbm(p * 12.0) * 1.8); col *= mix(0.74, 1.05, smoothstep(0.04, 0.36, c)) * (0.88 + 0.24 * fbm(p * 15.0)); }
  else if (g == 2) col *= 0.97 + 0.06 * fbm(p * 22.0);
  else if (g == 4) col *= 0.9 + 0.2 * fbm(p * 60.0);
  else if (g == 5) { float c = fbm(p * 34.0); col *= mix(0.55, 1.45, c); rough = mix(0.35, 0.9, c); }
  else if (g == 6) { float c = fbm(p * 26.0); col *= mix(0.7, 1.35, c); float s = smoothstep(0.16, 0.1, cells(p * 30.0)); col = mix(col, vec3(0.75, 0.5, 0.28), s * 0.55); }
  else if (g == 7) { float c = fbm(p * 5.0) * 0.8 + fbm(p * 19.0) * 0.35; float top = smoothstep(0.5, 1.0, n.y); col = mix(vec3(0.62, 0.30, 0.075), vec3(0.085, 0.026, 0.009), smoothstep(0.32, 0.74, c + top * 0.24)); rough = mix(0.5, 0.32, top); }
  else if (g == 8) { float a = fbm(p * 210.0) * 0.75 + fbm(p * 11.0) * 0.5; solidity = smoothstep(0.5, 0.72, a); }
  else if (g == 9) { float c = fbm(p * 13.0); col *= mix(vec3(0.72, 0.62, 0.5), vec3(1.12, 1.12, 1.1), smoothstep(0.25, 0.7, c)); }
  else if (g == 10) { float c = fbm(vec3(p.x * 34.0, p.y * 14.0, p.z * 30.0)); col *= mix(vec3(0.62, 0.48, 0.4), vec3(1.2, 1.2, 1.12), smoothstep(0.3, 0.68, c)); }
  else if (g == 11) { float c = fbm(vec3(p.x * 5.0, p.y * 13.0, p.z * 5.0)); solidity = smoothstep(0.36, 0.62, c) * 0.92; }
  return solidity;
}
vec3 bumped(int g, vec3 p, vec3 n) {
  if (g == 0) return n;
  const float e = 0.0011;
  float h = relief(g, p);
  vec3 d = vec3(relief(g, p + vec3(e, 0, 0)), relief(g, p + vec3(0, e, 0)), relief(g, p + vec3(0, 0, e))) - h;
  d /= e;
  return normalize(n - (d - dot(d, n) * n) * 0.85);
}

/* ---- gloss ---- */
float ggxD(float nh, float a) { float a2 = a * a, d = nh * nh * (a2 - 1.0) + 1.0; return a2 / (PI * d * d); }
float lam(float nx, float a) { float c2 = nx * nx; return (-1.0 + sqrt(1.0 + a * a * (1.0 - c2) / max(1e-6, c2))) * 0.5; }
vec3 halfway(vec3 V, vec3 n, float a) {
  vec3 t, b; frameOf(n, t, b);
  vec3 v = normalize(vec3(a * dot(V, t), a * dot(V, b), dot(V, n)));
  float l = v.x * v.x + v.y * v.y;
  vec3 T1 = l > 0.0 ? vec3(-v.y, v.x, 0.0) / sqrt(l) : vec3(1, 0, 0), T2 = cross(v, T1);
  float r = sqrt(rnd()), ph = 6.2831853 * rnd(), t1 = r * cos(ph), t2 = r * sin(ph), s = 0.5 * (1.0 + v.z);
  t2 = (1.0 - s) * sqrt(max(0.0, 1.0 - t1 * t1)) + s * t2;
  vec3 m = t1 * T1 + t2 * T2 + sqrt(max(0.0, 1.0 - t1 * t1 - t2 * t2)) * v;
  m = normalize(vec3(a * m.x, a * m.y, max(1e-5, m.z)));
  return t * m.x + b * m.y + n * m.z;
}
float schlick(float f0, float c) { float x = 1.0 - c; return f0 + (1.0 - f0) * x * x * x * x * x; }

bool blocked(vec3 p, vec3 d) {
  uvec4 fi; vec3 fn, bc; float sd, t;
  if (!bvhIntersectFirstHit(bvh, p, d, fi, fn, bc, sd, t)) return false;
  int id = int(texelFetch1D(tColor, fi.x).a + 0.5);
  vec4 m = texelFetch(tMat, ivec2(1, id), 0);
  // Dust and a thin scrape of cream let part of the light through.
  return m.z >= 0.99 || rnd() < m.z;
}

/* ---- light inside cream and fruit: a walk from scatter to scatter until the surface is met again ---- */
bool wander(inout vec3 p, inout vec3 n, inout vec3 T, vec3 col, float depth) {
  vec3 A = clamp(col, 0.0, 0.96);
  vec3 alb = 1.0 - exp(-5.09406 * A + 2.61188 * A * A - 4.31805 * A * A * A);
  vec3 s = 1.9 - A + 3.5 * (A - 0.8) * (A - 0.8);
  vec3 st = 1.0 / max(vec3(1e-5), depth * mix(vec3(1.0), A, 0.55) * s);
  vec3 d = cosine(-n), o = p - n * 2e-4, W = vec3(1.0);
  for (int i = 0; i < 40; i++) {
    vec3 w = W * alb; w /= max(1e-6, w.x + w.y + w.z);
    float r = rnd(); int ch = r < w.x ? 0 : r < w.x + w.y ? 1 : 2;
    float t = -log(1.0 - rnd()) / st[ch];
    uvec4 fi; vec3 fn, bc; float sd, dist;
    bool hit = bvhIntersectFirstHit(bvh, o, d, fi, fn, bc, sd, dist);
    if (i == 0 && (!hit || sd > 0.0)) return false;       // an open sheet: nothing to wander in
    if (!hit) return false;
    if (dist < t) {
      vec3 e = exp(-st * dist); W *= e / max(1e-6, dot(w, e));
      p = o + d * dist;
      if (sd > 0.0) {                                     // met something inside: bounce off it
        W *= min(vec3(0.95), textureSampleBarycoord(tColor, bc, fi.xyz).rgb);
        d = cosine(fn); o = p + fn * 2e-4; continue;
      }
      // Layers touch: past this surface there may be the next one, not air. Then the light stays in.
      uvec4 f2; vec3 n2, b2; float s2, d2;
      if (bvhIntersectFirstHit(bvh, p - fn * 6e-4, -fn, f2, n2, b2, s2, d2) && s2 < 0.0) {
        W *= min(vec3(0.97), sqrt(textureSampleBarycoord(tColor, b2, f2.xyz).rgb));
        d = cosine(fn); o = p + fn * 2e-4; continue;
      }
      n = textureSampleBarycoord(tNormal, bc, fi.xyz).xyz; n = normalize(n); if (dot(n, fn) > 0.0) n = -n;
      T *= W; return true;
    }
    vec3 e = exp(-st * t); W *= alb * st * e / max(1e-6, dot(w, st * e));
    o += d * t;
    float z = 1.0 - 2.0 * rnd(), q = sqrt(max(0.0, 1.0 - z * z)), a = 6.2831853 * rnd();
    d = vec3(q * cos(a), z, q * sin(a));
    if (i > 12) { float k = max(W.x, max(W.y, W.z)); if (rnd() > k) return false; W /= max(k, 1e-4); }
  }
  return false;
}

/* Light on the floor, and how much of it the cake takes away. */
float floorLight(vec3 p, bool open) {
  vec3 L; float pdf; vec3 d = pickLight(L, pdf);
  float e = d.y > 0.0 && (open || !blocked(p, d)) ? dot(L, vec3(0.333)) * d.y / (PI * pdf) : 0.0;
  vec3 c = cosine(vec3(0, 1, 0));
  e += open || !blocked(p, c) ? dot(dome(c), vec3(0.333)) : 0.0;
  return e;
}

vec4 look(vec3 ro, vec3 rd) {
  vec3 T = vec3(1.0), L = vec3(0.0);
  float lastPdf = -1.0;
  int passes = 0;
  for (int b = 0; b < 9; b++) {
    uvec4 fi; vec3 fn, bc; float sd, dist = 1e9;
    bool hit = bvhIntersectFirstHit(bvh, ro, rd, fi, fn, bc, sd, dist);
    float tf = hasFloor && rd.y < 0.0 ? (floorY - ro.y) / rd.y : -1.0;
    bool ground = tf > 0.0 && (!hit || tf < dist);
    bool first = b == passes;
    if (ground && first) {
      vec3 p = ro + rd * tf + vec3(0, 2e-4, 0);
      float e = 0.0;
      for (int i = 0; i < 6; i++) e += floorLight(p, false);
      return vec4(0.0, 0.0, 0.0, (1.0 - e / (6.0 * openFloor)) * 0.86);
    }
    if (!hit && !ground) {
      if (first) return vec4(0.0);
      float pl; vec3 bx = boxes(rd, pl);
      float w = lastPdf < 0.0 ? 1.0 : lastPdf * lastPdf / (lastPdf * lastPdf + pl * pl);
      L += T * (dome(rd) + bx * w);
      break;
    }
    vec3 p, N, col; vec4 m0, m1; int grain = 0;
    if (ground) {
      p = ro + rd * tf; fn = N = vec3(0, 1, 0); col = vec3(0.5, 0.45, 0.45); m0 = vec4(1.0, 0, 0, 0); m1 = vec4(0, 0, 1, 0);
    } else {
      p = ro + rd * dist;
      vec4 c = textureSampleBarycoord(tColor, bc, fi.xyz);
      int id = int(texelFetch1D(tColor, fi.x).a + 0.5);
      col = c.rgb;
      m0 = texelFetch(tMat, ivec2(0, id), 0); m1 = texelFetch(tMat, ivec2(1, id), 0);
      vec3 em = texelFetch(tMat, ivec2(2, id), 0).rgb;
      N = normalize(textureSampleBarycoord(tNormal, bc, fi.xyz).xyz);
      if (any(isnan(N))) N = fn;                            // a corner that has no direction of its own
      if (dot(N, fn) < 0.0) N = -N;
      grain = int(m1.x + 0.5);
      if (em.r > 0.0) { if (first) { seenBody = vec3(1.0); seenShape = N; seenAt = dist; } L += T * em * 2.4 * (0.55 + 0.45 * max(0.0, dot(N, -rd))); break; }
      float solid = season(grain, p, N, col, m0.x);
      if (m1.z < 0.99 && grain != 11) solid = grain == 8 ? solid * min(1.0, m1.z * 2.2) : m1.z;
      if (solid < 0.999 && rnd() > solid) { ro = p + rd * 3e-4; if (first) passes++; continue; }
      if (b - passes < 2) N = bumped(grain, p, N);
      if (dot(N, rd) > -0.02) N = normalize(N - rd * (dot(N, rd) + 0.02));
    }
    if (first) { seenBody = mix(col, vec3(1.0), m0.y); seenShape = N; seenAt = dist; }
    vec3 V = -rd;
    float nv = max(0.02, dot(N, V));
    vec3 o = p + fn * 2.5e-4;
    float a = 0.0; vec3 tint = vec3(1.0);
    if (rnd() < m0.z * schlick(0.045, nv)) a = max(0.0016, m0.w * m0.w);
    else if (rnd() < m0.y) { a = max(0.002, m0.x * m0.x); tint = col + (1.0 - col) * pow(1.0 - nv, 5.0); }
    else if (grain != 1 && rnd() < schlick(0.04, nv) * (1.0 - 0.75 * m0.x))   // crumb has no gloss
      a = max(0.002, m0.x * m0.x);

    vec3 Ls; float pl;
    if (a > 0.0) {                                        // gloss
      vec3 l = pickLight(Ls, pl);
      float nl = dot(N, l);
      float lv = lam(nv, a);
      if (nl > 0.0 && dot(l, fn) > 0.0) {
        vec3 h = normalize(V + l);
        float D = ggxD(max(0.0, dot(N, h)), a), pb = D / ((1.0 + lv) * 4.0 * nv);
        float f = D / ((1.0 + lv + lam(nl, a)) * 4.0 * nv);
        if (pb > 1e-4 && !blocked(o, l)) L += T * tint * Ls * f / pl * (pl * pl / (pl * pl + pb * pb));
      }
      vec3 h = halfway(V, N, a);
      rd = reflect(-V, h);
      nl = dot(N, rd);
      if (nl <= 0.0 || dot(rd, fn) <= 0.0) break;
      T *= tint * (1.0 + lv) / (1.0 + lv + lam(nl, a));
      lastPdf = ggxD(max(0.0, dot(N, h)), a) / ((1.0 + lv) * 4.0 * nv);
      ro = o;
    } else {                                              // body colour
      if (grain == 4) col = mix(col, sqrt(col) * 0.9 + 0.1, 0.75 * pow(1.0 - nv, 2.2));   // velvet catches light at its edges
      vec3 g = fn;
      bool inside = false;
      if (m1.y > 0.0) {
        if (m1.w > 0.5 && grain == 0 && rnd() < 0.38) { N = -N; g = -g; o = p + g * 2.5e-4; col = pow(col, vec3(1.25)); }  // a petal: light passes through
        else { vec3 q = p, n = N; inside = wander(q, n, T, col, m1.y); if (inside) { p = q; N = n; g = n; o = p + n * 3e-4; } }
      }
      if (!inside) T *= col;
      vec3 l = pickLight(Ls, pl);
      float nl = dot(N, l);
      if (nl > 0.0 && dot(l, g) > 0.0 && !blocked(o, l)) { float pb = nl / PI; L += T * Ls * pb / pl * (pl * pl / (pl * pl + pb * pb)); }
      rd = cosine(N);
      if (dot(rd, g) < 0.0) rd = reflect(rd, g);
      lastPdf = max(1e-4, dot(N, rd) / PI);
      ro = o;
    }
    if (b > 3) { float k = min(0.95, max(T.x, max(T.y, T.z))); if (rnd() > k) break; T /= k; }
  }
  return vec4(min(L, vec3(9.0)), 1.0);
}

void main() {
  uvec2 px = uvec2(gl_FragCoord.xy);
  seed = uvec4(px, frame, px.x * 31u + px.y * 1973u + frame * 7919u + 17u);
  rnd();
  seenBody = vec3(0.0); seenShape = vec3(0.0); seenAt = 0.0;
  outBody = outShape = vec4(0.0);
  if (mode == 1) { float e = 0.0; for (int i = 0; i < 64; i++) e += floorLight(vec3(0.0), true); outColor = vec4(e / 64.0); return; }
  vec2 j = vec2(rnd() + rnd(), rnd() + rnd()) - 0.5;      // a soft (tent) pixel
  vec2 uv = (gl_FragCoord.xy - 0.5 + j) / res * 2.0 - 1.0;
  vec4 t = camInv * vec4(uv, 0.5, 1.0); t /= t.w;
  vec3 d = normalize(t.xyz);
  vec3 f = d * (focus / -d.z);
  float r = sqrt(rnd()) * lens, a = 6.2831853 * rnd();
  vec3 o = vec3(r * cos(a), r * sin(a), 0.0);
  vec3 ro = (camWorld * vec4(o, 1.0)).xyz;
  vec3 rd = normalize((camWorld * vec4(f - o, 0.0)).xyz);
  vec4 c = look(ro, rd);
  if (any(isnan(c)) || any(isinf(c))) c = vec4(0.0, 0.0, 0.0, 1.0);
  outColor = vec4(c.rgb * c.a, c.a);
  float lum = dot(outColor.rgb, vec3(0.2126, 0.7152, 0.0722));
  // One bad sample must not reach the denoiser, which would spread it over its neighbours.
  bool sound = !any(isnan(seenBody)) && !any(isnan(seenShape)) && !isnan(seenAt) && !isnan(lum) && !isinf(lum);
  outBody = sound ? vec4(seenBody, lum * lum) : vec4(0.5, 0.5, 0.5, 0.0);
  outShape = sound ? vec4(seenShape, seenAt) : vec4(0.0, 1.0, 0.0, 1.0);
}
`;

/**
 * Moves the camera, without turning it, until everything fills the picture evenly, with room below
 * for the shadow. For arrangements, whose sizes differ; whole cakes keep the camera of the live 3D.
 */
function fit(camera: THREE.PerspectiveCamera, geometry: THREE.BufferGeometry): void {
  const pos = geometry.attributes.position!;
  const p = new THREE.Vector3();
  const right = new THREE.Vector3();
  const up = new THREE.Vector3();
  const back = new THREE.Vector3();
  const step = Math.max(1, Math.floor(pos.count / 40000));
  for (let turn = 0; turn < 14; turn++) {
    camera.updateMatrixWorld(true);
    const box = new THREE.Box2();
    for (let i = 0; i < pos.count; i += step) {
      p.fromBufferAttribute(pos, i).project(camera);
      box.expandByPoint(new THREE.Vector2(p.x, p.y));
    }
    camera.matrixWorld.extractBasis(right, up, back);
    const reach = camera.position.length() * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const size = box.getSize(new THREE.Vector2());
    const mid = box.getCenter(new THREE.Vector2());
    camera.position.addScaledVector(right, mid.x * reach * camera.aspect * 0.9);
    camera.position.addScaledVector(up, (mid.y - 0.05) * reach * 0.9);
    camera.position.addScaledVector(back, (Math.max(size.x / 1.68, size.y / 1.62) - 1) * camera.position.length() * 0.8);
  }
  camera.updateMatrixWorld(true);
}

/** Khronos neutral tone mapping, the same curve the live 3D uses. */
function neutral(c: [number, number, number]): [number, number, number] {
  const start = 0.8 - 0.04;
  const x = Math.min(...c);
  const off = x < 0.08 ? x - 6.25 * x * x : 0.04;
  const v = c.map((k) => k - off) as [number, number, number];
  const peak = Math.max(...v);
  if (peak < start) return v;
  const d = 1 - start;
  const np = 1 - (d * d) / (peak + d - start);
  const g = 1 - 1 / (0.15 * (peak - np) + 1);
  return v.map((k) => (k * np) / peak).map((k) => k + (np - k) * g) as [number, number, number];
}

const srgb = (x: number) => (x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055);

const SHADE = [0.02, 0.0066, 0.009];

/**
 * Takes the last of the grain out. Each pass averages a pixel with neighbours further and further
 * away, but only those that belong to the same surface and differ by no more than the noise there.
 * What is averaged is the light, not the colour of the surface, so crumbs and seeds stay sharp.
 */
function denoise(color: Float32Array, body: Float32Array, shape: Float32Array, w: number, h: number, samples: number): Float32Array {
  const n = w * h;
  let light: Float32Array = new Float32Array(n * 4);
  let spread: Float32Array = new Float32Array(n);
  const base = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const a = color[i * 4 + 3]!;
    const solid = shape[i * 4 + 3]! > 0 ? 1 : 0;
    for (let j = 0; j < 3; j++) {
      base[i * 3 + j] = solid ? body[i * 4 + j]! + 0.06 : 1;
      light[i * 4 + j] = color[i * 4 + j]! / base[i * 3 + j]!;
    }
    light[i * 4 + 3] = a;
    const l = 0.2126 * color[i * 4]! + 0.7152 * color[i * 4 + 1]! + 0.0722 * color[i * 4 + 2]!;
    const b = 0.2126 * base[i * 3]! + 0.7152 * base[i * 3 + 1]! + 0.0722 * base[i * 3 + 2]!;
    spread[i] = solid ? Math.max(0, body[i * 4 + 3]! - l * l) / samples / (b * b) : 0.0009;
  }
  const K = [0.0625, 0.25, 0.375, 0.25, 0.0625];
  for (const step of [1, 2, 4, 8]) {
    const next = new Float32Array(n * 4);
    const nextSpread = new Float32Array(n);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const i4 = i * 4;
        if (light[i4 + 3]! === 0) continue;
        const floor = shape[i4 + 3]! === 0;
        // The noise of one pixel is itself noisy: look at its neighbours too.
        let v = 0;
        let vw = 0;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const q = Math.min(h - 1, Math.max(0, y + dy)) * w + Math.min(w - 1, Math.max(0, x + dx));
            const k = dx || dy ? 0.5 : 1;
            v += spread[q]! * k;
            vw += k;
          }
        const sigma = 2.2 * Math.sqrt(v / vw) + 1e-4;
        const l0 = floor ? light[i4 + 3]! : 0.2126 * light[i4]! + 0.7152 * light[i4 + 1]! + 0.0722 * light[i4 + 2]!;
        let W = 0;
        let sv = 0;
        let r = 0;
        let g = 0;
        let b = 0;
        let a = 0;
        for (let dy = -2; dy <= 2; dy++) {
          const yy = y + dy * step;
          if (yy < 0 || yy >= h) continue;
          for (let dx = -2; dx <= 2; dx++) {
            const xx = x + dx * step;
            if (xx < 0 || xx >= w) continue;
            const q = yy * w + xx;
            const q4 = q * 4;
            if ((shape[q4 + 3]! === 0) !== floor) continue;
            let k = K[dx + 2]! * K[dy + 2]!;
            if (q !== i) {
              const l1 = floor ? light[q4 + 3]! : 0.2126 * light[q4]! + 0.7152 * light[q4 + 1]! + 0.0722 * light[q4 + 2]!;
              k *= Math.exp(-Math.abs(l1 - l0) / (floor ? sigma * 2 : sigma));
              if (!floor) {
                const d = shape[i4]! * shape[q4]! + shape[i4 + 1]! * shape[q4 + 1]! + shape[i4 + 2]! * shape[q4 + 2]!;
                k *= Math.max(0, d) ** 40;
                k *= Math.exp(-Math.abs(shape[i4 + 3]! - shape[q4 + 3]!) / (0.006 * step));
                const c = Math.abs(body[i4]! - body[q4]!) + Math.abs(body[i4 + 1]! - body[q4 + 1]!) + Math.abs(body[i4 + 2]! - body[q4 + 2]!);
                k *= Math.exp(-c * 7);
              }
            }
            W += k;
            sv += k * k * spread[q]!;
            r += k * light[q4]!;
            g += k * light[q4 + 1]!;
            b += k * light[q4 + 2]!;
            a += k * light[q4 + 3]!;
          }
        }
        next[i4] = r / W;
        next[i4 + 1] = g / W;
        next[i4 + 2] = b / W;
        next[i4 + 3] = floor ? a / W : light[i4 + 3]!;
        nextSpread[i] = sv / (W * W);
      }
    }
    light = next;
    spread = nextSpread;
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) light[i * 4 + j]! *= base[i * 3 + j]!;
  return light;
}

export interface TraceOptions {
  width: number;
  height: number;
  /** Light paths per pixel. */
  samples: number;
  exposure?: number;
  /** Move the camera so the scene fills the picture. */
  fill?: boolean;
  /** Show this many times more around the scene than the live 3D does. */
  wide?: number;
  /** Look straight at the plane z = 0 with y from −front to +front in the picture. */
  front?: number;
  /** Without a floor there is no shadow: for pieces that float. */
  floor?: boolean;
  onProgress?: (done: number) => void;
}

/** Traces the scene and returns a canvas with a transparent background and the cake's soft shadow. */
export async function trace(scene: THREE.Object3D, camera: THREE.PerspectiveCamera, { width, height, samples, exposure = 1, fill = false, wide = 1, front, floor = true, onProgress }: TraceOptions): Promise<HTMLCanvasElement> {
  const { geometry, materials } = collect(scene);
  if (front) {
    camera.position.set(0, 0, 60);
    camera.lookAt(0, 0, 0);
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(front / 60));
    camera.far = 100;
  } else camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * wide));
  camera.updateProjectionMatrix();
  if (fill) fit(camera, geometry);
  geometry.computeBoundingBox();
  const floorY = Math.min(0, geometry.boundingBox!.min.y) - 0.0005;
  const bvh = new MeshBVH(geometry, { strategy: SAH, maxLeafTris: 2 } as ConstructorParameters<typeof MeshBVH>[1]);
  const gl = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance" });
  gl.setSize(width, height, false);
  const bvhUniform = new MeshBVHUniformStruct();
  bvhUniform.updateFrom(bvh);
  const tNormal = new FloatVertexAttributeTexture();
  tNormal.updateFrom(geometry.attributes.normal as THREE.BufferAttribute);
  const tColor = new FloatVertexAttributeTexture();
  tColor.updateFrom(geometry.attributes.color as THREE.BufferAttribute);
  camera.updateMatrixWorld(true);
  const eye = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld);
  const material = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: "void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }",
    fragmentShader: SHADER,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      bvh: { value: bvhUniform },
      tNormal: { value: tNormal },
      tColor: { value: tColor },
      tMat: { value: materials },
      camWorld: { value: camera.matrixWorld },
      camInv: { value: camera.projectionMatrixInverse },
      res: { value: new THREE.Vector2(width, height) },
      frame: { value: 1 },
      mode: { value: 1 },
      floorY: { value: floorY },
      hasFloor: { value: floor },
      openFloor: { value: 1 },
      lens: { value: front ? 0 : 0.011 },
      focus: { value: Math.max(1, eye.length() - 0.5) },
    },
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  const stage = new THREE.Scene();
  stage.add(quad);
  const view = new THREE.Camera();

  // How bright the floor is with nothing on it: shadows are measured against that.
  const probe = new THREE.WebGLRenderTarget(64, 64, { count: 3, type: THREE.FloatType });
  gl.setRenderTarget(probe);
  gl.render(stage, view);
  const px = new Float32Array(64 * 64 * 4);
  gl.readRenderTargetPixels(probe, 0, 0, 64, 64, px);
  let sum = 0;
  for (let i = 0; i < px.length; i += 4) sum += px[i]!;
  material.uniforms.openFloor!.value = sum / (64 * 64);
  material.uniforms.mode!.value = 0;

  const target = new THREE.WebGLRenderTarget(width, height, { count: 3, type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false });
  material.blending = THREE.CustomBlending;
  material.blendEquation = THREE.AddEquation;
  material.blendSrc = THREE.OneFactor;
  material.blendDst = THREE.OneFactor;
  material.blendSrcAlpha = THREE.OneFactor;
  material.blendDstAlpha = THREE.OneFactor;
  material.transparent = true;
  material.needsUpdate = true;
  gl.setRenderTarget(target);
  gl.setClearColor(0x000000, 0);
  gl.clear();
  gl.autoClear = false;
  const ctx = gl.getContext() as WebGL2RenderingContext;
  // Drawn in bands, waiting for the graphics card every fifth of a second or so: it has the rest of
  // the computer to serve, and the system restarts it when one job takes too long.
  const BANDS = Math.max(1, Math.round((width * height) / 120_000));
  let pending = 0;
  let atOnce = 1;
  const settle = async () => {
    const since = performance.now();
    const sync = ctx.fenceSync(ctx.SYNC_GPU_COMMANDS_COMPLETE, 0)!;
    ctx.flush();
    while (ctx.clientWaitSync(sync, 0, 0) === ctx.TIMEOUT_EXPIRED) await new Promise((r) => setTimeout(r, 1));
    ctx.deleteSync(sync);
    if (ctx.isContextLost()) throw new Error("The graphics card stopped the render; try fewer samples.");
    const each = (performance.now() - since) / pending;
    atOnce = Math.max(1, Math.min(atOnce * 2, Math.floor(200 / Math.max(1, each))));
    pending = 0;
  };
  for (let s = 0; s < samples; s++) {
    material.uniforms.frame!.value = s + 2;
    for (let b = 0; b < BANDS; b++) {
      const y0 = Math.floor((height * b) / BANDS);
      target.scissorTest = true;
      target.scissor.set(0, y0, width, Math.floor((height * (b + 1)) / BANDS) - y0);
      gl.setRenderTarget(target);
      gl.render(stage, view);
      if (++pending >= atOnce) await settle();
    }
    onProgress?.((s + 1) / samples);
  }
  if (pending) await settle();
  const read = (i: number) => {
    const a = new Float32Array(width * height * 4);
    gl.readRenderTargetPixels(target, 0, 0, width, height, a, undefined, i);
    for (let k = 0; k < a.length; k++) a[k]! /= samples;
    return a;
  };
  const raw = denoise(read(0), read(1), read(2), width, height, samples);

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const out = canvas.getContext("2d")!;
  const img = out.createImageData(width, height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = ((height - 1 - y) * width + x) * 4;
      const o = (y * width + x) * 4;
      const a = Math.max(0, Math.min(1, raw[i + 3]!));
      if (a < 0.003) continue;
      const k = exposure / a;
      const c = neutral([raw[i]! * k, raw[i + 1]! * k, raw[i + 2]! * k]);
      // A shadow has no colour of its own; a little plum keeps it warm on every background.
      const lit = Math.min(1, (raw[i]! + raw[i + 1]! + raw[i + 2]!) / (a * 0.02));
      for (let j = 0; j < 3; j++) img.data[o + j] = Math.round(255 * Math.max(0, Math.min(1, srgb(Math.max(0, c[j]! * lit + SHADE[j]! * (1 - lit))))));
      // The shadow is light, and gone before the edge of the picture on every side.
      const e = Math.cbrt(Math.abs((x / width) * 2 - 1) ** 3 + Math.abs((y / height) * 2 - 1) ** 3);
      const t = Math.max(0, Math.min(1, (0.99 - e) / 0.42));
      img.data[o + 3] = Math.round(a * (lit + (1 - lit) * 0.74 * t * t * (3 - 2 * t)) * 255);
    }
  }
  out.putImageData(img, 0, 0);
  probe.dispose();
  target.dispose();
  gl.dispose();
  gl.forceContextLoss();
  return canvas;
}
