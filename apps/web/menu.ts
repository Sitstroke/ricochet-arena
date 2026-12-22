import { maps, tier, titles, sizeNames } from "../../packages/content/maps.ts";
import { levels, modes } from "../../packages/protocol/index.ts";
import type { Config, Seat } from "../../packages/protocol/index.ts";
export const app = document.querySelector<HTMLElement>("#app")!,
  modal = document.querySelector<HTMLDialogElement>("#modal")!;
export const el = (id: string) => document.getElementById(id)!;
export const esc = (s: string) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
export const icons: Record<string, string> = {
  tank: "M3 14h18a3 3 0 0 1 0 6H3a3 3 0 1 1 0-6ZM5 14V9h11v5M7 9V5h7v4m0-2h8M5 17h1m5 0h1m5 0h1",
  bot: "M5 7h14q2 0 2 2v9q0 2-2 2H5q-2 0-2-2V9q0-2 2-2ZM12 7V3m-1 0h2M8 12v2m8-2v2M1 12v4m22-4v4M10 17h4",
  users:
    "M15 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M12 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M16 3a4 4 0 0 1 0 8m2 4q4 1 4 5",
  net: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M2 12h20M12 2c-6 5-6 15 0 20 6-5 6-15 0-20",
  game: "M9 6h6q5-2 6 4l1 7q-1 5-6-1H8q-5 6-6 1l1-7q1-6 6-4ZM6 11h4m-2-2v4m7-1h.1m2-2h.1",
  right: "m9 6 6 6-6 6",
  back: "M20 12H4m6-6-6 6 6 6",
  x: "M5 5l14 14m0-14L5 19",
  mute: "M3 9h4l5-4v14l-5-4H3ZM17 10l5 5m0-5-5 5",
  sound: "M3 9h4l5-4v14l-5-4H3ZM16 9q3 3 0 6M19 5q6 7 0 14",
  book: "M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14",
  settings:
    "M3 7h4m4 0h10M3 17h10m4 0h4M11 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0m6 10a2 2 0 1 1-4 0 2 2 0 1 1 4 0",
  edit: "M4 16 16 4q2-2 4 0t0 4L8 20H4Zm10-9 4 4",
  play: "m6 3 15 9-15 9Z",
  pause: "M7 4v16M17 4v16",
  copy: "M9 9h12v12H9zM4 15H3V3h12v1",
  crown: "M3 18 2 6l6 5 4-8 4 8 6-5-1 12ZM5 21h14",
  bullet: "m5 14 9-9q3-3 7-2 1 4-2 7l-9 9ZM3 16l5 5m4-14 5 5",
};
export const icon = (k: string) =>
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' +
  icons[k] +
  '"/></svg>';
export const btn = (act: string, label: string, k = "", cls = "secondary") =>
  '<button class="' +
  cls +
  '" data-do="' +
  act +
  '">' +
  (k ? icon(k) : "") +
  label +
  "</button>";
export const ic = (act: string, label: string, k = act) =>
  '<button class="ic" aria-label="' +
  label +
  '" title="' +
  label +
  '" data-do="' +
  act +
  '">' +
  icon(k) +
  "</button>";
export const brand = '<div class="brand"><i class="bars"></i>折返火线</div>';
export function dialog(title: string, html: string, close = true) {
  modal.innerHTML =
    '<div class="stack"><div class="spread"><h2>' +
    title +
    "</h2>" +
    (close ? ic("close", "关闭", "x") : "") +
    "</div>" +
    html +
    '<p id="error" role="alert"></p></div>';
  if (!modal.open) modal.showModal();
}
let timeout = 0;
export function toast(s: string) {
  if (modal.open && el("error")) {
    el("error").textContent = s;
    return;
  }
  el("toast").textContent = s;
  clearTimeout(timeout);
  timeout = window.setTimeout(() => (el("toast").textContent = ""), 2500);
}
export const soundButton = (on: boolean) =>
  ic("sound", on ? "关闭声音" : "开启声音", on ? "sound" : "mute");
