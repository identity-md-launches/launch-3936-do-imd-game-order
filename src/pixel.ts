import * as THREE from "three";

function canvasTex(c: HTMLCanvasElement) {
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function hex(n: number) {
  return "#" + n.toString(16).padStart(6, "0");
}

export function noiseTexture(a: number, b: number, size = 16) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  g.fillStyle = hex(a);
  g.fillRect(0, 0, size, size);
  g.fillStyle = hex(b);
  let s = 12345;
  for (let i = 0; i < size * size * 0.35; i++) {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    const x = s % size;
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    g.fillRect(x, s % size, 1, 1);
  }
  const t = canvasTex(c);
  t.userData.base = a;
  return t;
}

export function grassTexture() {
  const size = 16;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  g.fillStyle = "#5fa548";
  g.fillRect(0, 0, size, size);
  const shades = ["#559a40", "#6bb352", "#4e8f3b"];
  let s = 99;
  for (let i = 0; i < 90; i++) {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    const x = s % size;
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    const y = s % size;
    g.fillStyle = shades[i % 3];
    g.fillRect(x, y, 1, i % 7 === 0 ? 2 : 1);
  }
  const t = canvasTex(c);
  t.userData.base = 0x5fa548;
  return t;
}

const HEART = ["0110110", "1111111", "1111111", "0111110", "0011100", "0001000"];

function drawHeart(g: CanvasRenderingContext2D, ox: number, oy: number, fill: string, edge: string) {
  for (let y = 0; y < HEART.length; y++)
    for (let x = 0; x < 7; x++)
      if (HEART[y][x] === "1") {
        const border = y === 0 || x === 0 || x === 6 || HEART[y - 1]?.[x] !== "1" || HEART[y + 1]?.[x] !== "1" || HEART[y][x - 1] !== "1" || HEART[y][x + 1] !== "1";
        g.fillStyle = border ? edge : fill;
        g.fillRect(ox + x, oy + y, 1, 1);
      }
}

let heartTex: THREE.Texture | null = null;
export function heartTexture() {
  if (heartTex) return heartTex;
  const c = document.createElement("canvas");
  c.width = 8;
  c.height = 8;
  drawHeart(c.getContext("2d")!, 0, 1, "#ff5b8a", "#c42a5a");
  heartTex = canvasTex(c);
  return heartTex;
}

const pipCache = new Map<string, THREE.Texture>();
/** Row of hearts showing tap progress, filled of total. */
export function pipTexture(filled: number, total: number) {
  const key = `${filled}/${total}`;
  const hit = pipCache.get(key);
  if (hit) return hit;
  const c = document.createElement("canvas");
  c.width = total * 8;
  c.height = 8;
  const g = c.getContext("2d")!;
  for (let i = 0; i < total; i++) drawHeart(g, i * 8, 1, i < filled ? "#ff5b8a" : "#ffffff", i < filled ? "#c42a5a" : "#6b6b80");
  const t = canvasTex(c);
  pipCache.set(key, t);
  return t;
}

let coinTex: THREE.Texture | null = null;
export function coinTexture() {
  if (coinTex) return coinTex;
  const rows = ["00111100", "01222210", "12233221", "12322321", "12322321", "12233221", "01222210", "00111100"];
  const pal: Record<string, string> = { "1": "#b8760e", "2": "#ffd23f", "3": "#fff3b0" };
  const c = document.createElement("canvas");
  c.width = c.height = 8;
  const g = c.getContext("2d")!;
  rows.forEach((r, y) => [...r].forEach((ch, x) => {
    if (ch !== "0") { g.fillStyle = pal[ch]; g.fillRect(x, y, 1, 1); }
  }));
  coinTex = canvasTex(c);
  return coinTex;
}

let sparkTex: THREE.Texture | null = null;
export function sparkTexture() {
  if (sparkTex) return sparkTex;
  const c = document.createElement("canvas");
  c.width = c.height = 5;
  const g = c.getContext("2d")!;
  g.fillStyle = "#fff6c2";
  g.fillRect(2, 0, 1, 5);
  g.fillRect(0, 2, 5, 1);
  g.fillStyle = "#ffffff";
  g.fillRect(2, 2, 1, 1);
  sparkTex = canvasTex(c);
  return sparkTex;
}
