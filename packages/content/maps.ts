import { layouts } from "./layouts.ts";
export type Point = { x: number; y: number };
export type Tile = Point & { hp: number; dir: number } & (
    | { kind: "wall" | "brick"; hx: number; hy: number }
    | { kind: "mirror" | "gate" | "boost"; hx?: never; hy?: never }
  );
export const titles = [
  "十字短巷",
  "双门院",
  "折角仓库",
  "中央掩体",
  "双环工厂",
  "侧翼货场",
  "回字庭院",
  "交叉车站",
  "三线码头",
  "螺旋矿场",
  "四角堡垒",
  "分流街区",
  "环城高架",
  "四区港口",
  "双核基地",
  "网格工坊",
];
export const sizeNames = ["小型", "中型", "大型", "特大型"];
export const tier = (n: number) => (n <= 3 ? 0 : n <= 5 ? 1 : n <= 8 ? 2 : 3);
export const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
export function generator(seed: number) {
  let s = seed >>> 0;
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
}
export function mix<T>(a: T[], r: () => number) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
export const dirs = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
];

// Half-extents are in world cells. Both map views and the simulation use these values.
export const wallWidth = 1 / 3;
export const lanePitch = 2;
// Portals stay in the maps and simulation; flip this switch to restore them.
export const portalsEnabled = false;
export function buildMap(index: number, portals = portalsEnabled) {
  const grid = layouts[index].split("\n");
  const w = grid[0].length + 2,
    h = grid.length + 2;
  const tiles: Tile[] = [],
    spawns: Point[] = [],
    free: Point[] = [];
  function wall(p: Point, horizontal: boolean, brick: boolean) {
    // Join neighbouring sections over the full thickness at corners.
    const short = wallWidth / 2,
      half = lanePitch / 2;
    const axis = horizontal ? p.x : p.y;
    const limit = horizontal ? w : h;
    const start = axis === 1.5 ? 0 : axis - half - short;
    const end = axis === limit - 1.5 ? limit : axis + half + short;
    const center = (start + end) / 2,
      extent = (end - start) / 2;
    tiles.push({
      x: horizontal ? center : p.x,
      y: horizontal ? p.y : center,
      hx: horizontal ? extent : short,
      hy: horizontal ? short : extent,
      kind: brick ? "brick" : "wall",
      hp: 3,
      dir: 1,
    });
  }
  grid.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) {
      const ch = row[i],
        p = { x: i + 1.5, y: j + 1.5 };
      if (ch === "-" || ch === "|" || ch === "!" || ch === "=") {
        wall(p, ch === "-" || ch === "=", ch === "!" || ch === "=");
      } else if (ch === "x" || ch === "/" || ch === "o" || ch === ">") {
        if (ch === "o" && !portals) continue;
        tiles.push({
          ...p,
          kind: ch === "o" ? "gate" : ch === ">" ? "boost" : "mirror",
          hp: 3,
          dir: ch === "/" ? -1 : 1,
        });
      } else if (i % 2 === 0 && j % 2 === 0) {
        if (ch !== ".") spawns[parseInt(ch, 16) - 1] = p;
        free.push(p);
      }
    }
  });
  return { index, w, h, tiles, spawns, free };
}
export type Arena = ReturnType<typeof buildMap>;
export const maps = layouts.map((_, i) => buildMap(i));
