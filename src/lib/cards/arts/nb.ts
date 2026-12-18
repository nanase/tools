import { mod, P, pl, r1 } from '../draw';

/* ---------- 8 の字の 3 体: 同じ質量の 3 つの星が 1 本の 8 の字を追いかけ合う周期解 ---------- */
/**
 * Chenciner–Montgomery の初期値（G = m = 1）。周期は 6.3259。
 * 図柄を開いたときに RK4 で 1 周期を解き、NB_N 等分した位置を表にする（1 刻みを 8 回に分ける）
 */
const NB_T = 6.32591398,
  NB_N = 270,
  NB_FPS = 60;

/** 図柄の上の位置: 1 → 48、中心 (60, 24)。y は上向きなので反転する */
const nbX = (x: number): number => 60 + 48 * x,
  nbY = (y: number): number => 24 - 48 * y;

/** 表: [星][コマ] = [x, y]（図柄の座標） */
const NB: [number, number][][] = (() => {
  const s = [0.97000436, -0.24308753, -0.97000436, 0.24308753, 0, 0],
    v3 = [-0.93240737, -0.86473146],
    v = [-v3[0] / 2, -v3[1] / 2, -v3[0] / 2, -v3[1] / 2, v3[0], v3[1]],
    acc = (p: number[]): number[] => {
      const a = [0, 0, 0, 0, 0, 0];
      for (let i = 0; i < 3; i++)
        for (let j = i + 1; j < 3; j++) {
          const dx = p[2 * j] - p[2 * i],
            dy = p[2 * j + 1] - p[2 * i + 1],
            r2 = dx * dx + dy * dy,
            k = 1 / (r2 * Math.sqrt(r2));
          a[2 * i] += dx * k;
          a[2 * i + 1] += dy * k;
          a[2 * j] -= dx * k;
          a[2 * j + 1] -= dy * k;
        }
      return a;
    };
  const sub = 8,
    h = NB_T / NB_N / sub,
    out: [number, number][][] = [[], [], []];
  let p = s.slice(),
    q = v.slice();
  for (let f = 0; f < NB_N; f++) {
    for (let i = 0; i < 3; i++) out[i].push([nbX(p[2 * i]), nbY(p[2 * i + 1])]);
    for (let k = 0; k < sub; k++) {
      const a1 = acc(p),
        p2 = p.map((x, i) => x + (h / 2) * q[i]),
        q2 = q.map((x, i) => x + (h / 2) * a1[i]),
        a2 = acc(p2),
        p3 = p.map((x, i) => x + (h / 2) * q2[i]),
        q3 = q.map((x, i) => x + (h / 2) * a2[i]),
        a3 = acc(p3),
        p4 = p.map((x, i) => x + h * q3[i]),
        q4 = q.map((x, i) => x + h * a3[i]),
        a4 = acc(p4);
      p = p.map((x, i) => x + (h / 6) * (q[i] + 2 * q2[i] + 2 * q3[i] + q4[i]));
      q = q.map((x, i) => x + (h / 6) * (a1[i] + 2 * a2[i] + 2 * a3[i] + a4[i]));
    }
  }
  return out;
})();

/** 8 の字の道すじ（星 1 の 1 周） */
const NB_PATH = `${pl(NB[0])}Z`;

/** 尾の長さ（コマ数）と、古い側から 4 つに分けた濃さ */
const NB_TAIL = 40,
  NB_OP = [0.2, 0.4, 0.7, 1];

export const loop = NB_N / NB_FPS;

/* 8 の字の 3 体: 同じ質量の 3 つの星が 1 本の 8 の字の上を追いかけ合う。軌道は重力の式を RK4 で解いた 1 周期。
   星は尾を引き、道すじ全体は細い線で残す。4.5 秒で 1 周期（60 コマ/秒） */
export function art(t: number): string {
  const k = Math.floor(mod(t, loop) * NB_FPS + 1e-9) % NB_N,
    CL = ['a', 'b', 'c'],
    FL = ['fa', 'fb', 'fc'];
  let s = P('c t g', NB_PATH),
    dots = '';
  for (let i = 0; i < 3; i++) {
    const tr = NB[i],
      seg = NB_TAIL / NB_OP.length;
    NB_OP.forEach((op, j) => {
      const pts: [number, number][] = [];
      for (let m = j * seg; m <= (j + 1) * seg; m++) pts.push(tr[mod(k - NB_TAIL + m, NB_N)]);
      s += P(CL[i], pl(pts), op < 1 ? ` opacity="${op}"` : '');
    });
    const [x, y] = tr[k];
    dots += `<circle class="hd" cx="${r1(x)}" cy="${r1(y)}" r="3.9"/><circle class="${FL[i]}" cx="${r1(x)}" cy="${r1(y)}" r="2.9"/>`;
  }
  return s + dots;
}
