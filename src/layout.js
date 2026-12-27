// The park's layout: where things stand, what is walkable, and where dogs may be placed.
// Plain JavaScript without three.js, so the game (src/park.ts) and the Node level checks
// (src/levelRules.js) work from the same numbers.

/** World units are meters. The park spans -HALF..HALF on x and z. North is -z. */
export const HALF = 70;
export const CELL = 0.5;
const N = Math.ceil((HALF * 2) / CELL);

export const SPAWN = { x: 0, z: 22 };
export const POND = { x: 40, z: -36, rx: 12, rz: 8 };
export const BEACH = { x: 38, z: -33, rx: 19, rz: 15 };
export const AGILITY = { x0: 24, x1: 56, z0: 16, z1: 46 };
export const TRAMP = { x: 0, z: -44, half: 5 };
export const REST = { x0: -56, x1: -24, z0: 18, z1: 46 };
export const GROVE = { x: -38, z: -34, r: 22 };

/** [x, z, ry] */
export const AFRAMES = [[32, 22, 0], [48, 38, Math.PI / 2]];
export const DOGWALK = { x: 40, z: 42 };
export const TUNNELS = [[30, 32, 0], [44, 24, Math.PI / 3], [52, 30, Math.PI / 2]];
export const JUMPS = [[28, 40, 0], [36, 28, Math.PI / 2], [50, 18, 0.3], [27, 18, 0]];
export const WEAVES = Array.from({ length: 8 }, (_, i) => [38 + i * 0.7, 33]);
export const PAUSE_TABLE = { x: 34, z: 37 };
export const HOUSES = Array.from({ length: 6 }, (_, i) => [REST.x0 + 8.5 + i * 4.2, REST.z1 - 4]);
export const TABLES = [[-50, 24], [-42, 26], [-34, 22], [-28, 30], [-46, 33]];
export const FOUNTAIN = { x: -26, z: 36 };
export const LOG = { x: GROVE.x + 3.6, z: GROVE.z + 1.7, ry: 0.5 };
const MEADOW_TREES = [[-14, 8], [16, -10], [-20, -12], [20, 6], [8, 36], [-10, 38], [52, -6], [-52, -2], [10, -26], [-22, 12]];

/** Closest two placement slots may be. Dogs keep further apart whenever there is room. */
const SLOT_GAP = 1.3;
/** Levels with at least this spread use the whole park. */
const WHOLE_PARK = 0.95;

const d2 = (a, b) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2;

