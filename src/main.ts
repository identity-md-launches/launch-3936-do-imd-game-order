import * as THREE from "three";
import "./style.css";
import { Park, AREA_NAMES } from "./park";
import { HALF, SPAWN } from "./layout.js";
import type { AreaId } from "./layout.js";
import { loadModels } from "./models";
import { Dog } from "./dog";
import { Player, MoveInput } from "./player";
import { coinTexture, heartTexture, sparkTexture } from "./pixel";
import * as sfx from "./audio";
import { load, save } from "./store";
import { validateIndex, validateLevel } from "./levelRules.js";

declare global {
  interface Window {
    PlayToEarn?: { start(): void; coin(): void; task(): void; end(): void };
  }
}

interface Level {
  id: string;
  name: string;
  description?: string;
  dogs: number;
  timeLimit: number;
  spread: number;
  wanderRadius: number;
  dogSpeed: number;
  tapsToPet: number;
  coins: number;
  areas?: AreaId[];
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const PET_RANGE = 3.6;
const MAX_PAY = 1000;

// ---------- renderer and scene ----------
const canvas = $<HTMLCanvasElement>("game");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
renderer.setPixelRatio(1);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9fd8f5);
scene.fog = new THREE.Fog(0x9fd8f5, 45, 110);
const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 160);
scene.add(new THREE.HemisphereLight(0xdff4ff, 0x5a7a3a, 1.5));
const sun = new THREE.DirectionalLight(0xfff1d6, 1.6);
sun.position.set(30, 60, 20);
scene.add(sun);