// The wordmark is drawn on a 100-unit square per glyph.
const wordmark = `<h1 aria-label="折返火线"><svg viewBox="0 0 442 104" aria-hidden="true" class="wordmark">
 <g fill="currentColor">
  <path d="M1 21H40V35H1ZM14 2H30V81Q30 100 15 100H4L1 85H11Q14 85 14 82ZM1 54L39 43V58L1 70ZM43 10L95 2L98 16L59 22V54Q59 82 44 101L31 92Q43 75 43 53ZM49 37H100V52H88V101H72V52H49Z"/>
  <path transform="translate(113)" d="M3 4H21L29 25H11ZM1 37H26V76L38 85H101L98 99H34L19 89L1 101V83L10 77V52H1ZM35 8L95 2L99 15L50 20V27H96V40L76 60L100 79H77L65 69L55 79H38L57 59L50 51V43H61L67 49L76 40H50Q50 63 34 80L26 68Q35 53 35 33Z"/>
  <path transform="translate(226)" d="M42 2H59V35Q59 70 100 85L94 101Q62 89 51 65Q39 89 7 101L0 85Q42 70 42 35ZM2 18L18 13L32 46L16 52ZM83 13L99 18L82 52L67 46Z"/>
  <path transform="translate(339)" d="M19 2H34L16 34H22L29 23H42L17 63L35 60V73L2 78V66L14 47L2 49V34ZM1 86L35 80V94L1 101ZM42 23L98 16V29L42 36ZM41 45L100 38V51L41 58ZM52 2H67Q67 54 86 82L95 72L101 87L88 101H81Q53 77 52 2ZM74 2H90L96 13H80ZM83 54L98 57Q82 90 45 102L39 89Q68 80 83 54Z"/>
 </g></svg></h1>`;

// Two sparse sections of the maze frame the menu. The round follows the same
// segments as the dotted aiming line, including each change in direction.
function flank(right: boolean) {
  const path = right
    ? "M236 202 L70 368 L188 486 L299 375"
    : "M144 450 L294 300 L128 134 L28 234";
  const walls = right
    ? "M387 82H118V4M342 191V272H211M57 308V426M134 499H276V600M382 440H336"
    : "M-20 305H57V396M66 121H185V36M307 235V365M-20 563H208V620M345 524H277";
  const transform = right
    ? "translate(264 174) rotate(135)"
    : "translate(116 478) rotate(-45)";
  return `<svg class="flank ${right ? "east" : "west"}" viewBox="0 0 360 640" aria-hidden="true">
 <path d="${walls}" fill="none" stroke="#deded7" stroke-width="26" stroke-linecap="square" stroke-linejoin="round"/>
 <path d="${path}" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-dasharray="2 12" opacity=".56"/>
 <circle r="7" fill="currentColor">${matchMedia("(prefers-reduced-motion: reduce)").matches ? `<set attributeName="cx" to="${right ? 70 : 128}"/><set attributeName="cy" to="${right ? 368 : 134}"/>` : `<animateMotion dur="${right ? 4.7 : 4}s" repeatCount="indefinite" begin="-2.6s" path="${path}"/>`}</circle>
 <g transform="${transform}" fill="currentColor">
 <rect x="-32" y="-30" width="64" height="13" rx="4"/>
 <rect x="-32" y="17" width="64" height="13" rx="4"/>
 <rect x="-28" y="-21" width="54" height="42" rx="6"/>
 <path d="M10 0H50" stroke="var(--paper)" stroke-width="16"/>
 <path d="M10 0H46" stroke="currentColor" stroke-width="10"/>
 <circle r="17" fill="var(--paper)"/><circle r="13"/>
 </g></svg>`;
}
export function home(name: string, admin: boolean, sound: boolean) {
  const mode = (id: string, k: string, cn: string, sub: string) =>
    `<button class="mode" data-do="${id}" title="${sub}">${icon(k)}<span class="grow">${cn}</span>${icon("right")}</button>`;
  app.innerHTML = `<div class="home">
 <div class="scenery">${flank(false)}${flank(true)}</div>
 <header class="spread homehead">
 <button data-do="profile" class="pair profile"><i class="avatar">${icon(admin ? "crown" : "tank")}</i><span>${esc(name)}</span>${admin ? "<small>DEVELOPER</small>" : ""}${icon("edit")}</button>
 <div class="pair">${soundButton(sound)}${ic("settings", "游戏设置")}</div></header>
 <section class="modes">
 ${wordmark}
 <div class="english"><i></i>RICOCHET ARENA<i></i></div>
 ${mode("solo", "bot", "单人挑战", "挑战 1–9 辆人机坦克")}
 ${mode("online", "net", "好友联机", "创建或加入房间 · 2–10 人")}
 ${mode("dual", "game", "本地双人", "两人共用一台电脑")}
 </section>
 <footer class="homefoot">${btn("help", "玩法说明", "book", "ghost")}</footer></div>`;
}
export function page(body: string, back = "home") {
  app.innerHTML =
    '<div class="page"><div class="wrap"><header class="spread">' +
    btn(back, "返回", "back", "ghost") +
    brand +
    "</header>" +
    body +
    "</div></div>";
}
export const choice = (key: string, opts: string[], current: number) =>
  '<div class="choices">' +
  opts
    .map(
      (x, i) =>
        '<button class="' +
        (current === i ? "sel" : "") +
        '" data-do="' +
        key +
        ":" +
        i +
        '">' +
        x +
        "</button>",
    )
    .join("") +
  "</div>";