export function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class ParkLayout {
  constructor() {
    this.height = new Float32Array(N * N);
    this.blocked = new Uint8Array(N * N);
    this.bouncy = new Uint8Array(N * N);
    /** ground places, used for free dogs and coins */
    this.spots = [];
    /** places on top of things and in doorways */
    this.special = [];
    this.trees = [];
    this.boardwalk = [];
    this.layBoardwalk();
    this.layPond();
    this.layGrove();
    this.layAgility();
    this.layTrampoline();
    this.layRest();
    for (const [x, z] of MEADOW_TREES) this.addTree(x, z, 1.1, 1);
    this.collectGroundSpots();
    this.slots = this.collectSlots();
  }

  // ---------- grid helpers ----------
  idx(x, z) {
    const i = Math.floor((x + HALF) / CELL);
    const j = Math.floor((z + HALF) / CELL);
    if (i < 0 || j < 0 || i >= N || j >= N) return -1;
    return j * N + i;
  }
  heightAt(x, z) {
    const k = this.idx(x, z);
    return k < 0 ? 0 : this.height[k];
  }
  isBlocked(x, z) {
    if (Math.abs(x) > HALF - 2 || Math.abs(z) > HALF - 2) return true;
    const k = this.idx(x, z);
    return k < 0 || this.blocked[k] === 1;
  }
  isBouncy(x, z) {
    const k = this.idx(x, z);
    return k >= 0 && this.bouncy[k] === 1;
  }
  stamp(x0, z0, x1, z1, fn) {
    for (let z = Math.min(z0, z1); z <= Math.max(z0, z1); z += CELL) {
      for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x += CELL) {
        const k = this.idx(x, z);
        if (k >= 0) fn(x, z, k);
      }
    }
  }
  blockCircle(x, z, r) {
    this.stamp(x - r, z - r, x + r, z + r, (px, pz, k) => {
      if ((px - x) ** 2 + (pz - z) ** 2 <= r * r) this.blocked[k] = 1;
    });
  }
  /** Oriented rectangle stamp: local half sizes hw (x) and hd (z), rotation ry. */
  stampRect(cx, cz, hw, hd, ry, fn) {
    const r = Math.hypot(hw, hd) + CELL;
    const c = Math.cos(ry), s = Math.sin(ry);
    this.stamp(cx - r, cz - r, cx + r, cz + r, (x, z, k) => {
      const dx = x - cx, dz = z - cz;
      const lx = dx * c - dz * s;
      const lz = dx * s + dz * c;
      if (Math.abs(lx) <= hw && Math.abs(lz) <= hd) fn(lx, lz, k);
    });
  }

  areaAt(x, z) {
    if (this.nearBoardwalk(x, z) < 2.2) return "boardwalk";
    if (((x - BEACH.x) / (BEACH.rx + 3)) ** 2 + ((z - BEACH.z) / (BEACH.rz + 3)) ** 2 < 1) return "pond";
    if (x > AGILITY.x0 && x < AGILITY.x1 && z > AGILITY.z0 && z < AGILITY.z1) return "agility";
    if (Math.abs(x - TRAMP.x) < TRAMP.half + 4 && Math.abs(z - TRAMP.z) < TRAMP.half + 4) return "trampoline";
    if (x > REST.x0 && x < REST.x1 && z > REST.z0 && z < REST.z1) return "rest";
    if ((x - GROVE.x) ** 2 + (z - GROVE.z) ** 2 < GROVE.r ** 2) return "grove";
    return "meadow";
  }

  nearBoardwalk(x, z) {
    let best = Infinity;
    const p = this.boardwalk;
    for (let i = 0; i < p.length; i += 2) {
      const d = (p[i].x - x) ** 2 + (p[i].z - z) ** 2;
      if (d < best) best = d;
    }
    return Math.sqrt(best);
  }

  // ---------- areas ----------
  layBoardwalk() {
    const pts = [];
    const M = 360;
    for (let i = 0; i < M; i++) {
      const t = (i / M) * Math.PI * 2;
      const c = Math.cos(t), s = Math.sin(t);
      const r = 60 + 2.6 * Math.sin(t * 7) + 1.4 * Math.sin(t * 3 + 1);
      const x = r * Math.sign(c) * Math.pow(Math.abs(c), 0.55);
      const z = r * Math.sign(s) * Math.pow(Math.abs(s), 0.55);
      pts.push({ x: Math.max(-63, Math.min(63, x)), z: Math.max(-63, Math.min(63, z)) });
    }
    // resample evenly
    const even = this.boardwalk;
    let carry = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      let d = carry;
      while (d < len) {
        even.push({ x: a.x + ((b.x - a.x) * d) / len, z: a.z + ((b.z - a.z) * d) / len });
        d += 0.7;
      }
      carry = d - len;
    }
    for (const a of even) {
      this.stamp(a.x - 1.6, a.z - 1.6, a.x + 1.6, a.z + 1.6, (x, z, k) => {
        if ((x - a.x) ** 2 + (z - a.z) ** 2 < 1.5 * 1.5) this.height[k] = Math.max(this.height[k], 0.3);
      });
    }
    for (let i = 0; i < even.length; i += 9) {
      this.special.push({ x: even[i].x, z: even[i].z, y: 0.3, area: "boardwalk", kind: "on" });
    }
  }

  layPond() {
    this.stamp(POND.x - POND.rx, POND.z - POND.rz, POND.x + POND.rx, POND.z + POND.rz, (x, z, k) => {
      if (((x - POND.x) / POND.rx) ** 2 + ((z - POND.z) / POND.rz) ** 2 < 0.97) this.blocked[k] = 1;
    });
  }

  addTree(x, z, s, kind) {
    this.trees.push({ x, z, s, kind });
    this.blockCircle(x, z, 0.5 * s);
  }

  layGrove() {
    const rng = mulberry(7);
    const pts = [];
    for (let tries = 0; tries < 400 && pts.length < 34; tries++) {
      const a = rng() * Math.PI * 2, r = Math.sqrt(rng()) * (GROVE.r - 1.5);
      const x = GROVE.x + Math.cos(a) * r, z = GROVE.z + Math.sin(a) * r;
      if (pts.some(([px, pz]) => (px - x) ** 2 + (pz - z) ** 2 < 16)) continue;
      if (this.nearBoardwalk(x, z) < 3.5) continue;
      pts.push([x, z]);
      this.addTree(x, z, 0.9 + rng() * 0.5, rng() < 0.5 ? 0 : 1);
    }
    this.stampRect(LOG.x, LOG.z, 1.5, 0.3, LOG.ry, (_x, _z, k) => (this.height[k] = 0.5));
    this.special.push({ x: LOG.x, z: LOG.z, y: 0.5, area: "grove", kind: "on" });
  }

  layAgility() {
    for (const [x, z, ry] of AFRAMES) {
      const half = 3.5, peak = 1.6;
      this.stampRect(x, z, half, 0.65, ry, (lx, _lz, k) => {
        this.height[k] = Math.max(this.height[k], peak * (1 - Math.abs(lx) / half) + 0.08);
      });
      this.special.push({ x, z, y: peak + 0.08, area: "agility", kind: "on" });
    }
    // Dog walk: up 3, flat 5, down 3 along x
    const h = 1.2;
    this.stampRect(DOGWALK.x, DOGWALK.z, 5.5, 0.45, 0, (lx, _lz, k) => {
      const a = Math.abs(lx);
      this.height[k] = Math.max(this.height[k], (a <= 2.5 ? h : h * (1 - (a - 2.5) / 3)) + 0.08);
    });
    this.special.push({ x: DOGWALK.x, z: DOGWALK.z, y: h + 0.08, area: "agility", kind: "on" });
    // Tunnels: open along local x, a dog waits in each mouth
    for (const [x, z, ry] of TUNNELS) {
      this.stampRect(x, z, 2.5, 0.8, ry, (_lx, _lz, k) => (this.blocked[k] = 1));
      for (const end of [-1, 1]) {
        const ox = Math.cos(ry) * end, oz = -Math.sin(ry) * end;
        this.special.push({ x: x + ox * 2.4, z: z + oz * 2.4, y: 0, area: "agility", kind: "door", face: Math.atan2(ox, oz) });
      }
    }
    for (const [x, z] of WEAVES) this.blockCircle(x, z, 0.15);
    this.stampRect(PAUSE_TABLE.x, PAUSE_TABLE.z, 0.7, 0.7, 0, (_x, _z, k) => (this.height[k] = 0.6));
    this.special.push({ x: PAUSE_TABLE.x, z: PAUSE_TABLE.z, y: 0.6, area: "agility", kind: "on" });
  }

  layTrampoline() {
    const { x, z, half } = TRAMP;
    this.stamp(x - half, z - half, x + half - 0.01, z + half - 0.01, (_x, _z, k) => (this.bouncy[k] = 1));
    for (let i = 0; i < 4; i++) this.special.push({ x: x - 2.5 + (i % 2) * 5, z: z - 2.5 + Math.floor(i / 2) * 5, y: 0, area: "trampoline", kind: "on" });
  }

  layRest() {
    HOUSES.forEach(([x, z], i) => {
      // the doorway faces north (-z)
      this.stampRect(x, z, 1.15, 1.15, 0, (_x, _z, k) => (this.blocked[k] = 1));
      this.special.push({ x, z: z - 1, y: 0.08, area: "rest", kind: "door", face: Math.PI });
      if (i % 2 === 0) this.special.push({ x, z: z - 2.6, y: 0, area: "rest", kind: "on" });
    });
    for (const [x, z] of TABLES) {
      this.stampRect(x, z, 1.3, 0.55, 0, (_x, _z, k) => (this.height[k] = 0.86));
      this.stampRect(x, z - 0.95, 1.3, 0.2, 0, (_x, _z, k) => (this.height[k] = 0.5));
      this.stampRect(x, z + 0.95, 1.3, 0.2, 0, (_x, _z, k) => (this.height[k] = 0.5));
      this.special.push({ x, z, y: 0.86, area: "rest", kind: "on" });
      this.special.push({ x: x + 0.8, z: z + 0.95, y: 0.5, area: "rest", kind: "on" });
    }
    this.blockCircle(FOUNTAIN.x, FOUNTAIN.z, 0.4);
  }

  // ---------- places for dogs and coins ----------
  collectGroundSpots() {
    const rng = mulberry(11);
    for (let i = 0; i < 12000 && this.spots.length < 3200; i++) {
      const x = (rng() - 0.5) * (HALF * 2 - 8), z = (rng() - 0.5) * (HALF * 2 - 8);
      if (this.isBlocked(x, z)) continue;
      // keep a clear margin around obstacles so wandering works
      let ok = true;
      for (const [dx, dz] of [[1.2, 0], [-1.2, 0], [0, 1.2], [0, -1.2]]) if (this.isBlocked(x + dx, z + dz)) ok = false;
      if (!ok) continue;
      const h = this.heightAt(x, z);
      if (h > 0.35) continue;
      if (this.isBouncy(x, z)) continue;
      this.spots.push({ x, z, y: h, area: this.areaAt(x, z), kind: "ground" });
    }
  }

  /** One fixed set of dog places, no two closer than SLOT_GAP, so any subset of it can be used together. */
  collectSlots() {
    const slots = [];
    for (const s of [...this.special, ...this.spots]) {
      if (d2(s, SPAWN) <= 25) continue;
      const gap = s.kind === "ground" ? SLOT_GAP : 1.2;
      if (slots.every((o) => d2(o, s) >= gap * gap)) slots.push(s);
    }
    return slots;
  }

  /** How many dogs the listed areas can hold. Without a list: the whole park. */
  capacity(areas) {
    return this.slots.filter((s) => !areas || areas.includes(s.area)).length;
  }

  /**
   * Picks places for lv.dogs dogs. Below spread 0.95 they share one round region of the park; from
   * 0.95 up every allowed area gets dogs first and the rest fall anywhere. Every level the checks
   * accept (dogs <= capacity) gets exactly lv.dogs places.
   */
  placeDogs(lv, rng) {
    const pool = this.slots.filter((s) => !lv.areas || lv.areas.includes(s.area));
    const whole = lv.spread >= WHOLE_PARK;
    let center = { x: 0, z: 0 }, radius = HALF * 1.5, region = pool;
    if (!whole && pool.length) {
      radius = 8 + 30 * lv.spread;
      const reach = 18 + 70 * lv.spread, lim = HALF - 6 - radius;
      const fits = pool.filter((s) => d2(s, SPAWN) <= reach * reach && Math.abs(s.x) <= lim && Math.abs(s.z) <= lim);
      const from = fits.length ? fits : pool;
      const c = from[Math.floor(rng() * from.length)];
      center = { x: c.x, z: c.z };
      const inside = () => pool.filter((s) => d2(s, center) <= radius * radius);
      // a region with too few places grows until it has room
      const want = Math.min(pool.length, lv.dogs * 2);
      for (region = inside(); region.length < want; region = inside()) radius += 2;
    }
    const mixed = shuffle([...region], rng);
    const chosen = [];
    const fill = (list, limit, gaps) => {
      for (const gap of gaps)
        for (const s of list) {
          if (chosen.length >= Math.min(limit, lv.dogs)) return;
          if (!chosen.includes(s) && chosen.every((c) => d2(c, s) > gap * gap)) chosen.push(s);
        }
    };
    // about a third of the dogs stand on things or use a doorway
    fill(mixed.filter((s) => s.kind === "door"), Math.ceil(lv.dogs * 0.1), [2]);
    if (whole) {
      const areas = [...new Set(mixed.map((s) => s.area))];
      const share = Math.max(1, Math.floor(lv.dogs / (2 * areas.length)));
      for (const a of areas) {
        const have = chosen.filter((s) => s.area === a).length;
        fill(mixed.filter((s) => s.area === a), Math.min(lv.dogs, chosen.length + Math.max(0, share - have)), [3.2, 0]);
      }
    }
    const raised = chosen.filter((s) => s.kind !== "ground").length;
    fill(mixed.filter((s) => s.kind === "on"), chosen.length + Math.max(0, Math.round(lv.dogs * 0.3) - raised), [2]);
    fill(mixed.filter((s) => s.kind === "ground"), lv.dogs, [3.2, 1.9]);
    fill(mixed, lv.dogs, [0]);
    return { spots: chosen, center, radius };
  }
}

function shuffle(a, rng) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

let shared = null;
/** Capacity of the shipped park, worked out once. */
export function dogCapacity(areas) {
  shared ??= new ParkLayout();
  return shared.capacity(areas);
}
