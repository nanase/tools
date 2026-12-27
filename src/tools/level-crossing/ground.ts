/** 踏切のまわりの、動かない物の形。地面・道・線路・架線・柵・踏切制御子・器具箱 */
import { DIM, RAIL, START } from './dims';
import { chain, mix, R, T } from './math';
import { type Col, METAL, Mesh, STONE } from './mesh';
import { BLK, YEL } from './striped';

/* ---------- 地面・道・線路 ---------- */
export function land(): Mesh {
  const m = new Mesh(),
    G = '#93a074',
    G2 = '#87956a',
    W = '#e9e9e2',
    A = '#6b6e70';
  const far = 1400,
    bed = 4.5;
  for (const s of [-1, 1]) {
    const [a, b] = s < 0 ? [-far, -bed - 0.4] : [bed + 0.4, far];
    /* 遠くは大きく、近くは細かく分ける（影と霧のため） */
    const ys = s < 0 ? [a, -260, -90, -40, b] : [a, 40, 90, 260, b],
      xs = [-far, -300, -90, -DIM.road - 1.9, DIM.road + 1.9, 90, 300, far];
    for (let i = 1; i < ys.length; i++)
      for (let j = 1; j < xs.length; j++) {
        if (j === 4) continue;
        m.quad(
          [xs[j - 1], ys[i - 1], -0.08],
          [xs[j], ys[i - 1], -0.08],
          [xs[j], ys[i], -0.08],
          [xs[j - 1], ys[i], -0.08],
          (i + j) % 2 ? G : G2,
        );
      }
    /* 路肩 */
    for (const t of [-1, 1]) {
      const [c, d] = t < 0 ? [-DIM.road - 1.9, -DIM.road] : [DIM.road, DIM.road + 1.9];
      m.box(c, d, a, b, -0.3, -0.03, '#a8a59a');
      m.box(t < 0 ? d - 0.16 : c, t < 0 ? d : c + 0.16, s < 0 ? a : 9.5, s < 0 ? -9.5 : b, -0.1, 0.12, '#c3c1b8');
    }
    const cut = s < 0 ? [a, -160, -60, -25, b] : [a, 25, 60, 160, b];
    for (let i = 1; i < cut.length; i++)
      m.quad([-DIM.road, cut[i - 1], 0], [DIM.road, cut[i - 1], 0], [DIM.road, cut[i], 0], [-DIM.road, cut[i], 0], A);
    /* 路面の線。手前側（左）の停止線・歩く所の線・中央線 */
    const y = (v: number): number => s * v,
      lay = (x0: number, x1: number, y0: number, y1: number, c: Col) =>
        m.box(x0, x1, Math.min(y0, y1), Math.max(y0, y1), 0.002, 0.012, c);
    lay(s < 0 ? -DIM.lane + 0.1 : 0.12, s < 0 ? -0.12 : DIM.lane - 0.1, y(DIM.stop - 0.1), y(DIM.stop - 0.55), W);
    for (const t of [-1, 1]) lay(t * DIM.lane - 0.07, t * DIM.lane + 0.07, y(4.9), y(150), W);
    for (let i = 0; i < 18; i++) lay(-0.07, 0.07, y(8.4 + i * 7), y(12.4 + i * 7), W);
  }
  /* 踏切の中の舗装 */
  const deck = '#8a8780';
  const R0 = DIM.gauge / 2,
    slot = 0.07;
  const rows = [
    -4.9,
    ...[-1, 1].flatMap((s) => [-R0, R0].flatMap((g) => [s * DIM.track + g - slot, s * DIM.track + g + slot])),
    4.9,
  ].sort((a, b) => a - b);
  for (let i = 0; i < rows.length; i += 2) {
    const [a, b] = [rows[i], rows[i + 1]];
    m.box(-DIM.road - 0.35, DIM.road + 0.35, a, b, -0.2, 0, deck);
    for (const t of [-1, 1]) {
      m.box(
        Math.min(t * (DIM.lane + 0.09), t * (DIM.road - 0.02)),
        Math.max(t * (DIM.lane + 0.09), t * (DIM.road - 0.02)),
        a,
        b,
        0.002,
        0.01,
        '#4f8a72',
      );
      m.box(t * DIM.lane - 0.07, t * DIM.lane + 0.07, a, b, 0.002, 0.014, W);
    }
  }
  return m;
}
export function track(): Mesh {
  const m = new Mesh(),
    far = 1300,
    S = '#8c857b';
  const xs = [-far, -500, -200, -80, -30, 30, 80, 200, 500, far];
  m.as(STONE, () => {
    for (let i = 1; i < xs.length; i++) {
      const [a, b] = [xs[i - 1], xs[i]];
      m.quad([a, -4.1, -0.2], [b, -4.1, -0.2], [b, 4.1, -0.2], [a, 4.1, -0.2], S);
      m.quad([a, -5, -0.09], [b, -5, -0.09], [b, -4.1, -0.2], [a, -4.1, -0.2], '#9a9486');
      m.quad([a, 4.1, -0.2], [b, 4.1, -0.2], [b, 5, -0.09], [a, 5, -0.09], '#9a9486');
    }
  });
  for (const s of [-1, 1]) {
    const c = s * DIM.track;
    for (const [u, v] of [
      [-420, 420],
      [-START - 26, -START + 26],
      [START - 26, START + 26],
    ])
      for (let x = u; x < v; x += 0.62)
        if (Math.abs(x) > DIM.road + 0.5) m.box(x - 0.12, x + 0.12, c - 1, c + 1, -0.24, -0.15, '#a9a59b');
    /* 遠くは上の面だけ */
    for (const t of [-1, 1])
      for (let x = 420; x < START - 26; x += 0.62)
        m.quad(
          [t * x - 0.12, c - 1, -0.15],
          [t * x + 0.12, c - 1, -0.15],
          [t * x + 0.12, c + 1, -0.15],
          [t * x - 0.12, c + 1, -0.15],
          '#858178',
        );
    m.as(METAL, () => {
      for (const g of [-DIM.gauge / 2, DIM.gauge / 2]) {
        m.box(-far, far, c + g - 0.034, c + g + 0.034, -0.045, 0, '#6d5a4c', '#c9ccca');
        m.box(-far, far, c + g - 0.012, c + g + 0.012, -0.13, -0.045, '#66503f');
        m.box(-far, far, c + g - 0.065, c + g + 0.065, -0.155, -0.13, '#5e4b3d');
      }
    });
    /* 継ぎ目。すき間と、両側からはさむ板 */
    for (let k = -8; k <= 7; k++)
      for (const g of [-DIM.gauge / 2, DIM.gauge / 2]) {
        const x = RAIL.at + RAIL.len * k,
          y = c + g;
        m.box(x - 0.012, x + 0.012, y - 0.036, y + 0.036, -0.05, 0.002, '#2a211b');
        for (const o of [-1, 1])
          m.box(
            x - 0.28,
            x + 0.28,
            Math.min(y + o * 0.014, y + o * 0.034),
            Math.max(y + o * 0.014, y + o * 0.034),
            -0.125,
            -0.048,
            '#4a3a2f',
          );
      }
  }
  return m;
}
/** 柵・架線の柱・器具箱・踏切注意の標識 */
export function trackside(): Mesh {
  const m = new Mesh(),
    F = '#c9ccc4';
  for (const s of [-1, 1]) {
    for (const t of [-1, 1]) {
      const y = s * 4.85,
        x0 = 5.6;
      for (let x = x0; x < 72; x += 1.9) m.box(t * x - 0.045, t * x + 0.045, y - 0.045, y + 0.045, -0.1, 1.12, F);
      for (const z of [0.35, 0.7, 1.03])
        m.box(Math.min(t * x0, t * 72), Math.max(t * x0, t * 72), y - 0.02, y + 0.02, z - 0.04, z + 0.04, F);
    }
  }
  for (const x of POLES) {
    for (const s of [-1, 1]) {
      m.rod([x, s * 5.5, -0.1], [x, s * 5.5, 7.7], 0.15, '#aeb0aa', 10, 0.12, true);
      /* 吊る線を受ける腕と筋交い、触れる線を横から引く金具 */
      m.beam([x, s * 5.45, 6.3], [x, s * 1.72, 6.02], 0.055, 0.055, '#7d868b');
      m.rod([x, s * 5.42, 5.35], [x, s * 3.7, 6.17], 0.024, '#7d868b', 6);
      m.rod([x, s * 3.3, 6.14], [x, s * 3.3, 5.2], 0.024, '#7d868b', 6);
      m.rod([x, s * 3.3, 5.28], [x, s * DIM.track, 5.05], 0.02, '#7d868b', 6);
      m.rod([x, s * DIM.track, 6.03], [x, s * DIM.track, 5.94], 0.035, '#d9dcd6', 8, 0.035, true);
    }
    for (const z of [6.6, 7.1]) m.beam([x, -5.5, z], [x, 5.5, z], 0.09, 0.09, '#8a9398');
    for (let i = 0; i < 9; i++)
      m.beam([x, -5.4 + i * 1.2, i % 2 ? 6.6 : 7.1], [x, -4.2 + i * 1.2, i % 2 ? 7.1 : 6.6], 0.05, 0.05, '#8a9398');
  }
  /* 踏切ありの標識（黄色のひし形） */
  for (const s of [-1, 1]) {
    const x = s * 4.7,
      y = s * 38;
    m.rod([x, y, 0], [x, y, 2.9], 0.035, '#b9bdbb', 8);
    m.in(chain(T(x, y + s * 0.05, 2.55), R([0, 1, 0], Math.PI / 4)), () => {
      m.box(-0.33, 0.33, -0.015, 0.015, -0.33, 0.33, BLK);
      m.box(-0.29, 0.29, -0.02, 0.02, -0.29, 0.29, YEL);
    });
    m.box(x - 0.17, x + 0.17, y + s * 0.05 - 0.03, y + s * 0.05 + 0.03, 2.45, 2.62, BLK);
  }
  return m;
}
export const POLES = Array.from({ length: 63 }, (_, i) => -1301 + i * 42).filter((x) => Math.abs(x) > 12);
/** 架線。吊る線と、パンタグラフが触れる線 */
export function wires(): Float32Array {
  const o: number[] = [];
  for (let i = 1; i < POLES.length; i++) {
    const a = POLES[i - 1],
      b = POLES[i];
    for (const s of [-1, 1]) {
      const y = s * DIM.track,
        n = 8;
      o.push(a, y, 5.05, b, y, 5.05, 0);
      const z = (t: number): number => 5.95 - 0.55 * 4 * t * (1 - t);
      for (let k = 0; k < n; k++) {
        const [t, u] = [k / n, (k + 1) / n];
        o.push(mix(a, b, t), y, z(t), mix(a, b, u), y, z(u), 0);
        if (k) o.push(mix(a, b, t), y, z(t), mix(a, b, t), y, 5.05, 0);
      }
    }
  }
  return new Float32Array(o);
}
/** 踏切制御子。線路の脇の小さな箱から、左右のレールへ線をつなぐ。原点は線路の中心で、箱は外側（-y） */
export function sensor(): Mesh {
  const m = new Mesh();
  m.box(-0.22, 0.22, -1.62, -1.32, -0.2, 0.12, '#b9bfbe', '#ced2d0');
  m.box(-0.25, 0.25, -1.65, -1.29, 0.12, 0.15, '#9aa19f');
  for (const g of [-DIM.gauge / 2, DIM.gauge / 2]) {
    const x = g < 0 ? -0.1 : 0.1;
    m.tube(
      [
        [x, -1.34, -0.05],
        [x, -1.1, -0.13],
        [x, g - 0.06, -0.13],
        [x, g - 0.03, -0.07],
      ],
      0.016,
      '#2b2f31',
      6,
    );
    m.box(x - 0.05, x + 0.05, g - 0.06, g - 0.02, -0.11, -0.04, '#c98b2c');
  }
  return m;
}
export function cabinet(): Mesh {
  const m = new Mesh();
  m.box(-0.62, 0.62, -0.36, 0.36, -0.1, 0.12, '#aaa79d');
  m.as(METAL, () => {
    m.box(-0.55, 0.55, -0.3, 0.3, 0.12, 1.4, '#c4c9c7');
    m.box(-0.6, 0.6, -0.35, 0.35, 1.4, 1.47, '#aeb4b2');
  });
  m.box(-0.008, 0.008, -0.31, -0.3, 0.2, 1.35, '#868d8b');
  for (const s of [-1, 1]) {
    m.box(s * 0.09 - 0.02, s * 0.09 + 0.02, -0.33, -0.3, 0.7, 0.86, '#6d7573');
    for (let i = 0; i < 4; i++)
      m.box(s * 0.3 - 0.13, s * 0.3 + 0.13, -0.31, -0.3, 1.14 + i * 0.05, 1.16 + i * 0.05, '#8d9492');
  }
  return m;
}
