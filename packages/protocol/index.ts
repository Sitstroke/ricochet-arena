export const modes = ["个人生存", "个人积分", "团队生存", "团队积分"];
export const levels = ["简单", "普通", "困难"];
export const gear = [
  "反弹炮",
  "激光炮",
  "散弹炮",
  "地雷",
  "护盾",
  "瞄准辅助线",
  "追踪导弹",
];
export const guideGear = 5,
  guideSeconds = 15,
  missileGear = 6;
export const powers = ["无敌", "加速", "连射", "弹道预测"];
export type Config = {
  mode: number;
  total: number;
  bots: number;
  level: number;
};
export type Control = { drive: number; turn: number; fire: boolean };
export type Seat = {
  id: string;
  name: string;
  team: number;
  bot: boolean;
  online: boolean;
  ready: boolean;
  admin: boolean;
};
export const idle = (): Control => ({ drive: 0, turn: 0, fire: false });
export const int = (x: unknown, a: number, b: number): x is number =>
  typeof x === "number" && Number.isInteger(x) && x >= a && x <= b;
export function config(c: Config): Config {
  if (
    !c ||
    !int(c.mode, 0, 3) ||
    !int(c.total, 2, 10) ||
    !int(c.level, 0, 2) ||
    !int(c.bots, 0, c.total - 1) ||
    (c.mode >= 2 && (c.total < 4 || c.total % 2))
  )
    throw Error("房间配置无效");
  return { mode: c.mode, total: c.total, bots: c.bots, level: c.level };
}
export const version = 5;
export const names = [
  "齿轮",
  "苏打",
  "奶盖",
  "流星",
  "泡芙",
  "火花",
  "扳手",
  "云朵",
  "铜星",
];
export function botSeat(i: number, team: number): Seat {
  return {
    id: "bot" + i,
    name: "AI·" + names[i],
    team,
    bot: true,
    online: true,
    ready: true,
    admin: false,
  };
}
export const clamp = (n: number, min: number, max: number) =>
  Math.max(min, Math.min(n, max));
export const cleanName = (x: unknown) =>
  String(x ?? "")
    .replace(/[^\p{L}\p{N} _·-]/gu, "")
    .trim()
    .slice(0, 12) || "车手";