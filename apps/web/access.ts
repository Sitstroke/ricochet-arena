import { btn, choice, dialog, el, modal } from "./menu.ts";
import { gear, powers } from "../../packages/protocol/index.ts";
import type { State, Tank } from "../../packages/sim/game.ts";
import { keyHint } from "./adminKeys.ts";
import type { AdminActionId, AdminKeys } from "./adminKeys.ts";

// The offline file has no server identity. Unlock only its in-memory engine.
export async function verifyOffline(pin: string) {
  const verifier = document.querySelector<HTMLMetaElement>(
    'meta[name="offline-verify"]',
  )?.content;
  if (!verifier)
    throw Error(
      "当前静态版未配置管理员。本地完整版可运行 npm run admin 后重新构建。",
    );
  if (!crypto.subtle)
    throw Error("请用新版浏览器打开完整的单机文件");
  const [salt, expected] = verifier.split(".");
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(pin),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bytes = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      iterations: 310000,
      salt: Uint8Array.from(salt.match(/../g)!, (x) => parseInt(x, 16)),
    },
    key,
    256,
  );
  return (
    Array.from(new Uint8Array(bytes), (x) =>
      x.toString(16).padStart(2, "0"),
    ).join("") === expected
  );
}
export function askPin(inGame: boolean, local: boolean) {
  dialog(
    "管理员登录",
    '<input id="pass" type="password" maxlength="6" inputmode="numeric" enterkeyhint="go" autocomplete="off" placeholder="输入 6 位密码" aria-label="管理员密码">' +
      btn("submit", inGame ? "打开控制面板" : "登录", "crown", "primary") +
      (inGame
        ? "<small>" +
          (local ? "本地对局已暂停" : "联机对局仍在进行") +
          "，登录后按 F8 或点皇冠即可打开。</small>"
        : "<small>进入战斗后，按 F8 或点皇冠打开控制面板。</small>"),
  );
  el("pass").focus();
}
export function showPanel(
  g: State,
  p: Tank,
  dual: boolean,
  local: boolean,
  keys: AdminKeys,
) {
  const hint = (id: AdminActionId) => keyHint(id, keys);
  dialog(
    "管理员能力",
    (dual ? choice("target", ["P1 · 蓝方", "P2 · 红方"], p.i) : "") +
      '<div class="adminGrid">' +
      powers
        .map((s, i) =>
          btn("toggle:" + i, s + hint(("power" + i) as AdminActionId)),
        )
        .join("") +
      btn("super", "超级坦克" + hint("super"), "crown", "primary") +
      btn("off", "恢复正常" + hint("off")) +
      '</div><div class="adminGrid">' +
      btn("revive", "原地复活" + hint("revive")) +
      btn("jump", "瞬移" + hint("jump")) +
      '</div><div class="pair"><select id="weapon" aria-label="指定装备">' +
      gear
        .map(
          (s, i) =>
            '<option value="' +
            i +
            '"' +
            (i === p.gear ? " selected" : "") +
            ">" +
            s +
            "</option>",
        )
        .join("") +
      "</select>" +
      btn("gear", "装备" + hint("gear")) +
      '</div><div class="spread"><small id="adminTip"></small>' +
      btn("adminkeys", "快捷键设置", "settings") +
      '</div><div class="spread">' +
      btn("logout", "退出管理员", "", "ghost") +
      "</div>",
  );
  syncPanel(g, p, local);
}
export function syncPanel(g: State, p: Tank, local: boolean) {
  if (!modal.open || !el("adminTip")) return;
  const waiting = g.phase === "round";
  modal
    .querySelectorAll<HTMLButtonElement>(
      '.adminGrid [data-do], [data-do="gear"]',
    )
    .forEach((button) => {
      const [action, index] = button.dataset.do!.split(":");
      if (action === "toggle") {
        const active = !!(p.power & (1 << Number(index)));
        if (button.classList.contains("sel") !== active)
          button.classList.toggle("sel", active);
        if (button.getAttribute("aria-pressed") !== String(active))
          button.setAttribute("aria-pressed", String(active));
      }
      const disabled =
        waiting ||
        (action === "revive"
          ? p.alive || (g.phase === "last" && !p.revive)
          : (action === "gear" || action === "jump") && !p.alive);
      if (button.disabled !== disabled) button.disabled = disabled;
    });
  const tip = waiting
    ? "等待下一回合"
    : local
      ? "已暂停 · 关闭面板继续"
      : "联机对局仍在进行";
  if (el("adminTip").textContent !== tip) el("adminTip").textContent = tip;
}
