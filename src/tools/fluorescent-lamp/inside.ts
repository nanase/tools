/** 管の中の図に重ねる、粒・部分の名前・水銀原子の拡大図・凡例 */
import type { View } from './camera';
import { CATHODE, RIN } from './camera';
import { type Atom, LIGHT_LIFE } from './gas';
import { type Lens, lens, ring } from './notes';
import {
  ARGON,
  ball,
  disc,
  electron,
  font,
  type G,
  GLOWS,
  glow,
  HALO,
  INK,
  INK2,
  LEAD,
  mercury,
  mix,
  photon,
  ramp,
  streak,
  text,
  UV,
  unit,
} from './pen';
import type { Scene } from './scene';
import type { Wear } from './wear';

/* ---------- 粒 ---------- */
export function drawParticles(v: View, s: Scene): void {
  const a = ramp(0.55, 0.88, v.z) * (1 - ramp(1.12, 1.4, v.z));
  if (a < 0.01) return;
  const { g } = v,
    { gas } = s,
    k = v.phone ? 0.78 : 1;
  g.save();
  g.globalAlpha = a;
  for (const q of gas.argon) ball(g, v.x(q.x), v.y(q.y), 4.6 * k, ARGON, 0.62);
  for (const p of gas.spots)
    glow(g, v.x(p.x), v.y(p.y), 24 * k, p.k < 0 ? [255, 120, 70] : GLOWS[p.k], p.a * (p.k < 0 ? 0.35 : 0.9));
  for (const q of gas.mercury) {
    const on = q.excited > 0;
    if (on) glow(g, v.x(q.x), v.y(q.y), 40 * k, UV, 0.85);
    mercury(g, v.x(q.x), v.y(q.y), 13 * k, on);
  }
  for (const p of gas.uv) photon(g, v.x(p.x), v.y(p.y), p.vx, p.vy, 40 * k);
  for (const p of gas.light)
    streak(g, v.x(p.x), v.y(p.y), p.vx, p.vy, GLOWS[p.k], 26 * k, unit(1.6 * (LIGHT_LIFE - p.life)));
  for (const q of gas.electrons) electron(g, v.x(q.x), v.y(q.y), 6.4 * k);
  g.restore();
}

/* ---------- 部分の名前 ---------- */
const CATHODES: Record<Wear, readonly [wide: string, phone: string]> = {
  new: ['電子を出す物質を塗った電極', '電極'],
  old: ['電子を出す物質が減った電極', '物質が減った電極'],
  failing: ['電子を出す物質がない電極', '物質がない電極'],
  cut: ['切れた電極', '切れた電極'],
};
function names(v: View, s: Scene): void {
  const { g, phone } = v,
    wall = v.y(-RIN),
    y = Math.max(4, wall - (phone ? 58 : 66)) + 14,
    lead = (name: string, x: number, from: number): void => {
      g.strokeStyle = LEAD;
      g.lineWidth = 1.3;
      g.beginPath();
      g.moveTo(x, from);
      g.lineTo(x, y + 10);
      g.stroke();
      g.fillStyle = INK;
      disc(g, x, from, 2.6);
      g.fill();
      text(g, name, x, y, { font: font(14, 700), align: 'center', halo: HALO });
    };
  lead(CATHODES[s.wear][phone ? 1 : 0], v.x(CATHODE), v.y(-6));
  const worn = s.wear !== 'new';
  if (worn) lead('黒ずみ', v.x(-262), wall);
  /* 黒ずんでいない所を指す。狭い画面では見えている所がすべて黒ずむので、名前を出さない */
  if (s.coat && !(phone && worn)) lead('蛍光体', phone ? v.x(CATHODE) + 84 : v.x(worn ? -203 : -229), wall);
  if (phone || s.lit <= 0.5) return;
  const right = Math.sin(s.phase) > 0,
    failing = s.wear === 'failing';
  plate(
    g,
    right
      ? `電子 →  ${failing ? '左の電極からは出にくい' : '交流で向きが入れ替わる'}`
      : `← 電子  ${failing ? '右の電極からはよく出る' : '交流で向きが入れ替わる'}`,
    v.x(worn ? -224 : -206),
    wall - 22,
    font(13, 500),
    '#8fdcf0',
  );
}

/* ---------- 水銀原子の拡大図 ---------- */
/** 1 周の時間と、電子がぶつかる時刻・元に戻る時刻 [s] */
export const ATOM_LOOP = 4.3;
const HIT = 1.3,
  FALL = 2.9;
