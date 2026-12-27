#!/usr/bin/env node
// Usage: node tools/validate-level.mjs public/levels/<id>.json
// Prints "ok" and exits 0 when the level passes the same checks the game uses, otherwise names the problem and exits 1.
import { readFile } from "node:fs/promises";
import { basename } from "node:path";
import { validateLevel } from "../src/levelRules.js";

const file = process.argv[2];
if (!file) {
  console.log("usage: node tools/validate-level.mjs <level.json>");
  process.exit(1);
}
let data;
try {
  data = JSON.parse(await readFile(file, "utf8"));
} catch (e) {
  console.log(`${file}: cannot read JSON (${e instanceof Error ? e.message : e})`);
  process.exit(1);
}
const problem = validateLevel(data, basename(file, ".json"));
if (problem) {
  console.log(`${file}: ${problem}`);
  process.exit(1);
}
console.log("ok");
