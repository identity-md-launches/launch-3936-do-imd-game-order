import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

/** Every model is made in Blender by tools/blender/build_models.py and painted with vertex colors. */
const FILES = ["models/dogs.glb", "models/park.glb"];
const models = new Map<string, THREE.BufferGeometry>();

export const paintMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });

export async function loadModels() {
  const loader = new GLTFLoader();
  const files = await Promise.all(FILES.map((f) => loader.loadAsync(f)));
  for (const f of files)
    f.scene.traverse((o) => {
      if (o instanceof THREE.Mesh) models.set(o.name, o.geometry as THREE.BufferGeometry);
    });
}

/** Shared geometry of one Blender object, with its origin where the object is placed or turned. */
export function model(name: string) {
  const g = models.get(name);
  if (!g) throw new Error(`Model "${name}" is missing from ${FILES.join(" and ")}`);
  return g;
}

export type Placed = [name: string, x: number, z: number, turn?: number, scale?: number];

/** Many still models as one mesh, so the whole set costs one draw call. */
export function placed(list: Placed[]) {
  const m = new THREE.Matrix4();
  const parts = list.map(([name, x, z, turn = 0, scale = 1]) => model(name).clone().applyMatrix4(m.makeRotationY(turn).scale(new THREE.Vector3(scale, scale, scale)).setPosition(x, 0, z)));
  return new THREE.Mesh(mergeGeometries(parts), paintMat);
}
