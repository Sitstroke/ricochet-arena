import { DatabaseSync } from "node:sqlite";
import { verifyPin } from "./admin.ts";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { parentPort } from "node:worker_threads";
const dir = process.env.ARENA_DATA || "data";
mkdirSync(dir, { recursive: true });
const db = new DatabaseSync(join(dir, "arena.sqlite"));
db.exec(
  "PRAGMA journal_mode=WAL; PRAGMA busy_timeout=3000; CREATE TABLE IF NOT EXISTS results(id TEXT PRIMARY KEY,stamp INTEGER,data TEXT);CREATE TABLE IF NOT EXISTS audit(stamp INTEGER,room TEXT,account TEXT,action TEXT,ok INTEGER);",
);
parentPort?.on("message", (m) => {
  try {
    if (m.op === "login") {
      parentPort!.postMessage({ id: m.id, ok: verifyPin(m.pass) });
    } else if (m.op === "end")
      db.prepare("INSERT OR IGNORE INTO results VALUES(?,?,?)").run(
        m.id,
        Date.now(),
        JSON.stringify(m.result),
      );
    else if (m.op === "audit")
      db.prepare("INSERT INTO audit VALUES(?,?,?,?,?)").run(
        Date.now(),
        m.room,
        m.account,
        m.kind,
        +m.ok,
      );
  } catch {
    console.error("存储操作失败", m.op);
    if (m.op === "login") parentPort!.postMessage({ id: m.id, ok: false });
  }
});
