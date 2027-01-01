/** 断面の指・手袋・ペン・水滴。輪郭は電界の計算（field.ts）と同じもの */
import type { G } from './draw';
import { DROP, dome, hull, skin, type Thing } from './field';
import { back, NAIL, type Skin, type Span } from './shape';

/** 図の座標への変換。u は触れている中心からの横の位置、h は触れるものの下の端からの高さ [mm] */
export interface Place {
  x(u: number): number;
  y(h: number): number;
}
/** この高さより上は図の外に出るので描かない [mm] */
const HIGH = 30;

type Shape = (u: number) => Span | null;
/** 断面のある横の範囲を求め、下の面を左から右へ、上の面を右から左へたどる */
function loop(f: Shape): [number, number][] {
  let a = 99,
    b = -99;
  for (let u = -40; u <= 40; u += 0.1)
    if (f(u)) {
      a = Math.min(a, u);
      b = Math.max(b, u);
    }
  if (a > b) return [];
  for (const d of [0.05, 0.025, 0.0125, 0.006, 0.003]) {
    if (f(a - d)) a -= d;
    if (f(b + d)) b += d;
  }
  const lo: [number, number][] = [],
    hi: [number, number][] = [];
  for (let i = 0; i <= 160; i++) {
    const u = (a + b) / 2 - Math.cos((i / 160) * Math.PI) * ((b - a) / 2) * 0.99999,
      q = f(u);
    if (!q) continue;
    lo.push([u, q[0]]);
    hi.unshift([u, q[1]]);
  }
  return [...lo, ...hi];
}
function trail(g: G, ps: readonly (readonly [number, number])[], at: Place): void {
  g.beginPath();
  for (const [u, h] of ps) g.lineTo(at.x(u), at.y(Math.min(HIGH, h)));
}
function paint(g: G, ps: readonly (readonly [number, number])[], at: Place, fill: string, line: string): void {
  if (ps.length < 3) return;
  trail(g, ps, at);
  g.closePath();
  g.fillStyle = fill;
  g.fill();
  g.lineWidth = 2;
  g.strokeStyle = line;
  g.stroke();
}

/** 触れるものの断面を描く */
export function side(g: G, t: Thing, at: Place): void {
  g.lineJoin = 'round';
  const whole = (u: number): Span | null => hull(t, u);
  if (t.kind === 'water') {
    const drop = (u: number): Span | null => {
      const r = Math.hypot(u, t.dy);
      return r < DROP ? [0, dome(r)] : null;
    };
    paint(g, loop(drop), at, 'rgb(150 196 240/.34)', '#b9dcff');
    return;
  }
  if (t.kind === 'pen') {
    paint(g, loop(whole), at, 'rgb(150 162 172/.5)', '#dfe6ea');
    return;
  }
  if (t.kind !== 'finger') paint(g, loop(whole), at, 'rgb(126 144 112/.6)', '#cddab6');
  const ps = loop((u) => skin(t, u));
  if (ps.length < 3) return;
  const ys = ps.map(([, h]) => at.y(h)),
    c = g.createLinearGradient(0, Math.min(...ys), 0, Math.max(...ys));
  c.addColorStop(0, '#d9b9a2');
  c.addColorStop(1, '#c39f8a');
  trail(g, ps, at);
  g.closePath();
  g.fillStyle = c;
  g.fill();
  nail(g, t, t.kind, at);
  trail(g, ps, at);
  g.closePath();
  g.lineWidth = 2;
  g.strokeStyle = '#f0dccd';
  g.stroke();
}

/** 爪。皮膚の上の面に沿う板で、先は指先の丸みにかかり、付け根は皮膚の下へ細く消える */
function nail(g: G, t: Thing, kind: Skin, at: Place): void {
  if (Math.abs(t.dy) >= NAIL.w) return;
  const up: [number, number][] = [],
    low: [number, number][] = [],
    from = NAIL.from - 0.4;
  for (let i = 0; i <= 80; i++) {
    const v = i / 80,
      a = from + (NAIL.to - from) * v,
      h = back(kind, t.dy, a, t.z);
    if (h === null) continue;
    const e = Math.min(1, 0.25 + v / 0.03, (1 - v) / 0.3);
    up.push([-a, h]);
    low.unshift([-a, h - 0.55 * Math.sqrt(1 - (1 - e) ** 2)]);
  }
  if (up.length < 3) return;
  const fill = (ps: readonly [number, number][], c: string): void => {
    trail(g, ps, at);
    g.closePath();
    g.fillStyle = c;
    g.fill();
  };
  fill([...up, ...low], '#f7d9cb');
  /* 指先から離れた、白い部分 */
  const n = Math.ceil(up.length * 0.13);
  fill([...up.slice(0, n), ...low.slice(-n - 3)], '#fffaf4');
  trail(g, low, at);
  g.lineWidth = 1.2;
  g.strokeStyle = 'rgb(150 104 84/.75)';
  g.stroke();
}
