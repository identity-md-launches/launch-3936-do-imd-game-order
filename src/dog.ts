import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { cbox, flatMat, Park, Spot, AreaId } from "./park";
import { pipTexture } from "./pixel";

type Ear = "up" | "flop" | "long" | "big";
type Tail = "up" | "curl" | "stub" | "long";
type Pattern = "solid" | "spots" | "saddle" | "belly" | "mask" | "tri" | "patches";

interface Breed {
  name: string;
  size: number; // overall scale
  len: number; // body length
  h: number; // body height
  leg: number; // leg length
  colors: number[][]; // color variants: [main, accent]
  pattern: Pattern;
  ear: Ear;
  tail: Tail;
  snout: number;
  fluffy?: boolean;
  pitch: number; // bark pitch
}

const BREEDS: Breed[] = [
  { name: "Corgi", size: 0.8, len: 0.95, h: 0.4, leg: 0.18, colors: [[0xd9893b, 0xffffff], [0x2b2b2b, 0xd9893b]], pattern: "belly", ear: "up", tail: "stub", snout: 0.16, pitch: 1.3 },
  { name: "Labrador", size: 1.1, len: 0.95, h: 0.45, leg: 0.42, colors: [[0x1f1f1f, 0x1f1f1f], [0xe6c27a, 0xe6c27a], [0x5c3a21, 0x5c3a21]], pattern: "solid", ear: "flop", tail: "long", snout: 0.2, pitch: 0.85 },
  { name: "Dalmatian", size: 1.1, len: 0.95, h: 0.42, leg: 0.48, colors: [[0xf5f5f0, 0x1c1c1c]], pattern: "spots", ear: "flop", tail: "long", snout: 0.2, pitch: 0.9 },
  { name: "Husky", size: 1.05, len: 0.95, h: 0.45, leg: 0.44, colors: [[0x6d7480, 0xffffff], [0x3a3a3a, 0xffffff], [0xb5653a, 0xffffff]], pattern: "belly", ear: "up", tail: "curl", snout: 0.2, pitch: 0.95 },
  { name: "Poodle", size: 0.95, len: 0.8, h: 0.42, leg: 0.48, colors: [[0xf3e6cf, 0xf3e6cf], [0xd08a4a, 0xd08a4a], [0x222222, 0x222222]], pattern: "solid", ear: "long", tail: "up", snout: 0.2, fluffy: true, pitch: 1.1 },
  { name: "Dachshund", size: 0.75, len: 1.25, h: 0.36, leg: 0.15, colors: [[0x8a4b22, 0x8a4b22], [0x1c1c1c, 0xb5733a]], pattern: "mask", ear: "long", tail: "long", snout: 0.24, pitch: 1.35 },
  { name: "Beagle", size: 0.85, len: 0.9, h: 0.42, leg: 0.3, colors: [[0xffffff, 0x2b2b2b]], pattern: "tri", ear: "long", tail: "up", snout: 0.18, pitch: 1.15 },
  { name: "Shepherd", size: 1.15, len: 1.0, h: 0.46, leg: 0.46, colors: [[0xb87a3d, 0x222222]], pattern: "saddle", ear: "up", tail: "long", snout: 0.24, pitch: 0.8 },
  { name: "Pug", size: 0.7, len: 0.75, h: 0.45, leg: 0.22, colors: [[0xd8b98a, 0x2a2a2a], [0x2a2a2a, 0x2a2a2a]], pattern: "mask", ear: "flop", tail: "curl", snout: 0.06, pitch: 1.4 },
  { name: "Great Dane", size: 1.5, len: 0.9, h: 0.42, leg: 0.6, colors: [[0x7d8796, 0x7d8796], [0xc9a06a, 0x2a2a2a]], pattern: "mask", ear: "flop", tail: "long", snout: 0.24, pitch: 0.6 },
  { name: "Chihuahua", size: 0.5, len: 0.75, h: 0.38, leg: 0.3, colors: [[0xd9a56a, 0xf5e2c4], [0x2b2b2b, 0xd9a56a]], pattern: "belly", ear: "big", tail: "up", snout: 0.1, pitch: 1.8 },
  { name: "Golden Retriever", size: 1.1, len: 0.95, h: 0.46, leg: 0.42, colors: [[0xe0a84f, 0xf2cf8a]], pattern: "belly", ear: "flop", tail: "long", snout: 0.2, fluffy: true, pitch: 0.85 },
  { name: "Shiba", size: 0.85, len: 0.85, h: 0.42, leg: 0.32, colors: [[0xd06a2e, 0xfaf0e0]], pattern: "belly", ear: "up", tail: "curl", snout: 0.16, pitch: 1.2 },
  { name: "Mountain Dog", size: 1.3, len: 0.95, h: 0.5, leg: 0.42, colors: [[0x1e1e1e, 0xffffff]], pattern: "tri", ear: "flop", tail: "long", snout: 0.2, fluffy: true, pitch: 0.7 },
  { name: "Spotted Mix", size: 0.95, len: 0.9, h: 0.42, leg: 0.34, colors: [[0xffffff, 0x8a5a33], [0xf0e0c8, 0x2b2b2b]], pattern: "patches", ear: "flop", tail: "up", snout: 0.18, pitch: 1.05 },
];

