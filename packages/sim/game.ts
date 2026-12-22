import { maps, generator, tier, dist, mix } from "../content/maps.ts";
import type { Point } from "../content/maps.ts";
import { idle, int, gear, guideGear, guideSeconds, missileGear } from "../protocol/index.ts";
import type { Seat, Config, Control } from "../protocol/index.ts";
import {
  B,
  R,
  speed,
  shotSeconds,
  shotLimit,
  missileSeconds,
  missileSpeed,
  missileTurn,
  missileAvoidTurn,
  missileLookahead,
  dt,
  disc,
  sweep,
  reflect,
  plus,
  direction,
  fits,
  laserRay,
  inBeam,
} from "./physics.ts";
import type { Field } from "./physics.ts";
import { decide } from "../bots/ai.ts";
function tank(s: Seat, i: number) {
  return {
    ...s,
    i,
    x: 0,
    y: 0,
    a: 0,
    alive: true,
    kills: 0,
    deaths: 0,
    score: 0,
    gear: 0,
    guideTicks: 0,
    cd: 0,
    shield: 0,
    resp: 0,
    gate: false,
    boost: 0,
    charge: 0,
    laserA: 0,
    power: 0,
    custom: false,
    flash: 0,
    revive: 0,
  };
}
export type Tank = ReturnType<typeof tank>;
function equip(p: Tank, value: number, custom = false) {
  p.gear = value;
  p.guideTicks = value === guideGear ? guideSeconds * 60 : 0;
  p.custom = custom;
}
export type Shot = Point & {
  v: Point;
  id: number;
  owner: number;
  life: number;
  left: number;
  bounced: boolean;
  departing?: number;
  kind?: "missile";
  trail?: Point[];
};
type Mine = Point & { owner: number; age: number };
export type Effect = Point & {
  kind: string;
  id: number;
  t: number;
  end?: Point;
};
export type Action = { kind: string; value?: number; x?: number; y?: number };
export function game(c: Config, seats: Seat[], seed: number) {
  const rng = generator(seed),
    team = c.mode >= 2,
    points = !!(c.mode % 2);
  let map = maps[0],
    counter = 0;
  const state = {
    cfg: c,
    t: 0,
    round: 0,
    phase: "ready",
    until: 0,
    clock: 0,
    w: 0,
    h: 0,
    mapId: -1,
    tanks: seats.map(tank),
    tiles: [] as typeof map.tiles,
    shots: [] as Shot[],
    mines: [] as Mine[],
    boxes: [] as (Point & { gear: number })[],
    fx: [] as Effect[],
    teams: [0, 0],
    message: "",
    winner: -1,
  };
  const g = state,
    ts = g.tanks;
  const inputs = ts.map(() => idle());
  const side = (p: Tank) => (team ? p.team : p.i);
  function event(kind: string, p: Point, end?: Point) {
    g.fx.push({ kind, x: p.x, y: p.y, t: g.t, id: ++counter, end });
  }
  function spawn(p: Tank, spot: Point, prot: number) {
    Object.assign(p, {
      x: spot.x,
      y: spot.y,
      a: spot.x < g.w / 2 ? 0 : Math.PI,
      alive: true,
      gear: 0,
      guideTicks: 0,
      custom: false,
      resp: 0,
      gate: false,
      cd: 0,
      boost: 0,
      charge: 0,
      shield: prot,
      revive: 0,
      flash: 0,
    });
  }
  function round() {
    const id = tier(c.total) * 4;
    let next = id + Math.floor(rng() * 4);
    if (next === g.mapId) next = id + ((next - id + 1) % 4);
    map = maps[next];
    Object.assign(g, {
      w: map.w,
      h: map.h,
      mapId: next,
      tiles: map.tiles.map((o) => ({ ...o })),
      shots: [],
      boxes: [],
      fx: [],
      mines: [],
      message: "",
      phase: "ready",
      until: g.t + 150,
      clock: (points ? 180 : 90) * 60,
      round: g.round + 1,
    });
    const used = [0, 0];
    for (const p of ts) {
      const index = team ? p.team + 2 * used[p.team]++ : p.i;
      spawn(p, map.spawns[index], 60);
      inputs[p.i] = idle();
    }
  }
  round();
  const legal = (p: Point, ignore?: Tank) =>
    fits(g, p) &&
    !ts.some((o) => o !== ignore && o.alive && dist(o, p) < 2 * R);
  function revive(p: Tank, here = false) {
    const spots = map.free.filter(
      (x) => legal(x, p) && !g.mines.some((m) => dist(m, x) < 1),
    );
    function safety(x: Point) {
      let min = 100;
      for (const t of ts)
        if (t.alive && side(t) !== side(p)) min = Math.min(min, dist(t, x));
      return min;
    }
    const target =
      here && legal(p, p)
        ? p
        : spots.sort((a, b) =>
            here ? dist(a, p) - dist(b, p) : safety(b) - safety(a),
          )[0];
    if (!target) return;
    spawn(p, target, 75);
    event("spawn", p);
    if (
      g.phase === "last" &&
      new Set(ts.filter((o) => o.alive).map(side)).size > 1
    )
      g.phase = "play";
  }
  function admin(i: number, a: Action) {
    const p = ts[i];
    if (
      !p?.admin ||
      !p.online ||
      p.bot ||
      !["ready", "play", "last"].includes(g.phase)
    )
      return false;
    switch (a.kind) {
      case "toggle":
        if (!int(a.value, 0, 3)) return false;
        p.power ^= 1 << a.value;
        break;
      case "super":
        p.power = 15;
        break;
      case "off":
        clear(p);
        break;
      case "gear":
        if (!int(a.value, 0, gear.length - 1) || !p.alive) return false;
        equip(p, a.value, true);
        p.charge = 0;
        break;
      case "jump": {
        const q = { x: Number(a.x), y: Number(a.y) };
        if (!p.alive || !legal(q, p)) return false;
        event("spawn", p);
        Object.assign(p, q);
        event("spawn", p);
        break;
      }
      case "revive":
        if (p.alive || (!points && g.phase === "last" && p.revive <= 0))
          return false;
        revive(p, true);
        break;
      default:
        return false;
    }
    return true;
  }
  function clear(p: Tank) {
    p.power = 0;
    if (p.custom) {
      equip(p, 0);
      p.charge = 0;
    }
  }
  function setAdmin(i: number, enabled: boolean) {
    const p = ts[i];
    if (!p || p.bot) return;
    p.admin = enabled;
    if (!enabled) clear(p);
  }
  function connect(i: number, online: boolean) {
    const p = ts[i];
    if (!p) return;
    p.online = online;
    inputs[i] = idle();
    if (!online) clear(p);
  }
  function supply() {
    const count = tier(c.total) + 2;
    const sites = mix(
      map.free.filter(
        (q) =>
          !ts.some((p) => p.alive && dist(p, q) < 1.55) &&
          !g.mines.some((m) => dist(m, q) < 1) &&
          !g.tiles.some((o) => o.kind === "gate" && dist(o, q) < 1.5),
      ),
      rng,
    );
    if (!g.boxes.length)
      sites.sort((a, b) => Math.abs(a.x - g.w / 2) - Math.abs(b.x - g.w / 2));
    let n = count >= 4 ? 2 : 1;
    for (const q of sites) {
      if (g.boxes.length >= count || n <= 0) break;
      if (g.boxes.every((k) => dist(k, q) > 3)) {
        g.boxes.push({ ...q, gear: 1 + Math.floor(rng() * (gear.length - 1)) });
        n--;
      }
    }
  }
  function hit(p: Tank, owner: number) {
    if (!p.alive || p.shield > 0 || p.power & 1) return;
    if (p.gear === 4) {
      p.gear = 0;
      p.custom = false;
      p.shield = 24;
      event("spawn", p);
      return;
    }
    p.alive = false;
    if (p.gear === guideGear) equip(p, 0);
    p.charge = 0;
    p.deaths++;
    p.resp = points ? 180 : 0;
    p.revive = 180;
    event("boom", p);
    const killer = ts[owner];
    if (p.i !== owner && side(p) !== side(killer)) {
      killer.kills++;
      if (points) {
        killer.score++;
        g.teams[killer.team]++;
      }
    }
  }
  const targets = (owner: number) =>
    ts.filter((p) => isTarget(p, ts[owner], team));
  function fire(p: Tank) {
    if (p.gear === 1) {
      p.charge = 28;
      p.laserA = p.a;
      p.gear = 0;
      p.cd = 60;
      return;
    }
    if (p.gear === missileGear) {
      g.shots.push(makeMissile(g, p, ++counter));
      p.gear = 0;
      p.cd = 60;
      p.flash = 6;
      event("fire", p);
      return;
    }
    if (p.gear === 3) {
      if (g.tiles.some((o) => o.kind === "gate" && dist(p, o) < 1.4)) return;
      g.mines.push({ x: p.x, y: p.y, owner: p.i, age: 0 });
      p.gear = 0;
      p.cd = 25;
      event("drop", p);
      return;
    }
    const spread = p.gear === 2,
      rapid = !!(p.power & 4);
    if (
      !spread &&
      g.shots.filter((s) => s.owner === p.i && s.kind !== "missile").length >=
        (rapid ? shotLimit * 2 : shotLimit)
    )
      return;
    if (spread) p.gear = 0;
    for (const offset of spread ? [-0.23, 0, 0.23] : [0]) {
      g.shots.push(makeShot(g, p, offset, spread, ++counter));
    }
    p.cd = rapid ? 8 : 16;
    p.flash = 6;
    event("fire", p);
  }
  function advance(p: Tank, u: Control) {
    for (const k of ["cd", "shield", "boost", "flash"] as const)
      if (p[k]) p[k]--;
    if (p.guideTicks && !--p.guideTicks) equip(p, 0);
    if (p.charge && !--p.charge) {
      const beam = laserRay(g, p, p.laserA);
      event("laser", p, beam.end);
      for (const t of targets(p.i)) if (t !== p && inBeam(beam, t)) hit(t, p.i);
    }
    if (!p.charge) p.a += u.turn * 3.55 * dt;
    const q = plus(
      p,
      direction(p.a),
      u.drive * dt * 2.35 * (p.boost ? 1.45 : 1) * (p.power & 2 ? 1.5 : 1),
    );
    if (legal({ x: q.x, y: p.y }, p)) p.x = q.x;
    if (legal({ x: p.x, y: q.y }, p)) p.y = q.y;
    const gate = g.tiles.find((o) => o.kind === "gate" && dist(o, p) < 0.48);
    if (!gate) p.gate = false;
    else if (!p.gate) {
      const exit = g.tiles.find((o) => o.kind === "gate" && o !== gate);
      if (exit && legal(exit, p)) {
        p.gate = true;
        p.x = exit.x;
        p.y = exit.y;
        event("spawn", p);
      }
    }
    if (g.tiles.some((o) => o.kind === "boost" && dist(p, o) < 0.48))
      p.boost = 40;
    if (g.phase !== "play") return;
    if (u.fire && !p.cd && !p.charge) fire(p);
  }
  function fly(s: Shot) {
    return (
      travelShot(
        g,
        s,
        speed * dt,
        targets(s.owner),
        (p) => hit(p, s.owner),
        () => event("spark", s),
      ) && --s.life > 0
    );
  }
  function flyMissile(s: Shot) {
    const candidates = targets(s.owner).filter((p) => p.i !== s.owner);
    let wanted: number | undefined;
    if (candidates.length) {
      let target = candidates[0],
        gap = dist(s, target);
      for (const p of candidates) {
        const d = dist(s, p);
        if (d < gap) {
          gap = d;
          target = p;
        }
      }
      wanted = Math.atan2(target.y - s.y, target.x - s.x);
    }
    const current = Math.atan2(s.v.y, s.v.x),
      step = missileSpeed * dt,
      look = Math.max(missileLookahead, step),
      avoidRadius = B + 0.05,
      danger = !!sweep(g, s, s.v, look, avoidRadius),
      maxTurn = (danger ? missileAvoidTurn : missileTurn) * dt,
      delta = (a: number, b: number) =>
        Math.atan2(Math.sin(a - b), Math.cos(a - b)),
      score = (a: number, limit: number) => {
        const d = direction(a),
          wall = sweep(g, s, d, limit, avoidRadius),
          clearance = (wall ? wall.t : limit) / limit;
        let value = clearance * 4 - Math.abs(a - current) * 0.25;
        if (wanted !== undefined) value -= Math.abs(delta(wanted, a));
        return value;
      };
    let angle = current;
    if (wanted !== undefined && !danger) {
      angle =
        current +
        Math.max(-maxTurn, Math.min(maxTurn, delta(wanted, current)));
    } else if (danger) {
      let best = -Infinity;
      for (let i = -4; i <= 4; i++) {
        const a = current + (maxTurn * i) / 4,
          value = score(a, look);
        if (value > best) {
          best = value;
          angle = a;
        }
      }
    }
    let dir = direction(angle);
    if (sweep(g, s, dir, step, B)) {
      let safe = false,
        best = -Infinity;
      for (let i = -4; i <= 4; i++) {
        const a = current + (maxTurn * i) / 4,
          d = direction(a);
        if (sweep(g, s, d, step, B)) continue;
        const value = score(a, look) - Math.abs(delta(a, angle)) * 0.15;
        if (value > best) {
          best = value;
          safe = true;
          angle = a;
          dir = d;
        }
      }
      if (!safe) {
        let best = -Infinity,
          escape: number | undefined;
        for (let i = 0; i < 48; i++) {
          const a = (i / 48) * Math.PI * 2,
            d = direction(a);
          if (sweep(g, s, d, step, B)) continue;
          const wall = sweep(g, s, d, look, avoidRadius),
            clearance = (wall ? wall.t : look) / look;
          let value = clearance * 4;
          if (wanted !== undefined) value -= Math.abs(delta(wanted, a)) * 0.8;
          value -= Math.abs(delta(a, current)) * 0.4;
          if (value > best) {
            best = value;
            escape = a;
          }
        }
        if (escape === undefined) {
          let clearance = -1;
          for (let i = 0; i < 48; i++) {
            const a = (i / 48) * Math.PI * 2,
              hit = sweep(g, s, direction(a), look, B),
              gap = hit ? hit.t : look;
            if (gap > clearance) {
              clearance = gap;
              escape = a;
            }
          }
        }
        const limit = Math.max(maxTurn, missileAvoidTurn * dt);
        s.v = direction(
          current +
            Math.max(
              -limit,
              Math.min(limit, delta(escape ?? current, current)),
            ),
        );
        return --s.life > 0;
      }
    }
    s.v = dir;
    let length = step,
      victim: Tank | undefined;
    for (const p of candidates) {
      const n = disc(s, s.v, p, R + B);
      if (n <= length) {
        length = n;
        victim = p;
      }
    }
    Object.assign(s, plus(s, s.v, length));
    if (victim) {
      hit(victim, s.owner);
      event("spark", s);
      return false;
    }
    if (s.life % 3 === 0) {
      s.trail ??= [];
      s.trail.push({ x: s.x, y: s.y });
      if (s.trail.length > 32) s.trail.shift();
    }
    return --s.life > 0;
  }
  const label = (w: number) => (team ? ["蓝队", "红队"][w] : ts[w].name);
  function finish(w: number, final: boolean) {
    if (!points && w >= 0) {
      if (team) g.teams[w]++;
      else ts[w].score++;
    }
    g.winner = w;
    const won =
      final ||
      (!points &&
        (team ? g.teams : ts.map((p) => p.score)).some((n) => n >= 5));
    g.phase = won ? "over" : "round";
    g.until = g.t + 150;
    g.message = w < 0 ? "平局" : label(w) + (won ? " 获胜" : " 拿下本回合");
    if (won) ts.forEach(clear);
  }
  function step() {
    if (g.phase === "over") return;
    g.t++;
    g.fx = g.fx.filter((e) => g.t - e.t < 30);
    if (g.phase === "round") {
      if (g.t >= g.until) round();
      return;
    }
    if (g.phase === "ready") {
      if (g.t >= g.until) g.phase = "play";
      return;
    }
    g.clock--;
    if (
      g.phase === "play" &&
      (points ? 10800 : 5400) - g.clock >= 180 &&
      ((points ? 10800 : 5400) - g.clock - 180) % 360 === 0
    )
      supply();
    const auto = ts.filter(
      (p) =>
        p.alive &&
        (p.bot || !p.online) &&
        (g.t + p.i * 3) % [15, 8, 5][p.bot ? c.level : 1] === 0,
    );
    if (auto.length) decide(g, auto, inputs);
    for (const p of ts) {
      if (!p.alive) {
        if (p.revive > 0) p.revive--;
        if (p.resp && !--p.resp) revive(p);
        continue;
      }
      advance(p, inputs[p.i]);
    }
    if (g.phase === "play")
      g.boxes = g.boxes.filter((box) => {
        const near = ts
          .filter((p) => p.alive && !p.gear && dist(box, p) < 0.55)
          .sort((a, b) => dist(a, box) - dist(b, box));
        if (!near.length) return true;
        const p =
          near.length > 1 &&
          dist(near[0], box) === dist(near[1], box) &&
          rng() < 0.5
            ? near[1]
            : near[0];
        equip(p, box.gear);
        event("drop", p);
        return false;
      });
    g.shots = g.shots.filter((s) =>
      s.kind === "missile" ? flyMissile(s) : fly(s),
    );
    g.mines = g.mines.filter((m) => {
      if (++m.age > 720) return false;
      if (m.age > 48 && targets(m.owner).some((p) => dist(p, m) < 0.56)) {
        for (const p of targets(m.owner)) if (dist(m, p) < 1) hit(p, m.owner);
        event("boom", m);
        return false;
      }
      return true;
    });
    if (points) {
      if (g.clock <= 0) {
        const scores = team ? g.teams : ts.map((p) => p.score),
          max = Math.max(...scores);
        finish(
          scores.filter((n) => n === max).length === 1
            ? scores.indexOf(max)
            : -1,
          true,
        );
      }
    } else {
      const alive = new Set(ts.filter((p) => p.alive).map(side));
      if (alive.size <= 1) {
        g.phase = "last";
        const pendingShot = g.shots.some(
          (s) =>
            s.kind !== "missile" ||
            targets(s.owner).some((p) => p.i !== s.owner),
        );
        if (
          (!pendingShot &&
            !ts.some(
              (p) =>
                (p.alive && p.charge) ||
                (p.admin && !p.alive && p.online && p.revive > 0),
            )) ||
          g.clock <= 0
        )
          finish([...alive][0] ?? -1, false);
      } else if (g.clock <= 0) finish(-1, false);
    }
  }
  return { state, step, inputs, connect, admin, setAdmin };
}
export type Engine = ReturnType<typeof game>;
export type State = Engine["state"];
function isTarget(p: Tank, shooter: Tank, team: boolean) {
  return p.alive && (p.i === shooter.i || !team || p.team !== shooter.team);
}
function makeShot(
  f: Field,
  p: Tank,
  offset: number,
  spread: boolean,
  id: number,
): Shot {
  const v = direction(p.a + offset);
  // Don't skip a surface when firing almost flush against a wall.
  const muzzle = Math.min(
    0.4,
    Math.max(0, (sweep(f, p, v, 0.4)?.t ?? 0.401) - 0.001),
  );
  return {
    ...plus(p, v, muzzle),
    v,
    id,
    owner: p.i,
    life: spread ? 75 : shotSeconds * 60,
    left: spread ? 1 : 6,
    bounced: false,
  };
}

