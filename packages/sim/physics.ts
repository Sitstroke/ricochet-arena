import type { Point, Tile } from "../content/maps.ts";
import { clamp } from "../protocol/index.ts";
// Ordinary shots and the trajectory guide share a single time limit.
export const shotSeconds = 7;
export const shotLimit = 5;
export const missileSeconds = 20;
export const missileTurn = 2.2;
export const missileAvoidTurn = 5;
export const missileLookahead = 1.2;
export const R = 0.348,
  B = 0.088,
  speed = 3.5,
  missileSpeed = speed * 0.9,
  dt = 1 / 60;
export type Field = { w: number; h: number; tiles: Tile[] };
export type Hit = Point & { t: number; wall?: Tile };
export const solid = (o: Tile) =>
  o.hp > 0 && o.kind !== "gate" && o.kind !== "boost";
export function overlaps(p: Point, o: Tile, r = R) {
  if (!solid(o)) return false;
  let x = p.x - o.x,
    y = p.y - o.y;
  if (o.kind === "mirror") {
    const along = clamp((x + y * o.dir) / 2, -0.37, 0.37);
    return Math.hypot(x - along, y - along * o.dir) < r + 0.075;
  }
  return (
    Math.max(0, Math.abs(x) - (o.hx ?? 0.5)) ** 2 +
      Math.max(0, Math.abs(y) - (o.hy ?? 0.5)) ** 2 <
    r * r
  );
}
export function fits(f: Field, p: Point, r = R) {
  return (
    p.x >= r &&
    p.y >= r &&
    p.x <= f.w - r &&
    p.y <= f.h - r &&
    !f.tiles.some(
      (o) =>
        Math.abs(p.x - o.x) < r + (o.hx ?? 0.5) &&
        Math.abs(p.y - o.y) < r + (o.hy ?? 0.5) &&
        overlaps(p, o, r),
    )
  );
}
// Normalized ray against a disc. Return distance to first contact.
export function disc(p: Point, v: Point, target: Point, r: number) {
  const x = p.x - target.x,
    y = p.y - target.y,
    c = x * x + y * y - r * r,
    d = x * v.x + y * v.y;
  if (c <= 0) return 0;
  if (d >= 0 || d * d < c) return Infinity;
  return -d - Math.sqrt(d * d - c);
}
// Continuous circle sweep: flat surfaces followed by round corners and mirror caps.
export function sweep(
  f: Field,
  p: Point,
  v: Point,
  max: number,
  r = B,
  ignore?: Tile,
): Hit | null {
  let result: Hit | null = null,
    limit = max;
  function accept(t: number, x: number, y: number, wall?: Tile) {
    if (t < -1e-7 || t > limit + 1e-8 || v.x * x + v.y * y >= -1e-8) return;
    if (
      result &&
      Math.abs(result.t - t) < 1e-7 &&
      result.x * x + result.y * y < 0.01
    ) {
      result.x = -v.x;
      result.y = -v.y;
      return;
    }
    result = { x, y, t: Math.max(t, 0), wall };
    limit = t;
  }
  if (Math.abs(v.x) > 1e-9)
    accept(((v.x > 0 ? f.w - r : r) - p.x) / v.x, -Math.sign(v.x), 0);
  if (Math.abs(v.y) > 1e-9)
    accept(((v.y > 0 ? f.h - r : r) - p.y) / v.y, 0, -Math.sign(v.y));
  for (const o of f.tiles) {
    const dx = p.x - o.x,
      dy = p.y - o.y,
      hx = o.hx ?? 0.5,
      hy = o.hy ?? 0.5;
    if (
      o === ignore ||
      !solid(o) ||
      Math.abs(dx) > hx + r + Math.abs(v.x) * limit ||
      Math.abs(dy) > hy + r + Math.abs(v.y) * limit
    )
      continue;
    if (o.kind === "mirror") {
      const a = Math.SQRT1_2,
        nx = -o.dir * a,
        ny = a,
        z = dx * nx + dy * ny,
        dot = v.x * nx + v.y * ny,
        k = Math.sign(z) || 1;
      const t = (k * (r + 0.075) - z) / dot;
      if (
        Number.isFinite(t) &&
        Math.abs(dx + t * v.x + (dy + t * v.y) * o.dir) <= 0.74
      )
        accept(t, nx * k, ny * k, o);
      for (const j of [-0.37, 0.37]) {
        const u = disc(p, v, { x: o.x + j, y: o.y + j * o.dir }, r + 0.075);
        if (u <= limit) {
          const x = dx + u * v.x - j,
            y = dy + u * v.y - j * o.dir,
            l = Math.hypot(x, y) || 1;
          accept(u, x / l, y / l, o);
        }
      }
    } else {
      const sx = Math.sign(v.x),
        sy = Math.sign(v.y);
      const tx = (-sx * (hx + r) - dx) / v.x,
        ty = (-sy * (hy + r) - dy) / v.y;
      if (Math.abs(dy + v.y * tx) <= hy + 1e-8) accept(tx, -sx, 0, o);
      if (Math.abs(dx + v.x * ty) <= hx + 1e-8) accept(ty, 0, -sy, o);
      if (r > 0)
        for (const x of [-hx, hx])
          for (const y of [-hy, hy]) {
            const t = disc(p, v, { x: o.x + x, y: o.y + y }, r);
            if (t <= limit) {
              const u = dx + t * v.x - x,
                w = dy + t * v.y - y;
              if (u * x >= 0 && w * y >= 0) {
                const l = Math.hypot(u, w) || 1;
                accept(t, u / l, w / l, o);
              }
            }
          }
    }
  }
  return result;
}
export const direction = (a: number) => ({ x: Math.cos(a), y: Math.sin(a) });
export const plus = (p: Point, v: Point, t: number) => ({
  x: p.x + v.x * t,
  y: p.y + v.y * t,
});
export function reflect(v: Point, h: Point) {
  const d = 2 * (v.x * h.x + v.y * h.y);
  return { x: v.x - d * h.x, y: v.y - d * h.y };
}
export function trace(
  f: Field,
  start: Point,
  v: Point,
  len: number,
  bounces: number,
) {
  const pts = [{ x: start.x, y: start.y }];
  let p = start;
  for (let i = 0; i <= bounces && len > 0; i++) {
    const hit = sweep(f, p, v, len),
      end = plus(p, v, hit?.t ?? len);
    pts.push(end);
    if (!hit) break;
    v = reflect(v, hit);
    p = plus(end, v, 0.0001);
    len -= hit.t;
  }
  return pts;
}
// Width in cells is shared by the hit test, the warning and the visible beam.
export const laserWidth = 0.32;
export function laserRay(f: Pick<Field, "w" | "h">, origin: Point, a: number) {
  const v = direction(a);
  const x = v.x === 0 ? Infinity : ((v.x > 0 ? f.w : 0) - origin.x) / v.x;
  const y = v.y === 0 ? Infinity : ((v.y > 0 ? f.h : 0) - origin.y) / v.y;
  const length = Math.min(x, y);
  return { origin, v, length, end: plus(origin, v, length) };
}
export function inBeam(ray: ReturnType<typeof laserRay>, target: Point) {
  return disc(ray.origin, ray.v, target, R + laserWidth / 2) <= ray.length;
}
