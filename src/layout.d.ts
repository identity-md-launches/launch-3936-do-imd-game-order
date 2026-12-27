export type AreaId = "meadow" | "grove" | "pond" | "agility" | "trampoline" | "boardwalk" | "rest";
export interface Spot {
  x: number;
  z: number;
  y: number;
  area: AreaId;
  /** ground: free to wander. on: standing on something. door: walks in and out of a house or tunnel. */
  kind: "ground" | "on" | "door";
  /** for "door" spots, the direction out of the doorway in radians */
  face?: number;
}
export interface Placement {
  dogs: number;
  spread: number;
  areas?: AreaId[];
}
type Turned = [x: number, z: number, ry: number];
type Point = [x: number, z: number];

export declare const HALF: number;
export declare const SPAWN: { x: number; z: number };
export declare const POND: { x: number; z: number; rx: number; rz: number };
export declare const BEACH: { x: number; z: number; rx: number; rz: number };
export declare const AGILITY: { x0: number; x1: number; z0: number; z1: number };
export declare const REST: { x0: number; x1: number; z0: number; z1: number };
export declare const TRAMP: { x: number; z: number; half: number };
export declare const GROVE: { x: number; z: number; r: number };
export declare const AFRAMES: Turned[];
export declare const TUNNELS: Turned[];
export declare const JUMPS: Turned[];
export declare const WEAVES: Point[];
export declare const HOUSES: Point[];
export declare const TABLES: Point[];
export declare const DOGWALK: { x: number; z: number };
export declare const PAUSE_TABLE: { x: number; z: number };
export declare const FOUNTAIN: { x: number; z: number };
export declare const LOG: { x: number; z: number; ry: number };

export declare function mulberry(seed: number): () => number;
export declare function dogCapacity(areas?: AreaId[]): number;
export declare class ParkLayout {
  spots: Spot[];
  special: Spot[];
  slots: Spot[];
  trees: { x: number; z: number; s: number; kind: number }[];
  boardwalk: { x: number; z: number }[];
  heightAt(x: number, z: number): number;
  isBlocked(x: number, z: number): boolean;
  isBouncy(x: number, z: number): boolean;
  areaAt(x: number, z: number): AreaId;
  capacity(areas?: AreaId[]): number;
  placeDogs(lv: Placement, rng: () => number): { spots: Spot[]; center: { x: number; z: number }; radius: number };
}
