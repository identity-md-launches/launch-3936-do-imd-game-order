// Validates public/levels/index.json and every level it lists.
import { readFile } from "node:fs/promises";
import { validateIndex, validateLevel } from "../src/levelRules.js";

const dir = new URL("../public/levels/", import.meta.url);
const index = JSON.parse(await readFile(new URL("index.json", dir), "utf8"));
let bad = validateIndex(index);
if (bad) { console.log(`index.json: ${bad}`); process.exit(1); }
for (const id of index.levels) {
  const p = validateLevel(JSON.parse(await readFile(new URL(`${id}.json`, dir), "utf8")), id);
  console.log(`${id}: ${p ?? "ok"}`);
  if (p) bad = p;
}
process.exit(bad ? 1 : 0);
