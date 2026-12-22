// Run against an isolated loopback instance with its own temporary database.
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { WebSocket } from "ws";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import type { State } from "../packages/sim/game.ts";
const seconds = Number(process.argv[2] || 45);
const port = String(21000 + Math.floor(Math.random() * 20000));
const url = "http://127.0.0.1:" + port;
const env = {
  ...process.env,
  PORT: port,
  HOST: "127.0.0.1",
  PUBLIC_ORIGIN: "",
  ARENA_DATA: mkdtempSync(join(tmpdir(), "arena-test-")),
};
const run = (file: string) =>
  spawn(process.execPath, ["apps/server/" + file + ".ts"], {
    env,
    windowsHide: true,
    stdio: ["ignore", "pipe", "inherit"],
  });
const pass = process.env.ARENA_TEST_PIN;
assert(
  pass,
  "Set ARENA_TEST_PIN to the configured six-digit administrator PIN to run the load test.",
);
const server = run("main");
let frames = 0,
  bytes = 0,
  largest = 0,
  unauthed = false,
  verified = false,
  resumed = false,
  botSeen = false,
  acks = 0,
  completed = 0;
type Info = {
  code: string;
  seats: { id: string; ready: boolean }[];
  inGame: boolean;
};
class Client {
  socket!: WebSocket;
  cookie = "";
  id = "";
  room?: Info;
  state?: State;
  epoch = 0;
  seq = 0;
  match = "";
  n = 0;
  isAdmin = false;
  confirmed = false;
  gotAt = 0;
  send(type: string, data: object = {}) {
    if (this.socket.readyState === 1)
      this.socket.send(JSON.stringify({ type, ...data }));
  }
  async open() {
    if (!this.cookie) {
      const r = await fetch(url + (this.isAdmin ? "/login" : "/session"), {
        method: "POST",
        headers: { Origin: url },
        body: JSON.stringify(this.isAdmin ? { pass } : {}),
      });
      assert.equal(r.status, 200);
      this.cookie = r.headers.get("set-cookie")!.split(";")[0];
    }
    const ws = new WebSocket(url.replace("http", "ws") + "/play", {
      headers: { cookie: this.cookie, Origin: url },
    });
    this.socket = ws;
    ws.on("message", (buf) => {
      const m = JSON.parse(buf.toString());
      if (m.hello) {
        this.id = m.hello.id;
        if (m.resume) resumed = true;
      }
      if (m.room) this.room = m.room;
      if (m.match) {
        this.match = m.match;
        this.seq = 0;
        this.confirmed = false;
        this.gotAt = 0;
      }
      if (m.error) {
        if (m.error.includes("能力")) unauthed = true;
        else throw Error(m.error);
      }
      if (m.state) {
        this.n++;
        frames++;
        bytes += buf.toString().length;
        const g: State = (this.state = m.state);
        assert.equal(g.tanks.length, 10);
        if (g.tanks.some((p) => !p.online)) botSeen = true;
        if (this.gotAt) largest = Math.max(largest, Date.now() - this.gotAt);
        this.gotAt = Date.now();
        this.epoch = m.epoch;
        if (m.ack > 0) acks++;
        if (g.phase === "play" && !this.confirmed) {
          this.confirmed = true;
          this.send("ability", {
            epoch: this.epoch,
            match: this.match,
            kind: "super",
          });
        }
        for (const p of g.tanks)
          if (p.power) {
            assert(p.admin);
            verified = true;
          }
      }
    });
    await once(ws, "open");
  }
  drive() {
    if (!this.state || this.state.phase === "over") return;
    this.send("input", {
      match: this.match,
      epoch: this.epoch,
      seq: ++this.seq,
      drive: Math.sin(this.seq * 0.039),
      turn: Math.cos(this.seq * 0.027),
      fire: true,
    });
  }
}
const clients = Array.from({ length: 11 }, () => new Client());
clients[1].isAdmin = true;
async function wait(fn: () => unknown) {
  for (let i = 0; i < 200; i++) {
    if (fn()) return;
    await delay(35);
  }
  throw Error("timeout");
}
async function start(group: Client[]) {
  const host = group[0];
  for (const c of group.slice(1)) c.send("ready");
  await wait(
    () =>
      host.room?.seats.length === 10 && host.room.seats.every((p) => p.ready),
  );
  host.send("start");
  await wait(() =>
    group.every((c) => c.room?.inGame && c.state && c.state.phase !== "over"),
  );
}
try {
  await once(server.stdout, "data");
  await Promise.all(clients.map((v) => v.open()));
  const groups = [clients.slice(0, 10), clients.slice(10)];
  for (const group of groups) {
    const host = group[0];
    host.send("create", {
      cfg: { total: 10, bots: 10 - group.length, level: 2, mode: 3 },
      name: "Host",
    });
    await wait(() => host.room);
    for (const c of group.slice(1))
      c.send("join", {
        code: host.room!.code,
        name: randomBytes(3).toString("hex"),
      });
    await wait(() => group.every((c) => c.room));
    await start(group);
  }
  let interrupted = false,
    returned = false;
  const stamp = Date.now();
  while (Date.now() - stamp < seconds * 1000) {
    for (const c of clients) c.drive();
    if (!interrupted && Date.now() - stamp > 5300) {
      interrupted = true;
      clients[1].socket.terminate();
    }
    if (!returned && interrupted && Date.now() - stamp > 6400) {
      returned = true;
      await clients[1].open();
    }
    for (const group of groups)
      if (group.every((c) => c.state?.phase === "over")) {
        const score = JSON.stringify(group[0].state!.teams);
        assert(group.every((c) => JSON.stringify(c.state!.teams) === score));
        completed++;
        group[0].send("back");
        await wait(() => group.every((c) => !c.room?.inGame));
        await start(group);
      }
    await delay(34);
  }
  assert(verified && unauthed && resumed && botSeen && acks > 0);
  assert(clients.every((c) => c.n > seconds * 12));
  console.log(
    JSON.stringify({
      seconds,
      frames,
      bytes,
      largest,
      verified,
      unauthed,
      resumed,
      botSeen,
      acks,
      completed,
    }),
  );
} finally {
  clients.forEach((c) => c.socket?.terminate());
  server.kill();
}
