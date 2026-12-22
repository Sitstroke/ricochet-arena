import { describe, it, expect } from "vitest";
import {
  maps,
  dist,
  dirs,
  buildMap,
  wallWidth,
  lanePitch,
} from "../packages/content/maps.ts";
import {
  B,
  direction,
  fits,
  sweep,
  trace,
  R,
  laserRay,
  laserWidth,
  shotLimit,
  missileSeconds,
  missileSpeed,
  missileTurn,
  dt,
} from "../packages/sim/physics.ts";
import { game, shotGuide } from "../packages/sim/game.ts";
import {
  botSeat,
  config,
  guideGear,
  guideSeconds,
  missileGear,
} from "../packages/protocol/index.ts";
function sample(mode = 0, n = 2) {
  const seats = Array.from({ length: n }, (_, i) => ({
    ...botSeat(i, i % 2),
    id: String(i),
    admin: i === 0,
    bot: false,
  }));
  const e = game({ mode, total: n, level: 2, bots: 0 }, seats, 17);
  const g = e.state;
  g.phase = "play";
  g.tiles = [];
  g.tanks.forEach((p, i) =>
    Object.assign(p, {
      x: 2 + i * 4,
      y: 3.5,
      shield: 0,
      a: i % 2 ? Math.PI : 0,
    }),
  );
  return e;
}
describe("16 arena layouts", () => {
  for (const [i, m] of maps.entries())
    it("reachable and covered " + i, () => {
      expect(m).toEqual(buildMap(i));
      expect(m.tiles.filter((t) => t.kind === "gate")).toHaveLength(0);
      const enabled = buildMap(i, true);
      expect(enabled.tiles.filter((t) => t.kind === "gate")).toHaveLength(2);
      expect(m.tiles.some((t) => t.kind === "mirror")).toBe(true);
      const q = [m.spawns[0]],
        seen = new Set(q.map((t) => t.y * m.w + t.x));
      for (const p of q)
        for (const [x, y] of dirs) {
          const pt = { x: p.x + x, y: p.y + y },
            key = pt.y * m.w + pt.x;
          if (!seen.has(key) && fits(m, pt)) {
            seen.add(key);
            q.push(pt);
          }
        }
      expect(m.free.every((p) => seen.has(p.y * m.w + p.x))).toBe(true);
      for (const p of m.spawns) {
        expect(
          dirs.filter(([x, y]) => fits(m, { x: p.x + x, y: p.y + y })).length,
        ).toBeGreaterThanOrEqual(2);
        for (const z of m.spawns)
          if (p !== z)
            expect(
              sweep(
                m,
                p,
                direction(Math.atan2(z.y - p.y, z.x - p.x)),
                dist(p, z),
              ),
            ).toBeTruthy();
      }
    });
});
it("prevents invalid capacities", () => {
  for (const n of [1, 11, 15, 2.5])
    expect(() => config({ mode: 1, total: n, level: 0, bots: 0 })).toThrow();
  for (const n of [3, 5, 7, 9])
    expect(() => config({ mode: 2, total: n, level: 0, bots: 0 })).toThrow();
  expect(() => config({ mode: 3, total: 10, level: 0, bots: 10 })).toThrow();
});
it("circle hits a corner and returns", () => {
  const e = sample(),
    g = e.state;
  const pts = trace(g, { x: 1, y: 1 }, direction(-Math.PI * 0.75), 2.4, 1);
  expect(pts[1].x).toBeCloseTo(0.088);
  expect(pts[2].x).toBeGreaterThan(0.1);
  expect(pts[2].x).toBeCloseTo(pts[2].y);
});
it("normal ricochet destroys shooter, survivor scores once", () => {
  const e = sample(),
    g = e.state;
  g.tanks[0].a = Math.PI;
  g.tanks[0].admin = false;
  e.inputs[0].fire = true;
  e.step();
  e.inputs[0].fire = false;
  for (let i = 0; i < 80; i++) e.step();
  expect(g.tanks[0].alive).toBe(false);
  expect(g.tanks[1].score).toBe(1);
});
it("simultaneous elimination is a draw", () => {
  const e = sample();
  e.state.tanks[0].admin = false;
  for (const u of e.inputs) u.fire = true;
  e.step();
  for (const u of e.inputs) u.fire = false;
  for (let i = 0; i < 80; i++) e.step();
  expect(e.state.tanks.every((p) => !p.alive)).toBe(true);
  expect(e.state.message).toBe("平局");
});
it("mirror redirects the ball before turning", () => {
  const e = sample(),
    g = e.state;
  g.tiles.push({ x: 4, y: 3.5, dir: 1, kind: "mirror", hp: 3 });
  e.inputs[0].fire = true;
  e.step();
  e.inputs[0].fire = false;
  for (let i = 0; i < 32; i++) e.step();
  expect(g.shots[0].v.y).toBeCloseTo(1);
  expect(g.tiles[0].dir).toBe(-1);
});
it("all four rules score and close a match", () => {
  for (let m = 0; m < 4; m++) {
    const e = sample(m, m < 2 ? 2 : 4),
      g = e.state;
    if (m >= 2) {
      g.tanks[3].alive = false;
      g.tanks[2].y = 5;
    }
    g.tanks[0].score = 4;
    g.teams[0] = 4;
    e.inputs[0].fire = true;
    e.step();
    e.inputs[0].fire = false;
    for (let i = 0; i < 75; i++) e.step();
    expect(g.tanks[1].alive).toBe(false);
    if (m % 2) {
      expect(g.phase).toBe("play");
      g.clock = 1;
      e.step();
    }
    expect(g.phase).toBe("over");
    expect(g.winner).toBe(0);
  }
});
it("admin powers, revive and takeover do not duplicate tanks", () => {
  const e = sample(1),
    p = e.state.tanks[0];
  expect(e.admin(1, { kind: "super" })).toBe(false);
  e.admin(0, { kind: "super" });
  expect(p.power).toBe(15);
  e.admin(0, { kind: "toggle", value: 1 });
  expect(p.power).toBe(13);
  expect(e.admin(0, { kind: "jump", x: -1, y: -1 })).toBe(false);
  expect(e.admin(0, { kind: "jump", x: 3, y: 4 })).toBe(true);
  e.admin(0, { kind: "gear", value: 1 });
  p.alive = false;
  p.resp = 130;
  e.admin(0, { kind: "revive" });
  expect(p.resp).toBe(0);
  expect(p.alive).toBe(true);
  e.connect(0, false);
  expect(p.power).toBe(0);
  expect(e.admin(0, { kind: "super" })).toBe(false);
  e.connect(0, true);
  expect(e.state.tanks.length).toBe(2);
});
it("laser is only fired once during handover", () => {
  const e = sample(1),
    g = e.state;
  g.tanks[0].gear = 1;
  e.inputs[0].fire = true;
  e.step();
  e.connect(0, false);
  for (let i = 0; i < 10; i++) e.step();
  e.connect(0, true);
  for (let i = 0; i < 22; i++) e.step();
  expect(g.fx.filter((f) => f.kind === "laser")).toHaveLength(1);
  expect(g.tanks[0].score).toBe(1);
});
it("seeded local and server simulations agree", () => {
  const make = () =>
    game(
      { total: 6, mode: 3, level: 2, bots: 5 },
      Array.from({ length: 6 }, (_, i) => ({
        ...botSeat(i, i % 2),
        bot: i > 0,
      })),
      419,
    );
  const a = make(),
    b = make();
  for (let i = 0; i < 480; i++)
    for (const g of [a, b]) {
      g.inputs[0] = { turn: i % 4 ? 0 : 1, fire: i % 17 === 0, drive: 1 };
      g.step();
    }
  expect(a.state).toEqual(b.state);
});
it("a two-shot crossfire can be dodged without extra speed", () => {
  const test = (level: number) => {
    let successes = 0;
    for (let n = 0; n < 20; n++) {
      const e = sample(1),
        g = e.state,
        p = g.tanks[0];
      p.x = 5;
      p.y = 5;
      p.a = n % 2 ? 0.1 : -0.1;
      p.bot = true;
      p.admin = false;
      g.cfg.level = level;
      g.tanks[1].x = 12;
      g.tanks[1].y = 6;
      const k = n * 0.017;
      g.shots.push(
        {
          x: 5.75,
          y: 2.6 - k,
          v: { x: 0, y: 1 },
          owner: 1,
          left: 5,
          life: 100,
          bounced: false,
          id: 1,
        },
        {
          x: 2.65 - k,
          y: 5,
          v: { x: 1, y: 0 },
          owner: 1,
          left: 5,
          life: 100,
          bounced: true,
          id: 2,
        },
      );
      for (let i = 0; i < 60; i++) e.step();
      if (p.alive && Math.abs(p.y - 5) > R) successes++;
    }
    return successes;
  };
  const counts = [0, 1, 2].map(test);
  console.log("crossfire", counts);
  expect(counts[2]).toBeGreaterThanOrEqual(16);
  expect(counts[2]).toBeGreaterThan(counts[1]);
});
it("normal rounds expire on step 420 and still start with six ricochets", () => {
  const e = sample(1),
    g = e.state;
  g.w = 40;
  g.tanks[1].y = 7;
  e.inputs[0].fire = true;
  e.step();
  e.inputs[0].fire = false;
  expect(g.shots[0].left).toBe(6);
  for (let i = 1; i < 419; i++) e.step();
  expect(g.shots[0].life).toBe(1);
  e.step();
  expect(g.shots).toHaveLength(0);
});
it("keeps five ordinary shells and waits for the oldest to expire before the sixth", () => {
  const e = sample(1),
    g = e.state,
    p = g.tanks[0];
  g.w = 100;
  g.h = 20;
  g.tiles = [];
  Object.assign(p, { x: 2, y: 5, a: 0, cd: 0, gear: 0 });
  Object.assign(g.tanks[1], { x: 95, y: 15, alive: true, shield: 0 });
  e.inputs[0].fire = true;
  let steps = 0;
  while (g.shots.length < shotLimit && steps++ < 200) e.step();
  expect(g.shots).toHaveLength(shotLimit);
  for (let i = 0; i < 20; i++) e.step();
  expect(g.shots).toHaveLength(shotLimit);
  const initial = new Set(g.shots.map((s) => s.id));
  steps = 0;
  while (g.shots.length === shotLimit && steps++ < 500) e.step();
  expect(g.shots.length).toBeLessThan(shotLimit);
  e.step();
  expect(g.shots).toHaveLength(shotLimit);
  expect(g.shots.some((s) => !initial.has(s.id))).toBe(true);
  e.inputs[0].fire = false;
});
it("raises the ordinary shell cap to ten with rapid fire", () => {
  const e = sample(1),
    g = e.state,
    p = g.tanks[0];
  g.w = 120;
  g.h = 20;
  g.tiles = [];
  Object.assign(p, { x: 2, y: 5, a: 0, cd: 0, gear: 0, power: 4 });
  Object.assign(g.tanks[1], { x: 115, y: 15, alive: true, shield: 0 });
  e.inputs[0].fire = true;
  let steps = 0;
  while (g.shots.length < 10 && steps++ < 200) e.step();
  expect(g.shots).toHaveLength(10);
  for (let i = 0; i < 20; i++) e.step();
  expect(g.shots).toHaveLength(10);
  expect(g.shots.every((s) => s.owner === 0)).toBe(true);
});
it("does not count a tracking missile against the ordinary shell limit", () => {
  const e = sample(1),
    g = e.state,
    p = g.tanks[0];
  g.w = 120;
  g.h = 60;
  g.tiles = [];
  Object.assign(p, { x: 2, y: 5, a: 0, alive: true, cd: 0, gear: 0 });
  Object.assign(g.tanks[1], { x: 110, y: 50, alive: true, shield: 0 });
  p.gear = missileGear;
  e.inputs[0].fire = true;
  e.step();
  expect(g.shots.filter((s) => s.kind === "missile")).toHaveLength(1);
  p.gear = 0;
  p.cd = 0;
  let steps = 0;
  while (
    steps++ < 200 &&
    g.shots.filter((s) => s.kind !== "missile").length < shotLimit
  )
    e.step();
  expect(g.shots.filter((s) => s.kind !== "missile")).toHaveLength(shotLimit);
  expect(g.shots.filter((s) => s.kind === "missile")).toHaveLength(1);
  for (let i = 0; i < 20; i++) e.step();
  expect(g.shots.filter((s) => s.kind !== "missile")).toHaveLength(shotLimit);
});
it("single-use weapons and shield occupy one slot until fired or hit", () => {
  for (const gear of [1, 2, 3, 4]) {
    const e = sample(1),
      g = e.state,
      p = g.tanks[0];
    g.boxes.push({ x: p.x, y: p.y, gear });
    e.step();
    expect(p.gear).toBe(gear);
    g.boxes.push({ x: p.x, y: p.y, gear: (gear % 4) + 1 });
    e.step();
    expect(p.gear).toBe(gear);
    expect(g.boxes).toHaveLength(1);
    g.boxes = [];
    e.inputs[0].fire = gear !== 4;
    if (gear === 4) g.mines.push({ x: p.x, y: p.y, age: 48, owner: 1 });
    e.step();
    expect(p.gear).toBe(0);
    if (gear === 1) expect(p.charge).toBe(28);
    if (gear === 2) {
      expect(g.shots).toHaveLength(3);
      expect(g.shots.every((s) => s.life === 74 && s.left === 1)).toBe(true);
    }
    if (gear === 3) expect(g.mines).toHaveLength(1);
    if (gear === 4) expect(p.shield).toBe(24);
  }
});
it("grant and revoke on a live tank without changing seat, score or opponent", () => {
  for (const mode of [0, 1, 2, 3]) {
    const e = sample(mode, mode < 2 ? 2 : 4),
      p = e.state.tanks[1];
    p.score = 3;
    e.setAdmin(1, true);
    expect(e.admin(1, { kind: "super" })).toBe(true);
    expect(e.admin(1, { kind: "gear", value: 2 })).toBe(true);
    expect(e.state.tanks[0].power).toBe(0);
    e.setAdmin(1, false);
    expect(p).toMatchObject({
      id: "1",
      score: 3,
      admin: false,
      power: 0,
      gear: 0,
      custom: false,
    });
    expect(e.admin(1, { kind: "super" })).toBe(false);
  }
});
it("supports opening during countdown without enabling abilities after the match", () => {
  const e = sample(0),
    g = e.state;
  g.phase = "ready";
  expect(e.admin(0, { kind: "super" })).toBe(true);
  g.phase = "over";
  expect(e.admin(0, { kind: "toggle", value: 1 })).toBe(false);
});
it("a single wide beam reaches the edge through all tiles and enemy tanks", () => {
  const e = sample(1, 6),
    g = e.state,
    p = g.tanks[0];
  g.w = 33;
  g.h = 21;
  g.tiles = [
    {
      x: 4,
      y: 3.5,
      kind: "wall",
      hx: wallWidth / 2,
      hy: 1 + wallWidth / 2,
      hp: 3,
      dir: 1,
    },
    {
      x: 8,
      y: 3.5,
      kind: "brick",
      hx: wallWidth / 2,
      hy: 1 + wallWidth / 2,
      hp: 3,
      dir: 1,
    },
    { x: 12, y: 3.5, kind: "mirror", hp: 3, dir: 1 },
  ];
  g.tanks[2].gear = 4;
  g.tanks[3].y += R + laserWidth / 2 - 0.001;
  g.tanks[4].y += R + laserWidth / 2 + 0.001;
  g.tanks[5].x = 32;
  p.gear = 1;
  e.inputs[0].fire = true;
  e.step();
  e.inputs[0].fire = false;
  for (let i = 0; i < 27; i++) e.step();
  expect(g.tanks.every((t) => t.alive)).toBe(true);
  expect(p.gear).toBe(0);
  e.step();
  expect(g.tanks.map((t) => t.alive)).toEqual([
    true,
    false,
    true,
    false,
    true,
    false,
  ]);
  expect(g.tanks[2].gear).toBe(0);
  expect(p.score).toBe(3);
  expect(g.tiles[1].hp).toBe(3);
  expect(g.tiles[2].dir).toBe(1);
  expect(g.fx.filter((f) => f.kind === "laser").map((f) => f.end)).toEqual([
    { x: 33, y: 3.5 },
  ]);
  expect(g.shots).toHaveLength(0);
});
it("the beam crosses friendly tanks and reaches vertical and diagonal boundaries", () => {
  const e = sample(3, 4),
    g = e.state,
    p = g.tanks[0];
  p.gear = 1;
  e.inputs[0].fire = true;
  e.step();
  e.inputs[0].fire = false;
  for (let n = 0; n < 28; n++) e.step();
  expect(g.tanks.map((t) => t.alive)).toEqual([true, false, true, false]);
  expect(g.teams).toEqual([2, 0]);
  expect(laserRay(g, p, -Math.PI / 2).end.y).toBeCloseTo(0);
  expect(laserRay(g, p, Math.PI / 4).end.y).toBeCloseTo(g.h);
  expect(laserRay(g, p, Math.PI / 4).end.x).toBeCloseTo(p.x + g.h - p.y);
  expect(laserRay(g, p, Math.PI).end.x).toBeCloseTo(0);
});
it("a guidance pickup allows repeated ordinary fire and frees the slot after 15s", () => {
  const e = sample(1),
    g = e.state,
    p = g.tanks[0];
  g.w = 60;
  g.tanks[1].y = 5;
  g.boxes.push({ x: p.x, y: p.y, gear: guideGear });
  e.step();
  expect(p.guideTicks).toBe(15 * 60);
  e.inputs[0].fire = true;
  for (let n = 0; n < 17; n++) e.step();
  e.inputs[0].fire = false;
  expect(g.shots).toHaveLength(2);
  expect(p.gear).toBe(guideGear);
  for (let n = 17; n < guideSeconds * 60 - 1; n++) e.step();
  expect(p.guideTicks).toBe(1);
  e.step();
  expect(p.gear).toBe(0);
  expect(e.admin(0, { kind: "gear", value: guideGear })).toBe(true);
  expect(p.guideTicks).toBe(900);
  e.admin(0, { kind: "off" });
  expect(p.guideTicks).toBe(0);
});
it("all supplies appear in random supplies", () => {
  const found = new Set<number>();
  for (let seed = 1; seed <= 64; seed++) {
    const e = game(
      { total: 2, mode: 1, bots: 0, level: 0 },
      sample().state.tanks,
      seed,
    );
    e.state.phase = "play";
    e.state.clock = 10800 - 179;
    e.step();
    e.state.boxes.forEach((t) => found.add(t.gear));
  }
  expect([...found].sort()).toEqual([1, 2, 3, 4, 5, 6]);
});
describe("tracking missile", () => {
  const openField = (e: ReturnType<typeof sample>, w = 40, h = 30) => {
    const g = e.state;
    g.w = w;
    g.h = h;
    g.tiles = [];
    g.shots = [];
    g.boxes = [];
    g.mines = [];
    g.fx = [];
    return g;
  };
  const launch = (e: ReturnType<typeof sample>) => {
    const g = e.state,
      p = g.tanks[0];
    p.gear = missileGear;
    p.cd = 0;
    p.charge = 0;
    e.inputs[0].fire = true;
    e.step();
    e.inputs[0].fire = false;
    return g.shots.find((s) => s.kind === "missile")!;
  };
  const delta = (a: number, b: number) =>
    Math.atan2(Math.sin(a - b), Math.cos(a - b));

  it("takes one slot and fires one missile at 0.9x base speed", () => {
    const e = sample(1),
      g = openField(e),
      p = g.tanks[0];
    g.tanks[1].alive = false;
    Object.assign(p, { x: 2, y: 5, a: 0, cd: 0 });
    g.boxes.push({ x: p.x, y: p.y, gear: missileGear });
    e.step();
    expect(p.gear).toBe(missileGear);
    g.boxes = [];
    p.cd = 0;
    e.inputs[0].fire = true;
    e.step();
    e.inputs[0].fire = false;
    const shot = g.shots.find((s) => s.kind === "missile")!;
    expect(shot).toBeTruthy();
    expect(p.gear).toBe(0);
    expect(p.cd).toBe(60);
    expect(Math.hypot(shot.v.x, shot.v.y)).toBeCloseTo(1);
    const x = shot.x,
      y = shot.y;
    e.step();
    expect(Math.hypot(shot.x - x, shot.y - y)).toBeCloseTo(missileSpeed * dt, 6);
  });

  it("turns smoothly toward the nearest enemy on a curved path", () => {
    const e = sample(1),
      g = openField(e),
      p = g.tanks[0],
      target = g.tanks[1];
    Object.assign(p, { x: 4, y: 5, a: 0, cd: 0 });
    Object.assign(target, { x: 12, y: 12, alive: true, shield: 0 });
    const shot = launch(e);
    const wanted = Math.atan2(target.y - shot.y, target.x - shot.x);
    const points = [{ x: shot.x, y: shot.y }];
    const initial = Math.atan2(shot.v.y, shot.v.x);
    let previous = initial,
      most = 0;
    for (let i = 0; i < 70; i++) {
      e.step();
      if (!g.shots.includes(shot)) break;
      const angle = Math.atan2(shot.v.y, shot.v.x);
      most = Math.max(most, Math.abs(delta(angle, previous)));
      previous = angle;
      points.push({ x: shot.x, y: shot.y });
    }
    expect(g.shots).toContain(shot);
    expect(Math.abs(delta(previous, wanted))).toBeLessThan(
      Math.abs(delta(initial, wanted)),
    );
    expect(Math.abs(previous - initial)).toBeGreaterThan(0.2);
    expect(most).toBeLessThanOrEqual(missileTurn * dt + 1e-6);
    expect(most).toBeGreaterThan(0);
    const a = points[0],
      b = points[Math.floor(points.length / 3)],
      c = points[points.length - 1];
    const cross =
      (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    expect(Math.abs(cross)).toBeGreaterThan(0.05);
  });

  it("flies straight with no target and expires after 20 seconds", () => {
    const e = sample(1),
      g = openField(e, 80, 20),
      p = g.tanks[0];
    g.tanks[1].alive = false;
    Object.assign(p, { x: 2, y: 5, a: 0, cd: 0 });
    const shot = launch(e);
    const x = shot.x,
      y = shot.y,
      total = missileSeconds * 60;
    for (let n = 1; n < total - 1; n++) e.step();
    expect(g.shots).toContain(shot);
    expect(shot.life).toBe(1);
    expect(shot.y).toBeCloseTo(y, 6);
    expect(shot.x).toBeGreaterThan(x + 60);
    e.step();
    expect(g.shots).not.toContain(shot);
  });

  it("switches to the next nearest target when the first disappears", () => {
    const e = sample(1, 3),
      g = openField(e),
      p = g.tanks[0],
      first = g.tanks[1],
      second = g.tanks[2];
    Object.assign(p, { x: 2, y: 5, a: 0, cd: 0 });
    Object.assign(first, { x: 10, y: 5, alive: true, shield: 0 });
    Object.assign(second, { x: 2, y: 14, alive: true, shield: 0 });
    const shot = launch(e);
    for (let i = 0; i < 6; i++) e.step();
    expect(Math.abs(shot.v.y)).toBeLessThan(0.05);
    first.alive = false;
    for (let i = 0; i < 40; i++) e.step();
    expect(shot.v.y).toBeGreaterThan(0.35);
    expect(g.shots).toContain(shot);
  });

  it("ignores a closer teammate and hits the enemy", () => {
    const e = sample(2, 4),
      g = openField(e),
      p = g.tanks[0],
      enemy = g.tanks[1],
      ally = g.tanks[2];
    Object.assign(p, { x: 2, y: 5, a: 0, cd: 0 });
    Object.assign(ally, { x: 5, y: 5, alive: true, shield: 0 });
    Object.assign(enemy, { x: 9, y: 5, alive: true, shield: 0 });
    const shot = launch(e);
    for (let i = 0; i < 170 && g.shots.includes(shot); i++) e.step();
    expect(ally.alive).toBe(true);
    expect(ally.deaths).toBe(0);
    expect(enemy.alive).toBe(false);
    expect(p.kills).toBe(1);
  });

  it("uses normal hit rules for tanks, shields and invincibility", () => {
    let e = sample(1),
      g = openField(e, 40, 20),
      p = g.tanks[0],
      target = g.tanks[1];
    Object.assign(p, { x: 2, y: 5, a: 0, cd: 0 });
    Object.assign(target, {
      x: 6,
      y: 5,
      alive: true,
      shield: 0,
      gear: 0,
      power: 0,
    });
    let shot = launch(e);
    for (let i = 0; i < 120 && g.shots.includes(shot); i++) e.step();
    expect(target.alive).toBe(false);
    expect(p.kills).toBe(1);

    e = sample(1);
    g = openField(e, 40, 20);
    p = g.tanks[0];
    target = g.tanks[1];
    Object.assign(p, { x: 2, y: 5, a: 0, cd: 0 });
    Object.assign(target, {
      x: 6,
      y: 5,
      alive: true,
      shield: 0,
      gear: 4,
      power: 0,
    });
    shot = launch(e);
    for (let i = 0; i < 120 && g.shots.includes(shot); i++) e.step();
    expect(target.alive).toBe(true);
    expect(target.gear).toBe(0);
    expect(target.shield).toBe(24);

    e = sample(1);
    g = openField(e, 40, 20);
    p = g.tanks[0];
    target = g.tanks[1];
    Object.assign(p, { x: 2, y: 5, a: 0, cd: 0 });
    Object.assign(target, {
      x: 6,
      y: 5,
      alive: true,
      shield: 0,
      gear: 0,
      power: 1,
    });
    shot = launch(e);
    for (let i = 0; i < 120 && g.shots.includes(shot); i++) e.step();
    expect(target.alive).toBe(true);
    expect(g.shots).not.toContain(shot);
  });

  it("does not wait for a survivor's targetless missile", () => {
    const e = sample(0),
      g = openField(e),
      p = g.tanks[0];
    Object.assign(p, { x: 2, y: 5, a: 0, cd: 0 });
    g.tanks[1].alive = false;
    launch(e);
    expect(p.score).toBe(1);
    expect(g.phase).toBe("round");
  });

  it("steers around cover without damaging it or disappearing", () => {
    const e = sample(1),
      g = openField(e, 30, 20),
      p = g.tanks[0];
    g.tanks[1].alive = false;
    Object.assign(p, { x: 2, y: 5, a: 0, cd: 0 });
    g.tiles.push(
      {
        x: 6,
        y: 5,
        kind: "brick",
        hx: 0.2,
        hy: 2,
        hp: 3,
        dir: 1,
      },
      { x: 6, y: 8.5, kind: "mirror", hp: 3, dir: 1 },
    );
    const shot = launch(e);
    for (let i = 0; i < 300; i++) {
      e.step();
      expect(g.shots).toContain(shot);
      expect(fits(g, shot, B)).toBe(true);
    }
    expect(g.tiles[0].hp).toBe(3);
    expect(g.tiles[1].dir).toBe(1);
  });

  it("navigates around cover to hit a target behind a wall", () => {
    const e = sample(1),
      g = openField(e, 20, 20),
      p = g.tanks[0],
      target = g.tanks[1];
    Object.assign(p, { x: 2, y: 5, a: 0, cd: 0 });
    Object.assign(target, { x: 12, y: 5, alive: true, shield: 0 });
    g.tiles.push({
      x: 8,
      y: 5,
      kind: "wall",
      hx: wallWidth / 2,
      hy: 4,
      hp: 3,
      dir: 1,
    });
    const shot = launch(e);
    let steps = 0;
    for (
      ;
      steps < missileSeconds * 60 && g.shots.includes(shot);
      steps++
    ) {
      e.step();
      if (g.shots.includes(shot)) expect(fits(g, shot, B)).toBe(true);
    }
    expect(target.alive).toBe(false);
  });
});

describe("portal switch", () => {
  it("disables portals by default but keeps the teleport logic", () => {
    const m = buildMap(0);
    expect(m.tiles.some((t) => t.kind === "gate")).toBe(false);
    const enabled = buildMap(0, true);
    expect(enabled.tiles.filter((t) => t.kind === "gate")).toHaveLength(2);

    const e = sample(1),
      g = e.state,
      p = g.tanks[0];
    g.w = 40;
    g.h = 30;
    g.shots = [];
    g.boxes = [];
    g.mines = [];
    Object.assign(p, { x: 4.5, y: 5.5, a: 0, gate: false, cd: 60 });
    Object.assign(g.tanks[1], { x: 20, y: 15 });
    g.tiles = [
      { x: 4.5, y: 5.5, kind: "gate", hp: 3, dir: 1 },
      { x: 12.5, y: 5.5, kind: "gate", hp: 3, dir: 1 },
    ];
    e.step();
    expect(p.x).toBeCloseTo(12.5);
    expect(p.y).toBeCloseTo(5.5);
    expect(p.gate).toBe(true);
  });
});

it("the preview handles a rotating mirror and return fire without changing the map", () => {
  const e = sample(1),
    g = e.state,
    p = g.tanks[0];
  g.tiles.push({ x: 4, y: 3.5, kind: "mirror", hp: 3, dir: 1 });
  const preview = shotGuide(g, p);
  expect(preview.points[0].x).toBeCloseTo(2.4);
  expect(preview.points[1].x).toBeCloseTo(preview.points[2].x);
  expect(preview.points[2].y).toBeCloseTo(g.h - 0.088);
  expect(g.tiles[0].dir).toBe(1);
  g.tiles = [];
  p.a = Math.PI;
  expect(shotGuide(g, p).hitIndex).toBe(p.i);
});
it("predicted points coincide with actual impacts through multiple bounces", () => {
  let count = 0;
  for (const angle of [
    0, 0.28, 0.56, 0.873, 1.31, 1.78, 2.2, 3.54, 4.44, 5.2, 5.81,
  ]) {
    const e = sample(1),
      g = e.state,
      p = g.tanks[0];
    p.a = angle;
    g.tiles.push(
      { x: 4, y: 3.5, kind: "mirror", hp: 3, dir: 1 },
      {
        x: 2.5,
        y: 6.5,
        kind: "brick",
        hx: wallWidth / 2,
        hy: 1 + wallWidth / 2,
        hp: 1,
        dir: 1,
      },
      {
        x: 1.5,
        y: 1.5,
        kind: "wall",
        hx: wallWidth / 2,
        hy: 1 + wallWidth / 2,
        hp: 3,
        dir: 1,
      },
    );
    const original = JSON.stringify(g);
    const preview = shotGuide(g, p);
    expect(JSON.stringify(g)).toBe(original);
    const contacts = [];
    e.inputs[0].fire = true;
    for (let i = 0; i < 420; i++) {
      e.step();
      e.inputs[0].fire = false;
      for (const f of g.fx)
        if (f.kind === "spark" && f.t === g.t) contacts.push(f);
      if (!g.shots.length) break;
    }
    count += contacts.length;
    expect(contacts.length).toBeGreaterThanOrEqual(preview.points.length - 2);
    for (const [j, z] of contacts.entries()) {
      expect(z.x).toBeCloseTo(preview.points[j + 1].x, 5);
      expect(z.y).toBeCloseTo(preview.points[j + 1].y, 5);
    }
    expect(g.tanks.findIndex((t) => t.deaths > 0)).toEqual(preview.hitIndex);
  }
  expect(count).toBeGreaterThan(20);
});
describe("thin maze geometry", () => {
  it("uses the same wall edges for tanks, projectiles and the guide", () => {
    const e = sample(1),
      g = e.state,
      p = g.tanks[0];
    const hx = wallWidth / 2;
    g.tiles.push({
      x: 4.5,
      y: 2.5,
      hx,
      hy: 1 + hx,
      kind: "brick",
      hp: 1,
      dir: 1,
    });
    const edge = 4.5 - hx;
    expect(fits(g, { x: edge - R - 0.001, y: p.y })).toBe(true);
    expect(fits(g, { x: edge - R + 0.001, y: p.y })).toBe(false);
    expect(shotGuide(g, p).points[1].x).toBeCloseTo(edge - B);
    expect(g.tiles[0].hp).toBe(1);
    e.inputs[0].fire = true;
    e.step();
    e.inputs[0].fire = false;
    for (let n = 0; n < 40; n++) e.step();
    expect(g.tiles[0].hp).toBe(0);
    expect(g.shots[0].v.x).toBeCloseTo(-1);
    expect(fits(g, { x: 4.5, y: p.y })).toBe(true);
    expect(shotGuide(g, p).hitIndex).toBe(1);
  });
  it("fits two tanks abreast between parallel walls", () => {
    const e = sample(1),
      g = e.state;
    expect(lanePitch - wallWidth).toBeCloseTo(5 / 3);
    for (const y of [2.5, 4.5])
      g.tiles.push({
        x: 3.5,
        y,
        hx: 1 + wallWidth / 2,
        hy: wallWidth / 2,
        kind: "wall",
        hp: 3,
        dir: 1,
      });
    for (const [i, p] of g.tanks.entries()) {
      p.x = 1.5;
      p.y = i ? 3.9 : 3.1;
      p.a = 0;
      e.inputs[i].drive = 1;
    }
    for (let n = 0; n < 110; n++) e.step();
    expect(g.tanks.every((t) => t.x > 5.5)).toBe(true);
  });
  for (const m of maps)
    it("checks clear lanes and loops on " + m.index, () => {
      expect(m.spawns).toHaveLength(2 * (2 + (m.index >> 2)));
      for (const t of m.tiles) {
        if (t.kind === "wall" || t.kind === "brick") {
          expect(2 * Math.min(t.hx, t.hy)).toBeCloseTo(1 / 3);
          expect(2 * Math.max(t.hx, t.hy)).toBeGreaterThan(2);
        }
      }
      // Traverse real swept tank segments, with intact brick walls and without teleporting.
      // Gate positions stay walkable floor when portals are disabled; include them for loop checks.
      const enabled = buildMap(m.index, true);
      const roads = new Set(
        [
          ...m.free,
          ...m.tiles.filter((t) => t.kind === "boost"),
          ...enabled.tiles.filter((t) => t.kind === "gate"),
        ].map((p) => p.x + p.y * m.w),
      );
      const q = [m.spawns[0]],
        seen = new Set([q[0].x + q[0].y * m.w]);
      let edges = 0;
      for (const a of q) {
        let exits = 0;
        for (const [x, y] of dirs) {
          const p = { x: a.x + x * lanePitch, y: a.y + y * lanePitch },
            id = p.x + p.y * m.w;
          if (!roads.has(id) || sweep(m, a, { x, y }, lanePitch, R)) continue;
          exits++;
          edges++;
          if (!seen.has(id)) {
            seen.add(id);
            q.push(p);
          }
        }
        if (m.spawns.some((p) => dist(p, a) < 0.01))
          expect(exits).toBeGreaterThanOrEqual(2);
      }
      expect(seen.size).toBe(roads.size);
      expect(edges / 2 - roads.size + 1).toBeGreaterThanOrEqual(3);
    });
});
