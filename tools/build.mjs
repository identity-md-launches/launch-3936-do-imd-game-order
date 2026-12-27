// Production build: bundles src/main.ts with esbuild into dist/assets and copies index.html and public/.
import { build } from "esbuild";
import { cp, rm, mkdir, readFile, writeFile } from "node:fs/promises";

// PED_ROOT lets the script run from a copy kept outside the repository.
const root = process.env.PED_ROOT ? new URL(`file://${process.env.PED_ROOT.replace(/\/?$/, "/")}`) : new URL("../", import.meta.url);
const dist = new URL("dist/", root);
await rm(dist, { recursive: true, force: true });
await mkdir(new URL("assets/", dist), { recursive: true });
await build({
  entryPoints: [new URL("src/main.ts", root).pathname],
  bundle: true,
  minify: true,
  format: "esm",
  target: "es2020",
  outdir: new URL("assets/", dist).pathname,
  entryNames: "game",
  legalComments: "none",
  logLevel: "info",
});
await cp(new URL("public/", root), dist, { recursive: true });
await writeFile(new URL("index.html", dist), await readFile(new URL("index.html", root)));
console.log("built dist/");
