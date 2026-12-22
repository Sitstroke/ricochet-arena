import type { State, Tank } from "../../packages/sim/game.ts";
import type { Point } from "../../packages/content/maps.ts";
import { laserWidth, laserRay } from "../../packages/sim/physics.ts";
import { shotGuide } from "../../packages/sim/game.ts";
import { guideGear, missileGear } from "../../packages/protocol/index.ts";
export const colors = [
  "#2467c9",
  "#e24c2f",
  "#009775",
  "#8c52bd",
  "#d7860f",
  "#c73779",
  "#13879f",
  "#818619",
  "#9e5e3a",
  "#34405b",
];
export const tone = (g: State, p: Tank) =>
  colors[g.cfg.mode >= 2 ? p.team : p.i];
const tau = Math.PI * 2;
const floor = document.createElement("canvas");
let cached = "";
export function paint(
  canvas: HTMLCanvasElement,
  g: State,
  mine: number[],
  shake: boolean,
) {
  const dpr = Math.min(devicePixelRatio, 2.25);
  const ratio = Math.min(canvas.clientWidth / g.w, canvas.clientHeight / g.h);
  if (ratio < 1) return;
  const w = Math.round(g.w * ratio * dpr),
    h = Math.round(g.h * ratio * dpr);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const scale = w / g.w;
  const view = canvas.getContext("2d")!;
  let c = view;
  function rect(
    x: number,
    y: number,
    w: number,
    h: number,
    fill: string,
    r = 0,
  ) {
    c.fillStyle = fill;
    c.beginPath();
    c.roundRect(x, y, w, h, r);
    c.fill();
  }
  function dot(x: number, y: number, r: number, fill: string) {
    c.fillStyle = fill;
    c.beginPath();
    c.arc(x, y, r, 0, tau);
    c.fill();
  }
  function line(
    x: number,
    y: number,
    a: number,
    b: number,
    color: string,
    size: number,
  ) {
    c.beginPath();
    c.strokeStyle = color;
    c.lineWidth = size;
    c.moveTo(x, y);
    c.lineTo(a, b);
    c.stroke();
  }
  function ring(x: number, y: number, r: number, color: string, size: number) {
    c.beginPath();
    c.arc(x, y, r, 0, tau);
    c.strokeStyle = color;
    c.lineWidth = size;
    c.stroke();
  }
  function text(
    s: string,
    x: number,
    y: number,
    size: number,
    color = "#fff",
    border = true,
  ) {
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.font = "700 " + size + 'px Arial,"Microsoft YaHei",sans-serif';
    if (border) {
      c.strokeStyle = "#18273a";
      c.lineJoin = "round";
      c.lineWidth = size * 0.14;
      c.strokeText(s, x, y);
    }
    c.fillStyle = color;
    c.fillText(s, x, y);
  }
  function local(p: Point, a = 0) {
    c.save();
    c.translate(p.x, p.y);
    c.rotate(a);
  }
  function drawMissile(color: string) {
    c.lineJoin = "round";
    c.lineCap = "round";
    c.fillStyle = "#ff7a2f";
    c.beginPath();
    c.moveTo(-0.24, 0);
    c.lineTo(-0.52, -0.06);
    c.lineTo(-0.44, -0.018);
    c.lineTo(-0.58, 0);
    c.lineTo(-0.44, 0.018);
    c.lineTo(-0.52, 0.06);
    c.closePath();
    c.fill();
    c.fillStyle = "#ffb02e";
    c.beginPath();
    c.moveTo(-0.24, 0);
    c.lineTo(-0.44, -0.026);
    c.lineTo(-0.38, 0);
    c.lineTo(-0.44, 0.026);
    c.closePath();
    c.fill();
    c.fillStyle = "#fff3ae";
    c.beginPath();
    c.moveTo(-0.24, 0);
    c.lineTo(-0.35, -0.012);
    c.lineTo(-0.31, 0);
    c.lineTo(-0.35, 0.012);
    c.closePath();
    c.fill();
    c.fillStyle = "#ffb02e";
    c.strokeStyle = "#252928";
    c.lineWidth = 0.018;
    for (const side of [-1, 1]) {
      c.beginPath();
      c.moveTo(-0.16, side * 0.05);
      c.lineTo(-0.28, side * 0.13);
      c.lineTo(-0.23, side * 0.035);
      c.closePath();
      c.fill();
      c.stroke();
    }
    c.beginPath();
    c.moveTo(0.28, 0);
    c.bezierCurveTo(0.21, -0.04, 0.13, -0.062, 0.02, -0.066);
    c.lineTo(-0.19, -0.052);
    c.quadraticCurveTo(-0.25, -0.045, -0.25, 0);
    c.quadraticCurveTo(-0.25, 0.045, -0.19, 0.052);
    c.lineTo(0.02, 0.066);
    c.bezierCurveTo(0.13, 0.062, 0.21, 0.04, 0.28, 0);
    c.closePath();
    c.fillStyle = color;
    c.fill();
    c.strokeStyle = "#252928";
    c.lineWidth = 0.02;
    c.stroke();
    c.beginPath();
    c.moveTo(0.28, 0);
    c.bezierCurveTo(0.21, -0.04, 0.13, -0.062, 0.02, -0.066);
    c.lineTo(0.02, 0.066);
    c.bezierCurveTo(0.13, 0.062, 0.21, 0.04, 0.28, 0);
    c.closePath();
    c.fillStyle = "#fff5cd";
    c.fill();
    c.lineWidth = 0.013;
    c.stroke();
    c.fillStyle = "#fff5cd";
    c.beginPath();
    c.roundRect(-0.1, -0.056, 0.036, 0.112, 0.012);
    c.fill();
    c.beginPath();
    c.moveTo(-0.17, -0.037);
    c.quadraticCurveTo(-0.015, -0.03, 0.1, -0.018);
    c.strokeStyle = "rgba(255,255,255,0.3)";
    c.lineWidth = 0.012;
    c.stroke();
  }
  const key = [w, h, g.mapId].join("/");
  if (key !== cached) {
    cached = key;
    floor.width = w;
    floor.height = h;
    c = floor.getContext("2d")!;
    c.scale(scale, scale);
    rect(0, 0, g.w, g.h, "#fbfaf5");
    // All map coordinates are in cells. Keep the floor pattern faint on small screens.
    for (let y = 1; y < g.h; y++)
      for (let x = 1; x < g.w; x++)
        dot(x, y, Math.max(0.018, 0.8 / ratio), "#dbddd5");
    c.fillStyle = "#525857";
    c.beginPath();
    for (const o of g.tiles)
      if (o.kind === "wall") {
        const hx = o.hx,
          hy = o.hy;
        c.roundRect(o.x - hx, o.y - hy, hx * 2, hy * 2, 0.055);
      }
    c.fill();
    c = view;
  }
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.drawImage(floor, 0, 0);
  c.scale(scale, scale);
  const recent = g.fx.find((e) => e.kind === "boom" && g.t - e.t < 7);
  if (shake && recent) c.translate(Math.sin(g.t * 3) * 0.035, 0);
  for (const p of g.tiles) {
    if (!p.hp || p.kind === "wall") continue;
    if (p.kind === "brick") {
      const hx = p.hx,
        hy = p.hy;
      const half = Math.max(hx, hy),
        r = Math.min(hx, hy);
      local(p, hx < hy ? Math.PI / 2 : 0);
      rect(-half, -r, 2 * half, 2 * r, "#c79b70", 0.04);
      // Cross joints stay legible on a phone even at maximum map size.
      const pieces = Math.max(2, Math.round((2 * half) / 0.55));
      for (let j = 1; j < pieces; j++) {
        const x = -half + (2 * half * j) / pieces;
        line(x, -r, x, r, "#fff3df", 0.036);
      }
      for (let i = 0; i < 3 - p.hp; i++) {
        const x = (i === 0 ? -0.24 : 0.24) * half;
        line(x - 0.09, -r, x + 0.025, 0.02, "#7c5235", 0.043);
        line(x + 0.025, 0, x - 0.045, r, "#7c5235", 0.043);
      }
      c.restore();
    }
    if (p.kind === "boost") {
      local(p);
      rect(-0.46, -0.46, 0.92, 0.92, "#ddf0e5", 0.12);
      for (const x of [-0.26, 0.03]) {
        line(x, -0.25, x + 0.21, 0.035, "#17805e", 0.11);
        line(x, 0.25, x + 0.21, -0.035, "#17805e", 0.11);
      }
      c.restore();
    }
    if (p.kind === "gate") {
      local(p, g.t * 0.016);
      dot(0, 0, 0.43, "#ede5fb");
      c.setLineDash([0.48, 0.18]);
      ring(0, 0, 0.42, "#8657bc", 0.088);
      c.setLineDash([]);
      ring(0, 0, 0.204, "#8657bc", 0.055);
      c.restore();
    }
    if (p.kind === "mirror") {
      local(p, (p.dir * Math.PI) / 4);
      rect(-0.59, -0.085, 1.18, 0.17, "#268d9f", 0.055);
      dot(0, 0, 0.14, "#268d9f");
      dot(0, 0, 0.072, "white");
      c.restore();
    }
  }
  for (const p of g.boxes) {
    local(p);
    const k = Math.max(1, 17 / ratio);
    c.scale(k, k);
    drawSupply(c, p.gear);
    c.restore();
  }
  for (const m of g.mines) {
    dot(m.x, m.y, 0.207, "#252928");
    dot(
      m.x,
      m.y,
      0.096,
      m.age < 48 ? "#ffc42a" : g.t % 18 < 10 ? "#fa4824" : "#fbfaf5",
    );
  }
  for (const p of g.tanks) {
    if (!p.alive) continue;
    const owner = mine.includes(p.i),
      predict = owner && !!(p.power & 8);
    if (p.charge || (predict && p.gear === 1)) {
      const { end } = laserRay(g, p, p.charge ? p.laserA : p.a);
      // The warning is visible through cover, along the full firing corridor.
      c.save();
      line(p.x, p.y, end.x, end.y, "#ff352728", laserWidth);
      c.setLineDash([0.22, 0.13]);
      line(p.x, p.y, end.x, end.y, "#e33327", Math.max(0.055, 1.4 / ratio));
      c.restore();
    } else if (
      owner &&
      (p.gear === guideGear || predict) &&
      p.gear !== 3 &&
      p.gear !== missileGear
    ) {
      const color = tone(g, p);
      for (const offset of p.gear === 2 ? [-0.23, 0, 0.23] : [0]) {
        const { points, hitIndex } = shotGuide(g, p, offset);
        c.save();
        const width = Math.max(0.042, 1.45 / ratio);
        c.lineCap = "round";
        c.setLineDash([0.14, 0.12]);
        for (let i = 1; i < points.length; i++) {
          const a = points[i - 1],
            z = points[i];
          c.globalAlpha = Math.max(0.48, 0.92 - (i - 1) * 0.075);
          line(a.x, a.y, z.x, z.y, color, width);
        }
        c.setLineDash([]);
        c.globalAlpha = 1;
        const radius = Math.max(0.073, 2.4 / ratio);
        for (const z of points.slice(1, -1)) {
          dot(z.x, z.y, radius, "#fff");
          ring(z.x, z.y, radius, color, width * 0.8);
        }
        const end = points[points.length - 1];
        dot(end.x, end.y, radius * 1.1, hitIndex === p.i ? "#ff471f" : color);
        c.restore();
      }
    }
  }
  for (const p of g.tanks)
    if (p.alive) {
      const color = tone(g, p);
      local(p);
      const k = Math.max(1, 14 / ratio);
      c.scale(k, k);
      const mineHere = mine.includes(p.i);
      if (p.shield || p.power & 1 || p.gear === 4) {
        dot(0, 0, 0.52, "#57bdd824");
        ring(0, 0, 0.49, "#36aecb", 0.04);
      }
      c.rotate(p.a);
      rect(-0.36, -0.336, 0.72, 0.137, color, 0.039);
      rect(-0.36, 0.199, 0.72, 0.137, color, 0.039);
      rect(-0.31, -0.23, 0.61, 0.46, color, 0.06);
      c.translate(-p.flash * 0.009, 0);
      rect(0.07, -0.091, 0.27, 0.182, "#fbfaf5");
      rect(0.08, -0.061, 0.451, 0.122, color, 0.012);
      dot(0, 0, 0.197, "#fbfaf5");
      dot(0, 0, 0.154, color);
      c.rotate(-p.a);
      if (ratio >= 29)
        text(
          g.cfg.mode >= 2 ? (p.team ? "◆" : "▲") : String(p.i + 1),
          0,
          0.014,
          p.i === 9 ? 0.17 : 0.208,
          "white",
          false,
        );
      else if (g.cfg.mode >= 2) {
        c.fillStyle = "white";
        c.beginPath();
        c.moveTo(0, -0.105);
        c.lineTo(0.102, p.team ? 0 : 0.068);
        if (p.team) c.lineTo(0, 0.105);
        c.lineTo(-0.102, p.team ? 0 : 0.068);
        c.fill();
      }
      c.restore();
      const size = Math.max(0.31, 10 / ratio);
      const markerY = p.y < 0.85 ? p.y + 0.62 : p.y - 0.62;
      if (p.power || p.custom || (mineHere && mine.length > 1)) {
        const powered = p.power || p.custom;
        text(
          powered ? "♛" : "P" + (mine.indexOf(p.i) + 1),
          p.x,
          markerY,
          size * 1.14,
          powered ? "#ffce44" : "#fff",
        );
      } else if (mineHere) {
        local({ x: p.x, y: markerY }, p.y < 0.85 ? Math.PI : 0);
        const r = Math.max(0.124, 4.2 / ratio);
        c.fillStyle = "#212625";
        c.beginPath();
        c.moveTo(-r, -r * 0.76);
        c.lineTo(r, -r * 0.76);
        c.lineTo(0, r * 0.73);
        c.closePath();
        c.lineJoin = "round";
        c.lineWidth = 0.054;
        c.strokeStyle = "#fff";
        c.stroke();
        c.fill();
        c.restore();
      }
      if (!p.online) text("AI", p.x, p.y + 0.49, size);
    }
  for (const s of g.shots) {
    if (s.kind === "missile") {
      const color = tone(g, g.tanks[s.owner]);
      if (s.trail?.length) {
        c.save();
        for (let i = 0; i < s.trail.length; i++) {
          const pt = s.trail[i],
            t = (i + 1) / s.trail.length;
          c.globalAlpha = 0.08 + 0.55 * t;
          dot(pt.x, pt.y, 0.016 + 0.055 * t, color);
        }
        c.restore();
      }
      local(s, Math.atan2(s.v.y, s.v.x));
      drawMissile(color);
      c.restore();
      continue;
    }
    const r = Math.max(0.096, 3.35 / ratio);
    line(s.x, s.y, s.x - s.v.x * 0.3, s.y - s.v.y * 0.3, "#eb68286b", r * 1.28);
    dot(s.x, s.y, r * 1.16, "#282925");
    dot(s.x, s.y, r * 0.78, "#ff922e");
  }
  for (const f of g.fx) {
    const age = (g.t - f.t) / 30;
    if (f.kind === "laser" && f.end) {
      if (age < 0.64) {
        const dx = f.end.x - f.x,
          dy = f.end.y - f.y;
        local(f, Math.atan2(dy, dx));
        // Start at the barrel tip and let the canvas clip the outer edge.
        const muzzle = 0.51,
          end = Math.hypot(dx, dy) + laserWidth;
        c.globalAlpha = Math.min(1, (0.64 - age) * 4);
        line(muzzle, 0, end, 0, "#ff402b42", laserWidth * 1.65);
        line(muzzle, 0, end, 0, "#f52b20", laserWidth);
        line(muzzle, 0, end, 0, "#fff5cd", laserWidth * 0.42);
        dot(muzzle, 0, laserWidth * 0.5, "#f52b20");
        dot(muzzle, 0, laserWidth * 0.32, "#fff5cd");
        c.restore();
      }
      continue;
    }
    if (f.kind === "fire" || f.kind === "drop") continue;
    if (f.kind === "spawn") {
      c.save();
      c.globalAlpha = 1 - age;
      c.beginPath();
      c.arc(f.x, f.y, 0.35 + age * 0.5, 0, tau);
      c.strokeStyle = "#259eff";
      c.lineWidth = 0.07;
      c.stroke();
      c.restore();
      continue;
    }
    const big = f.kind === "boom";
    if (!big && age > 0.32) continue;
    local(f);
    c.globalAlpha = Math.max(0, 1 - age * 1.45);
    if (big) ring(0, 0, 0.26 + age * 1.25, "#ea542e", 0.07);
    for (let i = 0; i < 8; i++) {
      c.rotate(tau / 8);
      const x = (big ? 0.23 : 0.07) + age * (i % 2 ? 1.26 : 0.9);
      line(
        x,
        0,
        x + (big ? 0.19 : 0.075),
        0,
        i % 2 ? "#ed5a2c" : "#ffad2e",
        big ? 0.065 : 0.048,
      );
    }
    c.restore();
  }
}
// Draw the exact same glyphs in the field and the pickup guide.
export function drawSupply(c: CanvasRenderingContext2D, gear: number) {
  function dot(x: number, y: number, r: number, color: string) {
    c.fillStyle = color;
    c.beginPath();
    c.arc(x, y, r, 0, tau);
    c.fill();
  }
  function line(
    a: number,
    b: number,
    x: number,
    y: number,
    color: string,
    size: number,
  ) {
    c.strokeStyle = color;
    c.lineWidth = size;
    c.beginPath();
    c.moveTo(a, b);
    c.lineTo(x, y);
    c.stroke();
  }
  c.save();
  c.fillStyle = "#efb43e";
  c.beginPath();
  c.roundRect(-0.34, -0.34, 0.68, 0.68, 0.1);
  c.fill();
  const ink = "#493209";
  c.lineJoin = "round";
  c.lineCap = "round";
  if (gear === 1) {
    line(0.05, -0.2, -0.12, 0.025, ink, 0.075);
    line(-0.12, 0.025, 0.12, -0.025, ink, 0.075);
    line(0.12, -0.025, -0.05, 0.2, ink, 0.075);
  } else if (gear === 2) {
    dot(0, -0.116, 0.079, ink);
    dot(-0.125, 0.111, 0.079, ink);
    dot(0.125, 0.111, 0.079, ink);
  } else if (gear === 3) {
    for (let j = 0; j < 4; j++) {
      line(0, -0.18, 0, 0.18, ink, 0.06);
      c.rotate(Math.PI / 4);
    }
    dot(0, 0, 0.128, ink);
    dot(0, 0, 0.047, "#efb43e");
  } else if (gear === guideGear) {
    line(-0.2, 0.15, -0.035, -0.14, ink, 0.055);
    line(-0.035, -0.14, 0.165, 0.145, ink, 0.055);
    line(-0.16, -0.19, 0.09, -0.19, ink, 0.05);
    dot(0.165, 0.145, 0.062, ink);
  } else if (gear === missileGear) {
    c.save();
    c.rotate((-38 * Math.PI) / 180);
    c.fillStyle = ink;
    c.beginPath();
    c.moveTo(0.24, 0);
    c.lineTo(0.08, -0.06);
    c.lineTo(-0.14, -0.05);
    c.lineTo(-0.2, -0.11);
    c.lineTo(-0.18, -0.03);
    c.lineTo(-0.18, 0.03);
    c.lineTo(-0.2, 0.11);
    c.lineTo(-0.14, 0.05);
    c.lineTo(0.08, 0.06);
    c.closePath();
    c.fill();
    dot(0.01, 0, 0.023, "#efb43e");
    for (const [x, y, r, alpha] of [
      [-0.25, 0.09, 0.021, 0.85],
      [-0.3, 0.15, 0.016, 0.55],
      [-0.34, 0.2, 0.011, 0.32],
    ]) {
      c.globalAlpha = alpha;
      dot(x, y, r, ink);
    }
    c.globalAlpha = 1;
    c.restore();
  } else {
    c.strokeStyle = ink;
    c.lineWidth = 0.066;
    c.beginPath();
    c.moveTo(0, -0.19);
    c.lineTo(0.153, -0.13);
    c.quadraticCurveTo(0.18, 0.12, 0, 0.2);
    c.quadraticCurveTo(-0.18, 0.12, -0.153, -0.13);
    c.closePath();
    c.stroke();
  }

  c.restore();
}
