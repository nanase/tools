/**
 * 場面「作業台」。夕方の工場。歯車・ねじ・ばね・軸受が、天井の灯りと揺れる作業灯を映す。
 * 台は浅い筋の付いた鋼の板で、灯りの細い光が筋に沿って並ぶ。長さは cm。目の高さは台から 26 cm
 */

import type { RGB, Scene } from '../methods';
import { bakeTex, clamp01, mix, noise, noiseAt, noiseLerp, rng, sstep, TAU, type Tex } from './bake';
import {
  type Body,
  bakeBody,
  ball,
  type Cam,
  type Gloss,
  lathe,
  norm,
  type Prim,
  type Swing,
  solid,
  swing,
  tube,
  unswing,
  type V3,
} from './metal-kit';

interface MetalSt {
  /** カメラの横の位置 [cm] */
  cx: number;
  /** 灯りの位置 [cm]（台の上の面が高さ 0） */
  l: V3;
  /** 灯りの傾き */
  sw: Swing;
  /** 物ごとの灯りの向き。状態ごとに 1 回だけ作る */
  dir?: V3[];
}

export function workshop(): Scene<MetalSt> {
  const cam: Cam = { eye: 26, hz: 14, f: 200 },
    HZ = cam.hz,
    F = cam.f,
    KZ = F * cam.eye,
    /** 台の奥の端と、その先の壁 */
    EDGE = 82,
    WZ = 260,
    LAMP_Z = 66;
  const I = { WALL: 1, BENCH: 2, SLOT: 3, LIP: 4, B0: 10 };
  const yOf = (z: number) => HZ + KZ / z,
    EY = yOf(EDGE);
  const sh = (z: number, st: MetalSt) => (-F * st.cx) / z;
  /** 台の筋の間隔と、T 溝の間隔・幅 */
  const GP = 0.95,
    SP = 15.2,
    SW = 1,
    S0 = 3.4;

  /* 素材: 0 磨いた鋼、1 削った鋼（少し曇る）、2 真ちゅう、3 青く焼いた鋼、4 灯りのかさ、5 電球、6 黒い樹脂 */
  const GLOSS: Gloss[] = [
    { kd: 0.2, ks: 1.3, ex: 300, tint: [1, 0.9, 0.72] },
    { kd: 0.5, ks: 0.8, ex: 60, tint: [1, 0.88, 0.7] },
    { kd: 0.34, ks: 1.1, ex: 160, tint: [1, 0.8, 0.46] },
    { kd: 0.2, ks: 1, ex: 170, tint: [0.86, 0.86, 0.95] },
    { kd: 0, ks: 0, ex: 1, tint: [1, 1, 1] },
    { kd: 0, ks: 0, ex: 1, tint: [1, 1, 1] },
    { kd: 0.03, ks: 0.4, ex: 90, tint: [1, 0.9, 0.75] },
  ];
  const TINT: Record<number, RGB> = {
    0: [0.9, 0.93, 0.98],
    1: [0.78, 0.81, 0.86],
    2: [1, 0.76, 0.38],
    3: [0.58, 0.61, 0.7],
  };
  /** 位置 P から向き R に見える工場の色 */
  const room = (P: V3, R: V3): RGB => {
    if (R[1] < -0.02) {
      const t = -P[1] / R[1],
        x = P[0] + R[0] * t,
        z = P[2] + R[2] * t;
      if (z > 24 && z < EDGE) {
        const near = sstep(0, 5, t),
          s = (0.23 + 0.08 * sstep(20, -40, x)) * (0.35 + 0.65 * near);
        return [s * 0.98, s * 1.02, s * 1.12];
      }
      return [0.09, 0.1, 0.13];
    }
    if (R[1] > 0.12) {
      /* 天井: 2 列の長い蛍光灯と、鉄骨 */
      const t = (120 - P[1]) / R[1],
        x = P[0] + R[0] * t,
        z = P[2] + R[2] * t;
      for (const [c, w] of [
        [-34, 11],
        [62, 11],
      ])
        if (Math.abs(x - c) < w && z > -190 && z < 160)
          return Math.abs(((z + 190) % 70) - 35) > 31 ? [0.3, 0.33, 0.38] : [0.97, 1, 1.02];
      const g = Math.abs(((x + 400) % 64) - 32) < 4 ? 0.7 : 1,
        s = (0.2 + 0.14 * sstep(200, 0, Math.hypot(x, z))) * g;
      return [s * 0.92, s, s * 1.16];
    }
    if (R[0] < -0.1) {
      /* 左の壁の大きな窓。夕方の青い空 */
      const t = (-150 - P[0]) / R[0],
        y = P[1] + R[1] * t,
        z = P[2] + R[2] * t;
      if (y > 6 && y < 110 && z > -140 && z < 170) {
        if (Math.abs(((z + 140) % 38) - 19) > 17.4 || Math.abs(((y + 4) % 30) - 15) > 13.6) return [0.1, 0.12, 0.17];
        return mix([0.86, 0.62, 0.5], [0.42, 0.58, 0.86], sstep(6, 80, y));
      }
    }
    return mix([0.12, 0.13, 0.17], [0.24, 0.25, 0.3], clamp01(R[1] * 3 + 0.3));
  };
  const KEY = norm(-0.55, 0.8, -0.35);
  const look = (P: V3, n: V3, R: V3, mat: number): RGB => {
    const nd = clamp01(0.5 + 0.5 * (n[0] * KEY[0] + n[1] * KEY[1] + n[2] * KEY[2])),
      e = room(P, R),
      ao = 0.42 + 0.58 * sstep(0, 1.6, P[1]);
    if (mat === 4) {
      if (n[1] < -0.05) return [1, 0.86, 0.56];
      const s = 0.2 + 0.55 * nd * nd;
      return [0.86 * s + 0.12 * e[0], 0.5 * s + 0.12 * e[1], 0.14 * s + 0.12 * e[2]];
    }
    if (mat === 5) return [1, 0.96, 0.8];
    if (mat === 6) {
      const s = 0.05 + 0.1 * nd * nd;
      return [s + 0.12 * e[0], s + 0.12 * e[1], s * 1.1 + 0.12 * e[2]];
    }
    const t = TINT[mat],
      v = 1 + n[2],
      rim = 0.16 * v * v * v;
    if (mat === 0) return [(e[0] * t[0] + rim * 0.8) * ao, (e[1] * t[1] + rim * 0.9) * ao, (e[2] * t[2] + rim) * ao];
    /* 曇った面は、まわりの明るさと映り込みを混ぜる */
    const s = 0.2 + 0.52 * nd * nd,
      k = mat === 1 ? 0.45 : 0.55;
    return [
      (s * (1 - k) + e[0] * k + rim * 0.5) * t[0] * ao,
      (s * (1 - k) + e[1] * k + rim * 0.5) * t[1] * ao,
      (s * (1 - k) * 1.06 + e[2] * k + rim * 0.5) * t[2] * ao,
    ];
  };

  /** 旋盤で削った上の面。中心 (X, z) のまわりの細かな輪の分だけ法線を傾け、光を扇形にのばす */
  const turned = (q: Prim[], X: number, z: number): Prim[] =>
    q.map((p) => ({
      ...p,
      hit(dx, dy, eye) {
        const h = p.hit(dx, dy, eye);
        if (!h || h.n[1] < 0.999) return h;
        const ex = dx * h.t - X,
          ez = h.t - z,
          e = Math.hypot(ex, ez) || 1,
          s = 0.34 * Math.sin(e * 11);
        return { t: h.t, n: norm((ex / e) * s, 1, (ez / e) * s) };
      },
    }));

  /* ---------- 物 ---------- */
  /** 物の足もと（X・奥行き・半径）。台に落とす影に使う */
  const FEET: [number, number, number][] = [];
  function bodies(): Body[] {
    const out: Body[] = [];
    const add = (X: number, z: number, w: number, h: number, foot: number, prims: Prim[], sc = 4) => {
      const k = F / z,
        x = 160 + X * k;
      /* 手前と奥へ張り出す分だけ、範囲を縦に広げる */
      out.push(
        bakeBody(
          cam,
          z,
          [X, h * 0.5, z],
          [x - w * k * 1.12, HZ + (F * (cam.eye - h)) / (z + w) - 2, x + w * k * 1.12, yOf(z - w * 0.9) + 2],
          sc,
          prims,
          GLOSS,
          look,
        ),
      );
      if (foot) FEET.push([X, z, foot]);
    };
    /* 作業灯: ほうろうのかさと電球 */
    {
      const y = 25.4,
        r = 6.4;
      out.push(
        bakeBody(
          cam,
          LAMP_Z,
          [0, y, LAMP_Z],
          [160 - 24, -2, 160 + 24, 26],
          4.5,
          [
            lathe(1, 4, 0, LAMP_Z, [
              [y, r],
              [y + 0.6, r * 0.985],
              [y + 2.2, r * 0.8],
              [y + 3.4, r * 0.5],
              [y + 4.2, 1.5],
              [y + 6, 1.3],
            ]),
            ball(3, 5, [0, y + 0.1, LAMP_Z], 1.8),
          ],
          GLOSS,
          look,
        ),
      );
    }
    /** 歯車の形: 歯数 n、ピッチ円の半径 r、歯の高さの半分 m、向き a。穴とキー溝つき */
    const gear = (n: number, r: number, m: number, a: number, hole: number) => (x: number, z: number) => {
      const p = Math.hypot(x, z);
      if (p < hole + 1.2) {
        const key = Math.abs(x) < hole * 0.24 && z < 0 ? hole * 1.3 : hole;
        return key - p;
      }
      const c = Math.cos(n * (Math.atan2(z, x) - a)) * 1.7;
      return p - r - m * (c > 1 ? 1 : c < -1 ? -1 : c);
    };
    const disc = (r: number, hole: number) => (x: number, z: number) => {
      const p = Math.hypot(x, z);
      return Math.max(p - r, hole - p);
    };
    const hex = (r: number, hole: number, a: number) => (x: number, z: number) => {
      let d = -1e9;
      for (let k = 0; k < 3; k++)
        d = Math.max(
          d,
          Math.abs(x * Math.cos(a + (k * Math.PI) / 3) + z * Math.sin(a + (k * Math.PI) / 3)) - r * 0.866,
        );
      return Math.max(d, hole - Math.hypot(x, z));
    };
    /** ねじの山: 高さ h0〜h1、外径 r、山の間隔 p */
    const thread = (h0: number, h1: number, r: number, p: number): [number, number][] => {
      const q: [number, number][] = [];
      for (let h = h0; h < h1 - p; h += p)
        q.push([h, r * 0.86], [h + p * 0.18, r * 0.86], [h + p * 0.48, r], [h + p * 0.62, r], [h + p * 0.92, r * 0.86]);
      q.push([h1 - p * 0.6, r * 0.86], [h1, r * 0.74]);
      return q;
    };
    /* 手前から順に */
    /* 六角ナット */
    add(-2.4, 36.6, 2.4, 1.8, 2, solid(1, 0, -2.4, 36.6, 2.3, 0, 1.75, hex(2.25, 1.15, 0.35), 1, 0.16));
    add(7.2, 38.5, 2, 1.5, 1.6, solid(1, 2, 7.2, 38.5, 1.9, 0, 1.4, hex(1.85, 0.95, 0.05), 2, 0.14));
    /* 立てたボルト 2 本 */
    for (const [X, z, r, h, a, m] of [
      [13.2, 45, 1.15, 10.4, 0.2, 0],
      [19.4, 50, 1.4, 11.6, 0.75, 3],
    ])
      add(X, z, r * 2.1, h + 0.5, r * 2, [
        ...solid(1, m, X, z, r * 2.05, 0, r * 1.35, hex(r * 1.95, 0, a), m === 3 ? 3 : 1, 0.18),
        lathe(
          3,
          m,
          X,
          z,
          [
            [r * 1.3, r * 0.98],
            [h * 0.34, r * 0.98],
          ],
          { smooth: false, n: 20 },
        ),
        lathe(4, m, X, z, thread(h * 0.34, h, r, r * 0.52), { smooth: false, steps: 60, n: 700 }),
      ]);
    /* かみ合う歯車 2 枚。小さい方は、中心を結ぶ向きで大きい方の歯が谷に入る角度にする */
    {
      const n1 = 26,
        n2 = 13,
        r1 = 9.4,
        r2 = 4.7,
        m = 0.62,
        X1 = -9.6,
        Z1 = 52.5,
        ph = -0.5,
        X2 = X1 + (r1 + r2) * Math.cos(ph),
        Z2 = Z1 + (r1 + r2) * Math.sin(ph),
        a1 = 0.1,
        /* 大きい方の、ph に一番近い歯の位相を写す */
        a2 = ph + Math.PI - ((a1 - ph) * n1) / n2 + Math.PI / n2;
      add(X2, Z2, r2 + m, 4.6, r2 + m, [
        ...turned(solid(1, 0, X2, Z2, r2 + m, 0, 2.3, gear(n2, r2, m, a2, 1.2), 1, 0.12), X2, Z2),
        ...solid(3, 0, X2, Z2, 2.4, 2.3, 4.3, disc(2.35, 1.2), 1, 0.18),
      ]);
      add(X1, Z1, r1 + m, 5, r1 + m, [
        ...turned(solid(1, 0, X1, Z1, r1 + m, 0, 2.3, gear(n1, r1, m, a1, 1.9), 1, 0.12), X1, Z1),
        ...solid(3, 0, X1, Z1, 3.7, 2.3, 4.6, disc(3.6, 1.9), 1, 0.2),
        ...[0, 1, 2, 3, 4, 5].flatMap((k) => {
          const a = (k * TAU) / 6 + 0.3,
            bx = X1 + 6 * Math.cos(a),
            bz = Z1 + 6 * Math.sin(a);
          return solid(5, 6, bx, bz, 1.05, 2.28, 2.32, disc(1.02, -1), 6);
        }),
      ]);
    }
    /* 押しばね */
    {
      const X = 7.2,
        z = 61,
        turns = 7.5,
        n = 190,
        pts = Array.from({ length: n + 1 }, (_, i): V3 => {
          const u = i / n,
            a = u * turns * TAU,
            /* 両端の 1 巻きは寝かせる */
            h = 0.42 + 8.4 * sstep(-0.12, 1.12, u);
          return [X + 2.7 * Math.cos(a), h, z + 2.7 * Math.sin(a)];
        });
      add(X, z, 3.3, 9.6, 3, [tube(1, 0, pts, 0.42)]);
    }
    /* 軸受: 外輪・内輪・玉 */
    {
      const X = 33.5,
        z = 62,
        p: Prim[] = [
          ...solid(1, 0, X, z, 5, 0, 2.6, disc(4.95, 3.85), 0, 0.3),
          ...solid(3, 0, X, z, 2.75, 0, 2.6, disc(2.7, 1.75), 0, 0.25),
          ...solid(5, 6, X, z, 3.9, 0, 0.5, disc(3.86, 2.68), 6),
        ];
      for (let k = 0; k < 9; k++)
        p.push(
          ball(
            7 + (k % 2),
            0,
            [X + 3.28 * Math.cos((k * TAU) / 9 + 0.2), 1.55, z + 3.28 * Math.sin((k * TAU) / 9 + 0.2)],
            0.72,
          ),
        );
      add(X, z, 5.1, 2.8, 5, p);
    }
    /* 刻み目のある真ちゅうのつまみ */
    {
      const X = -24.5,
        z = 66,
        /* 斜めに交わる刻み */
        bump = (a: number, h: number): [number, number] => {
          if (h < 1 || h > 4.4) return [0, 0];
          const u = Math.sin(a * 26 + h * 7),
            v = Math.sin(a * 26 - h * 7);
          return [0.45 * (u + v), 0.4 * (u - v)];
        };
      add(X, z, 4, 9.6, 3.8, [
        lathe(
          1,
          2,
          X,
          z,
          [
            [0, 3.4],
            [0.3, 3.7],
            [0.9, 3.7],
            [1, 3.6],
            [4.4, 3.6],
            [4.5, 3.7],
            [5, 3.7],
            [5.3, 3.4],
          ],
          { smooth: false, bump, steps: 40 },
        ),
        lathe(
          2,
          0,
          X,
          z,
          [
            [5.2, 1.1],
            [6, 1.1],
          ],
          { smooth: false },
        ),
        lathe(3, 0, X, z, thread(6, 9.4, 1.1, 0.42), { smooth: false, steps: 60, n: 400 }),
      ]);
    }
    /* こぼれた鋼の玉 */
    for (const [X, z] of [
      [-7.4, 38.2],
      [-12.2, 37],
      [-15.4, 40.2],
    ])
      add(X, z, 0.9, 1.7, 0.7, [ball(1, 0, [X, 0.8, z], 0.8)], 6);
    return out;
  }

  let list: Body[] = [],
    wall: Tex,
    bench: Tex,
    N: Float32Array;
  /** 奥の壁: れんがと大きな格子の窓、右は道具を掛けた板 */
  const wallTex = () =>
    bakeTex(-24, 0, 368, Math.ceil(EY) + 2, 4, (g) => {
      const l = g.createLinearGradient(0, 0, 0, EY);
      l.addColorStop(0, '#1a1f2c');
      l.addColorStop(1, '#262a37');
      g.fillStyle = l;
      g.fillRect(-24, 0, 368, 100);
      const r = rng(5);
      for (let y = 0, k = 0; y < 80; y += 3.6, k++)
        for (let x = -30 + (k % 2) * 4; x < 344; x += 8) {
          const v = r();
          g.fillStyle = `rgb(${50 + 26 * v} ${44 + 18 * v} ${50 + 12 * v})`;
          g.fillRect(x + 0.35, y + 0.35, 7.3, 2.9);
        }
      /* 窓 */
      const X0 = 2,
        X1 = 134,
        Y0 = -4,
        Y1 = 52;
      g.fillStyle = '#12161f';
      g.fillRect(X0 - 3, Y0, X1 - X0 + 6, Y1 - Y0 + 3);
      const s = g.createLinearGradient(0, 0, 0, Y1);
      s.addColorStop(0, '#3d598c');
      s.addColorStop(0.55, '#7f86ab');
      s.addColorStop(1, '#e2a083');
      g.fillStyle = s;
      g.fillRect(X0, Y0, X1 - X0, Y1 - Y0);
      /* 外の工場の屋根と煙突 */
      g.fillStyle = '#3c4563';
      g.beginPath();
      g.moveTo(X0, Y1);
      for (let i = 0; i < 6; i++) {
        g.lineTo(X0 + i * 14, 41);
        g.lineTo(X0 + i * 14 + 9, 35);
        g.lineTo(X0 + i * 14 + 9, 41);
      }
      g.lineTo(X1, 43);
      g.lineTo(X1, Y1);
      g.fill();
      g.fillRect(98, 16, 4.4, 30);
      g.fillRect(110, 22, 3.8, 24);
      g.fillStyle = '#12161f';
      for (let x = X0; x <= X1; x += 16.5) g.fillRect(x - 0.7, Y0, 1.4, Y1 - Y0);
      for (let y = 8; y <= Y1; y += 14.6) g.fillRect(X0, y - 0.6, X1 - X0, 1.2);
      g.fillStyle = '#4b5160';
      g.fillRect(X0 - 5, Y1, X1 - X0 + 10, 3);
      /* 道具の板 */
      g.fillStyle = '#4b3a30';
      g.fillRect(196, 19, 116, 39);
      g.fillStyle = '#5a463a';
      g.fillRect(196, 19, 116, 1.4);
      g.fillStyle = 'rgb(0 0 0 / .28)';
      for (let x = 200; x < 310; x += 5) for (let y = 24; y < 57; y += 5) g.fillRect(x, y, 0.9, 0.9);
      /* スパナ 5 本と金づち・のこ */
      const tool = (f: () => void, dx: number) => {
        g.save();
        g.translate(dx + 1.4, 17.8);
        g.scale(0.84, 0.84);
        g.fillStyle = g.strokeStyle = 'rgb(12 10 16 / .5)';
        f();
        g.restore();
        g.save();
        g.translate(dx, 16.4);
        g.scale(0.84, 0.84);
        const m = g.createLinearGradient(-3, 0, 4, 0);
        m.addColorStop(0, '#b3bac6');
        m.addColorStop(1, '#5d6575');
        g.fillStyle = g.strokeStyle = m;
        f();
        g.restore();
      };
      for (let i = 0; i < 5; i++) {
        const k = 1 - i * 0.12;
        tool(
          () => {
            g.beginPath();
            g.lineWidth = 2.1 * k;
            g.moveTo(0, 11.6 + 2.9 * k);
            g.lineTo(0, 15 + 26 * k);
            g.stroke();
            g.lineWidth = 1.9 * k;
            g.beginPath();
            g.arc(0, 11.6, 2.9 * k, -0.9, Math.PI + 0.9);
            g.stroke();
            g.beginPath();
            g.arc(0, 15 + 28.6 * k, 2.4 * k, 0, TAU);
            g.stroke();
          },
          206 + i * 9.4,
        );
      }
      tool(() => {
        g.fillRect(-7, 9, 14, 5);
        g.fillRect(-1.1, 14, 2.2, 31);
      }, 264);
      tool(() => {
        g.lineWidth = 1.5;
        g.beginPath();
        g.moveTo(0, 10);
        g.lineTo(26, 10);
        g.lineTo(26, 22);
        g.moveTo(0, 10);
        g.lineTo(0, 22);
        g.stroke();
        g.fillRect(-1, 21.4, 28, 1.2);
      }, 280);
      g.fillStyle = '#7c3a26';
      g.fillRect(277.2, 33.2, 3.4, 7.6);
      /* 配管 */
      const q = g.createLinearGradient(0, 60, 0, 65);
      q.addColorStop(0, '#6d7689');
      q.addColorStop(0.4, '#8b94a6');
      q.addColorStop(1, '#2c3140');
      g.fillStyle = q;
      g.fillRect(-24, 60.4, 368, 4);
      g.fillStyle = '#7d879a';
      for (const x of [30, 118, 176, 250, 318]) g.fillRect(x, 59.6, 3, 5.6);
    });
  /** 台の面: 削り目のむら・使いこんだ傷・物の影と映り込み */
  const benchTex = () => {
    /* 台に置いた物と、折り返す行（物の手前の縁） */
    const onTop = list.slice(1).map((b, i) => ({ b, yb: yOf(b.z - (FEET[i]?.[2] ?? 0) * 0.8) }));
    return bakeTex(
      -44,
      EY - 1,
      408,
      182 - EY,
      2,
      () => undefined,
      (x, y, c) => {
        const z = KZ / Math.max(1, y - HZ),
          X = ((x - 160) * z) / F,
          g = noiseLerp(N, X * 9, z * 1.1) - 0.47,
          g2 = noiseLerp(N, X * 1.6 + 60, z * 1.6 + 20) - 0.47,
          s = 0.3 + 0.1 * sstep(30, -40, X) + 0.05 * sstep(40, 80, z) + 0.09 * g + 0.12 * g2,
          col: RGB = [s * 0.94, s * 1.0, s * 1.12],
          m: RGB = [0, 0, 0];
        let w = 0;
        for (let k = 0; k < 5; k++) {
          const up = y + (k - 2) * 1.7,
            jx = ((k * 2) % 3) - 1;
          for (const { b, yb } of onTop) {
            const ry = 2 * yb - up;
            if (up < yb - 1 || ry < b.y0 || x + jx < b.x0 || x + jx > b.x1) continue;
            const id = b.id(x + jx, ry);
            if (!id) continue;
            const q = b.color(id, x + jx, ry, 0, -1, 0, [0, 0, 0]),
              f = 1 / (1 + (up - yb) * 0.07);
            m[0] += q[0] * f;
            m[1] += q[1] * f;
            m[2] += q[2] * f;
            w += f;
            break;
          }
        }
        if (w) for (let q = 0; q < 3; q++) col[q] += (m[q] / w - col[q]) * (w / 5) * 0.55;
        let d = 0.62 + 0.38 * sstep(EDGE, EDGE - 9, z);
        for (const [bx, bz, r] of FEET) {
          const ex = X - bx,
            ez = z - bz,
            e = Math.hypot(ex, ez);
          if (e > r * 5) continue;
          d *= 1 - 0.6 * sstep(r + 1.1, r - 0.4, e);
          const al = ex * 0.8 - ez * 0.6,
            ac = ex * 0.6 + ez * 0.8;
          if (al > 0) d *= 1 - 0.34 * sstep(r * 1.08, r * 0.62, Math.abs(ac)) * sstep(r * 2.8, r * 0.7, al);
        }
        c[0] = col[0] * d;
        c[1] = col[1] * d;
        c[2] = col[2] * d;
      },
    );
  };
  /** 灯りの支点の行。灯りから LAMP_L だけ上 */
  const LAMP_L = 70,
    PY = HZ - ((25.4 + LAMP_L - cam.eye) * F) / LAMP_Z;
  /** 物の画面でのずれ */
  const slide = (k: number, st: MetalSt) => sh(list[k].z, st);
  /** 画面の点を、灯りが真下に下がっているときの点へ直す */
  const lampAt = (sx: number, sy: number, st: MetalSt) => {
    return unswing(sx - sh(LAMP_Z, st), sy, 160, PY, st.sw);
  };
  const LC: RGB = [1, 0.92, 0.74];
  let ready = false;
  return {
    key: 'workshop',
    init() {
      if (ready) return;
      ready = true;
      N = noise();
      list = bodies();
      wall = wallTex();
      bench = benchTex();
    },
    state(t, mv) {
      const u = mv ? t : 2.6,
        sw = swing(17 * Math.sin(u * 0.8), LAMP_L);
      return { cx: mv ? 3 * Math.sin(t * 0.3) : 0, l: [sw[0] * LAMP_L, 24 + (1 - sw[1]) * LAMP_L, LAMP_Z], sw };
    },
    top(sx, sy, st) {
      /* 灯り。電線はかさの上から画面の外へ */
      if (sy < list[0].y1 + 4) {
        const [x, y] = lampAt(sx, sy, st),
          id = list[0].id(x, y);
        if (id) return I.B0 + id;
        if (y < 14 && Math.abs(x - 160) < 0.45) return I.B0 + 2;
      }
      for (let k = 1; k < list.length; k++) {
        const b = list[k];
        if (sy < b.y0 || sy > b.y1) continue;
        const x = sx - slide(k, st);
        if (x < b.x0 || x > b.x1) continue;
        const id = b.id(x, sy);
        if (id) return I.B0 + k * 20 + id;
      }
      if (sy < EY - 1.4) return I.WALL;
      if (sy < EY) return I.LIP;
      const z = KZ / (sy - HZ),
        q = (((sx - 160) * z) / F + st.cx - S0) / SP;
      return Math.abs(q - Math.round(q)) * SP < SW / 2 ? I.SLOT : I.BENCH;
    },
    shade(id, sx, sy, st) {
      if (id >= I.B0) {
        const k = Math.floor((id - I.B0) / 20);
        st.dir ??= list.map((b) => norm(st.l[0] - b.p[0], st.l[1] - b.p[1], st.l[2] - 8 - b.p[2]));
        const d = st.dir[k];
        if (k === 0) {
          if (id === I.B0 + 2) return [0.1, 0.1, 0.12];
          const [x, y] = lampAt(sx, sy, st);
          return list[0].color(id - I.B0, x, y, d[0], d[1], d[2], LC);
        }
        return list[k].color((id - I.B0) % 20, sx - slide(k, st), sy, d[0], d[1], d[2], LC);
      }
      if (id === I.WALL) {
        const wx = sx - sh(WZ, st),
          c = wall.at(wx, sy);
        /* 窓の外の空には灯りが届かない */
        if (sy < 52 && wx > 2 && wx < 134) return c;
        const X = (sx - 160 - slide(0, st) - (F * st.l[0]) / LAMP_Z) / 60,
          Y = (sy - 24) / 34,
          l = 0.8 / (1 + 2.4 * X * X + 1.6 * Y * Y);
        return [c[0] * (0.86 + l), c[1] * (0.86 + l * 0.8), c[2] * (0.86 + l * 0.5)];
      }
      if (id === I.LIP) return [0.5, 0.53, 0.6];
      const z = KZ / Math.max(1, sy - HZ),
        X = ((sx - 160) * z) / F + st.cx,
        c = bench.at(sx - sh(z, st), sy);
      if (id === I.SLOT) {
        const q = (X - S0) / SP,
          f = ((q - Math.round(q)) * SP) / SW;
        return f > 0.32 ? [c[0] * 0.8 + 0.14, c[1] * 0.8 + 0.14, c[2] * 0.8 + 0.15] : [0.05, 0.055, 0.075];
      }
      /* 灯りと目の中間の向きに、筋の面が向く所が光る */
      const ax = st.l[0] - X,
        ay = st.l[1],
        az = st.l[2] - z,
        la = 1 / Math.sqrt(ax * ax + ay * ay + az * az),
        bx = st.cx - X,
        lb = 1 / Math.sqrt(bx * bx + cam.eye * cam.eye + z * z),
        hy = ay * la + cam.eye * lb,
        hx = (ax * la + bx * lb) / hy,
        hz = (az * la - z * lb) / hy,
        q = X / GP,
        f = q - Math.floor(q),
        /* 浅いかまぼこ形の筋 */
        w = (f - 0.5) * 1.15,
        e = hx - w,
        r = noiseAt(N, X * 7 + 9, z * 2.3),
        s = (0.95 + 0.5 * r) / (1 + 240 * e * e) / (1 + 7 * hz * hz) + 0.12 / (1 + 14 * hx * hx) / (1 + 7 * hz * hz),
        k = (0.86 - 0.42 * w) * (f < 0.09 ? 0.55 : 1) * (0.86 + 260 * la * la);
      return [c[0] * k + s, c[1] * k + s * 0.9, c[2] * k + s * 0.7];
    },
    prev(id, sx, sy, st, ps) {
      if (id >= I.B0) {
        const k = Math.floor((id - I.B0) / 20);
        if (k === 0) {
          const [x, y] = lampAt(sx, sy, st),
            [px, py] = unswing(x, y, 160, PY, ps.sw, -1);
          return [px + slide(0, ps), py];
        }
        return [sx - slide(k, st) + slide(k, ps), sy];
      }
      const z = id === I.WALL ? WZ : id === I.LIP ? EDGE : KZ / Math.max(1, sy - HZ);
      return [sx - sh(z, st) + sh(z, ps), sy];
    },
  };
}