export function preview(count: number, idx = tier(count) * 4) {
  const cv = el("mini") as HTMLCanvasElement;
  const m = maps[idx];
  cv.width = m.w * 10;
  cv.height = m.h * 10;
  const c = cv.getContext("2d")!;
  c.fillStyle = "#f9f8f3";
  c.fillRect(0, 0, cv.width, cv.height);
  for (const t of m.tiles) {
    c.fillStyle = {
      wall: "#525857",
      brick: "#cfae88",
      boost: "#32987e",
      gate: "#9677c6",
      mirror: "#63afbd",
    }[t.kind];
    c.save();
    c.translate(t.x * 10, t.y * 10);
    if (t.kind === "gate") {
      c.strokeStyle = c.fillStyle;
      c.lineWidth = 2;
      c.beginPath();
      c.arc(0, 0, 3.4, 0, 2 * Math.PI);
      c.stroke();
    } else if (t.kind === "mirror") {
      c.rotate((t.dir * Math.PI) / 4);
      c.fillRect(-6, -1.5, 12, 3);
    } else if (t.kind === "boost") {
      c.font = "bold 14px Arial";
      c.fillText("»", -4, 4);
    } else if (t.kind === "wall" || t.kind === "brick") {
      const hx = t.hx * 10,
        hy = t.hy * 10;
      c.fillRect(-hx, -hy, hx * 2, hy * 2);
    }
    c.restore();
  }
  for (let i = 0; i < count; i++) {
    const t = m.spawns[i];
    c.fillStyle = i % 2 ? "#ea5037" : "#296bc5";
    c.beginPath();
    c.arc(t.x * 10, t.y * 10, 4, 0, 7);
    c.fill();
  }
}
export const mini = (n: number) =>
  '<div class="preview"><canvas id="mini"></canvas><div><b>' +
  sizeNames[tier(n)] +
  "地图 · " +
  n +
  " 辆</b><br><small>" +
  titles[tier(n) * 4] +
  " 等 4 张随机轮换</small></div></div>";
