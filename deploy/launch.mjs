import { spawn } from "node:child_process";
import { once } from "node:events";
const port = process.env.PORT || "4173";
const url =
  "http://" + (port === "4174" ? "localhost" : "127.0.0.1") + ":" + port;
async function up() {
  try {
    return (
      (
        await (
          await fetch(url + "/health", { signal: AbortSignal.timeout(600) })
        ).json()
      ).game === "ricochet-arena"
    );
  } catch {
    return false;
  }
}
let child;
if (!(await up())) {
  child = spawn(process.execPath, ["apps/server/main.ts"], {
    stdio: "inherit",
    windowsHide: true,
  });
  for (let i = 0; i < 60 && !(await up()); i++)
    await new Promise((r) => setTimeout(r, 150));
}
if (!(await up()))
  throw Error("无法启动服务，检查端口 " + port + " 是否被占用。");
console.log("在浏览器打开 " + url);
if (process.platform === "win32")
  spawn("rundll32.exe", ["url.dll,FileProtocolHandler", url], {
    windowsHide: true,
    stdio: "ignore",
  }).unref();
if (child) {
  console.log("保持窗口开启，关闭此窗口或按 Ctrl+C 结束服务。");
  if (child.exitCode === null) await once(child, "exit");
}
