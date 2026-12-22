import { createServer } from "node:http";
import { adminConfigured } from "./admin.ts";
import type { IncomingMessage } from "node:http";
import { randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { networkInterfaces } from "node:os";
import { extname, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { Worker } from "node:worker_threads";
import { WebSocketServer, WebSocket } from "ws";
import {
  version,
  cleanName,
  int,
  config,
  botSeat,
  clamp,
  idle,
} from "../../packages/protocol/index.ts";
import type { Seat, Config } from "../../packages/protocol/index.ts";
import { game } from "../../packages/sim/game.ts";
import type { Engine } from "../../packages/sim/game.ts";
const port = Number(process.env.PORT || 4173),
  host = process.env.HOST || "127.0.0.1";
const origin = process.env.PUBLIC_ORIGIN;
const dist = process.env.ARENA_WEB_DIST
  ? pathToFileURL(resolve(process.env.ARENA_WEB_DIST) + sep)
  : new URL("../web/dist/", import.meta.url);
const sessions = new Map<string, User>(),
  rooms = new Map<string, Room>();
const db = new Worker(
  process.env.ARENA_DB_WORKER
    ? pathToFileURL(process.env.ARENA_DB_WORKER)
    : new URL("./db.ts", import.meta.url),
);
const pending = new Map<string, (ok: boolean) => void>();
db.on("message", (m) => {
  pending.get(m.id)?.(m.ok);
  pending.delete(m.id);
});
type User = {
  id: string;
  name: string;
  account: string;
  expire: number;
  room?: Room;
  ws?: WebSocket;
  last: number;
  seq: number;
  epoch: number;
  seen: number;
  tap?: boolean;
};
type Room = {
  code: string;
  host: string;
  cfg: Config;
  seats: Seat[];
  members: User[];
  engine?: Engine;
  revision: number;
  empty: number;
  id: string;
  ended: boolean;
  stamp: number;
};
const send = (u: User, msg: unknown) => {
  if (u.ws?.readyState === WebSocket.OPEN) u.ws.send(JSON.stringify(msg));
};
const broadcast = (r: Room, msg: unknown) =>
  r.members.forEach((u) => send(u, msg));
const fail = (u: User, error: string) => send(u, { error });
const limited = new Map<string, { t: number; n: number }>();
function allow(key: string, n: number, duration: number) {
  const now = Date.now();
  let q = limited.get(key);
  if (!q || now - q.t > duration) {
    q = { t: now, n: 0 };
    limited.set(key, q);
  }
  return ++q.n <= n;
}
const localHosts = new Set([
  "localhost",
  "127.0.0.1",
  "[::1]",
  ...Object.values(networkInterfaces())
    .flat()
    .map((i) => i?.address),
]);
const allowed = (req: IncomingMessage) => {
  if (origin) return req.headers.origin === origin;
  const host = req.headers.host || "";
  return (
    localHosts.has(host.replace(/:\d+$/, "")) &&
    req.headers.origin === "http://" + host
  );
};
const token = (req: IncomingMessage) =>
  req.headers.cookie?.match(/(?:^|; *)arena=([\w-]+)/)?.[1] || "";
const identity = (req: IncomingMessage) => {
  const u = sessions.get(token(req));
  return u && u.expire > Date.now() ? u : undefined;
};
const privateV4 = /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/;
const privateIP = Object.values(networkInterfaces())
  .flat()
  .find((i) => i && i.family === "IPv4" && privateV4.test(i.address))?.address;
const invite =
  origin ||
  (host === "0.0.0.0" && privateIP
    ? "http://" + privateIP + ":" + port
    : undefined);
const hello = (u: User) => ({
  id: u.id,
  name: u.name,
  admin: !!u.account,
  version,
  invite,
});
const server = createServer(async (req, res) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Cache-Control", "no-store");
  function json(value: unknown, status = 200) {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(value));
  }
  const route = req.url?.split("?")[0] || "/";
  if (route === "/health")
    return json({
      game: "ricochet-arena",
      version,
      ready: true,
      rooms: rooms.size,
    });
  if (req.method === "GET") {
    const path = route === "/" ? "index.html" : route.slice(1);
    if (!/^(index\.html|hero\.png|assets\/[\w.-]+)$/.test(path))
      return json({ error: "未找到页面" }, 404);
    try {
      const data = await readFile(new URL(path, dist));
      res.setHeader(
        "Content-Type",
        (
          {
            ".html": "text/html; charset=utf-8",
            ".css": "text/css",
            ".js": "application/javascript",
            ".png": "image/png",
          } as Record<string, string>
        )[extname(path)] || "application/octet-stream",
      );
      res.end(data);
    } catch {
      json({ error: "请先运行 npm run build" }, 404);
    }
    return;
  }
  if (
    req.method !== "POST" ||
    !allowed(req) ||
    !["/session", "/login", "/logout"].includes(route)
  )
    return json({}, 403);
  const ip = req.socket.remoteAddress || "";
  if (!allow(ip + "session", 100, 60000))
    return json({ error: "请求频繁，请稍后重试" }, 429);
  let u = identity(req),
    account = "";
  if (route === "/session" && u) return json(hello(u));
  if (route === "/login") {
    if (!adminConfigured)
      return json({ error: "管理员未配置，请在主机运行 npm run admin 并重启服务" }, 403);
    const remote = ip.replace(/^::ffff:/, "");
    const local = remote === "127.0.0.1" || remote === "::1";
    const lan = !origin && host === "0.0.0.0" && privateV4.test(remote);
    if (!origin?.startsWith("https:") && !local && !lan)
      return json({ error: "请通过本机、局域网模式或 HTTPS 登录" }, 403);
    if (!allow(ip + "login", 8, 60000) || pending.size >= 6)
      return json({ error: "请稍后再试" }, 429);
    try {
      let body = "";
      req.setEncoding("utf8");
      for await (const s of req) {
        body += s;
        if (body.length > 2048) throw Error();
      }
      const { pass } = JSON.parse(body);
      if (typeof pass !== "string" || !/^\d{6}$/.test(pass)) throw Error();
      const ok = await new Promise<boolean>((done) => {
        const id = randomUUID();
        pending.set(id, done);
        db.postMessage({ op: "login", id, pass });
        setTimeout(() => {
          if (pending.delete(id)) done(false);
        }, 5000).unref();
      });
      if (!ok) throw Error();
      account = "developer";
    } catch {
      return json({ error: "管理员密码不正确" }, 403);
    }
  }
  // Rotate the cookie while retaining the current socket, seat and score.
  // Never attach privileges to a session replaced during verification.
  if (u && identity(req) !== u)
    return json({ error: "会话已变更，请重试" }, 409);
  if (u && u.room) {
    const r = u.room;
    const i = r.seats.findIndex((s) => s.id === u!.id);
    if (i >= 0 && !r.seats[i].bot) {
      r.seats[i].admin = !!account;
      r.engine?.setAdmin(i, !!account);
      lobby(r);
    }
  }
  const key = randomBytes(32).toString("base64url");
  if (u) {
    sessions.delete(token(req));
    u.account = account;
    u.expire = Date.now() + 86400000;
    send(u, { admin: !!account });
  } else
    u = {
      name: "车手",
      id: randomUUID(),
      account,
      expire: Date.now() + 86400000,
      epoch: 0,
      last: 0,
      seq: 0,
      seen: 0,
    };
  sessions.set(key, u);
  res.setHeader(
    "Set-Cookie",
    "arena=" +
      key +
      "; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400" +
      (origin?.startsWith("https:") ? "; Secure" : ""),
  );
  json(hello(u));
});
function lobby(r: Room) {
  broadcast(r, {
    room: {
      code: r.code,
      cfg: r.cfg,
      host: r.host,
      seats: r.seats,
      revision: r.revision,
      inGame: !!r.engine,
    },
  });
}
function resetReady(r: Room) {
  r.revision++;
  for (const p of r.seats) p.ready = p.bot || p.id === r.host;
}
function seat(r: Room, u: User) {
  const team =
    r.seats.filter((p) => p.team === 0).length <=
    r.seats.filter((p) => p.team === 1).length
      ? 0
      : 1;
  r.members.push(u);
  r.seats.push({
    id: u.id,
    name: u.name,
    admin: !!u.account,
    team,
    online: true,
    ready: u.id === r.host,
    bot: false,
  });
  u.room = r;
  r.empty = 0;
  u.epoch++;
  u.seq = 0;
  lobby(r);
}
function leave(u: User) {
  const r = u.room;
  if (!r) return;
  u.room = undefined;
  r.members = r.members.filter((x) => x !== u);
  if (!r.members.length) {
    rooms.delete(r.code);
    return;
  }
  const i = r.seats.findIndex((s) => s.id === u.id);
  if (i < 0) return;
  if (!r.members.some((v) => v.ws)) r.empty = Date.now();
  if (r.host === u.id)
    r.host = (r.members.find((v) => v.ws) || r.members[0]).id;
  if (r.engine) {
    r.seats[i].online = false;
    r.engine.connect(i, false);
    r.seats[i].id = "vacant" + i;
  } else {
    r.seats.splice(i, 1);
    resetReady(r);
  }
  lobby(r);
}
function snapshot(r: Room, u: User, full = false) {
  if (!r.engine || !u.ws) return;
  if (
    !full &&
    r.engine.state.phase !== "over" &&
    u.ws.bufferedAmount > 256000
  ) {
    if (u.ws.bufferedAmount > 1e6) u.ws.terminate();
    return;
  }
  const g = r.engine.state;
  const sendMap = full || u.seen !== g.round;
  const { tiles, ...state } = g;
  send(u, {
    state,
    epoch: u.epoch,
    ack: u.seq,
    layout: sendMap ? tiles : undefined,
    changes: sendMap
      ? undefined
      : tiles.flatMap((o, i) =>
          o.kind === "brick" || o.kind === "mirror" ? [i, o.hp, o.dir] : [],
        ),
  });
  u.seen = g.round;
}
function message(u: User, m: Record<string, any>) {
  const type = m.type;
  if (type === "exit") {
    leave(u);
    return;
  }
  if (type === "create" || type === "join") {
    if (u.room) return fail(u, "请先退出当前房间");
    u.name = cleanName(m.name);
    if (type === "create") {
      const cfg = config(m.cfg);
      if (rooms.size >= 100) return fail(u, "服务器繁忙");
      let code = "";
      do {
        code = randomBytes(4).toString("hex").toUpperCase();
      } while (rooms.has(code));
      const r: Room = {
        cfg,
        code,
        host: u.id,
        members: [],
        seats: [],
        revision: 1,
        empty: 0,
        id: "",
        ended: false,
        stamp: 0,
      };
      rooms.set(code, r);
      for (let j = 0; j < cfg.bots; j++) r.seats.push(botSeat(j, (j + 1) % 2));
      seat(r, u);
    } else {
      const r = rooms.get(String(m.code).trim().toUpperCase());
      if (!r || r.engine || r.seats.length >= r.cfg.total)
        return fail(
          u,
          !r ? "房间不存在或已关闭" : r.engine ? "比赛已经开始" : "房间已满",
        );
      seat(r, u);
    }
    return;
  }
  const r = u.room;
  if (!r) return;
  const i = r.seats.findIndex((s) => s.id === u.id),
    me = r.seats[i],
    owner = r.host === u.id;
  if (!me) return;
  const e = r.engine;
  if (e) {
    if (
      type === "input" &&
      m.epoch === u.epoch &&
      m.match === r.id &&
      int(m.seq, u.seq + 1, 2 ** 31) &&
      Number.isFinite(m.drive) &&
      Number.isFinite(m.turn)
    ) {
      if (m.fire === true && !e.inputs[i].fire) u.tap = true;
      e.inputs[i] = {
        drive: clamp(m.drive, -1, 1),
        turn: clamp(m.turn, -1, 1),
        fire: m.fire === true,
      };
      u.seq = m.seq;
      u.last = Date.now();
    }
    if (
      type === "ability" &&
      m.epoch === u.epoch &&
      m.match === r.id &&
      typeof m.kind === "string" &&
      allow(u.id + "power", 30, 1000)
    ) {
      const ok =
        !!u.account &&
        e.admin(i, { kind: m.kind, value: m.value, x: m.x, y: m.y });
      db.postMessage({
        op: "audit",
        account: u.account,
        room: r.code,
        kind: m.kind.slice(0, 20),
        ok,
      });
      if (!ok) fail(u, "当前无法使用该能力");
    }
    if (type === "back" && owner && e.state.phase === "over") {
      r.engine = undefined;
      for (const member of r.members) if (!member.ws) member.room = undefined;
      r.members = r.members.filter((v) => v.ws);
      r.seats = r.seats.filter((s) => s.online);
      resetReady(r);
      broadcast(r, { back: true });
      lobby(r);
    }
    return;
  }
  if (type === "setup" && owner) {
    if (m.revision !== r.revision) return fail(u, "房间设置已更新");
    const cfg = config(m.cfg);
    if (cfg.total - cfg.bots < r.members.length) return fail(u, "真人席位不足");
    r.cfg = cfg;
    r.seats = r.seats.filter((s) => !s.bot);
    for (let n = 0; n < cfg.bots; n++) r.seats.push(botSeat(n, 0));
    r.seats.forEach((s, j) => (s.team = j % 2));
    resetReady(r);
  } else if (type === "switch" && r.cfg.mode >= 2) {
    const other = r.seats.find((s) => s.team !== me.team && s.bot);
    if (other) other.team = me.team;
    me.team = 1 - me.team;
    resetReady(r);
  } else if (type === "ready") me.ready = !me.ready;
  else if (type === "start" && owner) {
    if (
      r.seats.length !== r.cfg.total ||
      r.seats.some((s) => !s.online || !s.ready)
    )
      return fail(u, "请等待全员加入并准备");
    if (
      r.cfg.mode >= 2 &&
      r.seats.filter((s) => s.team === 1).length * 2 !== r.cfg.total
    )
      return fail(u, "两队人数需相同");
    r.id = randomUUID();
    r.engine = game(r.cfg, r.seats, randomBytes(4).readUInt32LE());
    r.ended = false;
    r.stamp = performance.now();
    for (const v of r.members) {
      v.epoch++;
      v.seq = 0;
      v.seen = 0;
      send(v, { match: r.id });
      snapshot(r, v, true);
    }
  } else return;
  lobby(r);
}
const sockets = new WebSocketServer({ noServer: true, maxPayload: 4096 });
server.on("upgrade", (req, socket, head) => {
  const u = identity(req);
  if (!allowed(req) || !u || req.url !== "/play") {
    socket.destroy();
    return;
  }
  sockets.handleUpgrade(req, socket, head, (ws) => {
    const previous = u.ws;
    u.ws = ws;
    previous?.close(4001);
    let lastPong = Date.now();
    ws.on("pong", () => (lastPong = Date.now()));
    const heartbeat = setInterval(() => {
      if (Date.now() - lastPong > 6000 || u.expire < Date.now()) ws.terminate();
      else ws.ping();
    }, 2000);
    ws.on("error", () => ws.terminate());
    ws.on("close", () => {
      clearInterval(heartbeat);
      if (u.ws !== ws) return;
      u.ws = undefined;
      const r = u.room;
      if (!r) return;
      const i = r.seats.findIndex((s) => s.id === u.id);
      if (i < 0) return;
      u.tap = false;
      r.seats[i].online = false;
      r.engine?.connect(i, false);
      if (!r.engine)
        setTimeout(() => {
          if (u.room === r && !u.ws && !r.engine) leave(u);
        }, 10000).unref();
      if (!r.members.some((v) => v.ws)) r.empty = Date.now();
      else if (r.host === u.id) {
        r.host = r.members.find((v) => v.ws)!.id;
        r.seats.find((s) => s.id === r.host)!.ready = true;
      }
      lobby(r);
    });
    send(u, { hello: hello(u), resume: !!u.room });
    const r = u.room;
    if (r) {
      const i = r.seats.findIndex((s) => s.id === u.id);
      if (r.empty) {
        r.host = u.id;
        r.seats[i].ready = true;
        r.stamp = performance.now();
      }
      r.empty = 0;
      r.seats[i].online = true;
      u.epoch++;
      u.seq = 0;
      lobby(r);
      if (r.engine) {
        r.engine.connect(i, true);
        r.engine.inputs[i] = idle();
        u.tap = false;
        send(u, { match: r.id });
        snapshot(r, u, true);
      }
    }
    ws.on("message", (data) => {
      if (u.ws !== ws || !allow(u.id, 110, 1000) || u.expire < Date.now()) {
        ws.close();
        return;
      }
      try {
        message(u, JSON.parse(data.toString()));
      } catch {
        fail(u, "请求格式有误");
      }
    });
  });
});
setInterval(() => {
  const now = performance.now(),
    wall = Date.now();
  for (const r of rooms.values()) {
    if (r.empty) {
      if (wall - r.empty >= 30000) {
        r.members.forEach((u) => (u.room = undefined));
        rooms.delete(r.code);
      }
      r.stamp = now;
      continue;
    }
    const e = r.engine;
    if (!e || r.ended) continue;
    if (now - r.stamp > 150) r.stamp = now - 150;
    for (const u of r.members)
      if (u.ws && wall - u.last > 320)
        e.inputs[r.seats.findIndex((s) => s.id === u.id)] = idle();
    while (now - r.stamp >= 1000 / 60) {
      r.stamp += 1000 / 60;
      const release: number[] = [];
      for (const u of r.members)
        if (u.tap && u.ws) {
          u.tap = false;
          const i = r.seats.findIndex((s) => s.id === u.id);
          if (i >= 0 && !e.inputs[i].fire) {
            e.inputs[i].fire = true;
            release.push(i);
          }
        }
      e.step();
      for (const i of release) e.inputs[i].fire = false;
      const g = e.state;
      if (g.t % 3 === 0 || g.phase === "over")
        r.members.forEach((v) => snapshot(r, v));
      if (g.phase === "over") {
        r.ended = true;
        db.postMessage({
          op: "end",
          id: r.id,
          result: {
            cfg: r.cfg,
            teams: g.teams,
            players: g.tanks.map((p) => [p.name, p.score, p.kills, p.deaths]),
          },
        });
        break;
      }
    }
  }
}, 5);
setInterval(() => {
  for (const [k, q] of limited) if (Date.now() - q.t > 60000) limited.delete(k);
  for (const [k, u] of sessions)
    if (u.expire < Date.now()) {
      u.ws?.close();
      leave(u);
      sessions.delete(k);
    }
}, 60000).unref();
server.listen(port, host, () =>
  console.log(
    "折返火线 http://" + host + ":" + port,
    invite ? "邀请地址 " + invite : "",
  ),
);
