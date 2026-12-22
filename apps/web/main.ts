import "./style.css";
import { askPin, showPanel, syncPanel, verifyOffline } from "./access.ts";
import {
  app,
  el,
  modal,
  dialog,
  btn,
  ic,
  icon,
  home,
  setup,
  soundButton,
  toast,
  esc,
  lobby,
} from "./menu.ts";
import type { Room } from "./menu.ts";
import {
  actionForKey,
  adminActions,
  adminKeyUsed,
  defaultAdminKeys,
  keyLabel,
  loadAdminKeys,
  saveAdminKeys,
} from "./adminKeys.ts";
import type { AdminActionId } from "./adminKeys.ts";
import {
  idle,
  botSeat,
  cleanName,
  clamp,
  modes,
  powers,
  gear,
  guideSeconds,
  version,
} from "../../packages/protocol/index.ts";
import type { Seat, Control, Config } from "../../packages/protocol/index.ts";
import { game } from "../../packages/sim/game.ts";
import type { Action, Engine, State } from "../../packages/sim/game.ts";
import { titles } from "../../packages/content/maps.ts";
import { paint, tone, drawSupply } from "./paint.ts";
import {
  direction,
  dt,
  plus,
  fits,
  shotSeconds,
  shotLimit,
} from "../../packages/sim/physics.ts";
const staticMode =
  location.protocol === "file:" ||
  !!document.querySelector('meta[name="arena-static"]');
const defaults = [
  "KeyW",
  "KeyS",
  "KeyA",
  "KeyD",
  "KeyF",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "Enter",
];
let keys: string[] = JSON.parse(localStorage.keysArena || "null") || [
  ...defaults,
];
let adminKeys = loadAdminKeys();
let adminCapture: AdminActionId | null = null;
let name =
  localStorage.arenaName || "车手" + Math.floor(100 + Math.random() * 900);
localStorage.arenaName = name;
let sound = localStorage.sound !== "off",
  shake = localStorage.shake !== "off",
  audio: AudioContext | undefined;
let mode = "home",
  cfg: Config = { total: 2, bots: 1, mode: 0, level: 1 };
let targetSlot = 0,
  authPending = false;
let admin = false,
  user = "",
  room: Room | undefined,
  sock: WebSocket | undefined,
  match = "",
  epoch = 0,
  seq = 0,
  first = true,
  jump = false;
let engine: Engine | undefined,
  state: State | undefined,
  paused = false,
  mine = [0],
  frame = 0,
  last = 0,
  acc = 0,
  lastFX = 0,
  hud = "",
  foot = "",
  goal = 0,
  capture = -1;
let shareOrigin = location.origin;
let touch =
  matchMedia("(pointer:coarse)").matches || navigator.maxTouchPoints > 0;
let actions = new Set<string>(),
  stick = idle(),
  firing = new Set<number>(),
  joy = -1;
const historyInputs: { id: number; u: Control; t: number }[] = [];
let previous: State | undefined,
  received = 0;
