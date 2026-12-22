import { spawn } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { getAsset, getAssetKeys } from "node:sea";
import pkg from "../package.json";

const FIRST_PORT = 4174;
const LAST_PORT = 4199;
const appName = pkg.productName || pkg.name;
const homeDir = process.env.ARENA_HOME
  ? path.resolve(process.env.ARENA_HOME)
  : path.join(process.env.LOCALAPPDATA || os.homedir(), appName);
const dataDir = path.join(homeDir, "data");
const stateFile = path.join(homeDir, "runtime.json");
let runtimeDir = "";
let ownsStateFile = false;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function processAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error?.code === "EPERM";
  }
}

function health(port, timeout = 700) {
  return new Promise((resolve) => {
    const request = http.get(
      { host: "127.0.0.1", port, path: "/health", timeout },
      (response) => {
        let body = "";
        response.setEncoding("utf8");
        response.on("data", (chunk) => (body += chunk));
        response.on("end", () => {
          try {
            const parsed = JSON.parse(body);
            resolve(
              response.statusCode === 200 &&
                parsed.game === "ricochet-arena" &&
                parsed.ready
                ? parsed
                : false,
            );
          } catch {
            resolve(false);
          }
        });
      },
    );
    request.on("timeout", () => request.destroy());
    request.on("error", () => resolve(false));
  });
}

function canListen(port) {
  return new Promise((resolve) => {
    const probe = net.createServer();
    probe.unref();
    probe.once("error", () => resolve(false));
    probe.once("listening", () => probe.close(() => resolve(true)));
    probe.listen(port, "0.0.0.0");
  });
}

function readState() {
  try {
    const state = JSON.parse(readFileSync(stateFile, "utf8"));
    if (processAlive(Number(state.pid)) && Number.isInteger(Number(state.port))) {
      return state;
    }
  } catch {
    // A missing or stale state file simply means a fresh start.
  }
  return undefined;
}

function writeState(port) {
  mkdirSync(homeDir, { recursive: true });
  writeFileSync(
    stateFile,
    JSON.stringify({ pid: process.pid, port, version: pkg.version }),
    "utf8",
  );
  ownsStateFile = true;
}

function extractRuntime() {
  for (const name of readdirSync(homeDir)) {
    if (!name.startsWith("runtime-")) continue;
    try {
      rmSync(path.join(homeDir, name), { recursive: true, force: true });
    } catch {
      // A previous instance may still be exiting; it will be cleaned next time.
    }
  }
  runtimeDir = mkdtempSync(path.join(homeDir, "runtime-"));
  for (const key of getAssetKeys()) {
    const parts = key.split("/");
    if (parts.some((part) => !part || part === "." || part === "..")) {
      throw new Error(`无法解包非法资源路径：${key}`);
    }
    const target = path.join(runtimeDir, ...parts);
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, Buffer.from(getAsset(key)));
  }
  return runtimeDir;
}

function cleanup() {
  if (runtimeDir) {
    try {
      rmSync(runtimeDir, { recursive: true, force: true });
    } catch {
      // Temporary files can be removed by Windows on next restart.
    }
    runtimeDir = "";
  }
  if (ownsStateFile) {
    try {
      const state = JSON.parse(readFileSync(stateFile, "utf8"));
      if (state.pid === process.pid) rmSync(stateFile, { force: true });
    } catch {
      // Ignore stale state cleanup errors.
    }
    ownsStateFile = false;
  }
}

function edgeExecutable() {
  const roots = [
    process.env["ProgramFiles(x86)"],
    process.env.ProgramFiles,
    process.env.LOCALAPPDATA,
  ].filter(Boolean);
  for (const root of roots) {
    const candidate = path.join(root, "Microsoft", "Edge", "Application", "msedge.exe");
    if (existsSync(candidate)) return candidate;
  }
  return undefined;
}