try {
  await loadModels();
} catch (e) {
  $("level-info").textContent = "The park could not be loaded. Reload the page to try again.";
  throw e;
}
const park = new Park();
scene.add(park.group);
const player = new Player();
scene.add(player.root);
player.root.visible = false;

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  const ps = Math.max(2, Math.min(5, Math.round(Math.min(h, w * 0.8) / 280)));
  renderer.setSize(Math.ceil(w / ps), Math.ceil(h / ps), false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener("resize", resize);
resize();

// ---------- game state ----------
type Mode = "menu" | "play" | "paused" | "cheer" | "over";
let mode: Mode = "menu";
let levels: Level[] = [];
let levelIdx = 0;
let level: Level | null = null;
let dogs: Dog[] = [];
let timeLeft = 0;
let score = 0;
let petCount = 0;
let coinsGot = 0;
let tasksDone = 0;
let paid = 0;
let roundOpen = false;
/** seconds left of the last dog's dance before the results show */
let cheer = 0;
let areaGoals = new Map<AreaId, { total: number; done: number }>();
let camYaw = 0, camPitch = 0.42, camDist = 9;
let clock = 0;

interface Coin { sprite: THREE.Sprite; taken: boolean; base: number }
let coins: Coin[] = [];
interface Fx { sprite: THREE.Sprite; vel: THREE.Vector3; life: number; max: number }
const fx: Fx[] = [];
const heartMat = new THREE.SpriteMaterial({ map: heartTexture(), transparent: true, depthWrite: false });
const sparkMat = new THREE.SpriteMaterial({ map: sparkTexture(), transparent: true, depthWrite: false });
const coinMat = new THREE.SpriteMaterial({ map: coinTexture(), transparent: true });

function bestKey(id: string) {
  return `ped-best-${id}`;
}
function getBest(id: string) {
  return Number(load(bestKey(id)) || 0);
}

// ---------- level loading ----------
async function loadLevels() {
  const list: Level[] = [];
  try {
    const res = await fetch("levels/index.json");
    const index = await res.json();
    const bad = validateIndex(index);
    if (bad) throw new Error(bad);
    for (const id of index.levels as string[]) {
      try {
        const data = await (await fetch(`levels/${id}.json`)).json();
        const problem = validateLevel(data, id);
        if (problem) console.warn(`Skipping level ${id}: ${problem}`);
        else list.push(data as Level);
      } catch (e) {
        console.warn(`Skipping level ${id}: cannot load`, e);
      }
    }
  } catch (e) {
    console.warn("Level list did not load", e);
  }
  return list;
}

// ---------- spawning ----------
const d2 = (a: { x: number; z: number }, b: { x: number; z: number }) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2;

function clearRound() {
  for (const d of dogs) scene.remove(d.root);
  dogs = [];
  for (const c of coins) scene.remove(c.sprite);
  coins = [];
  for (const f of fx) scene.remove(f.sprite);
  fx.length = 0;
}

/** Random walkable point near the dogs, used for coins. */
function randomGround(c: { x: number; z: number }, r: number) {
  for (let i = 0; i < 60; i++) {
    const s = park.spots[Math.floor(Math.random() * park.spots.length)];
    if (d2(s, c) < r * r) return new THREE.Vector3(s.x, s.y, s.z);
  }
  return null;
}

function populate(lv: Pick<Level, "dogs" | "spread" | "wanderRadius" | "dogSpeed" | "coins" | "areas">) {
  clearRound();
  const { spots, center, radius } = park.placeDogs(lv, Math.random);
  spots.forEach((spot, i) => {
    const d = new Dog(spot, Math.random, lv.wanderRadius, lv.dogSpeed, i + Math.floor(Math.random() * 40));
    dogs.push(d);
    scene.add(d.root);
  });
  // coins along the way, some up high where a jump or a bounce is needed
  const cR = radius + 6;
  const highs = park.special.filter((s) => s.kind === "on" && d2(s, center) <= cR * cR && s.area !== "boardwalk").sort(() => Math.random() - 0.5);
  for (let i = 0; i < lv.coins; i++) {
    let p: THREE.Vector3 | null = null;
    if (i % 4 === 3 && highs.length) {
      const s = highs.pop()!;
      p = new THREE.Vector3(s.x + 0.3, s.y + (s.area === "trampoline" ? 2.6 : 0.9), s.z);
    } else {
      for (let k = 0; k < 10 && !p; k++) {
        const q = randomGround(center, cR);
        if (q && d2(q, SPAWN) > 9 && coins.every((c) => d2(c.sprite.position, q) > 9)) p = q.setY(q.y + 0.9);
      }
    }
    if (!p) continue;
    const sp = new THREE.Sprite(coinMat);
    sp.scale.set(0.75, 0.75, 1);
    sp.position.copy(p);
    scene.add(sp);
    coins.push({ sprite: sp, taken: false, base: p.y });
  }
  areaGoals = new Map();
  for (const d of dogs) {
    const g = areaGoals.get(d.area) ?? { total: 0, done: 0 };
    g.total++;
    areaGoals.set(d.area, g);
  }
  for (const [a, g] of areaGoals) if (g.total < 2) areaGoals.delete(a);
}

// ---------- UI ----------
const menuEl = $("menu"), hudEl = $("hud"), pauseEl = $("pause"), overEl = $("over"), touchEl = $("touch");
const levelList = $("levels"), levelInfo = $("level-info"), startBtn = $<HTMLButtonElement>("start");
const toastEl = $("toast");
let toastTimer = 0;

function toast(msg: string, ms = 1800) {
  toastEl.textContent = msg;
  toastEl.classList.add("show");
  toastTimer = ms / 1000;
}

function fmtTime(s: number) {
  const t = Math.max(0, Math.ceil(s));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
}

function renderLevelPicker() {
  levelList.innerHTML = "";
  if (!levels.length) {
    levelInfo.textContent = "No quests could be loaded. Reload the page to try again.";
    startBtn.disabled = true;
    return;
  }
  levels.forEach((lv, i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "chip";
    b.setAttribute("aria-pressed", String(i === levelIdx));
    // level names come from data files, so they are set as text, never as markup
    const n = document.createElement("span"), dd = document.createElement("span"), full = document.createElement("span");
    n.className = "chip-n";
    n.textContent = String(i + 1);
    dd.className = "chip-d";
    dd.textContent = `${lv.dogs} dogs`;
    full.className = "sr-only";
    full.textContent = `, ${lv.name}`;
    b.append(n, dd, full);
    b.addEventListener("click", () => {
      sfx.unlockAudio();
      sfx.clickSound();
      levelIdx = i;
      renderLevelPicker();
      startBtn.focus();
    });
    levelList.appendChild(b);
  });
  const lv = levels[levelIdx];
  const best = getBest(lv.id);
  const strong = document.createElement("strong"), meta = document.createElement("span");
  strong.textContent = lv.name;
  meta.textContent = `${lv.dogs} dogs in ${fmtTime(lv.timeLimit)}${best ? ` · Best ${best}` : ""}`;
  levelInfo.replaceChildren(strong, meta);
  startBtn.disabled = false;
}

function show(el: HTMLElement, on: boolean) {
  el.hidden = !on;
}

function setMode(m: Mode) {
  mode = m;
  show(menuEl, m === "menu");
  show(hudEl, m === "play" || m === "paused" || m === "cheer");
  hudEl.inert = m === "paused" || m === "cheer";
  show(pauseEl, m === "paused");
  show(overEl, m === "over");
  show(touchEl, m === "play" && touchUI);
  player.root.visible = m !== "menu";
  document.body.dataset.mode = m;
}

function updateHud() {
  $("hud-dogs").textContent = `${petCount}/${dogs.length}`;
  $("hud-time").textContent = fmtTime(timeLeft);
  $("hud-time").parentElement!.classList.toggle("low", timeLeft < 20);
  $("hud-coins").textContent = String(coinsGot);
  $("hud-tasks").textContent = String(tasksDone);
  $("hud-score").textContent = String(score);
}

function endRoundReport() {
  if (roundOpen) {
    roundOpen = false;
    window.PlayToEarn?.end();
  }
}

function startRound(i: number) {
  sfx.unlockAudio();
  endRoundReport();
  levelIdx = i;
  level = levels[i];
  populate(level);
  player.reset();
  camYaw = 0;
  camPitch = 0.42;
  timeLeft = level.timeLimit;
  score = petCount = coinsGot = tasksDone = paid = 0;
  roundOpen = true;
  window.PlayToEarn?.start();
  setMode("play");
  updateHud();
  const areas = [...new Set(dogs.map((d) => d.area))].map((a) => AREA_NAMES[a]).join(", ");
  toast(`Pet all ${dogs.length} dogs! Look in: ${areas}`, 3200);
  canvas.focus();
}

function pay(kind: "coin" | "task") {
  const amount = kind === "coin" ? 10 : 50;
  if (paid + amount > MAX_PAY) return;
  paid += amount;
  if (kind === "coin") window.PlayToEarn?.coin();
  else window.PlayToEarn?.task();
}

/** Settles the round at once: tasks, score, best score and the arcade report. */
function finish(won: boolean) {
  if (!level) return;
  if (won) {
    tasksDone++;
    pay("task");
    score += Math.ceil(timeLeft) * 10;
    sfx.winSound();
  } else sfx.loseSound();
  endRoundReport();
  const prev = getBest(level.id);
  const isBest = score > prev;
  if (isBest) save(bestKey(level.id), String(score));
  $("over-title").textContent = won ? "Every dog got pets!" : "Time's up!";
  $("over-sub").textContent = won
    ? `You finished ${level.name} with ${fmtTime(timeLeft)} to spare.`
    : `${dogs.length - petCount} ${dogs.length - petCount === 1 ? "dog is" : "dogs are"} still waiting. Try again and take a faster route.`;
  $("over-score").textContent = String(score);
  $("over-best").textContent = String(Math.max(prev, score)) + (isBest && score > 0 ? " (new)" : "");
  $("over-dogs").textContent = `${petCount}/${dogs.length}`;
  $("over-coins").textContent = String(coinsGot);
  $("over-tasks").textContent = String(tasksDone);
  const next = $<HTMLButtonElement>("btn-next");
  next.hidden = !(won && levelIdx < levels.length - 1);
  if (won) {
    // the result stands; only its screen waits for the last dog's happy dance
    updateHud();
    cheer = 0.9;
    setMode("cheer");
  } else showResults();
}

function showResults() {
  setMode("over");
  const next = $<HTMLButtonElement>("btn-next");
  const again = $<HTMLButtonElement>("btn-again");
  again.classList.toggle("primary", next.hidden); // one main action per screen
  (next.hidden ? again : next).focus();
}

function toMenu() {
  endRoundReport();
  setMode("menu");
  renderLevelPicker();
  populate({ dogs: 14, spread: 0.25, wanderRadius: 0.54, dogSpeed: 1, coins: 0 });
  startBtn.focus();
}

function pause(on: boolean) {
  if (on && mode === "play") {
    setMode("paused");
    $<HTMLButtonElement>("btn-resume").focus();
  } else if (!on && mode === "paused") {
    setMode("play");
    canvas.focus();
  }
}

// ---------- petting ----------
function emitHearts(p: THREE.Vector3, n: number, mat = heartMat, spread = 0.6, up = 1.6) {
  for (let i = 0; i < n; i++) {
    const s = new THREE.Sprite(mat);
    s.scale.setScalar(mat === heartMat ? 0.45 : 0.3);
    s.position.set(p.x + (Math.random() - 0.5) * spread, p.y, p.z + (Math.random() - 0.5) * spread);
    scene.add(s);
    const life = 1 + Math.random() * 0.6;
    fx.push({ sprite: s, vel: new THREE.Vector3((Math.random() - 0.5) * spread * 2, up + Math.random(), (Math.random() - 0.5) * spread * 2), life, max: life });
  }
}

function dogTop(d: Dog) {
  return d.root.position.clone().setY(d.root.position.y + d.pips.position.y);
}

function tryPet(d: Dog) {
  if (mode !== "play" || !level) return;
  if (d.petted) {
    toast(`${d.name} already got pets. Find the others!`, 1200);
    return;
  }
  const pp = player.root.position;
  const dist = Math.hypot(d.root.position.x - pp.x, d.root.position.z - pp.z);
  if (dist > PET_RANGE + d.dims.s * 0.4 || Math.abs(d.root.position.y - pp.y) > 2.2) {
    sfx.tooFar();
    toast(`Get closer to ${d.name} to pet`, 1200);
    return;
  }
  player.faceToward(d.root.position.x, d.root.position.z);
  sfx.patSound(d.taps);
  const done = d.tap(level.tapsToPet);
  emitHearts(dogTop(d), 1, heartMat, 0.2, 1);
  if (!done) return;
  // happy dance, happy bark, hearts
  sfx.happyBark(d.pitch);
  emitHearts(dogTop(d), 8);
  petCount++;
  score += 100;
  toast(`${d.name} the ${d.breed.name} is so happy!`, 1500);
  const goal = areaGoals.get(d.area);
  if (goal) {
    goal.done++;
    if (goal.done === goal.total) {
      tasksDone++;
      score += 250;
      pay("task");
      sfx.taskSound();
      toast(`Task done: every dog in the ${AREA_NAMES[d.area].toLowerCase()} got pets!`, 2600);
    }
  }
  updateHud();
  if (petCount >= dogs.length) finish(true);
}

function nearestDog(maxDist: number) {
  let best: Dog | null = null, bd = maxDist;
  const pp = player.root.position;
  for (const d of dogs) {
    if (d.petted) continue;
    const dist = Math.hypot(d.root.position.x - pp.x, d.root.position.z - pp.z);
    if (dist < bd && Math.abs(d.root.position.y - pp.y) < 2.2) (bd = dist), (best = d);
  }
  return best;
}

function petNearest() {
  const d = nearestDog(PET_RANGE + 0.6);
  if (d) tryPet(d);
  else if (mode === "play") toast("No dog close enough. Walk up to one first.", 1200);
}

// ---------- input ----------
const keys = new Set<string>();
let jumpQueued = false;
let touchUI = matchMedia("(pointer: coarse)").matches;
const joy = { x: 0, y: 0, active: false };

window.addEventListener("keydown", (e) => {
  const k = e.key.toLowerCase();
  if (mode === "play" || mode === "paused") {
    if (k === "escape" || k === "p") {
      pause(mode === "play");
      e.preventDefault();
      return;
    }
  }
  if (mode === "over" && k === "r") {
    startRound(levelIdx);
    return;
  }
  if (mode !== "play") return;
  if ((e.target as HTMLElement).tagName === "BUTTON" && (k === "enter" || k === " ")) return;
  if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(k)) e.preventDefault();
  if (k === " " && !e.repeat) jumpQueued = true;
  if ((k === "e" || k === "enter") && !e.repeat) {
    petNearest();
  }
  keys.add(k);
});
window.addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));
window.addEventListener("blur", () => keys.clear());