let field: HTMLCanvasElement;
function beep(kind: string) {
  if (!sound || !audio) return;
  const ctx = audio,
    osc = ctx.createOscillator(),
    gain = ctx.createGain(),
    t = ctx.currentTime;
  const bass = kind === "boom",
    laser = kind === "laser",
    pickup = kind === "drop";
  const d = bass ? 0.34 : laser ? 0.26 : pickup ? 0.18 : 0.09;
  osc.type = bass ? "sawtooth" : laser ? "triangle" : "sine";
  osc.frequency.setValueAtTime(
    bass ? 140 : laser ? 1500 : pickup ? 450 : kind === "spark" ? 730 : 280,
    t,
  );
  osc.frequency.exponentialRampToValueAtTime(
    pickup ? 920 : bass ? 24 : 60,
    t + d,
  );
  gain.gain.setValueAtTime(bass ? 0.08 : 0.047, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + d);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start();
  osc.stop(t + d);
}
function unlock() {
  if (sound && window.AudioContext) {
    audio ??= new AudioContext();
    if (audio.state === "suspended") void audio.resume();
  }
}
const taps = new Set<number>();
function resetInput() {
  taps.clear();
  actions.clear();
  stick = idle();
  joy = -1;
  firing.clear();
  const i = el("knob");
  if (i) i.style.transform = "";
}
function input(i = 0): Control {
  if (modal.open || paused || document.hidden) return idle();
  const k = (j: number) => +actions.has(keys[i * 5 + j]);
  return {
    drive: k(0) - k(1) || (i ? 0 : stick.drive),
    turn: k(3) - k(2) || (i ? 0 : stick.turn),
    fire: taps.has(i) || !!k(4) || (!i && firing.size > 0),
  };
}
function keynames(i: number) {
  return keys.slice(i * 5, i * 5 + 5).map(keyLabel).join(" ");
}
const send = (m: object) => {
  if (sock?.readyState === WebSocket.OPEN) sock.send(JSON.stringify(m));
};
function resetMatch() {
  cancelAnimationFrame(frame);
  engine = undefined;
  state = undefined;
  previous = undefined;
  paused = jump = false;
  resetInput();
  match = "";
  historyInputs.length = 0;
  modal.close();
}
function back() {
  resetMatch();
  mode = "home";
  capture = -1;
  room = undefined;
  goal++;
  send({ type: "exit" });
  sock?.close();
  sock = undefined;
  if (!staticMode) window.history.replaceState({}, "", "/");
  home(name, admin, sound);
}
function setAccess(value: boolean) {
  admin = value;
  if (engine) for (const i of mine) engine.setAdmin(i, admin);
  document
    .querySelector('[data-do="powers"]')
    ?.classList.toggle("unlocked", value);
}
async function session(route = "session", body?: unknown) {
  if (staticMode)
    throw Error("当前为静态单机版，联机请运行完整版游戏服务。");
  const res = await fetch("/" + route, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body || {}),
  });
  const info = await res.json();
  if (!res.ok) throw Error(info.error || "服务暂不可用");
  if (info.version !== version) throw Error("版本已更新，请刷新页面");
  user = info.id;
  setAccess(info.admin);
  shareOrigin = info.invite || location.origin;
}
function connect(request?: object, attempt = 0) {
  if (sock?.readyState === WebSocket.OPEN && !room && request) {
    send(request);
    return;
  }
  const ref = goal;
  const ws = new WebSocket(
    (location.protocol === "https:" ? "wss://" : "ws://") +
      location.host +
      "/play",
  );
  sock = ws;
  ws.onmessage = (e) => {
    if (ref !== goal || ws !== sock) return;
    const m = JSON.parse(e.data);
    if (m.error) {
      toast(m.error);
      return;
    }
    if (typeof m.admin === "boolean") setAccess(m.admin);
    if (m.hello) {
      user = m.hello.id;
      setAccess(m.hello.admin);
      if (!m.resume) {
        if (request) send(request);
        else {
          back();
          toast("原房间已关闭，请重新加入");
        }
      }
    }
    if (m.room) {
      room = m.room;
      if (!room) return;
      if (!staticMode)
        window.history.replaceState({}, "", "/?room=" + room.code);
      if (room.inGame && state?.phase === "over" && modal.open) stats(true);
      if (!room.inGame && mode !== "edit") {
        mode = "lobby";
        modal.close();
        lobby(room, user);
      }
    }
    if (m.back) {
      resetMatch();
      mode = "lobby";
    }
    if (m.match) {
      match = m.match;
      first = true;
      seq = 0;
      historyInputs.length = 0;
    }
    if (m.state && room && match) {
      const g = m.state as State;
      if (m.layout) g.tiles = m.layout;
      else if (state) {
        g.tiles = state.tiles;
        for (let j = 0; j < m.changes.length; j += 3) {
          const t = g.tiles[m.changes[j]];
          t.hp = m.changes[j + 1];
          t.dir = m.changes[j + 2];
        }
      } else return;
      epoch = m.epoch;
      while (historyInputs[0] && historyInputs[0].id <= m.ack)
        historyInputs.shift();
      previous = first ? undefined : state;
      state = g;
      received = performance.now();
      if (first) {
        first = false;
        mine = [g.tanks.findIndex((p) => p.id === user)];
        begin();
      }
    }
  };
  ws.onclose = (e) => {
    if (ws !== sock || goal !== ref) return;
    if (e.code === 4001) {
      back();
      toast("账号已在另一个页面连接");
      return;
    }
    if (room && attempt < 10) {
      toast("连接中断，正在重连…");
      const next = attempt + 1;
      setTimeout(
        () => {
          if (ref === goal) connect(undefined, next);
        },
        Math.min(3000, 600 * next),
      );
    } else {
      back();
      toast("联机服务连接失败，请稍后重试");
    }
  };
}
function online(code = "") {
  dialog(
    "好友联机",
    "<p>邀请好友一起上场，最多 10 辆坦克。</p>" +
      btn("create", "创建房间", "users", "primary") +
      '<hr><label>房间码<input id="code" maxlength="8" autocomplete="off" placeholder="输入 8 位房间码" value="' +
      esc(code) +
      '"></label>' +
      btn("join", "加入房间", "net"),
  );
}
function runLocal() {
  const seats: Seat[] = Array.from({ length: cfg.total }, (_, i) =>
    i >= cfg.total - cfg.bots
      ? botSeat(i - (cfg.total - cfg.bots), i % 2)
      : {
          id: "p" + i,
          team: i % 2,
          name: i ? "二号车手" : name,
          admin,
          online: true,
          ready: true,
          bot: false,
        },
  );
  engine = game(cfg, seats, Math.floor(Math.random() * 4294967296));
  state = engine.state;
  mine = cfg.bots ? [0] : [0, 1];
  begin();
}
function begin() {
  cancelAnimationFrame(frame);
  mode = "battle";
  targetSlot = 0;
  modal.close();
  resetInput();
  paused = jump = false;
  lastFX = 0;
  last = performance.now();
  acc = 0;
  hud = foot = "";
  const mobile = touch && mine.length === 1;
  app.innerHTML =
    '<div class="match ' +
    (mobile ? "touch" : "") +
    '"><header class="spread"><div class="pair">' +
    ic("leave", "退出对战", "back") +
    '<small class="brand" id="location"></small></div><div class="hud" id="hud"></div><div class="pair">' +
    ic("powers", "管理员能力 (F8)", "crown") +
    soundButton(sound) +
    (engine ? ic("pause", "暂停") : ic("stats", "战绩", "users")) +
    '</div></header><div class="arena" id="arena"><canvas id="field"></canvas><div id="msg" class="msg"></div><div id="pad" class="pad"><i id="knob"></i></div><button id="blast" aria-label="开火">' +
    icon("bullet") +
    '</button></div><footer id="footer"></footer></div>';
  field = el("field") as HTMLCanvasElement;
  setAccess(admin);
  field.onpointerdown = (e) => {
    if (jump && state) {
      const q = field.getBoundingClientRect();
      ability({
        kind: "jump",
        x: ((e.clientX - q.left) / q.width) * state.w,
        y: ((e.clientY - q.top) / q.height) * state.h,
      });
      jump = false;
    }
  };
  const pad = el("pad"),
    fire = el("blast");
  function steer(e: PointerEvent) {
    if (joy !== e.pointerId) return;
    const q = pad.getBoundingClientRect(),
      x = clamp((e.clientX - q.left - q.width / 2) / (q.width * 0.32), -1, 1),
      y = clamp((e.clientY - q.top - q.height / 2) / (q.width * 0.32), -1, 1);
    stick.turn = Math.abs(x) > 0.18 ? x : 0;
    stick.drive = Math.abs(y) > 0.18 ? -y : 0;
    el("knob").style.transform = "translate(" + x * 45 + "%," + y * 45 + "%)";
  }
  pad.onpointerdown = (e) => {
    if (joy >= 0) return;
    joy = e.pointerId;
    pad.setPointerCapture(joy);
    steer(e);
  };
  pad.onpointermove = steer;
  pad.onlostpointercapture = (e) => {
    if (e.pointerId === joy) {
      joy = -1;
      stick = idle();
      el("knob").style.transform = "";
    }
  };
  fire.onpointerdown = (e) => {
    fire.setPointerCapture(e.pointerId);
    firing.add(e.pointerId);
    taps.add(0);
    transmit();
  };
  fire.onlostpointercapture = (e) => firing.delete(e.pointerId);
  frame = requestAnimationFrame(loop);
}
function resize(g: State) {
  const q = el("arena");
  const sc = Math.min(q.clientWidth / g.w, q.clientHeight / g.h);
  const w = Math.floor(sc * g.w) + "px",
    h = Math.floor(sc * g.h) + "px";
  if (field.style.width !== w || field.style.height !== h) {
    field.style.width = w;
    field.style.height = h;
  }
}
function drawHUD(g: State) {
  const c = g.cfg,
    points = c.mode % 2,
    team = c.mode >= 2,
    p = g.tanks[mine[0]];
  if (!p) return;
  const secs = Math.max(0, Math.ceil(g.clock / 60));
  const t = Math.floor(secs / 60) + ":" + String(secs % 60).padStart(2, "0");
  const stat = team
    ? '<span class="teamBlue">▲ ' +
      g.teams[0] +
      "</span><b>" +
      t +
      '</b><span class="teamRed">' +
      g.teams[1] +
      " ◆</span>"
    : mine.length === 2
      ? "<span>蓝 " +
        p.score +
        "</span><b>" +
        t +
        "</b><span>红 " +
        g.tanks[1].score +
        "</span>"
      : "<span>得分 " +
        p.score +
        "</span><b>" +
        t +
        "</b><span>" +
        (points
          ? "领先 " + Math.max(...g.tanks.map((v) => v.score))
          : "存活 " + g.tanks.filter((v) => v.alive).length) +
        "</span>";
  if (hud !== stat) {
    el("hud").innerHTML = hud = stat;
    el("location").textContent = titles[g.mapId];
    el("location").style.fontSize = "14px";
  }
  const tips = mine
    .map((i) => {
      const a = g.tanks[i];
      return (
        '<span style="color:' +
        tone(g, a) +
        '">●</span><span>' +
        (mine.length === 2 ? "P" + (i + 1) + " " : "") +
        (a.alive
          ? a.charge
            ? "激光蓄力"
            : gear[a.gear] +
              (a.guideTicks ? " " + Math.ceil(a.guideTicks / 60) + " 秒" : "")
          : a.resp
            ? Math.ceil(a.resp / 60) + " 秒复活"
            : "观战") +
        "</span>" +
        (!touch || mine.length === 2
          ? "<small>" + keynames(i) + "</small>"
          : "")
      );
    })
    .join("　");
  const info =
    '<span class="accent">' +
    modes[c.mode] +
    " · " +
    g.round +
    " 回合</span>" +
    tips +
    g.tanks
      .filter((a) => !a.online || a.power || a.custom)
      .map(
        (a) =>
          '<span class="accent">' +
          esc(a.name) +
          (!a.online
            ? " · 托管"
            : " ♛ " + powers.filter((_, i) => a.power & (1 << i)).join("/")) +
          "</span>",
      )
      .join("");
  if (foot !== info) el("footer").innerHTML = foot = info;
  const msg = jump
    ? "点击可通行的空地瞬移"
    : room && performance.now() - received > 1800
      ? "等待重连…"
      : g.phase === "ready"
        ? String(Math.ceil((g.until - g.t) / 60))
        : g.phase === "round"
          ? g.message
          : g.phase === "last"
            ? "残局 · 注意反弹"
            : paused
              ? "已暂停"
              : "";
  if (el("msg").textContent !== msg) {
    el("msg").textContent = msg;
    el("msg").classList.toggle("hint", jump || g.phase === "last");
  }
}
let sent = 0,
  down = false;
