import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  createReadStream,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { rcedit } from "rcedit";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));
const seaDir = path.join(root, "build", "sea");
const releaseDir = path.join(root, "release");
const configPath = path.join(seaDir, "sea-config.json");
const blobPath = path.join(seaDir, "sea-prep.blob");
const stagedExe = path.join(seaDir, "RicochetArena.exe");
const artifactName = `RicochetArena-${pkg.version}-win-x64.exe`;
const artifactPath = path.join(releaseDir, artifactName);
const postjectCli = path.join(root, "node_modules", "postject", "dist", "cli.js");

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: root,
    stdio: "inherit",
    ...options,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`${path.basename(command)} exited with code ${result.status}`);
  }
}

function sha256(file) {
  return new Promise((resolve, reject) => {
    const hash = createHash("sha256");
    const stream = createReadStream(file);
    stream.on("error", reject);
    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("end", () => resolve(hash.digest("hex")));
  });
}

rmSync(releaseDir, { recursive: true, force: true });
mkdirSync(releaseDir, { recursive: true });
rmSync(stagedExe, { force: true });

run(
  process.execPath,
  ["--experimental-sea-config", configPath],
  { env: { ...process.env, NODE_OPTIONS: "" } },
);
if (!existsSync(blobPath)) throw new Error("Node did not produce sea-prep.blob");

copyFileSync(process.execPath, stagedExe);
await rcedit(stagedExe, {
  icon: path.join(root, "build", "icon.ico"),
  "requested-execution-level": "asInvoker",
  "file-version": `${pkg.version}.0`,
  "product-version": `${pkg.version}.0`,
  "version-string": {
    CompanyName: "Sitstroke",
    FileDescription: "折返火线 · 单机与局域网联机",
    InternalFilename: "RicochetArena",
    OriginalFilename: "RicochetArena.exe",
    ProductName: "折返火线",
    LegalCopyright: "Copyright © 2026 Sitstroke",
  },
});
run(process.execPath, [
  postjectCli,
  stagedExe,
  "NODE_SEA_BLOB",
  blobPath,
  "--sentinel-fuse",
  "NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2",
  "--overwrite",
]);
copyFileSync(stagedExe, artifactPath);
const info = statSync(artifactPath);
console.log(`Portable EXE: ${artifactPath} (${info.size} bytes)`);
console.log(`SHA-256 ${artifactName}: ${await sha256(artifactPath)}`);
