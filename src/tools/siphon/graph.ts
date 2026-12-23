/** サイフォンの水位と流量の時間変化のグラフ */

import { COL, type G, label, len, qConv } from './fig';
import type { Siphon } from './model';
import type { Scene } from './scenes';

/** 水位と流量の時間変化 */
export function drawTime(g: G, sc: Scene, S: Siphon, W: number, H: number): void {
  const [qk, qu] = qConv(sc.qUnit),
    L = 50,
    R = 56,
    T = 14,
    B = 24,
    pw = W - L - R,
    ph = H - T - B;
  g.fillStyle = COL.screen;
  g.fillRect(0, 0, W, H);
  const t1 = Math.max(S.t, sc.win),
    t0 = t1 - sc.win;
  const [tk, tu, stp] =
    sc.win <= 180
      ? [1, '秒', sc.win <= 70 ? 10 : 30]
      : sc.win <= 3 * 3600
        ? [60, '分', sc.win <= 3600 ? 10 : 20]
        : [3600, '時間', 2];
  const X = (t: number) => L + ((t - t0) / (t1 - t0)) * pw;
  const z0 = S.zIn - (S.zC - S.zIn) * 0.15,
    z1 = Math.max(S.src.z1, S.zC + (S.zC - S.zIn) * 0.1);
  const Zl = (z: number) => T + ph - ((z - z0) / (z1 - z0)) * ph;
  let qm = S.qmax || 1e-9;
  for (const h of S.hist) qm = Math.max(qm, h.qin);
  qm *= 1.15;
  const Zq = (q: number) => T + ph - (q / qm) * ph;
  g.strokeStyle = COL.grid;
  g.lineWidth = 1;
  g.beginPath();
  for (let i = 0; i <= 4; i++) {
    g.moveTo(L, T + (ph * i) / 4);
    g.lineTo(L + pw, T + (ph * i) / 4);
  }
  const s0 = Math.ceil(t0 / (tk * stp)) * tk * stp;
  for (let t = s0; t <= t1; t += tk * stp) {
    g.moveTo(X(t), T);
    g.lineTo(X(t), T + ph);
  }
  g.stroke();
  g.font = `12px ${COL.mono}`;
  g.fillStyle = COL.sink;
  g.textAlign = 'center';
  g.textBaseline = 'top';
  for (let t = s0; t <= t1; t += tk * stp) g.fillText(`${Math.round(t / tk)}`, X(t), T + ph + 5);
  g.textAlign = 'left';
  /* 右端の目盛りの数字は中央ぞろえで右へはみ出すので、単位はその外側に置く */
  g.fillText(tu, L + pw + 17, T + ph + 5);
  line2(g, L, Zl(S.zC), L + pw, COL.ch2, [4, 4]);
  line2(g, L, Zl(S.zIn), L + pw, COL.grid2, [4, 4]);
  label(g, '頂上', L + 4, Zl(S.zC) - 8, { size: 12, color: COL.ch2 });
  label(g, '入口', L + 4, Zl(S.zIn) + 9, { size: 12, color: COL.sink });
  const trace = (
    f: (h: (typeof S.hist)[number]) => number,
    Y: (x: number) => number,
    col: string,
    w: number,
    dash: number[] = [],
  ) => {
    g.strokeStyle = col;
    g.lineWidth = w;
    g.setLineDash(dash);
    g.beginPath();
    for (const [i, h] of S.hist.entries()) {
      if (i) g.lineTo(X(h.t), Y(f(h)));
      else g.moveTo(X(h.t), Y(f(h)));
    }
    g.stroke();
    g.setLineDash([]);
  };
  if (S.hist.some((h) => h.qin > 0)) trace((h) => h.qin, Zq, COL.sink, 1.2, [5, 4]);
  trace((h) => h.h1, Zl, COL.ch2, 2);
  trace((h) => h.q, Zq, COL.ch1, 2.2);
  g.font = `12px ${COL.mono}`;
  g.textBaseline = 'middle';
  g.textAlign = 'right';
  g.fillStyle = COL.ch2;
  g.fillText(len(z1 - S.zIn).replace(' ', ''), L - 5, T + 2);
  g.fillText('0', L - 5, Zl(S.zIn));
  g.textAlign = 'left';
  g.fillStyle = COL.ch1;
  g.fillText(`${Number((qm * qk).toPrecision(2))}`, L + pw + 6, T + 2);
  g.fillText(qu, L + pw + 6, T + 17);
  g.fillText('0', L + pw + 6, T + ph - 4);
}
function line2(g: G, x0: number, y: number, x1: number, col: string, dash: number[]): void {
  g.strokeStyle = col;
  g.lineWidth = 1;
  g.setLineDash(dash);
  g.beginPath();
  g.moveTo(x0, y);
  g.lineTo(x1, y);
  g.stroke();
  g.setLineDash([]);
}