const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
let drag: { id: number; x: number; y: number; moved: boolean } | null = null;
canvas.addEventListener("pointerdown", (e) => {
  sfx.unlockAudio();
  if (e.pointerType === "touch" && !touchUI) {
    touchUI = true;
    if (mode === "play") show(touchEl, true);
  }
  if (drag) return;
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener("pointermove", (e) => {
  if (!drag || drag.id !== e.pointerId) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (!drag.moved && Math.hypot(dx, dy) < 8) return;
  drag.moved = true;
  camYaw -= dx * 0.007;
  camPitch = Math.max(0.12, Math.min(1.2, camPitch + dy * 0.004));
  drag.x = e.clientX;
  drag.y = e.clientY;
});
const endDrag = (e: PointerEvent) => {
  if (!drag || drag.id !== e.pointerId) return;
  const wasTap = !drag.moved;
  drag = null;
  if (!wasTap || mode !== "play") return;
  const r = canvas.getBoundingClientRect();
  ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hits = ray.intersectObjects(dogs.map((d) => d.hitbox), false);
  const hit = hits.find((h) => !(h.object.userData.dog as Dog).petted) ?? hits[0];
  if (hit) tryPet(hit.object.userData.dog as Dog);
};
canvas.addEventListener("pointerup", endDrag);
canvas.addEventListener("pointercancel", (e) => {
  if (drag?.id === e.pointerId) drag = null;
});

// touch joystick
const stick = $("stick"), knob = $("knob");
let stickId = -1;
function stickMove(e: PointerEvent) {
  const r = stick.getBoundingClientRect();
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2, max = r.width / 2;
  let dx = e.clientX - cx, dy = e.clientY - cy;
  const m = Math.hypot(dx, dy);
  if (m > max) (dx *= max / m), (dy *= max / m);
  joy.x = dx / max;
  joy.y = -dy / max;
  knob.style.transform = `translate(${dx}px, ${dy}px)`;
}
stick.addEventListener("pointerdown", (e) => {
  sfx.unlockAudio();
  stickId = e.pointerId;
  stick.setPointerCapture(e.pointerId);
  joy.active = true;
  stickMove(e);
});
stick.addEventListener("pointermove", (e) => e.pointerId === stickId && stickMove(e));
const stickEnd = (e: PointerEvent) => {
  if (e.pointerId !== stickId) return;
  stickId = -1;
  joy.x = joy.y = 0;
  joy.active = false;
  knob.style.transform = "";
};
stick.addEventListener("pointerup", stickEnd);
stick.addEventListener("pointercancel", stickEnd);
/**
 * Acts on pointerdown, because browsers send no click for a second finger while the first holds the
 * stick, and on click for keyboards, switches and screen readers. A press never acts twice.
 */
function onPress(id: string, act: () => void) {
  const b = $(id);
  let pressed = false;
  const release = () => setTimeout(() => (pressed = false), 400);
  b.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    sfx.unlockAudio();
    pressed = true;
    act();
  });
  b.addEventListener("pointerup", release);
  b.addEventListener("pointercancel", release);
  b.addEventListener("click", () => {
    if (!pressed) act();
    pressed = false;
  });
}
onPress("btn-jump", () => (jumpQueued = true));
onPress("btn-pet", petNearest);