const NAMES = ["Biscuit", "Pepper", "Mochi", "Waffles", "Juniper", "Pickle", "Noodle", "Scout", "Maple", "Rocket", "Bean", "Ziggy", "Olive", "Tater", "Pretzel", "Dottie", "Bruno", "Hazel", "Clover", "Nacho", "Pip", "Rosie", "Gus", "Lulu", "Moose", "Peanut", "Sunny", "Tofu", "Winnie", "Ollie", "Fig", "Sprout", "Button", "Cosmo", "Daisy", "Echo", "Fudge", "Ginger", "Honey", "Iggy", "Jellybean", "Kiwi", "Luna", "Marble", "Nugget", "Oreo", "Pudding", "Quincy", "Rusty", "Sage", "Toast", "Umber", "Velvet", "Wally", "Yoshi", "Zuzu", "Bramble", "Cinnamon", "Dumpling", "Ember", "Frankie", "Gizmo", "Hopper", "Indie", "Jasper", "Kona", "Lemon", "Muffin", "Nova", "Otis", "Pancake", "Ripley", "Sprinkles", "Truffle", "Wiggles", "Barley", "Cocoa", "Dash"];

type State = "idle" | "sit" | "lie" | "walk" | "run" | "jump" | "bark" | "shake" | "play" | "lick" | "dance" | "spin";

const pipMat = () => new THREE.SpriteMaterial({ transparent: true, depthTest: false });

export interface DogEnv {
  player: THREE.Vector3;
  park: Park;
  time: number;
  onBark: (dog: Dog) => void;
  onBounce: (dog: Dog) => void;
}

export class Dog {
  root = new THREE.Group();
  rig = new THREE.Group();
  head = new THREE.Group();
  tail = new THREE.Group();
  legs: THREE.Group[] = [];
  tongue: THREE.Mesh;
  collar: THREE.Mesh;
  shadow: THREE.Mesh;
  hitbox: THREE.Mesh;
  pips: THREE.Sprite;
  breed: Breed;
  name: string;
  home: Spot;
  area: AreaId;
  taps = 0;
  petted = false;
  state: State = "idle";
  stateT = 0;
  stateDur = 2;
  heading = 0;
  target = new THREE.Vector2();
  jumpY = 0;
  vy = 0;
  wagSpeed = 8;
  dims: { leg: number; h: number; len: number; s: number };
  private rng: () => number;
  private wander: number;
  private speed: number;

