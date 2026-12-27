// Level rules shared by the game (src/main.ts) and tools/validate-level.mjs.
// Plain JavaScript so it runs in Node without a build step.
import { dogCapacity } from "./layout.js";

export const AREAS = ["meadow", "grove", "pond", "agility", "trampoline", "boardwalk", "rest"];

/** Field rules. Every level file must match these exactly. */
export const RULES = {
  id: { type: "string", pattern: /^[a-z0-9-]{1,32}$/ },
  name: { type: "string", min: 1, max: 40 },
  description: { type: "string", min: 0, max: 120, optional: true },
  dogs: { type: "integer", min: 1, max: 80 },
  timeLimit: { type: "integer", min: 30, max: 900 },
  spread: { type: "number", min: 0.1, max: 1 },
  wanderRadius: { type: "number", min: 0.5, max: 4 },
  dogSpeed: { type: "number", min: 0.5, max: 2 },
  tapsToPet: { type: "integer", min: 1, max: 5 },
  coins: { type: "integer", min: 0, max: 60 },
  areas: { type: "areas", optional: true },
};

/**
 * Check one parsed level object.
 * @param {unknown} level parsed JSON
 * @param {string} [expectedId] the file name without .json, when known
 * @returns {string | null} null when valid, otherwise the first problem found
 */
export function validateLevel(level, expectedId) {
  if (typeof level !== "object" || level === null || Array.isArray(level)) return "the file must hold one JSON object";
  const obj = /** @type {Record<string, unknown>} */ (level);
  for (const key of Object.keys(obj)) {
    if (!(key in RULES)) return `unknown field "${key}"`;
  }
  for (const [key, rule] of Object.entries(RULES)) {
    const v = obj[key];
    if (v === undefined) {
      if (rule.optional) continue;
      return `missing field "${key}"`;
    }
    if (rule.type === "string") {
      if (typeof v !== "string") return `"${key}" must be a string`;
      if ("pattern" in rule && rule.pattern && !rule.pattern.test(v)) return `"${key}" must use 1 to 32 characters from a-z, 0-9 and -`;
      if ("max" in rule && (v.length < (rule.min ?? 0) || v.length > rule.max)) return `"${key}" must be ${rule.min} to ${rule.max} characters long`;
    } else if (rule.type === "integer" || rule.type === "number") {
      if (typeof v !== "number" || !Number.isFinite(v)) return `"${key}" must be a number`;
      if (rule.type === "integer" && !Number.isInteger(v)) return `"${key}" must be a whole number`;
      if (v < rule.min || v > rule.max) return `"${key}" must be between ${rule.min} and ${rule.max}, got ${v}`;
    } else if (rule.type === "areas") {
      if (!Array.isArray(v) || v.length === 0) return `"areas" must be a non-empty list`;
      for (const a of v) if (!AREAS.includes(a)) return `"areas" has unknown area "${a}", allowed: ${AREAS.join(", ")}`;
      if (new Set(v).size !== v.length) return `"areas" lists an area twice`;
    }
  }
  if (expectedId !== undefined && obj.id !== expectedId) return `"id" is "${obj.id}" but the file is named ${expectedId}.json`;
  // Every dog needs a place: the same count the game's placement in src/layout.js works from.
  const room = dogCapacity(/** @type {any} */ (obj.areas));
  if (/** @type {number} */ (obj.dogs) > room) return `"dogs" is ${obj.dogs} but ${/** @type {any} */ (obj.areas).join(" and ")} can hold at most ${room}`;
  // A round pays at most 1000: 10 per coin, 50 per task, at most one task per area plus the finish.
  const areaCount = Array.isArray(obj.areas) ? obj.areas.length : AREAS.length;
  const maxPay = /** @type {number} */ (obj.coins) * 10 + (Math.min(areaCount, /** @type {number} */ (obj.dogs)) + 1) * 50;
  if (maxPay > 1000) return `coins and area tasks could pay ${maxPay}, more than the 1000 a round allows`;
  return null;
}

/**
 * Check levels/index.json.
 * @param {unknown} index
 * @returns {string | null}
 */
export function validateIndex(index) {
  if (typeof index !== "object" || index === null || !Array.isArray(/** @type {any} */ (index).levels)) return 'index.json must be {"levels": ["id", ...]}';
  const list = /** @type {unknown[]} */ (/** @type {any} */ (index).levels);
  for (const id of list) if (typeof id !== "string" || !RULES.id.pattern.test(id)) return `index.json lists a bad id: ${JSON.stringify(id)}`;
  if (new Set(list).size !== list.length) return "index.json lists an id twice";
  return null;
}
