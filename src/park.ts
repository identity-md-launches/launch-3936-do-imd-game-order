import * as THREE from "three";
import { grassTexture, noiseTexture } from "./pixel";
import { AFRAMES, AGILITY, BEACH, DOGWALK, FOUNTAIN, GROVE, HALF, HOUSES, JUMPS, LOG, mulberry, ParkLayout, PAUSE_TABLE, POND, REST, TABLES, TRAMP, TUNNELS, WEAVES } from "./layout.js";
import type { AreaId } from "./layout.js";
import { model, paintMat, placed, Placed } from "./models";

export const AREA_NAMES: Record<AreaId, string> = {
  meadow: "Open meadow",
  grove: "Shady grove",
  pond: "Pond beach",
  agility: "Agility course",
  trampoline: "Trampoline pad",
  boardwalk: "Boardwalk",
  rest: "Rest area",
};

/** The visible park: Blender models set out on the shared layout, over pixel textured ground. */
export class Park extends ParkLayout {
  group = new THREE.Group();
  water!: THREE.Mesh;

  constructor() {
    super();
    this.buildGround();
    this.buildBoardwalk();
    this.buildPond();
    this.buildTrampoline();
    this.buildEdge();
    this.group.add(placed(this.props()));
  }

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
    const even = this.boardwalk;
    const planks = new THREE.InstancedMesh(model("plank"), paintMat, even.length);
    const posts = new THREE.InstancedMesh(model("boardwalk_post"), paintMat, Math.ceil(even.length / 6) + 1);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
    const tmp = new THREE.Color();
    let pc = 0;
    for (let i = 0; i < even.length; i++) {
      const a = even[i], b = even[(i + 1) % even.length];
      const ang = Math.atan2(b.x - a.x, b.z - a.z);
      q.setFromAxisAngle(up, ang);
      m.compose(new THREE.Vector3(a.x, 0, a.z), q, one);
      planks.setMatrixAt(i, m);
      tmp.setHex(i % 2 ? 0xa8794a : 0x9b6d40);
      planks.setColorAt(i, tmp);
      if (i % 6 === 0) {
        // railing post on the outer edge
        const ox = Math.cos(ang) * 1.5, oz = -Math.sin(ang) * 1.5;
        const outer = Math.hypot(a.x + ox, a.z + oz) > Math.hypot(a.x - ox, a.z - oz) ? 1 : -1;
        m.compose(new THREE.Vector3(a.x + ox * outer, 0, a.z + oz * outer), q, one);
        posts.setMatrixAt(pc++, m);
      }
    }
    posts.count = pc;
    this.group.add(planks, posts);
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
  }

  private buildTrampoline() {
    const { x, z, half } = TRAMP;
    const pad = new THREE.Mesh(new THREE.PlaneGeometry(half * 2, half * 2), new THREE.MeshLambertMaterial({ map: noiseTexture(0x26313d, 0x2c3947) }));
    (pad.material as THREE.MeshLambertMaterial).map!.repeat.set(4, 4);
    pad.rotation.x = -Math.PI / 2;
    pad.position.set(x, 0.05, z);
    this.group.add(pad);
  }

  /** Fence and hedge sections around the park. */
  private buildEdge() {
    const run = (name: string, at: number, length: number, section: number) => {
      const n = Math.round(length / section);
      const mesh = new THREE.InstancedMesh(model(name), paintMat, n * 4);
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
      const step = length / n, stretch = new THREE.Vector3(step / section, 1, 1);
      for (let side = 0; side < 4; side++) {
        q.setFromAxisAngle(up, (side * Math.PI) / 2);
        for (let i = 0; i < n; i++) {
          const p = new THREE.Vector3(-length / 2 + step * (i + 0.5), 0, -at).applyQuaternion(q);
          mesh.setMatrixAt(side * n + i, m.compose(p, q, stretch));
        }
      }
      this.group.add(mesh);
    };
    run("fence", HALF - 1, HALF * 2 - 2, 4);
    run("hedge", HALF + 2, HALF * 2 + 6, 6);
  }

  /** Everything that stands still, as [model, x, z, turn, scale]. */
  private props() {
    const out: Placed[] = [];
    this.trees.forEach((t, i) => out.push([`tree_${t.kind}_${i % 2}`, t.x, t.z, i * 1.7, t.s]));
    out.push(["log", LOG.x, LOG.z, LOG.ry]);
    // reeds and rocks; the south shore stays open as beach
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2 + 0.3;
      if (Math.sin(a) > 0.3) continue;
      out.push([i % 3 === 0 ? "rock" : "reeds", POND.x + Math.cos(a) * (POND.rx + 0.3), POND.z + Math.sin(a) * (POND.rz + 0.3), a]);
    }
    out.push(["sandcastle", BEACH.x - 8, BEACH.z + 10], ["beach_ball", BEACH.x + 6, BEACH.z + 11]);
    for (const [x, z, ry] of AFRAMES) out.push(["aframe", x, z, ry]);
    out.push(["dog_walk", DOGWALK.x, DOGWALK.z], ["pause_table", PAUSE_TABLE.x, PAUSE_TABLE.z]);
    TUNNELS.forEach(([x, z, ry], i) => out.push([`tunnel_${i}`, x, z, ry]));
    for (const [x, z, ry] of JUMPS) out.push(["jump", x, z, ry]);
    for (const [x, z] of WEAVES) out.push(["weave_pole", x, z]);
    out.push(["trampoline_frame", TRAMP.x, TRAMP.z]);
    HOUSES.forEach(([x, z], i) => out.push([`dog_house_${i}`, x, z], ["bowl", x + 0.95, z - 1.5]));
    for (const [x, z] of TABLES) out.push(["picnic_table", x, z]);
    out.push(["fountain", FOUNTAIN.x, FOUNTAIN.z]);
    const rng = mulberry(3);
    for (let i = 0; i < 70; i++) {
      const x = (rng() - 0.5) * 100, z = (rng() - 0.5) * 100;
      if (this.areaAt(x, z) === "meadow") out.push([`flower_${i % 3}`, x, z, i]);
    }
    return out;
  }
}