  constructor(home: Spot, rng: () => number, wander: number, speed: number, nameIndex: number) {
    this.rng = rng;
    this.home = home;
    this.area = home.area;
    this.wander = home.kind === "ground" ? wander : 0;
    this.speed = speed;
    this.breed = BREEDS[Math.floor(rng() * BREEDS.length)];
    this.name = NAMES[nameIndex % NAMES.length];
    const b = this.breed;
    const [main, accent] = b.colors[Math.floor(rng() * b.colors.length)];
    const s = b.size * (0.9 + rng() * 0.2);
    const L = b.len, H = b.h, W = H * 0.85, leg = b.leg;
    this.dims = { leg, h: H, len: L, s };
    const fl = b.fluffy ? 0.06 : 0;

    // torso with pattern
    const torso: THREE.BufferGeometry[] = [cbox(W + fl, H + fl, L + fl, main, 0, leg + H / 2, 0)];
    if (b.pattern === "spots") {
      for (let i = 0; i < 10; i++) {
        const side = rng() < 0.5 ? -1 : 1;
        if (rng() < 0.4) torso.push(cbox(0.1, 0.02, 0.1, accent, (rng() - 0.5) * W * 0.8, leg + H + 0.005, (rng() - 0.5) * L * 0.85));
        else torso.push(cbox(0.02, 0.09, 0.09, accent, side * (W / 2 + 0.005), leg + H * (0.25 + rng() * 0.6), (rng() - 0.5) * L * 0.85));
      }
    } else if (b.pattern === "saddle" || b.pattern === "tri") {
      torso.push(cbox(W + 0.02, H * 0.45, L * 0.7, b.pattern === "tri" ? (main === 0xffffff ? 0x2b2b2b : main) : accent, 0, leg + H * 0.8, -L * 0.08));
      if (b.pattern === "tri") torso.push(cbox(W * 0.7, H * 0.6, 0.04, 0xffffff, 0, leg + H * 0.45, L / 2 + 0.01));
      if (b.pattern === "tri") torso.push(cbox(W + 0.02, H * 0.25, L * 0.2, 0xb5733a, 0, leg + H * 0.5, L * 0.38));
    } else if (b.pattern === "belly") {
      torso.push(cbox(W * 0.75, 0.04, L * 0.8, accent, 0, leg - 0.005, 0));
      torso.push(cbox(W * 0.7, H * 0.7, 0.04, accent, 0, leg + H * 0.4, L / 2 + fl / 2 + 0.01));
    } else if (b.pattern === "patches") {
      torso.push(cbox(W + 0.02, H * 0.6, L * 0.35, accent, 0, leg + H * 0.65, -L * 0.2));
      torso.push(cbox(0.02, H * 0.4, L * 0.25, accent, W / 2 + 0.01, leg + H * 0.5, L * 0.2));
    }
    const torsoMesh = new THREE.Mesh(mergeGeometries(torso), flatMat);
    this.rig.add(torsoMesh);

    // legs
    const legColor = b.pattern === "tri" || b.pattern === "belly" ? accent : main;
    for (let i = 0; i < 4; i++) {
      const g = new THREE.Group();
      const lx = (i % 2 ? 1 : -1) * (W / 2 - 0.07), lz = (i < 2 ? 1 : -1) * (L / 2 - 0.1);
      g.position.set(lx, leg, lz);
      const lg = mergeGeometries([cbox(0.12, leg + 0.04, 0.12, i < 2 ? legColor : main, 0, -leg / 2 + 0.02, 0), cbox(0.13, 0.05, 0.15, legColor, 0, -leg + 0.025, 0.02)]);
      g.add(new THREE.Mesh(lg, flatMat));
      this.legs.push(g);
      this.rig.add(g);
    }

    // head
    const hs = 0.34 + fl, hy = leg + H * 0.85, hz = L / 2 + 0.02;
    this.head.position.set(0, hy, hz);
    const headParts: THREE.BufferGeometry[] = [cbox(hs, hs, hs, main, 0, 0.14, 0.12)];
    const snoutColor = b.pattern === "mask" ? 0x2a2a2a : b.pattern === "belly" || b.pattern === "tri" ? accent : main;
    const sl = b.snout;
    headParts.push(cbox(hs * 0.55, hs * 0.42, sl + 0.02, snoutColor, 0, 0.06, 0.12 + hs / 2 + sl / 2));
    headParts.push(cbox(0.08, 0.06, 0.04, 0x111111, 0, 0.12, 0.12 + hs / 2 + sl + 0.02));
    for (const side of [-1, 1]) {
      headParts.push(cbox(0.06, 0.06, 0.02, 0x111111, side * hs * 0.27, 0.2, 0.12 + hs / 2 + 0.005));
      headParts.push(cbox(0.02, 0.02, 0.01, 0xffffff, side * hs * 0.27 + 0.015, 0.215, 0.12 + hs / 2 + 0.016));
      const earC = b.pattern === "tri" || b.pattern === "mask" ? (b.pattern === "mask" ? 0x2a2a2a : 0x8a5a33) : main;
      if (b.ear === "up") headParts.push(cbox(0.1, 0.16, 0.06, earC, side * hs * 0.32, 0.14 + hs / 2 + 0.08, 0.08), cbox(0.05, 0.08, 0.065, 0xf0a0a0, side * hs * 0.32, 0.14 + hs / 2 + 0.06, 0.085));
      else if (b.ear === "big") headParts.push(cbox(0.14, 0.24, 0.05, earC, side * (hs * 0.42), 0.14 + hs / 2 + 0.1, 0.08, 0, 0, side * -0.4));
      else {
        const eh = b.ear === "long" ? 0.3 : 0.2;
        headParts.push(cbox(0.06, eh, 0.14, b.ear === "long" && b.fluffy ? main : earC, side * (hs / 2 + 0.03), 0.14 + hs / 2 - eh / 2 + 0.02, 0.08));
      }
    }
    if (b.fluffy) headParts.push(cbox(hs * 0.8, 0.1, hs * 0.7, main, 0, 0.14 + hs / 2 + 0.05, 0.1));
    this.head.add(new THREE.Mesh(mergeGeometries(headParts), flatMat));
    this.tongue = new THREE.Mesh(cbox(0.08, 0.02, 0.12, 0xf07a90, 0, -0.03, 0.12 + hs / 2 + sl - 0.02), flatMat);
    this.tongue.visible = false;
    this.head.add(this.tongue);
    this.rig.add(this.head);

    // tail
    this.tail.position.set(0, leg + H * 0.85, -L / 2);
    let tg: THREE.BufferGeometry;
    if (b.tail === "stub") tg = cbox(0.1, 0.1, 0.1, main, 0, 0, -0.04);
    else if (b.tail === "curl") tg = mergeGeometries([cbox(0.1, 0.22, 0.1, main, 0, 0.1, -0.03), cbox(0.1, 0.1, 0.16, accent, 0, 0.22, 0.04)]);
    else if (b.tail === "up") tg = cbox(0.08, 0.08, 0.3, b.fluffy ? main : main, 0, 0.1, -0.13, 0, 0.9);
    else tg = mergeGeometries([cbox(0.08, 0.08, 0.42, main, 0, 0.06, -0.2, 0, 0.35), cbox(0.085, 0.085, 0.1, accent, 0, 0.13, -0.4, 0, 0.35)]);
    this.tail.add(new THREE.Mesh(tg, flatMat));
    this.rig.add(this.tail);

    // collar: shown once petted
    this.collar = new THREE.Mesh(cbox(hs * 0.75, 0.07, hs * 0.75, 0xff4f86, 0, -0.04, 0.1), flatMat);
    this.collar.visible = false;
    this.head.add(this.collar);

    this.rig.scale.setScalar(s);
    this.root.add(this.rig);

    this.shadow = new THREE.Mesh(new THREE.CircleGeometry(0.5, 8), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22, depthWrite: false }));
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.scale.set(Math.max(W, 0.4) * s * 1.6, (L + 0.3) * s * 1.2, 1);
    this.shadow.position.y = 0.04;
    this.root.add(this.shadow);

    const hb = new THREE.Mesh(new THREE.BoxGeometry(Math.max(0.9, W * s * 1.8), Math.max(0.9, (leg + H + hs) * s * 1.2), Math.max(1, (L + 0.5) * s * 1.3)), new THREE.MeshBasicMaterial({ visible: false }));
    hb.position.y = Math.max(0.45, ((leg + H + hs) * s * 1.2) / 2);
    hb.userData.dog = this;
    this.hitbox = hb;
    this.root.add(hb);

    this.pips = new THREE.Sprite(pipMat());
    this.pips.visible = false;
    this.pips.position.y = (leg + H + hs + 0.45) * s + 0.2;
    this.root.add(this.pips);

    this.root.position.set(home.x, home.y, home.z);
    this.heading = home.face ?? rng() * Math.PI * 2;
    this.root.rotation.y = this.heading;
    this.target.set(home.x, home.z);
    this.pick(true);
  }

  get pitch() {
    return this.breed.pitch / Math.sqrt(this.dims.s / this.breed.size);
  }

  setPips(total: number, show: boolean) {
    this.pips.visible = show && !this.petted;
    if (!this.pips.visible) return;
    const mat = this.pips.material as THREE.SpriteMaterial;
    const tex = pipTexture(this.taps, total);
    if (mat.map !== tex) {
      mat.map = tex;
      mat.needsUpdate = true;
    }
    this.pips.scale.set(0.32 * total, 0.32, 1);
  }

  /** Returns true when this tap finished the petting. */
  tap(total: number) {
    if (this.petted) return false;
    this.taps++;
    this.setState("lick", 0.7);
    if (this.taps >= total) {
      this.petted = true;
      this.collar.visible = true;
      this.pips.visible = false;
      this.setState("dance", 1.8);
      this.wagSpeed = 22;
      return true;
    }
    return false;
  }

  private setState(s: State, dur: number) {
    this.state = s;
    this.stateT = 0;
    this.stateDur = dur;
    this.tongue.visible = s === "lick" || s === "dance" || s === "play" || (s === "idle" && this.rng() < 0.4);
  }

  private pick(initial = false) {
    const r = this.rng();
    const free = this.wander > 0;
    const k = this.home.kind;
    if (this.area === "trampoline" && r < 0.55) return this.setState("jump", 0.9);
    if (k === "inside") {
      if (r < 0.35) return this.setState("lie", 3 + this.rng() * 4);
      if (r < 0.6) return this.setState("sit", 2 + this.rng() * 3);
      if (r < 0.75) return this.setState("bark", 0.6);
      if (r < 0.85) return this.setState("shake", 0.7);
      return this.setState("idle", 1.5 + this.rng() * 2);
    }
    if (initial) return this.setState(r < 0.3 ? "sit" : r < 0.5 ? "lie" : "idle", 1 + this.rng() * 3);
    if (free && r < 0.3) {
      const a = this.rng() * Math.PI * 2, d = Math.sqrt(this.rng()) * this.wander;
      const tx = this.home.x + Math.cos(a) * d, tz = this.home.z + Math.sin(a) * d;
      if (!this.envPark?.isBlocked(tx, tz)) {
        this.target.set(tx, tz);
        return this.setState(this.rng() < 0.35 * this.speed ? "run" : "walk", 4);
      }
    }
    if (r < 0.42) return this.setState("sit", 2 + this.rng() * 3);
    if (r < 0.52) return this.setState("lie", 3 + this.rng() * 4);
    if (r < 0.6) return this.setState("bark", 0.6);
    if (r < 0.67) return this.setState("shake", 0.7);
    if (r < 0.75 && k !== "on") return this.setState("jump", 0.7);
    if (r < 0.83) return this.setState(this.rng() < 0.5 ? "play" : "spin", 1.6);
    return this.setState("idle", 1.5 + this.rng() * 2.5);
  }
  private envPark: Park | null = null;

  update(dt: number, env: DogEnv) {
    this.envPark = env.park;
    this.stateT += dt;
    const t = env.time + this.home.x;
    const pos = this.root.position;
    const dxp = env.player.x - pos.x, dzp = env.player.z - pos.z;
    const pd = Math.hypot(dxp, dzp);

    // greet a nearby player with kisses, sometimes
    if (!this.petted && pd < 2.6 && (this.state === "idle" || this.state === "sit" || this.state === "walk") && this.rng() < dt * 0.8) this.setState("lick", 1.4);

    if (this.stateT > this.stateDur) this.pick();

    // reset pose
    const rig = this.rig;
    let bob = 0, tilt = 0, roll = 0, spin = 0, lower = 0;
    let legSwing = 0, legSpeed = 0;
    let headYaw = Math.sin(t * 0.7) * 0.3, headPitch = 0, headRoll = 0;
    let wag = 0.5, wagSpeed = this.wagSpeed;
    let backFold = 0, frontFold = 0;
    let faceTarget: number | null = null;
    const st = this.state, p = this.stateT / this.stateDur;

    switch (st) {
      case "walk":
      case "run": {
        const run = st === "run";
        const sp = (run ? 2.6 : 1.1) * this.speed;
        const dx = this.target.x - pos.x, dz = this.target.y - pos.z;
        const d = Math.hypot(dx, dz);
        if (d < 0.08) {
          this.setState("idle", 1 + this.rng() * 2);
          break;
        }
        const step = Math.min(d, sp * dt);
        const nx = pos.x + (dx / d) * step, nz = pos.z + (dz / d) * step;
        if (env.park.isBlocked(nx, nz)) this.setState("idle", 1);
        else (pos.x = nx), (pos.z = nz);
        faceTarget = Math.atan2(dx, dz);
        legSwing = run ? 0.9 : 0.5;
        legSpeed = run ? 18 : 10;
        bob = Math.abs(Math.sin(t * legSpeed)) * (run ? 0.06 : 0.02);
        headYaw = 0;
        wagSpeed *= 1.3;
        break;
      }
      case "sit":
        tilt = -0.5;
        backFold = 1.2;
        frontFold = -0.5;
        lower = this.dims.leg * 0.35;
        headPitch = -0.35;
        break;
      case "lie":
        lower = this.dims.leg * 0.85;
        
        headPitch = -0.1;
        wag = 0.2;
        break;
      case "bark": {
        if (this.stateT < dt * 1.5 || (this.stateT > 0.3 && this.stateT - dt <= 0.3)) env.onBark(this);
        headPitch = 0.35 * Math.abs(Math.sin(this.stateT * 20));
        headYaw = 0;
        break;
      }
      case "shake":
        headRoll = Math.sin(this.stateT * 40) * 0.5 * (1 - p);
        roll = Math.sin(this.stateT * 40) * 0.08 * (1 - p);
        break;
      case "play":
        tilt = 0.35; // play bow
        frontFold = -0.9;
        lower = 0.02;
        headPitch = 0.3;
        wagSpeed *= 1.8;
        wag = 0.8;
        faceTarget = Math.atan2(dxp, dzp);
        break;
      case "spin":
        spin = p * Math.PI * 2;
        legSwing = 0.6;
        legSpeed = 16;
        break;
      case "lick":
        faceTarget = Math.atan2(dxp, dzp);
        headPitch = 0.25 + Math.sin(this.stateT * 18) * 0.12;
        headYaw = 0;
        wagSpeed *= 2;
        wag = 0.9;
        frontFold = Math.sin(this.stateT * 9) > 0.6 ? -0.4 : 0;
        break;
      case "jump":
        if (this.stateT < dt * 1.5 && this.jumpY <= 0) {
          const big = this.area === "trampoline";
          this.vy = big ? 7 : 3.5;
          if (big) env.onBounce(this);
        }
        legSwing = 0.3;
        legSpeed = 6;
        break;
      case "dance":
        spin = Math.sin(this.stateT * 6) * 1.2;
        bob = Math.abs(Math.sin(this.stateT * 12)) * 0.25;
        legSwing = 0.8;
        legSpeed = 20;
        wag = 1;
        wagSpeed = 30;
        headPitch = 0.4;
        faceTarget = Math.atan2(dxp, dzp);
        break;
      default:
        break;
    }

    if (faceTarget !== null) {
      let diff = faceTarget - this.heading;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      this.heading += diff * Math.min(1, dt * 8);
    }

    // vertical: ground and jumps
    if (this.vy !== 0 || this.jumpY > 0) {
      this.vy -= 18 * dt;
      this.jumpY += this.vy * dt;
      if (this.jumpY <= 0) {
        this.jumpY = 0;
        this.vy = 0;
      }
    }
    const ground = this.home.kind === "ground" ? env.park.heightAt(pos.x, pos.z) : this.home.y;
    pos.y = ground + this.jumpY;
    this.shadow.position.y = 0.04 - this.jumpY;
    this.root.rotation.y = this.heading + spin;

    rig.position.y = bob - lower * this.dims.s;
    rig.rotation.set(tilt * 0.5, 0, roll);
    const sw = Math.sin(t * legSpeed) * legSwing;
    this.legs[0].rotation.x = frontFold + sw;
    this.legs[1].rotation.x = frontFold - sw;
    this.legs[2].rotation.x = backFold - sw;
    this.legs[3].rotation.x = backFold + sw;
    if (st === "lie") {
      this.legs[2].rotation.x = 1.4;
      this.legs[3].rotation.x = 1.4;
      this.legs[0].rotation.x = -1.4;
      this.legs[1].rotation.x = -1.4;
    }
    if (st === "sit") {
      this.legs[2].rotation.x = -1.3;
      this.legs[3].rotation.x = -1.3;
    }
    this.head.rotation.set(-headPitch - tilt * 0.3, headYaw, headRoll);
    this.tail.rotation.set(0.15, Math.sin(t * wagSpeed) * wag, 0);
  }
}
