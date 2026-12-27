import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { cbox, flatMat, Park, SPAWN } from "./park";

export interface MoveInput {
  x: number; // strafe -1..1
  y: number; // forward -1..1
  run: boolean;
  jump: boolean;
}

export class Player {
  root = new THREE.Group();
  body = new THREE.Group();
  armL = new THREE.Group();
  armR = new THREE.Group();
  legL = new THREE.Group();
  legR = new THREE.Group();
  vel = new THREE.Vector3();
  heading = Math.PI;
  grounded = true;
  petAnim = 0;
  private walkT = 0;
  private wasBouncy = false;
  onBounce: () => void = () => {};
  onJump: () => void = () => {};

  constructor() {
    const skin = 0xe0a878, shirt = 0x2f8fd0, pants = 0x34495e, hair = 0x5a3a22;
    this.body.add(new THREE.Mesh(mergeGeometries([
      cbox(0.5, 0.55, 0.3, shirt, 0, 1.05, 0),
      cbox(0.4, 0.4, 0.38, skin, 0, 1.55, 0),
      cbox(0.44, 0.14, 0.42, hair, 0, 1.78, -0.01),
      cbox(0.44, 0.3, 0.1, hair, 0, 1.62, -0.18),
      cbox(0.06, 0.06, 0.02, 0x1a1a1a, -0.09, 1.57, 0.2),
      cbox(0.06, 0.06, 0.02, 0x1a1a1a, 0.09, 1.57, 0.2),
      cbox(0.14, 0.03, 0.02, 0xb5584a, 0, 1.45, 0.2),
      cbox(0.5, 0.1, 0.32, 0xffd23f, 0, 0.82, 0),
    ]), flatMat));
    const limb = (g: THREE.Group, x: number, y: number, color: number, len: number, hand?: number) => {
      g.position.set(x, y, 0);
      const parts = [cbox(0.16, len, 0.18, color, 0, -len / 2, 0)];
      if (hand) parts.push(cbox(0.15, 0.12, 0.17, hand, 0, -len - 0.04, 0));
      g.add(new THREE.Mesh(mergeGeometries(parts), flatMat));
      this.body.add(g);
    };
    limb(this.armL, -0.34, 1.3, shirt, 0.42, skin);
    limb(this.armR, 0.34, 1.3, shirt, 0.42, skin);
    limb(this.legL, -0.13, 0.78, pants, 0.7, 0x7a3b2a);
    limb(this.legR, 0.13, 0.78, pants, 0.7, 0x7a3b2a);
    this.root.add(this.body);
    const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.42, 8), new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.25, depthWrite: false }));
    shadow.rotation.x = -Math.PI / 2;
    shadow.name = "shadow";
    this.root.add(shadow);
    this.reset();
  }

  reset() {
    this.root.position.copy(SPAWN);
    this.vel.set(0, 0, 0);
    this.heading = Math.PI;
    this.grounded = true;
  }

  update(dt: number, input: MoveInput, camYaw: number, park: Park) {
    const pos = this.root.position;
    // camera-relative movement: forward is away from the camera
    const fx = -Math.sin(camYaw), fz = -Math.cos(camYaw);
    const rx = Math.cos(camYaw), rz = -Math.sin(camYaw);
    let mx = fx * input.y + rx * input.x, mz = fz * input.y + rz * input.x;
    const mag = Math.hypot(mx, mz);
    if (mag > 1) (mx /= mag), (mz /= mag);
    const speed = input.run ? 10 : 6.5;
    const tx = mx * speed, tz = mz * speed;
    const accel = this.grounded ? 14 : 5;
    this.vel.x += (tx - this.vel.x) * Math.min(1, accel * dt);
    this.vel.z += (tz - this.vel.z) * Math.min(1, accel * dt);
    if (mag > 0.1) {
      const target = Math.atan2(mx, mz);
      let d = target - this.heading;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      this.heading += d * Math.min(1, dt * 12);
    }

    const ground = park.heightAt(pos.x, pos.z);
    // horizontal move with axis sliding; a ledge higher than a step blocks unless airborne above it
    const tryMove = (nx: number, nz: number) => {
      if (park.isBlocked(nx, nz)) return false;
      const h = park.heightAt(nx, nz);
      if (h - pos.y > 0.45) return false;
      return true;
    };
    const nx = pos.x + this.vel.x * dt, nz = pos.z + this.vel.z * dt;
    if (tryMove(nx, nz)) (pos.x = nx), (pos.z = nz);
    else if (tryMove(nx, pos.z)) (pos.x = nx), (this.vel.z = 0);
    else if (tryMove(pos.x, nz)) (pos.z = nz), (this.vel.x = 0);
    else this.vel.x = this.vel.z = 0;

    // vertical
    const g2 = park.heightAt(pos.x, pos.z);
    const bouncy = park.isBouncy(pos.x, pos.z);
    if (this.grounded) {
      if (input.jump) {
        this.vel.y = 7.5;
        this.grounded = false;
        this.onJump();
      } else if (bouncy) {
        this.vel.y = input.jump ? 14 : 11;
        this.grounded = false;
        this.onBounce();
      } else if (g2 < pos.y - 0.5) {
        this.grounded = false; // walked off a ledge
      } else pos.y = g2;
    }
    if (!this.grounded) {
      this.vel.y -= 22 * dt;
      pos.y += this.vel.y * dt;
      if (pos.y <= g2 && this.vel.y <= 0) {
        pos.y = g2;
        this.vel.y = 0;
        this.grounded = true;
        if (bouncy && !this.wasBouncy) {
          // keep bouncing on the pad
          this.vel.y = input.jump ? 14 : 11;
          this.grounded = false;
          this.onBounce();
        }
      }
    }
    this.wasBouncy = false;
    void ground;

    // animation
    const moving = Math.hypot(this.vel.x, this.vel.z);
    this.walkT += dt * (4 + moving * 1.6);
    const sw = this.grounded ? Math.sin(this.walkT) * Math.min(1, moving / 6) * 0.8 : 0.5;
    this.legL.rotation.x = sw;
    this.legR.rotation.x = -sw;
    this.armL.rotation.x = -sw * 0.8;
    this.armR.rotation.x = sw * 0.8;
    if (!this.grounded) {
      this.armL.rotation.z = -0.9;
      this.armR.rotation.z = 0.9;
    } else {
      this.armL.rotation.z = 0;
      this.armR.rotation.z = 0;
    }
    if (this.petAnim > 0) {
      this.petAnim -= dt;
      this.armR.rotation.x = -1.3 + Math.sin(this.petAnim * 30) * 0.25;
      this.armL.rotation.x = -1.1 - Math.sin(this.petAnim * 30) * 0.25;
    }
    this.root.rotation.y = this.heading;
    const shadow = this.root.getObjectByName("shadow")!;
    shadow.position.y = g2 - pos.y + 0.05;
  }

  faceToward(x: number, z: number) {
    this.heading = Math.atan2(x - this.root.position.x, z - this.root.position.z);
    this.petAnim = 0.35;
  }
}
