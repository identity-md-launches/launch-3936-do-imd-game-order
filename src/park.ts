import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { grassTexture, noiseTexture } from "./pixel";

/** World units are meters. The park spans -HALF..HALF on x and z. North is -z. */
export const HALF = 70;
const CELL = 0.5;
const N = Math.ceil((HALF * 2) / CELL);

export type AreaId = "meadow" | "grove" | "pond" | "agility" | "trampoline" | "boardwalk" | "rest";
export const AREA_NAMES: Record<AreaId, string> = {
  meadow: "Open meadow",
  grove: "Shady grove",
  pond: "Pond beach",
  agility: "Agility course",
  trampoline: "Trampoline pad",
  boardwalk: "Boardwalk",
  rest: "Rest area",
};

export interface Spot {
  x: number;
  z: number;
  y: number;
  area: AreaId;
  /** ground: free to wander. on: standing on something. inside: in a house or tunnel. */
  kind: "ground" | "on" | "inside";
  /** facing for "inside" spots, radians */
  face?: number;
}

export const SPAWN = new THREE.Vector3(0, 0, 22);

// Area geometry
const POND = { x: 40, z: -36, rx: 12, rz: 8 };
const BEACH = { x: 38, z: -33, rx: 19, rz: 15 };
const AGILITY = { x0: 24, x1: 56, z0: 16, z1: 46 };
const TRAMP = { x: 0, z: -44, half: 5 };
const REST = { x0: -56, x1: -24, z0: 18, z1: 46 };
const GROVE = { x: -38, z: -34, r: 22 };

function col(hex: number) {
  return new THREE.Color(hex);
}

/** A box geometry with a baked vertex color, translated and optionally rotated. */
export function cbox(w: number, h: number, d: number, color: number | THREE.Color, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) {
  const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
  const c = color instanceof THREE.Color ? color : col(color);
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    arr[i * 3] = c.r;
    arr[i * 3 + 1] = c.g;
    arr[i * 3 + 2] = c.b;
  }
  g.setAttribute("color", new THREE.BufferAttribute(arr, 3));
  g.deleteAttribute("uv");
  if (rx || ry || rz) g.rotateX(rx), g.rotateY(ry), g.rotateZ(rz);
  g.translate(x, y, z);
  return g;
}

export const flatMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });

export class Park {
  group = new THREE.Group();
  height = new Float32Array(N * N);
  blocked = new Uint8Array(N * N);
  bouncy = new Uint8Array(N * N);
  spots: Spot[] = [];
  special: Spot[] = [];
  boardwalk: THREE.Vector2[] = [];
  water!: THREE.Mesh;

  constructor() {
    this.buildGround();
    this.buildBoardwalk();
    this.buildPond();
    this.buildGrove();
    this.buildAgility();
    this.buildTrampoline();
    this.buildRest();
    this.buildFence();
    this.buildMeadowExtras();
    this.collectGroundSpots();
  }