const STAGES = ['電子がぶつかる', 'エネルギーを|受け取る', '元に戻るとき|紫外線を出す'];
function atomInside(g: G, { x, y, r }: Lens, t: number, on: boolean, time: number, phone: boolean): void {
  const high = on && t >= HIT && t < FALL,
    inner = r * 0.36,
    outer = r * 0.72,
    size = phone ? 6 : 8;
  glow(g, x, y, r, high ? UV : [90, 110, 130], high ? 0.4 : 0.22);
  g.lineWidth = 1.4;
  for (const [rr, now] of [
    [inner, !high],
    [outer, high],
  ] as const) {
    g.strokeStyle = now ? LEAD : 'rgb(226 234 240/.28)';
    g.setLineDash(rr === outer ? [4, 5] : []);
    ring(g, x, y, rr);
  }
  g.setLineDash([]);
  mercury(g, x, y, r * 0.17);
  const level = on ? ramp(HIT, HIT + 0.3, t) * (1 - ramp(FALL, FALL + 0.25, t)) : 0,
    turn = 2.4 + time * 1.4,
    orbit = mix(inner, outer, level);
  electron(g, x + Math.cos(turn) * orbit, y + Math.sin(turn) * orbit, size);
  if (!on) return;
  /* ぶつかりに来る電子。ぶつかった後は遅くなって離れる */
  const u = Math.min(1, t / HIT),
    after = Math.max(0, t - HIT);
  electron(g, x + (mix(-1.15, -0.42, u) - after * 0.16) * r, y + (mix(-0.5, -0.1, u) + after * 0.42) * r, size);
  if (t > HIT - 0.1 && t < HIT + 0.3)
    glow(g, x - 0.36 * r, y - 0.08 * r, r * 0.5, [255, 255, 255], 1 - Math.abs(t - HIT - 0.05) * 5);
  if (t > FALL + 0.05) {
    const d = (t - FALL - 0.05) * r * 0.75;
    photon(g, x + r * 0.3 + d * 0.9, y - r * 0.18 - d * 0.42, 0.9, -0.42, phone ? 44 : 60, phone ? 5 : 7);
  }
}
/** 拡大図から離れていて、図の中に見えている水銀原子を選ぶ */
function pick(v: View, s: Scene, x: number, y: number, r: number): Atom {
  const { phone, w } = v,
    list = s.gas.mercury;
  return (
    list.find((q) => {
      const dx = v.x(q.x) - x;
      return (
        q.x > CATHODE + 7 &&
        v.x(q.x) < w - (phone ? 16 : 96) &&
        Math.hypot(dx, v.y(q.y) - y) > r + (phone ? 26 : 34) &&
        (phone || Math.abs(dx) > 120)
      );
    }) ?? list.reduce((a, b) => (b.x < a.x ? b : a))
  );
}
/** 粒が文字の後ろに来ても読めるように、暗い地を敷いて書く */
function plate(g: G, s: string, x: number, y: number, f: string, color = INK): void {
  g.font = f;
  const w = g.measureText(s).width / 2 + 11;
  g.fillStyle = 'rgb(14 18 26/.86)';
  g.beginPath();
  g.roundRect(x - w, y - 14, 2 * w, 28, 6);
  g.fill();
  text(g, s, x, y, { font: f, align: 'center', color, halo: HALO });
}
function atomLens(v: View, s: Scene): () => void {
  const { g, w, h, phone } = v,
    r = phone ? 78 : 116,
    x = phone ? w * 0.3 : w * 0.785,
    y = phone ? h - r - 20 : h * 0.5,
    on = s.lit > 0.3,
    t = on ? s.atom : 0,
    says = on ? STAGES[t < HIT ? 0 : t < FALL ? 1 : 2] : '放電していない',
    atom = pick(v, s, x, y, r),
    ax = v.x(atom.x),
    ay = v.y(atom.y),
    a = Math.atan2(y - ay, x - ax),
    at: Lens = { x, y, r, to: [ax + Math.cos(a) * 17, ay + Math.sin(a) * 17] };
  lens(g, at, () => atomInside(g, at, t, on, s.time, phone));
  g.strokeStyle = 'rgb(226 234 240/.9)';
  g.lineWidth = 1.6;
  ring(g, ax, ay, 17);
  return () => {
    if (phone) {
      g.fillStyle = 'rgb(8 11 15/.86)';
      g.beginPath();
      g.roundRect(x + r + 6, y - 26, 104, 68, 6);
      g.fill();
      text(g, '水銀原子', x + r + 14, y - 12, { font: font(14, 700), halo: HALO });
      says.split('|').forEach((line, i) => {
        text(g, line, x + r + 14, y + 10 + i * 19, { font: font(13, 500), color: INK2, halo: HALO });
      });
    } else {
      plate(g, '水銀原子', x, y - r - 20, font(15, 700));
      plate(g, says.replace('|', ''), x, y + r + 21, font(13.5));
    }
  };
}

/* ---------- 凡例 ---------- */
function legend(v: View, coat: boolean): void {
  const { g, h, phone } = v,
    y = phone ? v.y(RIN) + 32 : h - 34;
  let x = phone ? 14 : 24,
    row = 0;
  if (phone) {
    /* 拡大図の線が文字にかからないよう、地の色を敷く */
    g.fillStyle = 'rgb(8 11 15/.94)';
    g.fillRect(0, y - 14, 252, 50);
  }
  const item = (name: string, width: number, draw: (cx: number, cy: number) => void, shift = 0): void => {
    draw(x + 9, y + row);
    text(g, name, x + 24 + shift, y + row, { halo: HALO });
    x += 24 + width;
  };
  item('電子', phone ? 40 : 48, (cx, cy) => electron(g, cx, cy, 6.4));
  item('水銀', phone ? 40 : 48, (cx, cy) => mercury(g, cx, cy, 10));
  item('アルゴン', phone ? 68 : 80, (cx, cy) => ball(g, cx, cy, 4.6, ARGON, 0.8));
  if (phone) {
    x = 14;
    row = 23;
  }
  item('紫外線', phone ? 62 : 70, (cx, cy) => photon(g, cx + 8, cy, 1, 0, 24, 4), 4);
  if (!coat) return;
  const lights = (cx: number, cy: number): void =>
    GLOWS.forEach((c, k) => {
      streak(g, cx - 4 + k * 9, cy, 1, 0, c, 8);
    });
  item('目に見える光', 0, lights, 8);
}
export function drawInside(v: View, s: Scene, alpha: number): void {
  if (alpha < 0.01) return;
  const { g } = v;
  g.save();
  g.globalAlpha = alpha;
  names(v, s);
  const words = atomLens(v, s);
  legend(v, s.coat);
  words();
  g.restore();
}
