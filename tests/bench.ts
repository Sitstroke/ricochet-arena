import { game } from "../packages/sim/game.ts";
import { botSeat } from "../packages/protocol/index.ts";
import { performance } from "node:perf_hooks";
import assert from "node:assert/strict";
for (const bots of [0, 9]) {
  const ticks: number[] = [];
  let kills = 0;
  const count = Number(process.argv[2] || 5);
  for (let j = 0; j < count; j++) {
    const seats = Array.from({ length: 10 }, (_, i) => ({
      ...botSeat(i % 9, i % 2),
      id: String(i),
      bot: i > 0 && bots > 0,
      admin: i === 0,
    }));
    const e = game({ total: 10, bots, mode: 3, level: 2 }, seats, 99 * j + 17);
    for (let tick = 0; tick < 10950; tick++) {
      const now = performance.now();
      if (tick === 165) e.admin(0, { kind: "super" });
      if (tick % 100 === 0) e.admin(0, { kind: "gear", value: 2 });
      if (tick === 1800) e.connect(0, false);
      if (tick === 1920) e.connect(0, true);
      for (let i = 0; i < 10 - bots; i++)
        if (e.state.tanks[i].online)
          e.inputs[i] = {
            drive: Math.sin(tick / 73 + i),
            turn: Math.cos(tick / 55 + i),
            fire: true,
          };
      e.step();
      ticks.push(performance.now() - now);
    }
    assert.equal(e.state.phase, "over");
    assert(e.state.tanks.every((p) => isFinite(p.x) && isFinite(p.y)));
    kills += e.state.tanks.reduce((a, t) => a + t.kills, 0);
  }
  ticks.sort((a, b) => a - b);
  const p95 = ticks[Math.floor(ticks.length * 0.95)];
  console.log({
    bots,
    kills,
    simSeconds: count * 180,
    steps: ticks.length,
    p95,
    max: ticks.at(-1),
  });
  assert(p95 < 8);
}
