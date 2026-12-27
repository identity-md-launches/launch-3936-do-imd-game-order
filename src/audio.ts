// Every sound is synthesized with the Web Audio API. Nothing plays before the first click or key.
import { load, save } from "./store";

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let muted = load("ped-muted") === "1";

export function isMuted() {
  return muted;
}
export function setMuted(m: boolean) {
  muted = m;
  save("ped-muted", m ? "1" : "0");
  if (master) master.gain.value = m ? 0 : 0.5;
}
/** Call from a user gesture. */
export function unlockAudio() {
  if (!ctx) {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(ctx.destination);
  }
  if (ctx.state === "suspended") void ctx.resume();
}

function tone(type: OscillatorType, f0: number, f1: number, dur: number, vol: number, delay = 0) {
  if (!ctx || !master || muted) return;
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function noise(dur: number, vol: number, freq: number, delay = 0) {
  if (!ctx || !master || muted) return;
  const t = ctx.currentTime + delay;
  const len = Math.floor(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const f = ctx.createBiquadFilter();
  f.type = "bandpass";
  f.frequency.value = freq;
  f.Q.value = 1.2;
  const g = ctx.createGain();
  g.gain.value = vol;
  src.connect(f).connect(g).connect(master);
  src.start(t);
}

/** pitch: 0.6 big dog .. 1.8 tiny dog; vol 0..1 by distance */
export function bark(pitch: number, vol = 1) {
  if (vol < 0.03) return;
  const f = 330 * pitch;
  tone("square", f * 1.3, f * 0.7, 0.11, 0.18 * vol);
  noise(0.08, 0.25 * vol, 900 * pitch);
}
export function happyBark(pitch: number) {
  const f = 420 * pitch;
  tone("square", f, f * 1.5, 0.08, 0.16);
  tone("square", f * 1.2, f * 1.8, 0.09, 0.16, 0.12);
  noise(0.06, 0.2, 1200 * pitch);
}
export function patSound(step: number) {
  tone("triangle", 500 + step * 140, 700 + step * 160, 0.09, 0.22);
}
export function tooFar() {
  tone("sine", 260, 200, 0.15, 0.15);
}
export function coinSound() {
  tone("square", 988, 988, 0.07, 0.12);
  tone("square", 1319, 1319, 0.16, 0.12, 0.07);
}
export function taskSound() {
  [523, 659, 784, 1047].forEach((f, i) => tone("triangle", f, f, 0.14, 0.2, i * 0.09));
}
export function bounceSound() {
  tone("sine", 180, 520, 0.22, 0.25);
}
export function jumpSound() {
  tone("square", 300, 520, 0.1, 0.08);
}
export function winSound() {
  [523, 659, 784, 659, 784, 1047].forEach((f, i) => tone("square", f, f, 0.16, 0.12, i * 0.12));
}
export function loseSound() {
  [392, 330, 262, 196].forEach((f, i) => tone("triangle", f, f * 0.97, 0.22, 0.2, i * 0.18));
}
export function clickSound() {
  tone("triangle", 660, 660, 0.05, 0.12);
}