function makeMissile(f: Field, p: Tank, id: number): Shot {
  const v = direction(p.a);
  const muzzle = Math.min(
    0.4,
    Math.max(0, (sweep(f, p, v, 0.4)?.t ?? 0.401) - 0.001),
  );
  const start = plus(p, v, muzzle);
  return {
    ...start,
    v,
    id,
    owner: p.i,
    life: missileSeconds * 60,
    left: 0,
    bounced: false,
    kind: "missile",
    trail: [{ x: start.x, y: start.y }],
  };
}

// The live round advances one tick. A preview follows the same collisions
// through the whole remaining range on its own copy of the mutable tiles.
function travelShot(
  f: Field,
  s: Shot,
  travel: number,
  targets: Tank[],
  onHit: (p: Tank) => void,
  onImpact: () => void,
) {
  while (travel > 0) {
    if (s.departing !== undefined && dist(s, f.tiles[s.departing]) > 0.72)
      s.departing = undefined;
    const wall = sweep(
      f,
      s,
      s.v,
      travel,
      B,
      s.departing !== undefined ? f.tiles[s.departing] : undefined,
    );
    let length = wall?.t ?? travel,
      enemy: Tank | undefined;
    for (const p of targets) {
      if (!s.bounced && s.owner === p.i) continue;
      const n = disc(s, s.v, p, R + B);
      if (n <= length) {
        length = n;
        enemy = p;
      }
    }
    Object.assign(s, plus(s, s.v, length));
    if (enemy) {
      onHit(enemy);
      onImpact();
      return false;
    }
    if (!wall) return true;
    const o = wall.wall;
    if (o?.kind === "brick") o.hp--;
    if (o?.kind === "mirror") {
      o.dir *= -1;
      s.departing = f.tiles.indexOf(o);
    }
    onImpact();
    if (s.left-- <= 0) return false;
    s.v = reflect(s.v, wall);
    s.bounced = true;
    Object.assign(s, plus(s, s.v, 0.0001));
    travel -= length;
  }
  return true;
}
export function shotGuide(g: State, p: Tank, offset = 0) {
  const field: Field = {
    w: g.w,
    h: g.h,
    tiles: g.tiles.map((t) =>
      t.kind === "mirror" || t.kind === "brick" ? { ...t } : t,
    ),
  };
  const shot = makeShot(field, p, offset, p.gear === 2, 0);
  const points = [{ x: shot.x, y: shot.y }];
  let hitIndex = -1;
  const mark = () => points.push({ x: shot.x, y: shot.y });
  if (
    travelShot(
      field,
      shot,
      speed * dt * shot.life,
      g.tanks.filter((t) => isTarget(t, p, g.cfg.mode >= 2)),
      (t) => {
        hitIndex = t.i;
      },
      mark,
    )
  )
    mark();
  return { points, hitIndex };
}