function transmit() {
  if (
    !room ||
    !state ||
    !match ||
    !sock ||
    sock.readyState !== 1 ||
    sock.bufferedAmount > 32000
  )
    return;
  const u = input(),
    t = performance.now();
  taps.clear();
  if (t - sent < 32 && down === u.fire) return;
  sent = t;
  down = u.fire;
  historyInputs.push({ id: ++seq, u, t });
  if (historyInputs.length > 15) historyInputs.shift();
  send({ type: "input", match, epoch, seq, ...u });
}
function predicted(g: State, now: number) {
  if (!previous || previous.round !== g.round || g.phase !== "play") return g;
  const a = previous,
    f = clamp((now - received) / 50, 0, 1);
  const tanks = g.tanks.map((p, i) => {
    if (!p.alive) return p;
    const q = { ...p };
    if (i === mine[0]) {
      for (const h of historyInputs) {
        if (!q.charge) q.a += h.u.turn * 3.55 * dt * 2;
        const dest = plus(
          q,
          direction(q.a),
          h.u.drive * 2.35 * dt * 2 * (p.power & 2 ? 1.5 : 1),
        );
        if (fits(g, dest)) Object.assign(q, dest);
      }
    } else {
      const old = a.tanks[i];
      if (old.alive && Math.hypot(p.x - old.x, p.y - old.y) < 0.8) {
        q.x = old.x + (p.x - old.x) * f;
        q.y = old.y + (p.y - old.y) * f;
      }
    }
    return q;
  });
  return { ...g, tanks };
}
function loop(t: number) {
  if (!state || mode !== "battle") return;
  if (engine && !paused) {
    acc += Math.min(150, t - last);
    while (acc >= 1000 / 60) {
      mine.forEach((v, i) => (engine!.inputs[v] = input(i)));
      taps.clear();
      engine.step();
      acc -= 1000 / 60;
    }
  } else if (!engine) transmit();
  last = t;
  const g = state;
  if (modal.open && el("adminTip") && admin)
    syncPanel(g, g.tanks[mine[targetSlot]], !!engine);
  resize(g);
  drawHUD(g);
  paint(field, engine ? g : predicted(g, t), mine, shake);
  for (const f of g.fx)
    if (f.id > lastFX) {
      lastFX = f.id;
      if (g.t - f.t < 5) beep(f.kind);
    }
  if (g.phase === "over") {
    stats(true);
    return;
  }
  frame = requestAnimationFrame(loop);
}
function stats(end = false) {
  const g = state;
  if (!g) return;
  dialog(
    end ? esc(g.message) : "战绩",
    "<small>" +
      modes[g.cfg.mode] +
      " · " +
      titles[g.mapId] +
      "</small><table><tr><th>车手</th><th>得分</th><th>击毁</th><th>阵亡</th></tr>" +
      [...g.tanks]
        .sort((a, b) => b.score - a.score || b.kills - a.kills)
        .map(
          (p) =>
            '<tr><td><span style="color:' +
            tone(g, p) +
            '">● </span>' +
            esc(p.name) +
            "</td><td>" +
            (g.cfg.mode >= 2 ? g.teams[p.team] : p.score) +
            "</td><td>" +
            p.kills +
            "</td><td>" +
            p.deaths +
            "</td></tr>",
        )
        .join("") +
      "</table>" +
      (end
        ? (!room || room.host === user
            ? btn("again", room ? "回到房间" : "再来一局", "play", "primary")
            : "<small>等待房主返回房间</small>") +
          btn("exit", "返回大厅", "back")
        : ""),
    !end,
  );
}
function ability(a: Action) {
  if (!admin || !state) return;
  if (engine) {
    if (!engine.admin(mine[targetSlot], a))
      toast(a.kind === "jump" ? "请选择未被占用的空地" : "当前无法使用该能力");
  } else if (sock?.readyState === WebSocket.OPEN) {
    send({ type: "ability", match, epoch, ...a });
  } else toast("连接中断，请重连后再试");
}
function powerMenu() {
  if (!state || state.phase === "over") return;
  resetInput();
  jump = false;
  paused = !!engine;
  if (!admin) askPin(true, !!engine);
  else
    showPanel(
      state,
      state.tanks[mine[targetSlot]],
      mine.length === 2,
      !!engine,
      adminKeys,
    );
}
function closeDialog() {
  modal.close();
  capture = -1;
  adminCapture = null;
  paused = false;
}
function performAdminAction(id: AdminActionId) {
  if (!admin || !state || state.phase === "over") return;
  const tank = state.tanks[mine[targetSlot]];
  if (id === "jump") {
    if (state.phase === "round") return toast("等待下一回合");
    if (!tank?.alive) return toast("当前无法瞬移");
    resetInput();
    jump = true;
    closeDialog();
    return;
  }
  if (id === "gear") {
    if (state.phase === "round") return toast("等待下一回合");
    if (!tank?.alive) return toast("当前无法切换装备");
    ability({ kind: "gear", value: (tank.gear + 1) % gear.length });
    return;
  }
  if (id.startsWith("power")) {
    ability({ kind: "toggle", value: Number(id.slice(5)) });
    return;
  }
  ability({ kind: id });
}
function adminKeySettings() {
  adminCapture = null;
  dialog(
    "管理员快捷键",
    '<small>点击按键后按下新的键；Esc 取消。快捷键仅在管理员登录后的对局中生效，普通操作按键和 F8 保留。</small><div class="keylist">' +
      adminActions
        .map(
          (a) =>
            '<div class="spread"><span>' +
            a.label +
            "</span>" +
            btn(
              "adminbind:" + a.id,
              keyLabel(adminKeys[a.id]),
              "",
              "secondary keybind",
            ) +
            "</div>",
        )
        .join("") +
      "</div>" +
      btn("admindefault", "恢复默认快捷键", "settings"),
  );
}
async function authenticate(login: boolean) {
  if (authPending) return;
  const field = modal.querySelector<HTMLInputElement>("#pass");
  const pass = field?.value || "";
  if (login && !/^\d{6}$/.test(pass)) {
    toast("请输入 6 位数字密码");
    field?.select();
    return;
  }
  const action = modal.querySelector<HTMLButtonElement>(
    login ? '[data-do="submit"]' : '[data-do="logout"]',
  );
  if (!action) return;
  authPending = true;
  action.disabled = true;
  try {
    if (staticMode) {
      if (login && !(await verifyOffline(pass)))
        throw Error("管理员密码不正确");
      setAccess(login);
    } else {
      await initialSession;
      await session(login ? "login" : "logout", login ? { pass } : {});
    }
    if (field) field.value = "";
    if (mode === "home") home(name, admin, sound);
    if (!action.isConnected || !modal.open) return;
    if (state && login) powerMenu();
    else {
      closeDialog();
      toast(login ? "管理员已登录" : "已退出管理员");
    }
  } catch (err) {
    if (modal.open && action.isConnected) {
      toast(err instanceof Error ? err.message : "登录失败，请重试");
      field?.focus();
      field?.select();
    }
  } finally {
    authPending = false;
    action.disabled = false;
  }
}
function settings() {
  dialog(
    "游戏设置",
    '<label class="spread">爆炸震动<input type="checkbox" id="shake" ' +
      (shake ? "checked" : "") +
      "></label><hr><h3>键盘操作</h3><small>依次为前进、后退、左转、右转、开火。点击按键后重新绑定。</small>" +
      [0, 1]
        .map(
          (i) =>
            "<div>P" +
            (i + 1) +
            '<div class="choices">' +
            keynames(i)
              .split(" ")
              .map(
                (s, j) =>
                  '<button data-do="bind:' +
                  (5 * i + j) +
                  '">' +
                  s +
                  "</button>",
              )
              .join("") +
            "</div></div>",
        )
        .join("") +
      btn("default", "恢复默认按键") +
      btn(
        admin ? "logout" : "login",
        admin ? "退出管理员" : "管理员登录",
        "crown",
      ) +
      (admin ? btn("adminkeys", "管理员快捷键", "settings") : ""),
  );
}
async function act(id: string) {
  const [k, v] = id.split(":"),
    n = Number(v);
  if (k === "home" || k === "exit") {
    back();
    return;
  }
  if (k === "close") {
    closeDialog();
    return;
  }
  if (k === "sound") {
    sound = !sound;
    localStorage.sound = sound ? "on" : "off";
    unlock();
    beep("drop");
    document
      .querySelectorAll('[data-do="sound"]')
      .forEach((b) => (b.outerHTML = soundButton(sound)));
    return;
  }
  if (k === "profile") {
    dialog(
      "车手昵称",
      '<input id="name" maxlength="12" value="' +
        esc(name) +
        '">' +
        btn("save", "保存", "", "primary"),
    );
    return;
  }
  if (k === "save") {
    name = cleanName((el("name") as HTMLInputElement).value);
    localStorage.arenaName = name;
    back();
    return;
  }
  if (k === "settings") {
    settings();
    return;
  }
  if (k === "help") {
    const descriptions = [
      "蓄力约 0.47 秒，发射一次加粗激光，穿墙直达地图边界，可同时击中沿途多辆敌车。",
      "按开火，扇形打出 3 发短程弹，每发可反弹 1 次。",
      "按开火在脚下布雷，0.8 秒后生效，最多保留 12 秒。记得驶离，自己也能触发。",
      "自动挡住 1 次伤害，随后短暂免伤 0.4 秒。",
      `自动生效 ${guideSeconds} 秒。炮口虚线预览普通弹轨迹，空心圆标记反弹点，转向时实时更新。`,
      "按开火发射一枚追踪导弹，速度为基础炮弹的 0.9 倍，自动转向最近的敌方坦克并沿弧线飞行；遇到墙会自动拐弯规避，不会撞墙，最多持续 20 秒，只有命中目标或时间耗尽后消失。",
    ];
    dialog(
      "玩法说明",
      `<h3>金色补给箱</h3><p>驶过箱子自动拾取。一次只能带一件，用完后可再拾取。</p>
      <div class="supplies">${descriptions.map((s, i) => `<div><canvas width="72" height="72" aria-hidden="true"></canvas><div><strong>${gear[i + 1]}</strong><p>${s}</p></div></div>`).join("")}</div>
      <hr><h3>驾驶与开火</h3>
      <p>一号　${esc(keynames(0))}<br>二号　${esc(keynames(1))}<br>依次为前进、后退、左转、右转、开火。手机横屏左手摇杆，右手开火。</p>
      <p>车头决定炮口方向。普通弹最多存在 ${shotSeconds} 秒，可反弹 6 次，也能击中自己。每辆坦克同时最多有 ${shotLimit} 发普通弹在场。</p>
      <p>绿箭头加速，青色挡板反弹后旋转，砖墙可以打破。传送门暂时关闭。</p>
      <p>生存赛先得 5 分获胜。积分赛 3 分钟，阵亡后 3 秒复活。团队赛默认免疫友军伤害。</p>
      <small>对战中按 F8 或点皇冠，可打开管理员面板。</small>` +
        btn("close", "知道了", "", "primary"),
    );
    modal
      .querySelectorAll<HTMLCanvasElement>(".supplies canvas")
      .forEach((cv, i) => {
        const ctx = cv.getContext("2d")!;
        ctx.translate(36, 36);
        ctx.scale(104, 104);
        drawSupply(ctx, i + 1);
      });
    return;
  }
  if (k === "bind") {
    capture = n;
    toast("请按下新按键");
    return;
  }
  if (k === "default") {
    keys = [...defaults];
    localStorage.keysArena = JSON.stringify(keys);
    settings();
    return;
  }
  if (k === "adminkeys") {
    adminKeySettings();
    return;
  }
  if (k === "adminbind" && v) {
    adminCapture = v as AdminActionId;
    toast("请按下新按键");
    return;
  }
  if (k === "admindefault") {
    adminKeys = { ...defaultAdminKeys };
    saveAdminKeys(adminKeys);
    adminKeySettings();
    return;
  }
  if (k === "login") {
    askPin(false, false);
    return;
  }
  if (k === "submit" || k === "logout") {
    await authenticate(k === "submit");
    return;
  }
  if (k === "online") {
    if (staticMode) {
      dialog(
        "联网对战",
        "<p>当前为静态单机版，仅支持单人挑战和本地双人。好友联机请在本机或服务器上运行完整版游戏服务。</p>" +
          btn("close", "知道了", "", "primary"),
      );
      return;
    }
    online();
    return;
  }
  if (k === "join") {
    const code = (el("code") as HTMLInputElement).value.trim();
    if (!code) return toast("请输入房间码");
    await session();
    connect({ type: "join", code, name });
    return;
  }
  if (["solo", "dual", "create", "edit"].includes(k)) {
    modal.close();
    mode = k;
    cfg =
      k === "edit"
        ? { ...room!.cfg }
        : {
            total: k === "create" ? 4 : 2,
            bots: k === "solo" ? 1 : 0,
            level: 1,
            mode: 0,
          };
    setup(mode, cfg);
    return;
  }
  if (k === "team" || k === "rule" || k === "level") {
    if (k === "team") {
      cfg.mode = (cfg.mode % 2) + n * 2;
      if (n) cfg.total = Math.max(4, cfg.total + (cfg.total % 2));
    }
    if (k === "rule") cfg.mode = cfg.mode - (cfg.mode % 2) + n;
    if (k === "level") cfg.level = n;
    if (mode === "solo") cfg.bots = cfg.total - 1;
    setup(mode, cfg);
    return;
  }
  if (k === "launch") {
    if (mode === "edit") {
      mode = "lobby";
      send({ type: "setup", cfg, revision: room!.revision });
      lobby(room!, user);
    } else if (mode === "create") {
      await session();
      connect({ type: "create", cfg, name });
    } else runLocal();
    return;
  }
  if (k === "copyLocal") {
    await navigator.clipboard.writeText(shareOrigin + "/?room=" + room!.code);
    modal.close();
    toast("本机链接已复制");
    return;
  }
  if (k === "cancelEdit") {
    mode = "lobby";
    lobby(room!, user);
    return;
  }
  if (k === "copy") {
    const url = shareOrigin + "/?room=" + room!.code;
    if (["localhost", "127.0.0.1"].includes(new URL(url).hostname)) {
      dialog(
        "本机房间",
        '<p>此链接仅限本机不同浏览器测试。想邀请手机或其他电脑，请在游戏目录双击“局域网联机.cmd”，重新创建房间。</p><input readonly value="' +
          esc(url) +
          '">' +
          btn("copyLocal", "复制本机链接", "copy", "primary"),
      );
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      toast("邀请链接已复制");
    } catch {
      dialog("分享邀请链接", '<input readonly value="' + esc(url) + '">');
    }
    return;
  }
  if (["ready", "start", "switch"].includes(k)) {
    send({ type: k });
    return;
  }
  if (k === "again") {
    if (room) send({ type: "back" });
    else runLocal();
    return;
  }
  if (k === "stats") {
    stats();
    return;
  }
  if (k === "leave" || k === "pause") {
    paused = !!engine;
    resetInput();
    dialog(
      k === "leave" ? "退出当前对局？" : "暂停",
      btn("close", "继续战斗", "play", "primary") +
        btn("exit", "返回大厅", "back"),
    );
    return;
  }
  if (k === "powers") {
    powerMenu();
    return;
  }
  if (k === "target" && engine && mine.length === 2 && (n === 0 || n === 1)) {
    targetSlot = n;
    powerMenu();
    return;
  }
  if (k === "jump") {
    jump = true;
    closeDialog();
    return;
  }
  if (["super", "off", "toggle", "gear", "revive"].includes(k)) {
    const value =
      k === "gear" ? Number((el("weapon") as HTMLSelectElement).value) : n;
    if (k === "gear" || k === "revive") closeDialog();
    ability({ kind: k, value });
    if (k === "off" && el("weapon"))
      (el("weapon") as HTMLSelectElement).value = "0";
  }
}
document.addEventListener("click", (e) => {
  const b = (e.target as Element).closest<HTMLElement>("[data-do]");
  if (!b) return;
  unlock();
  void act(b.dataset.do!).catch((err) => toast(err.message));
});
document.addEventListener("change", (e) => {
  const t = e.target as HTMLInputElement;
  if (t.id === "shake") {
    shake = t.checked;
    localStorage.shake = shake ? "on" : "off";
    return;
  }
  if (!["useBots", "bots", "total"].includes(t.id)) return;
  if (t.id === "total") cfg.total = +t.value;
  if (t.id === "bots") cfg.bots = +t.value;
  if (t.id === "useBots") cfg.bots = t.checked ? 1 : 0;
  cfg.bots =
    mode === "solo" ? cfg.total - 1 : Math.min(cfg.bots, cfg.total - 1);
  setup(mode, cfg);
});
modal.onclose = () => {
  const field = modal.querySelector<HTMLInputElement>("#pass");
  adminCapture = null;
  if (!modal.open && field) field.value = "";
};
modal.oncancel = (e) => {
  if (state?.phase === "over") e.preventDefault();
  else {
    paused = false;
    capture = -1;
    adminCapture = null;
  }
};
window.addEventListener("keydown", (e) => {
  if (adminCapture && modal.open) {
    e.preventDefault();
    if (e.code === "Escape") {
      adminKeySettings();
      return;
    }
    if (
      e.code === "F8" ||
      keys.includes(e.code) ||
      adminKeyUsed(adminKeys, e.code, adminCapture)
    ) {
      toast("此键已使用");
      return;
    }
    adminKeys[adminCapture] = e.code;
    saveAdminKeys(adminKeys);
    adminKeySettings();
    return;
  }
  if (capture >= 0 && modal.open && e.code !== "Escape") {
    e.preventDefault();
    if (
      keys.includes(e.code) ||
      e.code === "F8" ||
      adminKeyUsed(adminKeys, e.code)
    ) {
      toast("此键已使用");
      return;
    }
    keys[capture] = e.code;
    capture = -1;
    localStorage.keysArena = JSON.stringify(keys);
    settings();
    return;
  }
  if (modal.open && el("pass") && e.key === "Enter") {
    e.preventDefault();
    if (!e.repeat) void act("submit");
    return;
  }
  if (e.code === "F8" && state && state.phase !== "over") {
    e.preventDefault();
    if (e.repeat) return;
    if (modal.open && (el("pass") || el("adminTip"))) closeDialog();
    else powerMenu();
    return;
  }
  if (!state || modal.open) return;
  if (e.code === "Escape") {
    e.preventDefault();
    if (jump) jump = false;
    else void act(engine ? "pause" : "leave");
    return;
  }
  if (keys.includes(e.code)) {
    e.preventDefault();
    actions.add(e.code);
    if (!e.repeat && e.code === keys[4]) taps.add(0);
    if (!e.repeat && e.code === keys[9]) taps.add(1);
    transmit();
    return;
  }
  if (!admin || e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
  const adminAction = actionForKey(adminKeys, e.code);
  if (adminAction) {
    e.preventDefault();
    performAdminAction(adminAction);
  }
});
window.addEventListener("keyup", (e) => {
  actions.delete(e.code);
  transmit();
});
window.addEventListener("blur", resetInput);
document.addEventListener("visibilitychange", resetInput);
const code = new URLSearchParams(location.search).get("room");
home(name, admin, sound);
const initialSession = staticMode
  ? Promise.resolve()
  : session()
      .then(() => {
        if (mode === "home" && !modal.open) home(name, admin, sound);
      })
      .catch(() => {});
if (code && !staticMode) online(code);