  // ---------- grid helpers ----------
  idx(x: number, z: number) {
    const i = Math.floor((x + HALF) / CELL);
    const j = Math.floor((z + HALF) / CELL);
    if (i < 0 || j < 0 || i >= N || j >= N) return -1;
    return j * N + i;
  }
  heightAt(x: number, z: number) {
    const k = this.idx(x, z);
    return k < 0 ? 0 : this.height[k];
  }
  isBlocked(x: number, z: number) {
    if (Math.abs(x) > HALF - 2 || Math.abs(z) > HALF - 2) return true;
    const k = this.idx(x, z);
    return k < 0 || this.blocked[k] === 1;
  }
  isBouncy(x: number, z: number) {
    const k = this.idx(x, z);
    return k >= 0 && this.bouncy[k] === 1;
  }
  private stamp(x0: number, z0: number, x1: number, z1: number, fn: (x: number, z: number, k: number) => void) {
    for (let z = Math.min(z0, z1); z <= Math.max(z0, z1); z += CELL) {
      for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x += CELL) {
        const k = this.idx(x, z);
        if (k >= 0) fn(x, z, k);
      }
    }
  }
  private blockCircle(x: number, z: number, r: number) {
    this.stamp(x - r, z - r, x + r, z + r, (px, pz, k) => {
      if ((px - x) ** 2 + (pz - z) ** 2 <= r * r) this.blocked[k] = 1;
    });
  }
  /** Oriented rectangle stamp: local half sizes hw (x) and hd (z), rotation ry. */
  private stampRect(cx: number, cz: number, hw: number, hd: number, ry: number, fn: (lx: number, lz: number, k: number) => void) {
    const r = Math.hypot(hw, hd) + CELL;
    const c = Math.cos(ry), s = Math.sin(ry);
    this.stamp(cx - r, cz - r, cx + r, cz + r, (x, z, k) => {
      const dx = x - cx, dz = z - cz;
      const lx = dx * c - dz * s;
      const lz = dx * s + dz * c;
      if (Math.abs(lx) <= hw && Math.abs(lz) <= hd) fn(lx, lz, k);
    });
  }

  areaAt(x: number, z: number): AreaId {
    if (this.nearBoardwalk(x, z) < 2.2) return "boardwalk";
    if (((x - BEACH.x) / (BEACH.rx + 3)) ** 2 + ((z - BEACH.z) / (BEACH.rz + 3)) ** 2 < 1) return "pond";
    if (x > AGILITY.x0 && x < AGILITY.x1 && z > AGILITY.z0 && z < AGILITY.z1) return "agility";
    if (Math.abs(x - TRAMP.x) < TRAMP.half + 4 && Math.abs(z - TRAMP.z) < TRAMP.half + 4) return "trampoline";
    if (x > REST.x0 && x < REST.x1 && z > REST.z0 && z < REST.z1) return "rest";
    if ((x - GROVE.x) ** 2 + (z - GROVE.z) ** 2 < GROVE.r ** 2) return "grove";
    return "meadow";
  }

  nearBoardwalk(x: number, z: number) {
    let best = Infinity;
    const p = this.boardwalk;
    for (let i = 0; i < p.length; i += 2) {
      const d = (p[i].x - x) ** 2 + (p[i].y - z) ** 2;
      if (d < best) best = d;
    }
    return Math.sqrt(best);
  }

  // ---------- builders ----------
  private buildGround() {
    const g = new THREE.PlaneGeometry(HALF * 2 + 60, HALF * 2 + 60);
    g.rotateX(-Math.PI / 2);
    const tex = grassTexture();
    tex.repeat.set(50, 50);
    const ground = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: tex }));
    this.group.add(ground);

    // Darker shade under the grove
    const shade = new THREE.Mesh(new THREE.CircleGeometry(GROVE.r, 24), new THREE.MeshLambertMaterial({ color: 0x3f7a35, map: noiseTexture(0x3f7a35, 0x356b2d), polygonOffset: true, polygonOffsetFactor: -1 }));
    (shade.material as THREE.MeshLambertMaterial).map!.repeat.set(12, 12);
    shade.rotation.x = -Math.PI / 2;
    shade.position.set(GROVE.x, 0.01, GROVE.z);
    this.group.add(shade);

    // Rest area patio
    const patio = new THREE.Mesh(new THREE.PlaneGeometry(REST.x1 - REST.x0, REST.z1 - REST.z0), new THREE.MeshLambertMaterial({ map: noiseTexture(0xc9b48a, 0xb9a47a), polygonOffset: true, polygonOffsetFactor: -1 }));
    (patio.material as THREE.MeshLambertMaterial).map!.repeat.set(10, 10);
    patio.rotation.x = -Math.PI / 2;
    patio.position.set((REST.x0 + REST.x1) / 2, 0.015, (REST.z0 + REST.z1) / 2);
    this.group.add(patio);

    // Agility turf
    const turf = new THREE.Mesh(new THREE.PlaneGeometry(AGILITY.x1 - AGILITY.x0, AGILITY.z1 - AGILITY.z0), new THREE.MeshLambertMaterial({ map: noiseTexture(0x8fbf4a, 0x86b342), polygonOffset: true, polygonOffsetFactor: -1 }));
    (turf.material as THREE.MeshLambertMaterial).map!.repeat.set(10, 10);
    turf.rotation.x = -Math.PI / 2;
    turf.position.set((AGILITY.x0 + AGILITY.x1) / 2, 0.015, (AGILITY.z0 + AGILITY.z1) / 2);
    this.group.add(turf);
  }

  private buildBoardwalk() {
    const pts: THREE.Vector2[] = [];
    const M = 360;
    for (let i = 0; i < M; i++) {
      const t = (i / M) * Math.PI * 2;
      const c = Math.cos(t), s = Math.sin(t);
      const r = 60 + 2.6 * Math.sin(t * 7) + 1.4 * Math.sin(t * 3 + 1);
      const x = r * Math.sign(c) * Math.pow(Math.abs(c), 0.55);
      const z = r * Math.sign(s) * Math.pow(Math.abs(s), 0.55);
      pts.push(new THREE.Vector2(Math.max(-63, Math.min(63, x)), Math.max(-63, Math.min(63, z))));
    }
    // resample evenly
    const even: THREE.Vector2[] = [];
    let carry = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      const len = a.distanceTo(b);
      let d = carry;
      while (d < len) {
        even.push(a.clone().lerp(b, d / len));
        d += 0.7;
      }
      carry = d - len;
    }
    this.boardwalk = even;
    const plank = cbox(1, 1, 1, 0xffffff);
    const planks = new THREE.InstancedMesh(plank, flatMat, even.length);
    const posts = new THREE.InstancedMesh(cbox(0.18, 1, 0.18, 0x6b4a2b), flatMat, Math.ceil(even.length / 6) + 1);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const tmp = new THREE.Color();
    let pc = 0;
    for (let i = 0; i < even.length; i++) {
      const a = even[i], b = even[(i + 1) % even.length];
      const ang = Math.atan2(b.x - a.x, b.y - a.y);
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), ang);
      m.compose(new THREE.Vector3(a.x, 0.15, a.y), q, new THREE.Vector3(3, 0.3, 0.62));
      planks.setMatrixAt(i, m);
      tmp.setHex(i % 2 ? 0xa8794a : 0x9b6d40);
      planks.setColorAt(i, tmp);
      this.stamp(a.x - 1.6, a.y - 1.6, a.x + 1.6, a.y + 1.6, (x, z, k) => {
        if ((x - a.x) ** 2 + (z - a.y) ** 2 < 1.5 * 1.5) this.height[k] = Math.max(this.height[k], 0.3);
      });
      if (i % 6 === 0) {
        // railing post on the outer edge
        const ox = Math.cos(ang) * 1.5, oz = -Math.sin(ang) * 1.5;
        const outer = Math.hypot(a.x + ox, a.y + oz) > Math.hypot(a.x - ox, a.y - oz) ? 1 : -1;
        m.compose(new THREE.Vector3(a.x + ox * outer, 0.75, a.y + oz * outer), q, new THREE.Vector3(1, 1, 1));
        posts.setMatrixAt(pc++, m);
      }
    }
    posts.count = pc;
    this.group.add(planks, posts);
    for (let i = 0; i < even.length; i += 9) {
      this.special.push({ x: even[i].x, z: even[i].y, y: 0.3, area: "boardwalk", kind: "on" });
    }
  }

  private buildPond() {
    const sand = new THREE.Mesh(new THREE.CircleGeometry(1, 32), new THREE.MeshLambertMaterial({ map: noiseTexture(0xe8d08f, 0xdcc27f), polygonOffset: true, polygonOffsetFactor: -2 }));
    (sand.material as THREE.MeshLambertMaterial).map!.repeat.set(8, 8);
    sand.rotation.x = -Math.PI / 2;
    sand.scale.set(BEACH.rx, BEACH.rz, 1);
    sand.position.set(BEACH.x, 0.02, BEACH.z);
    const water = new THREE.Mesh(new THREE.CircleGeometry(1, 28), new THREE.MeshLambertMaterial({ map: noiseTexture(0x3d8fd1, 0x4a9ee0), polygonOffset: true, polygonOffsetFactor: -3 }));
    (water.material as THREE.MeshLambertMaterial).map!.repeat.set(6, 6);
    water.rotation.x = -Math.PI / 2;
    water.scale.set(POND.rx, POND.rz, 1);
    water.position.set(POND.x, 0.03, POND.z);
    this.water = water;
    this.group.add(sand, water);
    this.stamp(POND.x - POND.rx, POND.z - POND.rz, POND.x + POND.rx, POND.z + POND.rz, (x, z, k) => {
      if (((x - POND.x) / POND.rx) ** 2 + ((z - POND.z) / POND.rz) ** 2 < 0.97) this.blocked[k] = 1;
    });
    // reeds and rocks
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2 + 0.3;
      if (Math.sin(a) > 0.3) continue; // keep the south shore open as beach
      const x = POND.x + Math.cos(a) * (POND.rx + 0.3), z = POND.z + Math.sin(a) * (POND.rz + 0.3);
      if (i % 3 === 0) parts.push(cbox(0.9, 0.5, 0.7, 0x8a8f96, x, 0.25, z, a));
      else for (let r = 0; r < 3; r++) parts.push(cbox(0.12, 1.1 + r * 0.2, 0.12, 0x4f7f2a, x + r * 0.2 - 0.2, 0.55 + r * 0.1, z));
    }
    // a small dock-free sand castle and a beach ball for flavor
    parts.push(cbox(0.8, 0.4, 0.8, 0xd9b870, BEACH.x - 8, 0.2, BEACH.z + 10), cbox(0.4, 0.4, 0.4, 0xd9b870, BEACH.x - 8, 0.6, BEACH.z + 10));
    this.group.add(new THREE.Mesh(mergeGeometries(parts), flatMat));
    const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(0.35, 0), new THREE.MeshLambertMaterial({ color: 0xe8483f, flatShading: true }));
    ball.position.set(BEACH.x + 6, 0.35, BEACH.z + 11);
    this.group.add(ball);
  }

  private tree(x: number, z: number, s: number, parts: THREE.BufferGeometry[], leaf: number) {
    parts.push(cbox(0.5 * s, 2.4 * s, 0.5 * s, 0x6b4526, x, 1.2 * s, z));
    parts.push(cbox(3.2 * s, 1.6 * s, 3.2 * s, leaf, x, 3 * s, z));
    parts.push(cbox(2.2 * s, 1.2 * s, 2.2 * s, leaf === 0x2f7d32 ? 0x3a9140 : 0x4b9a3c, x, 4.2 * s, z, 0.4));
    this.blockCircle(x, z, 0.5 * s);
  }

  private buildGrove() {
    const parts: THREE.BufferGeometry[] = [];
    const rng = mulberry(7);
    let placed = 0;
    const pts: [number, number][] = [];
    for (let tries = 0; tries < 400 && placed < 34; tries++) {
      const a = rng() * Math.PI * 2, r = Math.sqrt(rng()) * (GROVE.r - 1.5);
      const x = GROVE.x + Math.cos(a) * r, z = GROVE.z + Math.sin(a) * r;
      if (pts.some(([px, pz]) => (px - x) ** 2 + (pz - z) ** 2 < 16)) continue;
      if (this.nearBoardwalk(x, z) < 3.5) continue;
      pts.push([x, z]);
      this.tree(x, z, 0.9 + rng() * 0.5, parts, rng() < 0.5 ? 0x2f7d32 : 0x3d8b37);
      placed++;
    }
    // logs and a bench in the shade
    parts.push(cbox(3, 0.5, 0.5, 0x7a5230, GROVE.x + 3, 0.25, GROVE.z + 2, 0.5));
    this.stampRect(GROVE.x + 3, GROVE.z + 2, 1.5, 0.3, 0.5, (_x, _z, k) => (this.height[k] = 0.5));
    this.special.push({ x: GROVE.x + 3, z: GROVE.z + 2, y: 0.5, area: "grove", kind: "on" });
    this.group.add(new THREE.Mesh(mergeGeometries(parts), flatMat));
  }

  private buildMeadowExtras() {
    const parts: THREE.BufferGeometry[] = [];
    const spots: [number, number][] = [[-14, 8], [16, -10], [-20, -12], [20, 6], [8, 36], [-10, 38], [52, -6], [-52, -2], [10, -26], [-22, 12]];
    for (const [x, z] of spots) this.tree(x, z, 1.1, parts, 0x3d8b37);
    // flower patches
    const rng = mulberry(3);
    for (let i = 0; i < 70; i++) {
      const x = (rng() - 0.5) * 100, z = (rng() - 0.5) * 100;
      if (this.areaAt(x, z) !== "meadow") continue;
      parts.push(cbox(0.2, 0.2, 0.2, [0xffffff, 0xf4d03f, 0xe86fa0][i % 3], x, 0.1, z));
    }
    this.group.add(new THREE.Mesh(mergeGeometries(parts), flatMat));
  }

  private buildAgility() {
    const parts: THREE.BufferGeometry[] = [];
    // A-frames: length 7 along local x, peak 1.6
    const aframes: [number, number, number][] = [[32, 22, 0], [48, 38, Math.PI / 2]];
    for (const [x, z, ry] of aframes) {
      const half = 3.5, peak = 1.6, ang = Math.atan2(peak, half), len = Math.hypot(half, peak);
      for (const side of [-1, 1]) {
        const g = cbox(len, 0.15, 1.3, side < 0 ? 0xe0603a : 0xf2c14e, 0, 0, 0, 0, 0, side * -ang);
        g.translate((side * half) / 2, peak / 2, 0);
        g.rotateY(ry);
        g.translate(x, 0, z);
        parts.push(g);
      }
      this.stampRect(x, z, half, 0.65, ry, (lx, _lz, k) => {
        this.height[k] = Math.max(this.height[k], peak * (1 - Math.abs(lx) / half) + 0.08);
      });
      const px = x, pz = z;
      this.special.push({ x: px, z: pz, y: peak + 0.08, area: "agility", kind: "on" });
    }
    // Dog walk: up 3, flat 5, down 3 along x
    {
      const x = 40, z = 42, h = 1.2;
      parts.push(cbox(5, 0.15, 0.9, 0x3e7cc4, x, h, z));
      const ang = Math.atan2(h, 3), len = Math.hypot(3, h);
      parts.push(cbox(len, 0.15, 0.9, 0xf2c14e, x - 4, h / 2, z, 0, 0, ang));
      parts.push(cbox(len, 0.15, 0.9, 0xf2c14e, x + 4, h / 2, z, 0, 0, -ang));
      for (const lx of [-2.3, 2.3]) parts.push(cbox(0.15, h, 0.15, 0x666666, x + lx, h / 2, z));
      this.stampRect(x, z, 5.5, 0.45, 0, (lx, _lz, k) => {
        const a = Math.abs(lx);
        this.height[k] = Math.max(this.height[k], (a <= 2.5 ? h : h * (1 - (a - 2.5) / 3)) + 0.08);
      });
      this.special.push({ x, z, y: h + 0.08, area: "agility", kind: "on" });
    }
    // Tunnels: open cylinders along local x
    const tunnels: [number, number, number, number][] = [[30, 32, 0, 0x7d4cc2], [44, 24, Math.PI / 3, 0x2fa36b], [52, 30, Math.PI / 2, 0xe0603a]];
    for (const [x, z, ry, color] of tunnels) {
      const g = new THREE.CylinderGeometry(0.75, 0.75, 5, 10, 1, true);
      const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide, flatShading: true }));
      m.rotation.set(0, ry, Math.PI / 2, "YXZ");
      m.position.set(x, 0.75, z);
      this.group.add(m);
      this.stampRect(x, z, 2.5, 0.8, ry, (_lx, _lz, k) => (this.blocked[k] = 1));
      for (const end of [-1, 1]) {
        const ex = x + Math.cos(ry) * end * 2, ez = z - Math.sin(ry) * end * 2;
        this.special.push({ x: ex, z: ez, y: 0, area: "agility", kind: "inside", face: ry + (end > 0 ? Math.PI / 2 : -Math.PI / 2) });
      }
    }
    // Jumps: two posts and a bar
    const jumps: [number, number, number][] = [[28, 40, 0], [36, 28, Math.PI / 2], [50, 18, 0.3], [27, 18, 0]];
    for (const [x, z, ry] of jumps) {
      const g = mergeGeometries([cbox(0.15, 1, 0.15, 0xffffff, 0, 0.5, -0.8), cbox(0.15, 1, 0.15, 0xffffff, 0, 0.5, 0.8), cbox(0.08, 0.08, 1.6, 0xe0603a, 0, 0.55, 0)]);
      g.rotateY(ry);
      g.translate(x, 0, z);
      parts.push(g);
    }
    // Weave poles
    for (let i = 0; i < 8; i++) {
      parts.push(cbox(0.1, 1.1, 0.1, i % 2 ? 0xf2c14e : 0x3e7cc4, 38 + i * 0.7, 0.55, 33));
      this.blockCircle(38 + i * 0.7, 33, 0.15);
    }
    // Pause table
    parts.push(cbox(1.4, 0.6, 1.4, 0x3e7cc4, 50, 0.3, 44));
    this.stampRect(50, 44, 0.7, 0.7, 0, (_x, _z, k) => (this.height[k] = 0.6));
    this.special.push({ x: 50, z: 44, y: 0.6, area: "agility", kind: "on" });
    this.group.add(new THREE.Mesh(mergeGeometries(parts), flatMat));
  }

  private buildTrampoline() {
    const { x, z, half } = TRAMP;
    const parts: THREE.BufferGeometry[] = [];
    parts.push(cbox(half * 2 + 1, 0.12, 0.5, 0x2f6fd6, x, 0.06, z - half - 0.25));
    parts.push(cbox(half * 2 + 1, 0.12, 0.5, 0x2f6fd6, x, 0.06, z + half + 0.25));
    parts.push(cbox(0.5, 0.12, half * 2, 0x2f6fd6, x - half - 0.25, 0.06, z));
    parts.push(cbox(0.5, 0.12, half * 2, 0x2f6fd6, x + half + 0.25, 0.06, z));
    this.group.add(new THREE.Mesh(mergeGeometries(parts), flatMat));
    const pad = new THREE.Mesh(new THREE.PlaneGeometry(half * 2, half * 2), new THREE.MeshLambertMaterial({ map: noiseTexture(0x26313d, 0x2c3947), polygonOffset: true, polygonOffsetFactor: -2 }));
    (pad.material as THREE.MeshLambertMaterial).map!.repeat.set(4, 4);
    pad.rotation.x = -Math.PI / 2;
    pad.position.set(x, 0.03, z);
    this.group.add(pad);
    this.stamp(x - half, z - half, x + half - 0.01, z + half - 0.01, (_x, _z, k) => (this.bouncy[k] = 1));
    for (let i = 0; i < 4; i++) this.special.push({ x: x - 2.5 + (i % 2) * 5, z: z - 2.5 + Math.floor(i / 2) * 5, y: 0, area: "trampoline", kind: "on" });
  }

  private buildRest() {
    const parts: THREE.BufferGeometry[] = [];
    const houseColors = [0xd94f3d, 0x3e7cc4, 0xf2c14e, 0x2fa36b, 0x9b59b6, 0xe67e22];
    for (let i = 0; i < 6; i++) {
      const x = REST.x0 + 4 + i * 5, z = REST.z1 - 4; // door faces north (-z)
      const c = houseColors[i];
      parts.push(cbox(2.2, 1.4, 0.15, c, x, 0.7, z + 1.05)); // back
      parts.push(cbox(0.15, 1.4, 2.2, c, x - 1.05, 0.7, z));
      parts.push(cbox(0.15, 1.4, 2.2, c, x + 1.05, 0.7, z));
      parts.push(cbox(1.7, 0.15, 2.5, 0x5a3b26, x - 0.6, 1.75, z, 0, 0, 0.6));
      parts.push(cbox(1.7, 0.15, 2.5, 0x5a3b26, x + 0.6, 1.75, z, 0, 0, -0.6));
      parts.push(cbox(1.9, 0.08, 1.9, 0xb08860, x, 0.04, z));
      parts.push(cbox(0.6, 0.12, 0.3, 0xffffff, x, 0.06, z - 1.6)); // food bowl
      this.stampRect(x, z, 1.15, 1.15, 0, (_x, _z, k) => (this.blocked[k] = 1));
      this.special.push({ x, z: z + 0.1, y: 0.08, area: "rest", kind: "inside", face: Math.PI });
      if (i % 2 === 0) this.special.push({ x, z: z - 2.4, y: 0, area: "rest", kind: "on" });
    }
    const tables: [number, number][] = [[-50, 24], [-42, 26], [-34, 22], [-28, 30], [-46, 33]];
    for (const [x, z] of tables) {
      parts.push(cbox(2.6, 0.12, 1.1, 0xa8794a, x, 0.8, z));
      parts.push(cbox(2.6, 0.1, 0.4, 0x9b6d40, x, 0.45, z - 0.95));
      parts.push(cbox(2.6, 0.1, 0.4, 0x9b6d40, x, 0.45, z + 0.95));
      for (const lx of [-1, 1]) parts.push(cbox(0.15, 0.8, 2.2, 0x6b4a2b, x + lx * 1.05, 0.4, z));
      this.stampRect(x, z, 1.3, 0.55, 0, (_x, _z, k) => (this.height[k] = 0.86));
      this.stampRect(x, z - 0.95, 1.3, 0.2, 0, (_x, _z, k) => (this.height[k] = 0.5));
      this.stampRect(x, z + 0.95, 1.3, 0.2, 0, (_x, _z, k) => (this.height[k] = 0.5));
      this.special.push({ x, z, y: 0.86, area: "rest", kind: "on" });
      this.special.push({ x: x + 0.8, z: z + 0.95, y: 0.5, area: "rest", kind: "on" });
    }
    // water fountain
    parts.push(cbox(0.6, 1, 0.6, 0x9aa4ad, -26, 0.5, 42));
    this.blockCircle(-26, 42, 0.4);
    this.group.add(new THREE.Mesh(mergeGeometries(parts), flatMat));
  }

  private buildFence() {
    const parts: THREE.BufferGeometry[] = [];
    const L = HALF - 1;
    for (const s of [-1, 1]) {
      parts.push(cbox(L * 2, 0.15, 0.15, 0xe8e0cf, 0, 0.9, s * L), cbox(L * 2, 0.15, 0.15, 0xe8e0cf, 0, 0.45, s * L));
      parts.push(cbox(0.15, 0.15, L * 2, 0xe8e0cf, s * L, 0.9, 0), cbox(0.15, 0.15, L * 2, 0xe8e0cf, s * L, 0.45, 0));
    }
    for (let t = -L; t <= L; t += 4) {
      for (const s of [-1, 1]) parts.push(cbox(0.25, 1.2, 0.25, 0xd8cfbb, t, 0.6, s * L), cbox(0.25, 1.2, 0.25, 0xd8cfbb, s * L, 0.6, t));
    }
    this.group.add(new THREE.Mesh(mergeGeometries(parts), flatMat));
    // hedges outside the fence
    const hedge = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ color: 0x2a6b2e }));
    for (const s of [-1, 1]) {
      const a = hedge.clone(); a.scale.set(L * 2 + 8, 2.2, 3); a.position.set(0, 1.1, s * (L + 3)); this.group.add(a);
      const b = hedge.clone(); b.scale.set(3, 2.2, L * 2 + 8); b.position.set(s * (L + 3), 1.1, 0); this.group.add(b);
    }
  }

  private collectGroundSpots() {
    const rng = mulberry(11);
    for (let i = 0; i < 6000 && this.spots.length < 1600; i++) {
      const x = (rng() - 0.5) * (HALF * 2 - 8), z = (rng() - 0.5) * (HALF * 2 - 8);
      if (this.isBlocked(x, z)) continue;
      // keep a clear margin around obstacles so wandering works
      let ok = true;
      for (const [dx, dz] of [[1.2, 0], [-1.2, 0], [0, 1.2], [0, -1.2]]) if (this.isBlocked(x + dx, z + dz)) ok = false;
      if (!ok) continue;
      const h = this.heightAt(x, z);
      const area = this.areaAt(x, z);
      if (h > 0.35) continue;
      if (this.isBouncy(x, z)) continue;
      this.spots.push({ x, z, y: h, area, kind: "ground" });
    }
  }

  /** Random walkable point, used for coins. */
  randomGround(rng: () => number, cx: number, cz: number, r: number): THREE.Vector3 | null {
    for (let i = 0; i < 60; i++) {
      const s = this.spots[Math.floor(rng() * this.spots.length)];
      if ((s.x - cx) ** 2 + (s.z - cz) ** 2 < r * r) return new THREE.Vector3(s.x, s.y, s.z);
    }
    return null;
  }
}

export function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