function openGameWindow(url) {
  if (process.env.ARENA_NO_BROWSER) return;
  const edge = edgeExecutable();
  if (edge) {
    const profile = path.join(homeDir, "browser");
    mkdirSync(profile, { recursive: true });
    const browser = spawn(
      edge,
      [
        `--app=${url}`,
        `--user-data-dir=${profile}`,
        "--no-first-run",
        "--no-default-browser-check",
        "--disable-sync",
        "--window-size=1280,800",
      ],
      { detached: true, stdio: "ignore" },
    );
    browser.unref();
    return;
  }
  const fallback = spawn(
    "cmd.exe",
    ["/d", "/s", "/c", "start", "", url],
    { detached: true, stdio: "ignore", windowsHide: true },
  );
  fallback.unref();
}

async function selectPort(explicitPort) {
  if (explicitPort) {
    if (!(await canListen(explicitPort))) {
      throw new Error(`端口 ${explicitPort} 已被占用。`);
    }
    return explicitPort;
  }
  for (let port = FIRST_PORT; port <= LAST_PORT; port++) {
    if (await canListen(port)) return port;
  }
  throw new Error(`端口 ${FIRST_PORT}-${LAST_PORT} 均被占用，无法启动联机服务。`);
}

async function main() {
  mkdirSync(dataDir, { recursive: true });
  process.once("exit", cleanup);
  for (const signal of ["SIGINT", "SIGTERM", "SIGBREAK"]) {
    process.once(signal, () => process.exit(signal === "SIGINT" ? 130 : 143));
  }

  const explicitPort = Number(process.env.ARENA_PORT || 0);
  if (!explicitPort) {
    const state = readState();
    if (state && (await health(state.port))) {
      const url = `http://127.0.0.1:${state.port}/`;
      console.log(`联机服务已在运行（PID ${state.pid}）。`);
      console.log(`本机：${url}`);
      openGameWindow(url);
      return;
    }
  }

  const port = await selectPort(explicitPort);
  const extracted = extractRuntime();
  process.env.HOST = "0.0.0.0";
  process.env.PORT = String(port);
  process.env.PUBLIC_ORIGIN = "";
  process.env.ARENA_DATA = dataDir;
  process.env.ARENA_WEB_DIST = path.join(extracted, "web");
  process.env.ARENA_DB_WORKER = path.join(extracted, "worker.cjs");
  process.env.ARENA_ADMIN_FILE = path.join(extracted, "admin.local");

  await import("../apps/server/main.ts");
  for (let i = 0; i < 100; i++) {
    if (await health(port)) break;
    await sleep(200);
  }
  if (!(await health(port))) {
    throw new Error("联机服务未在限定时间内就绪。");
  }
  writeState(port);

  const localUrl = `http://127.0.0.1:${port}/`;
  let inviteUrl = "";
  try {
    const response = await fetch(`http://127.0.0.1:${port}/session`, {
      method: "POST",
      headers: {
        Origin: `http://127.0.0.1:${port}`,
        "Content-Type": "application/json",
      },
      body: "{}",
      signal: AbortSignal.timeout(3000),
    });
    const session = await response.json();
    inviteUrl = typeof session.invite === "string" ? session.invite + "/" : "";
  } catch {
    // The local URL below is always shown even when invite discovery fails.
  }

  console.log("");
  console.log(`折返火线 ${pkg.version} 已启动。`);
  console.log(`本机游玩：${localUrl}`);
  if (inviteUrl) console.log(`局域网联机：${inviteUrl}`);
  console.log("进入后选择「好友联机」并创建房间；好友在同一局域网用浏览器打开邀请链接。");
  console.log("保持此窗口开启；关闭窗口或按 Ctrl+C 可结束服务。");
  console.log("");
  openGameWindow(localUrl);
}

main().catch((error) => {
  cleanup();
  console.error("折返火线启动失败：", error?.message || error);
  process.exitCode = 1;
});
