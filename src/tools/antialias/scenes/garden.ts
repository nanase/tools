/**
 * 場面「夕日の庭先」。夕日を右奥の正面に置き、物の影が手前へ長くのびる。
 * 目の高さ 1.6 m、焦点距離 200（景色の画素）。平らな地面の行 y の奥行きは z = 320 / (y − 118) m。
 * 庭（芝）の奥 30 m に生け垣、その先は上り坂の畑で、坂の上の稜線の向こうに風車が立つ。
 * カメラは横に ±2 m 動き、近い物ほど大きくずれる
 */

import type { RGB, Scene } from '../methods';
import {
  bakeLayer,
  bakeTex,
  clamp01,
  grass,
  type Layer,
  mix,
  noise,
  noiseAt,
  noiseLerp,
  type Painter,
  rng,
  sstep,
  standing,
  TAU,
  type Tex,
} from './bake';

interface HillSt {
  /** 羽の回転 [rad] */
  rot: number;
  /** カメラの横の位置 [m] */
  cx: number;
  /** 羽の向き（cos, sin）。点ごとに計算しないよう、状態ごとに 1 回だけ作る */
  bl?: [number, number][][];
}
type P3 = readonly [number, number, number];

export function garden(): Scene<HillSt> {
  const HZ = 118,
    F = 200,
    KZ = 320,
    HEDGE_Z = 30,
    HOUSE_Z = 18,
    TREE_Z = 26,
    POLE_Z = 21,
    /* 畑の坂: 生け垣から先は 1 m 進むごとに 0.1 m 上る。稜線はおよそ 115 m 先 */
    SLOPE = 0.1,
    CREST_Z = 115,
    /* 夕日の画面の位置。影の向きと長さもここから決まる */
    SUN_X = 238,
    SUN_Y = 100,
    SUN_R = 9,
    AZ = (SUN_X - 160) / F,
    EL = (HZ - SUN_Y) / F;
  const I = {
    SKY: 1,
    SUN: 2,
    FAR: 3,
    NEAR: 4,
    TOWER: 5,
    NAC: 6,
    BLADE: 7,
    FIELD: 8,
    HEDGE: 9,
    LAWN: 10,
    POLE: 11,
    WIRE: 12,
    FENCE: 14,
    /* 家の層は 20 から、木の層は 60 から */
    H0: 20,
    T0: 60,
  };
  const yOf = (z: number) => HZ + KZ / z;
  /** 坂の畑の行 y の奥行き [m] */
  const zField = (y: number) => (F * (1.6 + SLOPE * HEDGE_Z)) / (y - HZ + F * SLOPE);
  /* 風車: 奥行き z [m] の地面に立つ。高さ 80 m、羽 40 m。根元は稜線に隠れる */
  const MILLS = [
    { x: 196, z: 250, ph: 0.3 },
    { x: 272, z: 400, ph: 1.4 },
    { x: 314, z: 620, ph: 2.2 },
  ].map((m) => {
    const haze = sstep(200, 1100, m.z) * 0.6,
      warm: RGB = [0.93, 0.62, 0.45];
    return {
      ...m,
      base: yOf(m.z),
      hub: yOf(m.z) - (F * 80) / m.z,
      L: (F * 40) / m.z,
      w: Math.max(0.7, (F * 2.2) / m.z),
      /** 日の当たる側（1 なら右） */
      side: Math.sign(SUN_X - m.x),
      dark: mix([0.5, 0.41, 0.53], warm, haze),
      lit: mix([1, 0.93, 0.84], warm, haze * 0.35),
    };
  });
  const farY = (x: number) =>
    HZ - 25 - 7 * Math.sin(x * 0.019 + 0.9) - 3 * Math.sin(x * 0.053 + 2.1) - 1.2 * Math.sin(x * 0.17);
  const nearY = (x: number) => HZ - 15 - 4 * Math.sin(x * 0.011 + 2.6) - 2 * Math.sin(x * 0.04);
  const crestY = (x: number) => HZ - 12 - 3 * Math.sin(x * 0.013 + 0.6) - 1.5 * Math.sin(x * 0.041 + 2);
  const shift = (z: number, st: HillSt) => (-F * st.cx) / z;

  /* ---------- 家 ---------- */
  /* 手前の角を (−5.6 m, 15 m) に置き、35° 回す。長い壁（9 m）は右奥へ、妻（幅 6.4 m）は左奥へ。軒の高さ 2.7 m、棟 5 m */
  const SB = Math.sin((35 * Math.PI) / 180),
    CB = Math.cos((35 * Math.PI) / 180);
  /** 家の座標（u: 長い壁に沿う、v: 妻に沿う、h: 高さ。どれも m）を地面の座標（X, h, z）へ */
  const hw = (u: number, v: number, h: number): P3 => [-5.6 + u * SB - v * CB, h, 15 + u * CB + v * SB];
  const proj = ([X, h, z]: P3): [number, number] => [160 + (F * X) / z, HZ + (F * (1.6 - h)) / z];
  const hp = (u: number, v: number, h: number) => proj(hw(u, v, h));
  /** 右の屋根の面の高さ（v は軒の −0.45 から棟の 3.2 まで） */
  const roofH = (v: number) => 2.38 + (v + 0.45) * (2.62 / 3.65);

  function drawHouse(p: Painter): void {
    const Q = (id: number, pts: readonly P3[], paint: string | CanvasGradient) =>
      p.part(
        id,
        pts.map(([u, v, h]) => hp(u, v, h)),
        paint,
      );
    const across = (a: P3, b: P3, ...s: [number, string][]) => {
      const [x0, y0] = hp(...a),
        [x1, y1] = hp(...b);
      return p.lin(x0, y0, x1, y1, ...s);
    };
    const rnd = rng(3);
    /* 妻の壁（日の陰で青みがかる）と長い壁（空の明るみを受ける） */
    const gable = Q(
      1,
      [
        [0, 0, 0],
        [0, 6.4, 0],
        [0, 6.4, 2.7],
        [0, 3.2, 5],
        [0, 0, 2.7],
      ],
      across([0, 0, 1], [0, 6.4, 1], [0, '#8d819a'], [1, '#6f6785']),
    );
    const long = Q(
      2,
      [
        [0, 0, 0],
        [9, 0, 0],
        [9, 0, 2.7],
        [0, 0, 2.7],
      ],
      across([0, 0, 1], [9, 0, 1], [0, '#a98f98'], [1, '#c79c8b']),
    );
    /* 板張り: 板ごとに少し明るさを変え、下の縁に影を引く */
    const board = (clip: Path2D, side: boolean) =>
      p.tint(clip, (g) => {
        for (let h = 0.3, k = 0; h < 5; h += 0.3, k++) {
          const a: P3 = side ? [0, 0, h] : [0, 0, h],
            b: P3 = side ? [9, 0, h] : [0, 6.4, h],
            [x0, y0] = hp(...a),
            [x1, y1] = hp(...b),
            [, y2] = hp(a[0], a[1], h + 0.3),
            [, y3] = hp(b[0], b[1], h + 0.3);
          g.fillStyle = `rgb(${k % 2 ? '255 235 220' : '20 10 40'} / ${0.03 + 0.05 * rnd()})`;
          g.fill(
            p.poly([
              [x0, y0],
              [x1, y1],
              [x1, y3],
              [x0, y2],
            ]),
          );
          g.strokeStyle = 'rgb(38 26 48 / .5)';
          g.lineWidth = 0.32;
          g.beginPath();
          g.moveTo(x0, y0);
          g.lineTo(x1, y1);
          g.stroke();
        }
        /* 軒の下と地面ぎわの陰 */
        const [x0, y0] = hp(0, 0, side ? 2.7 : 3.2),
          [, y1] = hp(0, 0, side ? 1.7 : 2.2);
        if (side) {
          g.fillStyle = p.lin(x0, y0, x0, y1, [0, 'rgb(30 16 40 / .6)'], [1, 'rgb(30 16 40 / 0)']);
          g.fillRect(0, 0, 320, 180);
        }
        const [, b0] = hp(0, 0, 0),
          [, b1] = hp(0, 0, 0.9);
        g.fillStyle = p.lin(x0, b0, x0, b1, [0, 'rgb(30 20 45 / .5)'], [1, 'rgb(30 20 45 / 0)']);
        g.fillRect(0, 0, 320, 180);
      });
    board(gable, false);
    board(long, true);
    /* 石の基礎 */
    Q(
      3,
      [
        [9, 0, 0],
        [0, 0, 0],
        [0, 6.4, 0],
        [0, 6.4, 0.3],
        [0, 0, 0.3],
        [9, 0, 0.3],
      ],
      '#4c4553',
    );
    /* 角の柱 */
    Q(
      4,
      [
        [0, 0, 0.3],
        [0.16, 0, 0.3],
        [0.16, 0, 2.6],
        [0, 0, 2.6],
      ],
      '#d9bfb4',
    );
    Q(
      5,
      [
        [0, 0, 0.3],
        [0, 0.16, 0.3],
        [0, 0.16, 2.9],
        [0, 0, 2.7],
      ],
      '#a99db0',
    );
    type On = (a: number, h: number) => P3;
    const onSide: On = (a, h) => [a, -0.02, h],
      onGable: On = (a, h) => [-0.02, a, h];
    /** 窓: 飾り枠・ガラス・桟・窓台。明かりは下ほど明るく、上に日よけの影 */
    const win = (at: On, a0: number, a1: number, lit: boolean, trim: string) => {
      Q(6, [at(a0 - 0.05, 0.82), at(a1 + 0.05, 0.82), at(a1 + 0.05, 2.18), at(a0 - 0.05, 2.18)], trim);
      Q(
        lit ? 7 : 8,
        [at(a0 + 0.1, 1), at(a1 - 0.1, 1), at(a1 - 0.1, 2.05), at(a0 + 0.1, 2.05)],
        lit
          ? across(at(a0, 2.05), at(a0, 1), [0, '#e8953c'], [0.45, '#ffcf6e'], [1, '#ffe39a'])
          : across(at(a0, 2.05), at(a1, 1), [0, '#39456b'], [0.5, '#8a6a86'], [1, '#2c3353']),
      );
      /* カーテン */
      if (lit) {
        const s = 0.17;
        Q(9, [at(a0 + 0.1, 1), at(a0 + 0.1 + s, 1), at(a0 + 0.1 + s * 0.7, 2.05), at(a0 + 0.1, 2.05)], '#e89a4e');
        Q(9, [at(a1 - 0.1 - s, 1), at(a1 - 0.1, 1), at(a1 - 0.1, 2.05), at(a1 - 0.1 - s * 0.7, 2.05)], '#e89a4e');
      }
      const m = (a0 + a1) / 2;
      Q(6, [at(m - 0.04, 1), at(m + 0.04, 1), at(m + 0.04, 2.05), at(m - 0.04, 2.05)], trim);
      Q(6, [at(a0 + 0.1, 1.5), at(a1 - 0.1, 1.5), at(a1 - 0.1, 1.58), at(a0 + 0.1, 1.58)], trim);
      Q(10, [at(a0 - 0.12, 0.74), at(a1 + 0.12, 0.74), at(a1 + 0.12, 0.84), at(a0 - 0.12, 0.84)], '#efd3bf');
    };
    for (const a of [1.3, 4, 6.7]) win(onSide, a, a + 1.25, true, '#d8bdb1');
    win(onGable, 3.9, 5.15, false, '#a79cb2');
    /* 玄関と踏み台 */
    Q(6, [onGable(0.95, 0.15), onGable(2.15, 0.15), onGable(2.15, 2.2), onGable(0.95, 2.2)], '#a79cb2');
    Q(
      11,
      [onGable(1.08, 0.15), onGable(2.02, 0.15), onGable(2.02, 2.06), onGable(1.08, 2.06)],
      across(onGable(1, 2), onGable(1, 0), [0, '#7d4a33'], [1, '#4c2a25']),
    );
    Q(7, [onGable(1.25, 1.4), onGable(1.85, 1.4), onGable(1.85, 1.9), onGable(1.25, 1.9)], '#ffd27a');
    Q(6, [onGable(1.52, 1.4), onGable(1.58, 1.4), onGable(1.58, 1.9), onGable(1.52, 1.9)], '#5a3428');
    Q(
      12,
      [
        [-0.7, 0.8, 0.15],
        [-0.7, 2.3, 0.15],
        [0, 2.3, 0.15],
        [0, 0.8, 0.15],
      ],
      '#93869c',
    );
    Q(
      3,
      [
        [-0.7, 0.8, 0],
        [-0.7, 2.3, 0],
        [-0.7, 2.3, 0.15],
        [-0.7, 0.8, 0.15],
      ],
      '#544a5b',
    );
    /* 玄関灯と、壁に広がる明るみ */
    {
      const [x, y] = hp(-0.1, 2.45, 2);
      p.tint(gable, (g) => {
        g.fillStyle = p.rad(
          x,
          y,
          15,
          [0, 'rgb(255 190 100 / .75)'],
          [0.4, 'rgb(255 160 80 / .28)'],
          [1, 'rgb(255 150 80 / 0)'],
        );
        g.fillRect(x - 16, y - 16, 32, 32);
      });
      p.both(7, '#fff0c0', (g) => {
        g.beginPath();
        g.arc(x, y, 0.95, 0, TAU);
        g.fill();
      });
    }
    /* 妻の丸窓 */
    const ring = (r: number) =>
      Array.from({ length: 24 }, (_, i): P3 => {
        const a = (i / 24) * TAU;
        return onGable(3.2 + r * Math.cos(a), 3.75 + r * Math.sin(a));
      });
    Q(6, ring(0.42), '#a79cb2');
    Q(7, ring(0.28), '#ffc868');
    /* 右の屋根。瓦の列ごとに重なりの影と、1 枚ずつの色むら */
    const roof = Q(
      13,
      [
        [-0.35, -0.45, 2.38],
        [9.35, -0.45, 2.38],
        [9.35, 3.2, 5],
        [-0.35, 3.2, 5],
      ],
      across([4, -0.45, 2.38], [4, 3.2, 5], [0, '#6b2a34'], [1, '#94424a']),
    );
    p.tint(roof, (g) => {
      const rows = 11;
      for (let k = 0; k < rows; k++) {
        const v0 = -0.45 + (3.65 * k) / rows,
          v1 = v0 + 3.65 / rows;
        for (let u = -0.35 - (k % 2) * 0.25; u < 9.35; u += 0.5) {
          const r = rnd();
          g.fillStyle =
            r < 0.5 ? `rgb(30 8 30 / ${0.28 * (0.5 - r) * 2})` : `rgb(255 150 110 / ${0.3 * (r - 0.5) * 2})`;
          g.fill(
            p.poly([
              hp(u, v0, roofH(v0)),
              hp(u + 0.5, v0, roofH(v0)),
              hp(u + 0.5, v1, roofH(v1)),
              hp(u, v1, roofH(v1)),
            ]),
          );
        }
        const [x0, y0] = hp(-0.35, v0, roofH(v0)),
          [x1, y1] = hp(9.35, v0, roofH(v0));
        g.strokeStyle = 'rgb(28 8 28 / .55)';
        g.lineWidth = 0.4;
        g.beginPath();
        g.moveTo(x0, y0);
        g.lineTo(x1, y1);
        g.stroke();
      }
    });
    /* 軒先の樋 */
    Q(
      14,
      [
        [-0.35, -0.45, 2.38],
        [9.35, -0.45, 2.38],
        [9.35, -0.45, 2.22],
        [-0.35, -0.45, 2.22],
      ],
      across([0, 0, 2.3], [9, 0, 2.3], [0, '#503543'], [1, '#a8655a']),
    );
    /* 棟と、日を受ける屋根の右端 */
    Q(
      18,
      [
        [-0.35, 3.2, 5],
        [9.35, 3.2, 5],
        [9.35, 3.2, 5.13],
        [-0.35, 3.2, 5.13],
      ],
      across([0, 3.2, 5], [9, 3.2, 5], [0, '#c96b52'], [1, '#ffb469']),
    );
    Q(
      18,
      [
        [9.35, -0.45, 2.38],
        [9.35, 3.2, 5],
        [9.15, 3.2, 5],
        [9.15, -0.45, 2.38],
      ],
      '#ffb469',
    );
    /* 煙突（れんが）。手前の斜面に立ち、棟の手前に重なる。右の面だけ日が当たる */
    const c0 = Q(
      15,
      [
        [6.2, 1.3, roofH(1.3)],
        [6.2, 2, roofH(2)],
        [6.2, 2, 6],
        [6.2, 1.3, 6],
      ],
      '#5b2c37',
    );
    const c1 = Q(
      16,
      [
        [6.2, 1.3, roofH(1.3)],
        [7, 1.3, roofH(1.3)],
        [7, 1.3, 6],
        [6.2, 1.3, 6],
      ],
      '#a2524a',
    );
    for (const c of [c0, c1])
      p.tint(c, (g) => {
        g.strokeStyle = 'rgb(40 14 30 / .5)';
        g.lineWidth = 0.25;
        for (let h = 3.4; h < 6; h += 0.2) {
          const [x0, y0] = hp(6.2, 2, h),
            [x1, y1] = hp(6.2, 1.3, h),
            [x2, y2] = hp(7, 1.3, h);
          g.beginPath();
          g.moveTo(x0, y0);
          g.lineTo(x1, y1);
          g.lineTo(x2, y2);
          g.stroke();
        }
      });
    Q(
      17,
      [
        [6.1, 2.1, 6],
        [6.1, 1.2, 6],
        [7.1, 1.2, 6],
        [7.1, 1.2, 6.18],
        [6.1, 1.2, 6.18],
        [6.1, 2.1, 6.18],
      ],
      '#3d2632',
    );
    /* 破風板 */
    Q(
      19,
      [
        [-0.35, -0.45, 2.38],
        [-0.35, 3.2, 5.05],
        [-0.35, 6.85, 2.38],
        [-0.35, 6.85, 2.14],
        [-0.35, 3.2, 4.78],
        [-0.35, -0.45, 2.14],
      ],
      '#4a3646',
    );
    /* 壁ぎわの低い植え込み */
    const bush = (u: number, v: number, r: number) => {
      const [x, y] = hp(u, v, 0),
        k = F / hw(u, v, 0)[2];
      for (let i = 0; i < 26; i++) {
        const a = rnd() * Math.PI,
          q = Math.sqrt(rnd()),
          bx = x + Math.cos(a) * q * r * k,
          by = y - Math.sin(a) * q * r * 0.8 * k;
        const s = (Math.cos(a) * q + 1) * 0.5;
        p.both(20, `rgb(${40 + 60 * s * q} ${52 + 34 * s * q} ${50 - 6 * s})`, (g) => {
          g.beginPath();
          g.arc(bx, by, 0.15 * k * (0.7 + 0.6 * rnd()), 0, TAU);
          g.fill();
        });
      }
    };
    for (const u of [0.7, 3.2, 5.9, 8.4]) bush(u, -0.4, 0.45);
    bush(-0.4, 3.3, 0.4);
    bush(-0.4, 5.7, 0.5);
  }

  /** 広葉樹: 幹と枝のまわりに葉のかたまりを重ねる。右の縁（日の側）だけ明るい */
  function drawTree(p: Painter, id: number, X: number, H: number, R: number, seed: number): void {
    const z = TREE_Z,
      k = F / z,
      bx = 160 + (F * X) / z,
      by = yOf(z),
      rnd = rng(seed);
    p.part(
      id,
      [
        [bx - 0.28 * k, by],
        [bx + 0.28 * k, by],
        [bx + 0.13 * k, by - H * 0.55 * k],
        [bx - 0.13 * k, by - H * 0.55 * k],
      ],
      p.lin(bx - 0.25 * k, 0, bx + 0.25 * k, 0, [0, '#2c2030'], [0.7, '#4a3236'], [1, '#c57a50']),
    );
    const clumps: [number, number, number][] = [];
    for (let i = 0; i < 17; i++) {
      const a = (i / 17) * TAU * 2.4,
        q = Math.sqrt((i + 0.5) / 17);
      clumps.push([Math.cos(a) * q * R * 0.72, H * 0.68 + Math.sin(a) * q * R * 0.66, R * (0.34 + 0.12 * rnd())]);
    }
    clumps.sort((a, b) => a[0] * 0.6 + a[1] * 0.2 - b[0] * 0.6 - b[1] * 0.2);
    for (const [cx, cy, r] of clumps)
      for (let i = 0; i < 46; i++) {
        const a = rnd() * TAU,
          q = Math.sqrt(rnd()) * 0.86,
          dx = cx + Math.cos(a) * q * r,
          dy = cy + Math.sin(a) * q * r;
        /* 木全体での縁の近さと、日の向き（右上）で明るさを決める */
        const e = clamp01(Math.hypot(dx, dy - H * 0.68) / R),
          s = clamp01(0.5 + (0.5 * (dx + 0.25 * (dy - H * 0.68))) / R),
          t = clamp01(s * s * e * e * 1.7 * (0.65 + 0.5 * rnd()) + 0.12 * Math.sin(a) * q);
        const c = mix([0.13, 0.16, 0.2], [0.92, 0.57, 0.25], t);
        p.both(id + 1, `rgb(${c.map((v) => Math.round(v * 255)).join(' ')})`, (g) => {
          g.beginPath();
          g.ellipse(bx + dx * k, by - dy * k, 0.21 * k, 0.12 * k, rnd() * 3, 0, TAU);
          g.fill();
        });
      }
  }

  /* ---------- 小道・柵 ---------- */
  /* 小道: 玄関の踏み台から手前へ曲がりながら下りる（地面の座標 X, z [m]、幅 1 m） */
  const PATH: readonly [number, number][] = [
    [-7.4, 15.6],
    [-7.3, 13.4],
    [-6.4, 10.6],
    [-4.8, 8],
    [-3.6, 6],
    [-3, 4.4],
  ];
  const onPath = (X: number, z: number): boolean => {
    if (X < -8.5 || X > -2 || z > 15.8) return false;
    for (let i = 1; i < PATH.length; i++) {
      const [ax, az] = PATH[i - 1],
        dx = PATH[i][0] - ax,
        dz = PATH[i][1] - az,
        u = clamp01(((X - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz));
      if (Math.hypot(X - ax - u * dx, z - az - u * dz) < 0.5) return true;
    }
    return false;
  };
  /* 庭の右の柵: X = 4.6 m に沿って 3〜30 m 先まで（カメラが右へ寄っても、手前は画面の外へ出る）。杭は 2.6 m ごと（高さ 1.1 m）、横木は高さ 0.5 m と 0.95 m */
  const FX = 4.6,
    POSTS = Array.from({ length: 11 }, (_, i) => 4 + 2.6 * i);
  /** 柵の点の奥行き [m]（柵でなければ 0） */
  const fence = (sx: number, sy: number, cx: number): number => {
    const Xr = FX - cx,
      w = (sx - 160) / (F * Xr);
    if (w < 1 / 30.4 || w > 1 / 3) return 0;
    const dy = (sy - HZ) / (F * w);
    if (dy < 0.36 || dy > 1.7) return 0;
    for (const z of POSTS) {
      const x = 160 + (F * Xr) / z;
      if (Math.abs(sx - x) < (F * 0.065) / z && sy > HZ + (F * 0.45) / z && sy < HZ + (F * 1.6) / z) return z;
    }
    for (const h of [0.5, 0.95]) if (Math.abs(dy - 1.6 + h) < 0.05) return 1 / w;
    return 0;
  };

  /* ---------- 影 ---------- */
  /** 地面に落ちる影の濃さ（0〜1）を X・z の表に描く。日の丸の幅の分だけ向きを変えて重ね、遠い影ほどぼかす */
  const GX0 = -27,
    GW = 54,
    GZ0 = 4.4,
    GH = 26,
    GS = 18;
  function shadows(): Tex {
    const n = 9;
    return bakeTex(GX0, GZ0, GW, GH, GS, (g) => {
      const one = document.createElement('canvas');
      one.width = g.canvas.width;
      one.height = g.canvas.height;
      const s = one.getContext('2d') as CanvasRenderingContext2D;
      g.fillStyle = '#000';
      g.fillRect(GX0, GZ0, GW, GH);
      for (let i = 0; i < n; i++) {
        const a = AZ + ((i / (n - 1)) * 2 - 1) * 0.022,
          e = EL * (1 + 0.16 * Math.sin(i * 2.4));
        /** 点の影が落ちる所 */
        const at = ([X, h, z]: P3): [number, number] => [X - (a * h) / e, z - h / e];
        s.setTransform(1, 0, 0, 1, 0, 0);
        s.clearRect(0, 0, one.width, one.height);
        s.setTransform(g.getTransform());
        s.fillStyle = s.strokeStyle = '#fff';
        const quad = (pts: readonly P3[]) => {
          s.beginPath();
          for (const q of pts) s.lineTo(...at(q));
          s.closePath();
          s.fill();
        };
        /** 高さ 0〜h の壁 */
        const wall = (p0: P3, p1: P3) => quad([[p0[0], 0, p0[2]], p0, p1, [p1[0], 0, p1[2]]]);
        /* 家: 壁と屋根の面をすべて落とす */
        const c = [hw(0, 0, 2.7), hw(9, 0, 2.7), hw(9, 6.4, 2.7), hw(0, 6.4, 2.7)];
        for (let k = 0; k < 4; k++) wall(c[k], c[(k + 1) % 4]);
        quad([hw(-0.35, -0.45, 2.38), hw(9.35, -0.45, 2.38), hw(9.35, 3.2, 5), hw(-0.35, 3.2, 5)]);
        quad([hw(-0.35, 6.85, 2.38), hw(9.35, 6.85, 2.38), hw(9.35, 3.2, 5), hw(-0.35, 3.2, 5)]);
        wall(hw(6.2, 1.3, 6), hw(7, 1.3, 6));
        /* 生け垣・木・電柱 */
        wall([-40, 1, HEDGE_Z], [40, 1, HEDGE_Z]);
        for (const [X, H, R] of [
          [-17, 7.4, 3.1],
          [21.5, 6, 2.5],
        ]) {
          s.beginPath();
          const [x, z] = at([X, H * 0.68, TREE_Z]);
          s.ellipse(x, z, R, (R / e) * 0.9, 0, 0, TAU);
          s.fill();
          wall([X - 0.25, H * 0.5, TREE_Z], [X + 0.25, H * 0.5, TREE_Z]);
        }
        for (const x of [20, 300]) {
          const X = ((x - 160) * POLE_Z) / F;
          wall([X - 0.13, 9, POLE_Z], [X + 0.13, 9, POLE_Z]);
        }
        /* 柵 */
        for (const z of POSTS) wall([FX - 0.07, 1.15, z], [FX + 0.07, 1.15, z]);
        for (const h of [0.5, 0.95])
          quad([
            [FX, h - 0.05, 3],
            [FX, h + 0.05, 3],
            [FX, h + 0.05, 30],
            [FX, h - 0.05, 30],
          ]);
        g.save();
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.globalCompositeOperation = 'lighter';
        g.globalAlpha = 1 / n;
        g.drawImage(one, 0, 0);
        g.restore();
      }
    });
  }
  /** 庭の色を X・z の表に描く。芝刈りの筋・小道・花・影・窓からの明かり */
  function lawnTex(): Tex {
    const sh = shadows(),
      N = noise();
    const G = 30;
    return bakeTex(
      GX0,
      GZ0,
      GW,
      GH,
      G,
      (g) => {
        for (let X = GX0; X < GX0 + GW; X += 1.6) {
          g.fillStyle = Math.round((X - GX0) / 1.6) % 2 ? '#6f8436' : '#84963f';
          g.fillRect(X, GZ0, 1.6, GH);
        }
        /* 小道: 縁の草、砂利、中央の明るみ */
        for (const [w, c] of [
          [1.25, '#5f6f34'],
          [1.02, '#b39a80'],
          [0.55, '#c4ab8e'],
        ] as const) {
          g.strokeStyle = c;
          g.lineWidth = w;
          g.lineCap = g.lineJoin = 'round';
          g.beginPath();
          for (const q of PATH) g.lineTo(...q);
          g.stroke();
        }
        /* 花: 柵ぎわと小道の脇 */
        const rnd = rng(11);
        for (let i = 0; i < 520; i++) {
          const near = i % 3 > 0,
            X = near ? FX + (rnd() - 0.62) * 2 : -8 + rnd() * 9,
            z = near ? 5 + rnd() ** 1.4 * 20 : 5 + rnd() * 9;
          if (!near && Math.abs(X + 3.4 + (z - 6) * 0.55) < 0.9) continue;
          g.fillStyle = ['#fff2dc', '#ffd873', '#e9a3c0'][i % 3];
          g.beginPath();
          g.ellipse(X, z, 0.035, 0.1, 0, 0, TAU);
          g.fill();
        }
      },
      (X, z, c) => {
        /* カメラが端へ動いても画面に入らない所は計算しない */
        if (Math.abs(X) > (160 / F) * z + 2.6) return;
        /* 草むらのむら。奥行きの向きに長くして、寝かせて見た草の丈に見せる */
        const n = noiseLerp(N, X * 9, z * 5) - 0.47,
          b = noiseLerp(N, X * 1.7 + 40, z * 1.1) - 0.47,
          s = sh.at(X, z)[0],
          /* 日に近い向きほど葉が透けて明るい */
          sun = Math.exp(-(((X / z - AZ) * 2.6) ** 2)),
          lit = 0.76 + 0.38 * sun + 0.42 * n + 0.5 * b,
          dim = 0.86 + 0.45 * n + 0.3 * b;
        /* 窓と玄関灯の明かりが陰の芝に落ちる */
        let w = 0;
        for (const [lx, lz, r, a] of LIGHTS) w += a * Math.exp(-((X - lx) ** 2 + (z - lz) ** 2) / r);
        const r = c[0],
          gr = c[1],
          bl = c[2];
        c[0] = clamp01(r * 1.12 * lit * (1 - s) + (r * 0.3 * dim + 0.55 * w) * s);
        c[1] = clamp01(gr * 0.88 * lit * (1 - s) + (gr * 0.36 * dim + 0.36 * w) * s);
        c[2] = clamp01(bl * 0.8 * lit * (1 - s) + (bl * 0.62 * dim + 0.06 + 0.1 * w) * s);
      },
    );
  }
  const LIGHTS: [number, number, number, number][] = [
    ...[1.9, 4.6, 7.3].map((u): [number, number, number, number] => [hw(u, -1.4, 0)[0], hw(u, -1.4, 0)[2], 1.5, 0.75]),
    [hw(-1.2, 1.9, 0)[0], hw(-1.2, 1.9, 0)[2], 2.4, 0.7],
  ];

  /* ---------- 空 ---------- */
  function skyTex(): Tex {
    const N = noise();
    return bakeTex(
      0,
      0,
      320,
      124,
      3,
      (g) => {
        const l = g.createLinearGradient(0, 0, 0, HZ);
        for (const [o, c] of [
          [0, '#202a52'],
          [0.3, '#4b4274'],
          [0.55, '#945a7a'],
          [0.76, '#d97a62'],
          [0.9, '#f3a45f'],
          [1, '#f6b872'],
        ] as const)
          l.addColorStop(o, c);
        g.fillStyle = l;
        g.fillRect(0, 0, 320, 124);
      },
      (x, y, c) => {
        const dx = x - SUN_X,
          dy = (y - SUN_Y) * 1.5,
          d = Math.hypot(dx, dy),
          glow = 0.62 * Math.exp(-d / 26) + 0.26 * Math.exp(-d / 85);
        c[0] += (1 - c[0]) * glow;
        c[1] += (0.79 - c[1]) * glow;
        c[2] += (0.46 - c[2]) * glow;
        /* 雲: 上空の平らな面に広がる雲を下から見る。地平線に近いほど細かく薄く重なる */
        const h = 132 - y,
          u = ((x - 160) / h) * 60 + 90,
          v = 5200 / h;
        const f = (a: number, b: number) =>
          0.62 * noiseLerp(N, a * 0.62, b * 0.9) + 0.38 * noiseLerp(N, a * 2.1 + 31, b * 2.7 + 7);
        const n = f(u, v),
          k =
            sstep(0.47, 0.66, n + 0.05 * Math.sin(x * 0.012 + 1.4)) *
            sstep(118, 98, y) *
            (0.55 + 0.45 * sstep(8, 60, y));
        if (k > 0) {
          /* 日の側の縁が明るい */
          const e = clamp01((n - f(u + (dx < 0 ? 2.4 : -2.4), v + 2.2)) * 5 + 0.42),
            near = Math.exp(-d / 120);
          const dark: RGB = [0.33 + 0.24 * near, 0.25 + 0.12 * near, 0.42 - 0.02 * near],
            lit: RGB = [1, 0.58 + 0.2 * near, 0.45 + 0.05 * near],
            m = mix(dark, lit, clamp01(e * (0.55 + 0.6 * near)));
          c[0] += (m[0] - c[0]) * k * 0.88;
          c[1] += (m[1] - c[1]) * k * 0.88;
          c[2] += (m[2] - c[2]) * k * 0.88;
        }
      },
    );
  }

  /* 電線: 柱の間 (x = 20, 300) に 3 本。たるみ付き */
  const poleTop = yOf(POLE_Z) - (F * 9) / POLE_Z;
  const wireY = (x: number, k: number) => {
    const u = (x - 20) / 280;
    return poleTop + 2.6 + k * 3.6 + 13 * 4 * u * (1 - u);
  };
  function bl(st: HillSt): [number, number][][] {
    if (!st.bl)
      st.bl = MILLS.map((m, i) =>
        [0, 1, 2].map((k): [number, number] => {
          const a = st.rot * (1 + i * 0.13) + m.ph + (k * TAU) / 3;
          return [Math.cos(a), Math.sin(a)];
        }),
      );
    return st.bl;
  }
  let house: Layer, trees: Layer, sky: Tex, lawn: Tex, N: Float32Array, G: Float32Array;
  let ready = false;
  /** 日の向きの近さ（0〜1）。遠くの物のかすみに使う */
  const toSun = (sx: number) => Math.exp(-(((sx - SUN_X) / 70) ** 2));
  const blade = (sx: number, sy: number, st: HillSt): number => {
    const B = bl(st);
    for (let i = 0; i < MILLS.length; i++) {
      const m = MILLS[i],
        dx = sx - m.x - shift(m.z, st),
        dy = sy - m.hub;
      if (dx > m.L + 2 || dx < -m.L - 2 || dy < -m.L - 2) continue;
      if (Math.abs(dx - m.w * 0.4 * -m.side) < m.w * 1.4 && Math.abs(dy) < m.w * 0.75) return I.NAC;
      if (dy < m.L)
        for (let k = 0; k < 3; k++) {
          const [ca, sa] = B[i][k],
            lx = dx * ca + dy * sa;
          if (lx <= 0 || lx >= m.L) continue;
          const ly = -dx * sa + dy * ca,
            half = m.w * 0.9 * (1 - (0.8 * lx) / m.L) * Math.min(1, 0.55 + (2.2 * lx) / m.L);
          if (ly > -half * 0.5 && ly < half) return I.BLADE;
        }
      if (dy > 0 && sy < m.base && Math.abs(dx) < m.w * (0.55 + (0.45 * dy) / (m.base - m.hub))) return I.TOWER;
    }
    return 0;
  };
  /** 点に一番近い風車の番号 */
  const millAt = (sx: number, sy: number, st: HillSt): number => {
    let bi = 0,
      bd = 1e9;
    MILLS.forEach((m, i) => {
      const d = Math.hypot(sx - m.x - shift(m.z, st), Math.min(0, sy - m.hub)) / m.L;
      if (d < bd) {
        bd = d;
        bi = i;
      }
    });
    return bi;
  };
  return {
    key: 'hill',
    init() {
      if (ready) return;
      ready = true;
      N = noise();
      G = grass();
      house = bakeLayer(12, 62, 160, 82, 7, drawHouse);
      trees = bakeLayer(-24, 62, 370, 74, 6, (p) => {
        drawTree(p, 1, -17, 7.4, 3.1, 5);
        drawTree(p, 3, 21.5, 6, 2.5, 9);
      });
      sky = skyTex();
      lawn = lawnTex();
    },
    state: (t, mv) => ({ rot: mv ? t * 0.5 : 0.9, cx: mv ? 2 * Math.sin(t * 0.33) : 0 }),
    top(sx, sy, st) {
      /* 手前の物から調べ、当たった所で返す */
      if (sx > 170 && sy > HZ && fence(sx, sy, st.cx)) return I.FENCE;
      const h = house.id(sx - shift(HOUSE_Z, st), sy);
      if (h) return I.H0 + h;
      const ps = shift(POLE_Z, st),
        wx = sx - ps;
      if (sy > poleTop - 2 && sy < yOf(POLE_Z)) {
        for (const px of [20, 300]) {
          const d = Math.abs(wx - px);
          if (d > 8) continue;
          if (d < 1 + 0.35 * ((sy - poleTop) / 90) && sy > poleTop) return I.POLE;
          /* 腕木とがいし */
          if (d < 7 && Math.abs(sy - poleTop - 4.2) < 0.7) return I.POLE;
          if (Math.abs(d - 5.4) < 0.6 && sy > poleTop + 1.6 && sy < poleTop + 4) return I.POLE;
        }
        if (wx > 20 && wx < 300 && sy < poleTop + 28)
          for (let k = 0; k < 3; k++) if (Math.abs(sy - wireY(wx, k)) < 0.42) return I.WIRE;
      }
      const hy = yOf(HEDGE_Z);
      if (sy > hy + 0.4) {
        const t = sy < yOf(TREE_Z) ? trees.id(sx - shift(TREE_Z, st), sy) : 0;
        return t ? I.T0 + t : I.LAWN;
      }
      const t = trees.id(sx - shift(TREE_Z, st), sy);
      if (t) return I.T0 + t;
      if (sy > hy - 9) {
        const hx = sx - shift(HEDGE_Z, st);
        if (sy > hy - (F / HEDGE_Z) * (0.85 + 0.15 * Math.sin(hx * 0.9) + 0.1 * Math.sin(hx * 2.3))) return I.HEDGE;
      }
      if (sy > HZ - 17 && sy > crestY(sx - shift(CREST_Z, st))) return I.FIELD;
      const b = blade(sx, sy, st);
      if (b) return b;
      if (sy > nearY(sx - shift(3000, st))) return I.NEAR;
      if (sy > farY(sx)) return I.FAR;
      if (Math.hypot(sx - SUN_X, sy - SUN_Y) < SUN_R) return I.SUN;
      return I.SKY;
    },
    shade(id, sx, sy, st) {
      if (id >= I.T0) return trees.color(id - I.T0, sx - shift(TREE_Z, st), sy);
      if (id > I.H0) return house.color(id - I.H0, sx - shift(HOUSE_Z, st), sy);
      switch (id) {
        case I.SKY:
          return sky.at(sx, sy);
        case I.SUN:
          return [1, 0.93, 0.7];
        case I.FAR: {
          /* 谷ほど霧が明るい */
          const u = clamp01((sy - farY(sx)) / 16);
          return mix(mix([0.44, 0.33, 0.5], [0.86, 0.5, 0.42], toSun(sx) * 0.8), [0.93, 0.62, 0.48], u * 0.62);
        }
        case I.NEAR: {
          const u = clamp01((sy - nearY(sx)) / 8);
          return mix(mix([0.27, 0.22, 0.37], [0.6, 0.34, 0.34], toSun(sx) * 0.8), [0.78, 0.5, 0.45], u * 0.5);
        }
        case I.TOWER:
        case I.NAC: {
          const m = MILLS[millAt(sx, sy, st)],
            u = ((sx - m.x - shift(m.z, st)) * m.side) / m.w;
          return mix(m.dark, m.lit, sstep(-0.5, 0.75, u));
        }
        case I.BLADE: {
          const i = millAt(sx, sy, st),
            m = MILLS[i],
            dx = sx - m.x - shift(m.z, st);
          return mix(m.dark, m.lit, 0.78 + (0.22 * dx * m.side) / m.L);
        }
        case I.FIELD: {
          /* 畝: 坂を上る列。1.2 m ごとのラベンダーの株と、そのあいだの陰。日の側の肩が光る */
          const z = zField(Math.max(sy, HZ - 19)),
            X = ((sx - 160) * z) / F + st.cx,
            q = X / 1.2,
            f = q - Math.floor(q),
            n = noiseAt(N, X * 11, z * 3) - 0.47,
            s = toSun(sx),
            t = f < 0.7 ? sstep(0.05, 0.62, f) : 0;
          const c: RGB =
            f < 0.7
              ? mix([0.3, 0.2, 0.42], mix([0.66, 0.4, 0.6], [1, 0.62, 0.5], s), clamp01(t + 0.8 * n))
              : [0.21, 0.15, 0.23];
          return mix(c, mix([0.62, 0.42, 0.5], [0.96, 0.62, 0.42], s), 0.18 + sstep(40, 130, z) * 0.45);
        }
        case I.HEDGE: {
          const hx = sx - shift(HEDGE_Z, st),
            u = clamp01((yOf(HEDGE_Z) - sy) / 6.4),
            n = noiseAt(N, hx * 13, sy * 15) - 0.47;
          return mix(
            [0.09, 0.12, 0.15],
            mix([0.35, 0.33, 0.22], [0.85, 0.52, 0.24], toSun(sx)),
            clamp01(u ** 4 + 0.9 * n * u),
          );
        }
        case I.LAWN: {
          const z = KZ / (sy - HZ);
          const X = ((sx - 160) * z) / F + st.cx,
            c = lawn.at(X, z);
          if (onPath(X, z)) {
            const k = 0.9 + 0.22 * noiseAt(N, X * 38, sy * 2.4);
            return [c[0] * k, c[1] * k, c[2] * k];
          }
          /* 手前ほど草の葉先が 1 本ずつ見える */
          const k = 1 + (standing(G, sx, sy, HZ, F, 1.6, st.cx, 60) - 0.5) * (0.25 + 0.75 * sstep(24, 8, z)) * 1.1;
          return [c[0] * k, c[1] * k, c[2] * k];
        }
        case I.FENCE: {
          /* 杭は丸く、右の肩に日が当たる。横木は上の面が明るい */
          const z = fence(sx, sy, st.cx) || (F * (FX - st.cx)) / (sx - 160),
            xp = 160 + (F * (FX - st.cx)) / z,
            r = (F * 0.065) / z,
            d = (sx - xp) / r;
          const g = noiseAt(N, sx * 3, sy * 0.8) * 0.12;
          let u: number;
          if (Math.abs(d) > 0.02 && Math.abs(d) < 1.05) u = sstep(-0.2, 1, d);
          else {
            const h = 1.6 - ((sy - HZ) * z) / F;
            u = 0.15 + 0.7 * sstep(-0.01, 0.05, h - (h > 0.72 ? 0.95 : 0.5));
          }
          const c = mix([0.25, 0.18, 0.21], [0.98, 0.64, 0.36], u);
          return [c[0] - g, c[1] - g, c[2] - g];
        }
        case I.POLE: {
          const X = sx - shift(POLE_Z, st),
            d = X - (X < 160 ? 20 : 300);
          return mix([0.15, 0.11, 0.15], [0.86, 0.5, 0.3], d > 1.6 ? 0.18 : 0.9 * sstep(0.3, 1.1, d));
        }
        case I.WIRE:
          return mix([0.09, 0.07, 0.12], [0.32, 0.17, 0.14], toSun(sx));
      }
      return [1, 0, 1];
    },
    prev(id, sx, sy, st, ps) {
      const dz = (z: number): [number, number] => [sx + (F * (st.cx - ps.cx)) / z, sy];
      if (id === I.SKY || id === I.SUN || id === I.FAR) return [sx, sy];
      if (id === I.NEAR) return dz(3000);
      if (id === I.FIELD) return dz(zField(Math.max(sy, HZ - 19)));
      if (id === I.LAWN) return dz(KZ / (sy - HZ));
      if (id === I.HEDGE) return dz(HEDGE_Z);
      if (id === I.FENCE) return dz((F * (FX - st.cx)) / (sx - 160));
      if (id >= I.T0) return dz(TREE_Z);
      if (id >= I.H0) return dz(HOUSE_Z);
      if (id === I.POLE || id === I.WIRE) return dz(POLE_Z);
      /* 風車: 一番近い風車の羽を前の角度へ戻す */
      const bi = millAt(sx, sy, st),
        m = MILLS[bi],
        mx = m.x + shift(m.z, st),
        pmx = m.x + shift(m.z, ps);
      if (id === I.BLADE) {
        const da = (st.rot - ps.rot) * (1 + bi * 0.13),
          c = Math.cos(-da),
          s = Math.sin(-da),
          rx = sx - mx,
          ry = sy - m.hub;
        return [pmx + rx * c - ry * s, m.hub + rx * s + ry * c];
      }
      return [sx - mx + pmx, sy];
    },
  };
}
