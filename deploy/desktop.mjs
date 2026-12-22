import { mkdir, readdir, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "build", "sea");
const webDist = path.join(root, "apps", "web", "dist");
const optionalNative = ["bufferutil", "utf-8-validate"];

await rm(out, { recursive: true, force: true });
await rm(path.join(root, "build", "desktop"), { recursive: true, force: true });
await rm(path.join(root, "build", "admin.local"), { force: true });
await mkdir(out, { recursive: true });

const common = {
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node24",
  sourcemap: false,
  logLevel: "info",
  logOverride: { "empty-import-meta": "silent" },
};

await build({
  ...common,
  entryPoints: [path.join(root, "apps", "server", "main.ts")],
  outfile: path.join(out, "server.cjs"),
  external: optionalNative,
});

await build({
  ...common,
  entryPoints: [path.join(root, "apps", "server", "db.ts")],
  outfile: path.join(out, "worker.cjs"),
});

await build({
  ...common,
  entryPoints: [path.join(root, "desktop", "sea-entry.mjs")],
  outfile: path.join(out, "main.cjs"),
  external: optionalNative,
});

const assets = { "worker.cjs": path.join(out, "worker.cjs") };
async function addWebAssets(directory, prefix = "") {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const absolute = path.join(directory, entry.name);
    const key = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      await addWebAssets(absolute, key);
    } else if (entry.isFile()) {
      assets[`web/${key}`] = absolute;
    }
  }
}
await addWebAssets(webDist);

for (const asset of Object.values(assets)) {
  const info = await stat(asset);
  if (!info.isFile() || info.size === 0) throw new Error(`Missing asset: ${asset}`);
  if (path.basename(asset) === "admin.local") {
    throw new Error("admin.local must never be embedded in a public desktop build");
  }
}

const config = {
  main: path.join(out, "main.cjs"),
  output: path.join(out, "sea-prep.blob"),
  disableExperimentalSEAWarning: true,
  useSnapshot: false,
  useCodeCache: false,
  execArgv: ["--no-warnings"],
  execArgvExtension: "none",
  assets,
};
await writeFile(path.join(out, "sea-config.json"), JSON.stringify(config, null, 2));
console.log(`SEA source bundles and ${Object.keys(assets).length} assets ready in ${out}`);
