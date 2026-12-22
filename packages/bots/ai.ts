import type { State, Tank } from "../sim/game.ts";
import type { Point } from "../content/maps.ts";
import { dist, dirs } from "../content/maps.ts";
import {
  trace,
  plus,
  direction,
  speed,
  missileSpeed,
  fits,
  sweep,
  R,
  inBeam,
  laserRay,
} from "../sim/physics.ts";
import { missileGear } from "../protocol/index.ts";
import type { Control } from "../protocol/index.ts";
const angle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const aim = (p: Point, q: Point) => Math.atan2(q.y - p.y, q.x - p.x);
const tile = (p: Point, w: number) => Math.floor(p.x) + w * Math.floor(p.y);
const cache = new WeakMap<State, { sig: number; walk: Uint8Array }>();
// A* over passable cell centres. Rebuild only when a wall breaks.
function waypoint(g: State, p: Tank, end: Point): Point {
  const w = g.w,
    sig = g.mapId * 1000 + g.tiles.filter((o) => o.hp <= 0).length;
  let grid = cache.get(g);
  const at = (k: number) => ({ x: (k % w) + 0.5, y: Math.floor(k / w) + 0.5 });
  if (grid?.sig !== sig) {
    grid = {
      sig,
      walk: Uint8Array.from({ length: w * g.h }, (_, k) => +fits(g, at(k))),
    };
    cache.set(g, grid);
  }
  const start = tile(p, w),
    goal = tile(end, w);
  const occupied = new Set(
    g.tanks.filter((t) => t.alive && t !== p).map((t) => tile(t, w)),
  );
  const from = new Map<number, number>(),
    cost = new Map([[start, 0]]),
    open = [start];
  const f = (i: number) => cost.get(i)! + dist(at(i), end);
  while (open.length) {
    let idx = 0;
    for (let i = 1; i < open.length; i++)
      if (f(open[i]) < f(open[idx])) idx = i;
    let cur = open.splice(idx, 1)[0];
    if (cur === goal) {
      if (cur === start) return end;
      while (from.get(cur) !== start) cur = from.get(cur)!;
      const q = at(cur),
        center = at(start);
      if (
        dist(center, p) > 0.14 &&
        sweep(g, p, direction(aim(p, q)), dist(p, q), R)
      )
        return center;
      return q;
    }
    for (const [x, y] of dirs) {
      const n = cur + x + y * w;
      if (!grid.walk[n] || Math.abs((n % w) - (cur % w)) > 1) continue;
      const next =
        cost.get(cur)! +
        1 +
        (occupied.has(n) ? 4 : 0) +
        (g.mines.some((m) => tile(m, w) === n) ? 6 : 0);
      if (next >= (cost.get(n) ?? Infinity)) continue;
      cost.set(n, next);
      from.set(n, cur);
      if (!open.includes(n)) open.push(n);
    }
  }
  return end;
}
export function decide(g: State, who: Tank[], inputs: Control[]) {
  const paths = g.shots
    .filter((s) => s.kind !== "missile")
    .map((s) => {
    const path = trace(g, s, s.v, Math.min(1, s.life / 60) * speed, s.left);
    const points: Point[] = [];
    let passed = 0;
    for (let j = 1; j < path.length; j++) {
      const a = path[j - 1],
        z = path[j],
        len = dist(a, z);
      while (
        points.length < 10 &&
        ((points.length + 1) * speed) / 10 <= passed + len + 0.00001
      ) {
        const u = (((points.length + 1) * speed) / 10 - passed) / (len || 1);
        points.push({ x: a.x + (z.x - a.x) * u, y: a.y + (z.y - a.y) * u });
      }
      passed += len;
    }
    return { s, points, first: dist(path[0], path[1] ?? path[0]) };
  });
  const missilePaths = g.shots
    .filter((s) => s.kind === "missile")
    .map((s) => {
      const points: Point[] = [];
      for (let j = 1; j <= 10; j++)
        points.push(plus(s, s.v, (missileSpeed * 0.1 * j)));
      return { s, points, first: 0 };
    });
  const beams = g.tanks
    .filter((t) => t.alive && t.charge)
    .map((t) => ({ shooter: t, ray: laserRay(g, t, t.laserA) }));
  for (const p of who) {
    const level = p.bot ? g.cfg.level : 1;
    const enemy = g.tanks
      .filter(
        (t) => t !== p && t.alive && (g.cfg.mode < 2 || p.team !== t.team),
      )
      .sort((a, b) => dist(p, a) - dist(p, b))[0];
    const loot =
      !p.gear &&
      g.boxes
        .filter((b) => dist(p, b) < (level ? 5 : 2))
        .sort((a, b) => dist(a, p) - dist(b, p))[0];
    const goal = loot || enemy || { x: g.w / 2, y: g.h / 2 };
    const inSight = (a: Point, z: Point) =>
      !sweep(g, a, direction(aim(a, z)), dist(a, z));
    const target = !sweep(g, p, direction(aim(p, goal)), dist(p, goal), R)
      ? goal
      : waypoint(g, p, goal);
    const laser = p.gear === 1,
      missile = p.gear === missileGear;
    const can = enemy && (laser || missile || inSight(p, enemy)),
      near = can && (laser || missile || dist(p, enemy) < 8);
    const desired = aim(p, near ? enemy : target),
      diff = angle(desired - p.a);
    const baseTurn =
      Math.abs(diff) < 0.05
        ? 0
        : Math.sign(diff) *
          Math.min(1, Math.abs(diff) / (([15, 8, 5][level] * 3.55) / 60));
    let move = {
      turn: baseTurn,
      drive: Math.abs(diff) > 0.65 || (near && dist(p, enemy) < 2) ? 0 : 1,
      fire: false,
    };
    const threats = [
      ...paths.filter(
        (o) =>
          dist(o.s, p) < 6.4 &&
          (o.s.owner === p.i ||
            g.cfg.mode < 2 ||
            g.tanks[o.s.owner].team !== p.team),
      ),
      ...missilePaths.filter(
        (o) =>
          o.s.owner !== p.i &&
          dist(o.s, p) < 6.4 &&
          (g.cfg.mode < 2 || g.tanks[o.s.owner].team !== p.team),
      ),
    ];
    // Easier opponents react to the closest threat. Hard mode compares all incoming paths.
    const relevant =
      level === 2
        ? threats
        : threats.sort((a, b) => dist(p, a.s) - dist(p, b.s)).slice(0, 1);
    const horizon = [2, 5, 10][level];
    let best = -Infinity;
    if (
      relevant.some((o) => o.points.some((pt) => dist(pt, p) < 1.9)) ||
      g.mines.some((m) => dist(m, p) < 1.25) ||
      beams.some(({ shooter }) => shooter !== p)
    ) {
      for (const drive of [move.drive, 1, -1, 0])
        for (const turn of [baseTurn, -1, 0, 1]) {
          let a = p.a,
            q: Point = p,
            value = 0,
            stuck = 0;
          for (let i = 0; i < horizon; i++) {
            a += turn * 0.355;
            const next = plus(
              q,
              direction(a),
              drive * 0.235 * (p.boost ? 1.45 : 1),
            );
            if (
              fits(g, next) &&
              !g.tanks.some((t) => t.alive && p !== t && dist(next, t) < 2 * R)
            )
              q = next;
            else stuck++;
            for (const { points, s, first } of relevant) {
              const pt = points[i];
              if (
                !pt ||
                (s.owner === p.i &&
                  !s.bounced &&
                  first > ((i + 1) * speed) / 10)
              )
                continue;
              const d = dist(q, pt);
              if (d < 0.62) value -= 110 - i * 5;
              else if (d < 0.95) value -= (0.95 - d) * 8;
            }
            for (const m of g.mines)
              if (dist(q, m) < 0.92)
                value -= (m.age + 6 * i > 48 ? 20 : 1) * (0.92 - dist(q, m));
            if (level === 2)
              for (const { shooter, ray } of beams)
                if (
                  shooter !== p &&
                  (g.cfg.mode < 2 || p.team !== shooter.team) &&
                  inBeam(ray, q)
                )
                  value -= 8;
          }
          value -=
            stuck * 0.2 +
            Math.abs(turn - baseTurn) * 0.8 +
            dist(q, target) * 0.5 +
            Math.abs(angle(p.a + 0.355 * turn - desired)) * 1.6;
          if (level === 2 && relevant.length)
            value +=
              dirs.filter(([x, y]) =>
                fits(g, { x: q.x + x * 0.6, y: q.y + y * 0.6 }),
              ).length * 0.35;
          if (drive === 0 && !near) value -= 0.65;
          if (value > best) {
            best = value;
            move = { drive, turn, fire: false };
          }
        }
    }
    const aligned =
      can &&
      (missile
        ? dist(p, enemy) <= 12
        : laser
          ? inBeam(laserRay(g, p, p.a), enemy)
          : Math.abs(angle(aim(p, enemy) - p.a)) < 0.08 + 0.27 / dist(p, enemy));
    move.fire =
      !!enemy &&
      (p.gear === 3
        ? dist(p, enemy) < 4
        : !!aligned ||
          (!can &&
            level > 0 &&
            g.t % 47 < 3 &&
            !sweep(g, p, direction(p.a), 1.25)));
    inputs[p.i] = move;
  }
}
