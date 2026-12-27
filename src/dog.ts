import * as THREE from "three";
import breedList from "./breeds.json";
import type { AreaId, Spot } from "./layout.js";
import { model, paintMat } from "./models";
import type { Park } from "./park";
import { pipTexture } from "./pixel";

/** Shared with tools/blender/build_models.py, which models one set of parts per breed and color. */
interface Breed {
  id: string;
  name: string;
  size: number; // overall scale
  len: number; // body length
  h: number; // body height
  leg: number; // leg length
  colors: string[][]; // color variants: [main, accent]
  snout: number;
  fluffy?: boolean;
  pitch: number; // bark pitch
}
const BREEDS: Breed[] = breedList;
/** Breeds small enough to turn around in a tunnel or a dog house. */
const SMALL = BREEDS.filter((b) => b.size * b.len < 0.8);
/** Half the length of the path through a doorway; 0.54 m around home is about 10 square feet. */
const DOOR_STEP = 0.52;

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
    const breeds = home.kind === "door" ? SMALL : BREEDS;
    this.breed = breeds[Math.floor(rng() * breeds.length)];
    this.name = NAMES[nameIndex % NAMES.length];
    const b = this.breed;
    const tag = `dog_${b.id}_${Math.floor(rng() * b.colors.length)}`;
    const s = b.size * (0.9 + rng() * 0.2);
    const L = b.len, H = b.h, W = H * 0.85, leg = b.leg;
    this.dims = { leg, h: H, len: L, s };
    const part = (name: string) => new THREE.Mesh(model(name), paintMat);

    this.rig.add(part(`${tag}_torso`));
    for (let i = 0; i < 4; i++) {
      const g = new THREE.Group();
      g.position.set((i % 2 ? 1 : -1) * (W / 2 - 0.07), leg, (i < 2 ? 1 : -1) * (L / 2 - 0.1));
      g.add(part(`${tag}_${i < 2 ? "front" : "back"}`));
      this.legs.push(g);
      this.rig.add(g);
    }

    const hs = 0.34 + (b.fluffy ? 0.06 : 0);
    this.head.position.set(0, leg + H * 0.85, L / 2 + 0.02);
    this.head.add(part(`${tag}_head`));
    this.tongue = part("dog_tongue");
    this.tongue.position.set(0, -0.015, 0.28 + b.snout * 0.8);
    this.tongue.visible = false;
    this.head.add(this.tongue);
    this.rig.add(this.head);

    this.tail.position.set(0, leg + H * 0.85, -L / 2);
    this.tail.add(part(`${tag}_tail`));
    this.rig.add(this.tail);

    // collar: shown once petted
    this.collar = part("dog_collar");
    this.collar.position.set(0, -0.03, 0.02);
    this.collar.scale.setScalar(b.fluffy ? 1.12 : 1);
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
    if (home.kind === "door") this.doorTarget(1);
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
    if (k === "door") {
      // in through the doorway, a rest inside, and out again
      if (initial || r < 0.6) {
        this.doorTarget(initial || this.alongDoor() < 0 ? 1 : -1);
        return this.setState("walk", 4);
      }
      if (r < 0.75) return this.setState("sit", 1 + this.rng() * 2);
      if (r < 0.85) return this.setState("lie", 2 + this.rng() * 2);
      if (r < 0.92) return this.setState("bark", 0.6);
      return this.setState("shake", 0.7);
    }
    if (initial) return this.setState(r < 0.3 ? "sit" : r < 0.5 ? "lie" : "idle", 1 + this.rng() * 3);
    if (free && r < 0.3) {
      const a = this.rng() * Math.PI * 2, d = Math.sqrt(this.rng()) * this.wander;
      const tx = this.home.x + Math.cos(a) * d, tz = this.home.z + Math.sin(a) * d;
      if (!this.envPark?.isBlocked(tx, tz)) {
        this.target.set(tx, tz);
        // a run is a few quick laps around home, a walk goes to one place
        const run = this.rng() < 0.35 * this.speed;
        this.lap = run ? a : null;
        return this.setState(run ? "run" : "walk", run ? 1.2 + this.rng() : 4);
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
  /** angle around home while running laps */
  private lap: number | null = null;

  /** Distance out of the doorway: positive outside, negative inside. */
  private alongDoor() {
    const f = this.home.face ?? 0, p = this.root.position;
    return (p.x - this.home.x) * Math.sin(f) + (p.z - this.home.z) * Math.cos(f);
  }
  private doorTarget(side: 1 | -1) {
    const f = this.home.face ?? 0;
    this.target.set(this.home.x + Math.sin(f) * DOOR_STEP * side, this.home.z + Math.cos(f) * DOOR_STEP * side);
  }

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
        if (run && this.lap !== null) {
          const r = this.wander * 0.85;
          this.lap += (sp / r) * dt;
          this.target.set(this.home.x + Math.cos(this.lap) * r, this.home.z + Math.sin(this.lap) * r);
        }
        const dx = this.target.x - pos.x, dz = this.target.y - pos.z;
        const d = Math.hypot(dx, dz);
        if (!run && d < 0.08) {
          this.setState("idle", 1 + this.rng() * 2);
          break;
        }
        const step = Math.min(1, (sp * dt) / Math.max(d, 0.001));
        const nx = pos.x + dx * step, nz = pos.z + dz * step;
        if (this.home.kind !== "door" && env.park.isBlocked(nx, nz)) this.setState("idle", 1);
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

    // resting in a doorway, a dog turns to look out
    if (this.home.kind === "door" && faceTarget === null && st !== "spin") faceTarget = this.home.face ?? 0;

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
    const kind = this.home.kind;
    const ground = kind === "ground" ? env.park.heightAt(pos.x, pos.z) : kind === "door" && this.alongDoor() > 0.15 ? 0 : this.home.y;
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
