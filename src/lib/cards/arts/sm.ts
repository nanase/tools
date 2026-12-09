import { mod, P, r1 } from '../draw';

/* ---------- ステートマシンの図柄の補助 ---------- */
type SmNode = readonly [number, number, number];

/** 円（中心 x, y、半径 r） */
const smO = (x: number, y: number, r: number): string =>
  `M${r1(x - r)} ${r1(y)}a${r} ${r} 0 1 0 ${r1(2 * r)} 0a${r} ${r} 0 1 0 ${r1(-2 * r)} 0Z`;

/** 折れ線を破線（線 2.6・間 2.4）の切れ端に分ける。class d は半透明なので使わない */
function smDash(pts: readonly (readonly [number, number])[], on = 2.6, off = 2.4): string {
  let [px, py] = pts[0],
    d = `M${r1(px)} ${r1(py)}`,
    draw = true,
    rem = on;
  for (let i = 1; i < pts.length; i++) {
    const [qx, qy] = pts[i];
    let seg = Math.hypot(qx - px, qy - py);
    while (seg > rem) {
      const k = rem / seg;
      px += (qx - px) * k;
      py += (qy - py) * k;
      seg -= rem;
      d += `${draw ? 'L' : 'M'}${r1(px)} ${r1(py)}`;
      draw = !draw;
      rem = draw ? on : off;
    }
    rem -= seg;
    px = qx;
    py = qy;
    if (draw) d += `L${r1(px)} ${r1(py)}`;
  }
  return d;
}

/** 状態 a から b への矢印。bend は弦の左手側へのふくらみ、dash は時間で移る矢印（破線）。返すのは [線, 矢じり] */
function smEdge(a: SmNode, b: SmNode, bend: number, dash: boolean): [string, string] {
  const [ax, ay, ar] = a,
    [bx, by, br] = b,
    L = Math.hypot(bx - ax, by - ay),
    cx = (ax + bx) / 2 - ((by - ay) / L) * bend,
    cy = (ay + by) / 2 + ((bx - ax) / L) * bend;
  const ua = Math.hypot(cx - ax, cy - ay),
    sx = ax + ((cx - ax) / ua) * (ar + 1.2),
    sy = ay + ((cy - ay) / ua) * (ar + 1.2);
  const ub = Math.hypot(cx - bx, cy - by),
    tx = bx + ((cx - bx) / ub) * (br + 1.2),
    ty = by + ((cy - by) / ub) * (br + 1.2);
  const ul = Math.hypot(tx - cx, ty - cy),
    ux = (tx - cx) / ul,
    uy = (ty - cy) / ul,
    ex = tx - ux * 3.4,
    ey = ty - uy * 3.4;
  let line: string;
  if (dash) {
    const pts: [number, number][] = [];
    for (let i = 0; i <= 32; i++) {
      const s = i / 32;
      pts.push([
        (1 - s) ** 2 * sx + 2 * (1 - s) * s * cx + s * s * ex,
        (1 - s) ** 2 * sy + 2 * (1 - s) * s * cy + s * s * ey,
      ]);
    }
    line = smDash(pts);
  } else line = `M${r1(sx)} ${r1(sy)}Q${r1(cx)} ${r1(cy)} ${r1(ex)} ${r1(ey)}`;
  const head = `M${r1(tx)} ${r1(ty)}L${r1(ex - uy * 1.8)} ${r1(ey + ux * 1.8)}L${r1(ex + uy * 1.8)} ${r1(ey - ux * 1.8)}Z`;
  return [line, head];
}

/** 矢印を描く。たどった矢印（lit）は橙、ほかは細線 */
const smE = (a: SmNode, b: SmNode, bend: number, dash: boolean, lit: boolean): string => {
  const [l, h] = smEdge(a, b, bend, dash);
  return lit ? P('kr', l) + P('ka kr', h) : P('c t', l) + P('c', h);
};

/** 状態の円。今の状態は橙で塗る */
const smN = (x: number, y: number, r: number, on: boolean): string => P(on ? 'ka' : 'fs', smO(x, y, r));

export const loop = 4;

/* ステートマシン: 自動ドアの 4 状態の環。入力で移る 1 本は実線、時間で移る 3 本は破線。
     今の状態の橙が矢印をたどって 1 周する。移った直後の 1 コマだけ、たどった矢印も橙（2 コマ/s、8 コマで 1 周） */
export function art(t: number): string {
  const f = mod(Math.floor(t * 2 + 1e-9) + 2, 8),
    k = f >> 1,
    S: readonly SmNode[] = [
      [16, 24, 6],
      [60, 8.5, 6],
      [104, 24, 6],
      [60, 39.5, 6],
    ];
  let s = '';
  for (let i = 0; i < 4; i++) s += smE(S[i], S[(i + 1) % 4], -5, i > 0, f % 2 === 0 && (i + 1) % 4 === k);
  S.forEach(([x, y, r], i) => {
    s += smN(x, y, r, i === k);
  });
  return s;
}