export function setup(kind: string, c: Config) {
  const solo = kind === "solo",
    dual = kind === "dual",
    online = !solo && !dual,
    team = c.mode >= 2;
  const nums = (a: number, b: number, n: number) =>
    Array.from(
      { length: b - a + 1 },
      (_, i) =>
        "<option " +
        (a + i === n ? "selected" : "") +
        ' value="' +
        (a + i) +
        '">' +
        (a + i) +
        "</option>",
    ).join("");
  const modeswitch = dual
    ? ""
    : "<div><label>对战形式</label>" +
      choice("team", ["个人混战", "团队对抗"], +team) +
      "</div>";
  const count = dual
    ? ""
    : team
      ? '<label>队伍规模<select id="total">' +
        [4, 6, 8, 10]
          .map(
            (n) =>
              '<option value="' +
              n +
              '" ' +
              (n === c.total ? "selected" : "") +
              ">" +
              n / 2 +
              " v " +
              n / 2 +
              "</option>",
          )
          .join("") +
        "</select></label>"
      : '<label>上场总数（含你）<select id="total">' +
        nums(2, 10, c.total) +
        "</select></label>";
  const bots = online
    ? '<label class="spread">添加人机<input type="checkbox" id="useBots" ' +
      (c.bots ? "checked" : "") +
      "></label>" +
      (c.bots
        ? '<label>人机数量<select id="bots">' +
          nums(1, c.total - 1, c.bots) +
          "</select></label>"
        : "")
    : "";
  const difficulty = c.bots
    ? "<div><label>人机难度</label>" +
      choice("level", levels, c.level) +
      "<small>" +
      [
        "躲避近处来弹，适合练习",
        "预测一次反弹，主动找掩体",
        "预判交叉火力，提前规划走位",
      ][c.level] +
      "</small></div>"
    : "";
  page(
    '<div class="columns"><section class="card stack"><h2>' +
      (solo
        ? "单人挑战"
        : dual
          ? "本地双人"
          : kind === "edit"
            ? "修改房间"
            : "创建房间") +
      "</h2>" +
      modeswitch +
      "<div><label>胜负规则</label>" +
      choice("rule", ["生存赛", "积分赛"], c.mode % 2) +
      "</div>" +
      count +
      bots +
      difficulty +
      '</section><section class="card stack"><div class="eyebrow">对战预览</div><h2>' +
      modes[c.mode] +
      "赛</h2>" +
      mini(c.total) +
      "<h3>" +
      (c.total - c.bots) +
      " 位真人　" +
      c.bots +
      ' 辆人机</h3><p class="muted">' +
      (c.mode % 2
        ? "限时 3 分钟，阵亡后 3 秒复活，击毁数最高者获胜。"
        : "每回合一条命，最后存活的一方得 1 分，先得 5 分获胜。") +
      '</p><hr><p class="muted">' +
      (online
        ? "房间创建后可分享链接。所有真人准备就绪后由房主开局。"
        : dual
          ? "一号和二号玩家共用键盘。可在大厅设置中修改按键。"
          : "车头决定炮口方向，注意躲开自己的反弹炮弹。") +
      "</p>" +
      btn(
        "launch",
        online ? (kind === "edit" ? "确认修改" : "创建好友房间") : "开始战斗",
        "play",
        "primary",
      ) +
      "</section></div>",
    kind === "edit" ? "cancelEdit" : "home",
  );
  preview(c.total);
}
export type Room = {
  code: string;
  host: string;
  seats: Seat[];
  cfg: Config;
  revision: number;
  inGame: boolean;
};
export function lobby(r: Room, id: string) {
  const me = r.seats.find((p) => p.id === id)!,
    own = r.host === id,
    c = r.cfg,
    team = c.mode >= 2;
  function seat(p: Seat) {
    return (
      '<div class="seat" style="--team:' +
      (team && p.team ? "#ea5037" : "#296bc5") +
      '">' +
      icon(p.bot ? "bot" : p.admin ? "crown" : "tank") +
      '<strong class="grow">' +
      esc(p.name) +
      (p.id === id ? " (你)" : "") +
      '</strong><span class="tag">' +
      (p.bot
        ? levels[c.level]
        : p.id === r.host
          ? "房主"
          : p.ready
            ? "已准备"
            : "未准备") +
      "</span></div>"
    );
  }
  const list = team
    ? [0, 1]
        .map(
          (n) =>
            "<small>" +
            (n ? "◆ 红队" : "▲ 蓝队") +
            "</small>" +
            r.seats
              .filter((p) => p.team === n)
              .map(seat)
              .join(""),
        )
        .join("")
    : r.seats.map(seat).join("");
  page(
    '<div class="columns"><section class="card stack"><h2>好友房间</h2><div><small>房间码</small><h2 class="accent">' +
      r.code +
      "</h2></div>" +
      btn("copy", "复制邀请链接", "copy") +
      mini(c.total) +
      "<strong>" +
      modes[c.mode] +
      "赛　·　" +
      (team ? c.total / 2 + "v" + c.total / 2 : "个人混战") +
      "</strong><small>" +
      c.bots +
      " 辆人机　·　" +
      (r.seats.length === c.total
        ? "席位已满"
        : "还需 " + (c.total - r.seats.length) + " 位好友") +
      '</small><div class="row">' +
      (team ? btn("switch", "换队") : "") +
      (own ? btn("edit", "房间设置", "settings") : "") +
      '</div></section><section class="card stack"><div class="spread"><h3>参战席位</h3><b>' +
      r.seats.length +
      " / " +
      c.total +
      "</b></div><div>" +
      list +
      "</div>" +
      btn(
        own ? "start" : "ready",
        own ? "开始战斗" : me.ready ? "取消准备" : "准备就绪",
        "play",
        "primary",
      ) +
      "</section></div>",
    "exit",
  );
  preview(c.total);
}