// buttons
startBtn.addEventListener("click", () => startRound(levelIdx));
$("btn-pause").addEventListener("click", () => pause(true));
$("btn-resume").addEventListener("click", () => pause(false));
$("btn-restart").addEventListener("click", () => startRound(levelIdx));
$("btn-quit").addEventListener("click", toMenu);
$("btn-again").addEventListener("click", () => startRound(levelIdx));
$("btn-next").addEventListener("click", () => startRound(Math.min(levels.length - 1, levelIdx + 1)));
$("btn-menu").addEventListener("click", toMenu);
const muteBtns = document.querySelectorAll<HTMLButtonElement>(".mute");
function syncMute() {
  muteBtns.forEach((b) => {
    b.setAttribute("aria-pressed", String(sfx.isMuted()));
    b.querySelector(".mute-label")!.textContent = sfx.isMuted() ? "Sound off" : "Sound on";
  });
}
muteBtns.forEach((b) =>
  b.addEventListener("click", () => {
    sfx.unlockAudio();
    sfx.setMuted(!sfx.isMuted());
    syncMute();
    if (mode === "play") canvas.focus(); // keep Space for jumping
  }),
);
syncMute();
document.addEventListener("visibilitychange", () => {
  if (document.hidden) pause(true);
});

// ---------- minimap ----------
const mini = $<HTMLCanvasElement>("minimap");
const mctx = mini.getContext("2d")!;
function drawMinimap() {
  const S = mini.width;
  const k = S / (HALF * 2);
  mctx.fillStyle = "#5fa548";
  mctx.fillRect(0, 0, S, S);
  mctx.fillStyle = "#3d8fd1";
  mctx.beginPath();
  mctx.ellipse((40 + HALF) * k, (-36 + HALF) * k, 12 * k, 8 * k, 0, 0, Math.PI * 2);
  mctx.fill();
  mctx.fillStyle = "#26313d";
  mctx.fillRect((-5 + HALF) * k, (-49 + HALF) * k, 10 * k, 10 * k);
  mctx.fillStyle = "#ffd23f";
  for (const c of coins) if (!c.taken) mctx.fillRect(Math.round((c.sprite.position.x + HALF) * k), Math.round((c.sprite.position.z + HALF) * k), 2, 2);
  mctx.fillStyle = "#ffffff";
  for (const d of dogs) if (!d.petted) mctx.fillRect(Math.round((d.root.position.x + HALF) * k) - 1, Math.round((d.root.position.z + HALF) * k) - 1, 3, 3);
  const p = player.root.position;
  mctx.fillStyle = "#ff4f86";
  mctx.fillRect(Math.round((p.x + HALF) * k) - 2, Math.round((p.z + HALF) * k) - 2, 5, 5);
}

// ---------- loop ----------
let last = performance.now();
let barkCooldown = 0;
const dogEnv = {
  player: player.root.position,
  park,
  time: 0,
  onBark: (d: Dog) => {
    if (barkCooldown > 0 || mode === "menu") return;
    const dist = d.root.position.distanceTo(player.root.position);
    if (dist > 22) return;
    barkCooldown = 0.35;
    sfx.bark(d.pitch, Math.max(0, 1 - dist / 22) * 0.8);
  },
  onBounce: (d: Dog) => {
    if (mode === "play" && d.root.position.distanceTo(player.root.position) < 10) sfx.bounceSound();
  },
};
player.onBounce = () => sfx.bounceSound();
player.onJump = () => sfx.jumpSound();

const camTarget = new THREE.Vector3();
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
function frame(now: number) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  clock += dt;
  dogEnv.time = clock;
  barkCooldown -= dt;
  if (toastTimer > 0) {
    toastTimer -= dt;
    if (toastTimer <= 0) toastEl.classList.remove("show");
  }

  if (mode === "play" && level) {
    const input: MoveInput = { x: 0, y: 0, run: keys.has("shift"), jump: jumpQueued };
    jumpQueued = false;
    if (keys.has("w") || keys.has("arrowup")) input.y += 1;
    if (keys.has("s") || keys.has("arrowdown")) input.y -= 1;
    if (keys.has("a") || keys.has("arrowleft")) input.x -= 1;
    if (keys.has("d") || keys.has("arrowright")) input.x += 1;
    if (keys.has("j")) camYaw += dt * 2.2;
    if (keys.has("l")) camYaw -= dt * 2.2;
    if (joy.active) {
      input.x += joy.x;
      input.y += joy.y;
      if (Math.hypot(joy.x, joy.y) > 0.92) input.run = true;
    }
    player.update(dt, input, camYaw, park);
    timeLeft -= dt;
    // coins
    const pp = player.root.position;
    for (const c of coins) {
      if (c.taken) continue;
      const cp = c.sprite.position;
      if (Math.hypot(cp.x - pp.x, cp.z - pp.z) < 1.1 && cp.y - pp.y > -0.6 && cp.y - pp.y < 2.2) {
        c.taken = true;
        scene.remove(c.sprite);
        coinsGot++;
        score += 25;
        pay("coin");
        sfx.coinSound();
        emitHearts(cp, 8, sparkMat, 1.2, 1.2);
      }
    }
    // show heart pips on dogs in reach so the player knows a tap will count
    for (const d of dogs) {
      const near = Math.hypot(d.root.position.x - pp.x, d.root.position.z - pp.z) < PET_RANGE + d.dims.s * 0.4;
      d.setPips(level.tapsToPet, near || d.taps > 0);
    }
    updateHud();
    if (timeLeft <= 0) {
      timeLeft = 0;
      finish(false);
    }
  }

  if (mode === "cheer") {
    player.update(dt, { x: 0, y: 0, run: false, jump: false }, camYaw, park);
    cheer -= dt;
    if (cheer <= 0) showResults();
  }

  if (mode !== "paused") {
    for (const d of dogs) d.update(dt, dogEnv);
    for (const c of coins) {
      if (c.taken) continue;
      c.sprite.position.y = c.base + Math.sin(clock * 3 + c.base * 7) * 0.12;
      c.sprite.scale.x = 0.75 * Math.max(0.15, Math.abs(Math.cos(clock * 3 + c.sprite.position.x)));
    }
    for (let i = fx.length - 1; i >= 0; i--) {
      const f = fx[i];
      f.life -= dt;
      f.sprite.position.addScaledVector(f.vel, dt);
      f.vel.x *= 0.96;
      f.vel.z *= 0.96;
      f.sprite.material.opacity = 1;
      f.sprite.scale.setScalar((f.sprite.material === heartMat ? 0.45 : 0.3) * Math.min(1, f.life / f.max + 0.3));
      if (f.life <= 0) {
        scene.remove(f.sprite);
        fx.splice(i, 1);
      }
    }
    (park.water.material as THREE.MeshLambertMaterial).map!.offset.set(Math.sin(clock * 0.3) * 0.05, clock * 0.02);
  }

  // camera
  if (mode === "menu") {
    const a = reduceMotion.matches ? 0.6 : clock * 0.08;
    camera.position.set(SPAWN.x + Math.sin(a) * 34, 16, SPAWN.z - 14 + Math.cos(a) * 34);
    camera.lookAt(SPAWN.x, 0, SPAWN.z - 14);
  } else {
    const p = player.root.position;
    camTarget.set(p.x, p.y + 1.3, p.z);
    const cx = p.x + Math.sin(camYaw) * Math.cos(camPitch) * camDist;
    const cz = p.z + Math.cos(camYaw) * Math.cos(camPitch) * camDist;
    let cy = p.y + 1.3 + Math.sin(camPitch) * camDist;
    cy = Math.max(cy, park.heightAt(cx, cz) + 0.6);
    camera.position.lerp(new THREE.Vector3(cx, cy, cz), Math.min(1, dt * 10));
    camera.lookAt(camTarget);
    if (mode === "play" || mode === "cheer") drawMinimap();
  }
  renderer.render(scene, camera);
}

// ---------- boot ----------
setMode("menu");
populate({ dogs: 14, spread: 0.25, wanderRadius: 0.54, dogSpeed: 1, coins: 0 });
requestAnimationFrame(frame);
loadLevels().then((l) => {
  levels = l;
  renderLevelPicker();
});
// lets an automated check drive the game
(window as unknown as { __ped: unknown }).__ped = {
  get mode() { return mode; },
  get dogs() { return dogs; },
  get coins() { return coins; },
  player,
  tryPet: (d: Dog) => tryPet(d),
  expire: () => { timeLeft = 0.01; },
  get state() { return { petCount, coinsGot, tasksDone, score, timeLeft, paid }; },
};
