/**
 * 場面「街の空撮」。街の 3D モデルを真上から見下ろし、地名のラベルを重ねる。
 * カメラは街の中心 (160, 102) の真上にあり、回るのも寄るのもこの軸のまわりだけなので、
 * 1 回描いた絵を回して拡大すれば、建物の傾きも影も正しいまま動く。1 単位はおよそ 2 m
 */

import type { RGB, Scene } from '../methods';
import { bakeLayer, clamp01, type Layer, type Painter, rng, TAU } from './bake';

interface MapSt {
  /** 回る角 [rad] */
  a: number;
  /** 拡大の倍率 */
  z: number;
  /** a の余弦と正弦（点ごとに計算し直さない） */
  c: number;
  s: number;
}
type Pt = readonly [number, number];

/** カメラの高さ（単位は地図と同じ）。高い物ほど中心から外へ倒れて見える */
const CAM = 300;
/** 街へ寄る倍率。粗い画素でも建物と道が見分けられる大きさにする */
const ZOOM = 1.55;
/** 回る軸（カメラの真下）の行 */
const CY = 102;
/** 影ののびる向きと、高さ 1 あたりの長さ */
const SHX = 0.62,
  SHY = 0.42;

export function city(): Scene<MapSt> {
  const css = (c: RGB, a = 1) =>
    `rgb(${c.map((v) => Math.round(clamp01(v) * 255)).join(' ')}${a < 1 ? ` / ${a}` : ''})`;
  const hex = (h: string): RGB => [
    Number.parseInt(h.slice(1, 3), 16) / 255,
    Number.parseInt(h.slice(3, 5), 16) / 255,
    Number.parseInt(h.slice(5, 7), 16) / 255,
  ];
  const T = (h: string, a = 1) => css(hex(h), a);
  const up = ([x, y]: Pt, h: number): Pt => {
    const k = CAM / (CAM - h);
    return [160 + (x - 160) * k, CY + (y - CY) * k];
  };

  /* ---------- 街の形 ---------- */
  const RIVER = (g: CanvasRenderingContext2D | Path2D) => {
    g.moveTo(-100, 150);
    g.bezierCurveTo(40, 110, 120, 190, 220, 140);
    g.bezierCurveTo(300, 100, 360, 150, 420, 130);
  };
  /** 川の中心の行 */
  const riverY = (() => {
    const t: number[] = [];
    const bez = (p: readonly number[], u: number) => {
      const v = 1 - u;
      return v * v * v * p[0] + 3 * v * v * u * p[1] + 3 * v * u * u * p[2] + u * u * u * p[3];
    };
    for (const [X, Y] of [
      [
        [-100, 40, 120, 220],
        [150, 110, 190, 140],
      ],
      [
        [220, 300, 360, 420],
        [140, 100, 150, 130],
      ],
    ])
      for (let i = 0; i <= 400; i++) t[Math.round(bez(X, i / 400)) + 100] = bez(Y, i / 400);
    let last = 150;
    return (x: number) => {
      const v = t[Math.round(x) + 100];
      if (v !== undefined) last = v;
      return last;
    };
  })();
  const AVE: readonly [Pt, Pt] = [
      [-80, 250],
      [400, -40],
    ],
    RAIL: readonly [Pt, Pt] = [
      [-100, 92],
      [420, 76],
    ];
  const toLine = (x: number, y: number, [[ax, ay], [bx, by]]: readonly [Pt, Pt]) =>
    Math.abs((bx - ax) * (y - ay) - (by - ay) * (x - ax)) / Math.hypot(bx - ax, by - ay);
  /** 建物を置けない所（川岸・大通り・線路・公園・駅前） */
  const blocked = (x: number, y: number): boolean =>
    Math.abs(y - riverY(x)) < 17 ||
    toLine(x, y, AVE) < 7 ||
    toLine(x, y, RAIL) < 6 ||
    (x > 121 && x < 211 && y > -7 && y < 67) ||
    (x > 124 && x < 164 && y > 67 && y < 98);

  const I = {
    GROUND: 1,
    WALK: 2,
    ROAD: 3,
    MARK: 4,
    WATER: 5,
    GREEN: 6,
    BRIDGE: 7,
    RAILB: 8,
    RAIL: 9,
    TREE: 10,
    CAR: 14,
    TRAIN: 18,
    TEXT: 22,
    HALO: 23,
    BOAT: 24,
    B0: 30,
  };

  function draw(p: Painter): void {
    const { g } = p,
      rnd = rng(12);
    const X0 = -45,
      Y0 = -56,
      W = 410,
      H = 292;
    const rect = (x: number, y: number, w: number, h: number): Pt[] => [
      [x, y],
      [x + w, y],
      [x + w, y + h],
      [x, y + h],
    ];
    const river = new Path2D();
    RIVER(river);
    p.part(I.GROUND, rect(X0, Y0, W, H), T('#c9c2b4'));

    /* ---------- 建物の区画 ---------- */
    interface Bld {
      q: Pt[];
      h: number;
      roof: RGB;
      wall: RGB;
      kind: number;
      d: number;
    }
    const blds: Bld[] = [],
      lawns: [number, number, number, number][] = [];
    const ROOFS = [
        '#b9b4a9',
        '#a7abb0',
        '#c8bda6',
        '#b5674c',
        '#c27c58',
        '#8d949c',
        '#d6cfc0',
        '#7f9a94',
        '#9d6a56',
      ].map(hex),
      WALLS = ['#d8cdb9', '#c4c6c8', '#dccbb0', '#cfa98d', '#b9c3cb'].map(hex);
    const lot = (x: number, y: number, w: number, h: number, near: number) => {
      if (w > 17 || (w > 10 && rnd() < 0.55 && w >= h)) {
        const s = w * (0.38 + 0.24 * rnd());
        lot(x, y, s, h, near);
        lot(x + s, y, w - s, h, near);
        return;
      }
      if (h > 15 || (h > 10 && rnd() < 0.6)) {
        const s = h * (0.4 + 0.2 * rnd());
        lot(x, y, w, s, near);
        lot(x, y + s, w, h - s, near);
        return;
      }
      const a = x + 0.8,
        b = y + 0.8,
        c = x + w - 0.8,
        d = y + h - 0.8;
      let bad = 0;
      for (const [px, py] of [
        [a, b],
        [c, b],
        [c, d],
        [a, d],
        [(a + c) / 2, (b + d) / 2],
      ])
        if (blocked(px, py)) bad++;
      if (bad) {
        if (bad < 5) lawns.push([a, b, c - a, d - b]);
        return;
      }
      if (rnd() < 0.07) {
        lawns.push([a, b, c - a, d - b]);
        return;
      }
      /* 駅の近くほど高い */
      const mx = (a + c) / 2,
        my = (b + d) / 2,
        core = Math.exp(-(((mx - 160) / 110) ** 2) - ((my - 85) / 70) ** 2),
        tall = rnd() ** 2.2,
        ht = 3 + 4 * rnd() + core * 24 * tall + 5 * core,
        kind = ht < 7.5 && rnd() < 0.75 ? 1 : 0;
      blds.push({
        q: rect(a, b, c - a, d - b),
        h: ht,
        roof: kind ? ROOFS[[3, 4, 8, 5][Math.floor(rnd() * 4)]] : ROOFS[[0, 1, 2, 5, 6, 7, 0][Math.floor(rnd() * 7)]],
        wall: WALLS[Math.floor(rnd() * WALLS.length)],
        kind,
        d: Math.hypot(mx - 160, my - CY),
      });
    };
    for (let x = -98; x < 380; x += 44) for (let y = -78; y < 240; y += 36) lot(x + 3.4, y + 3.4, 37.2, 29.2, 0);
    for (const [x, y, w, h] of lawns) p.part(I.GREEN, rect(x, y, w, h), T('#8bae5e'));

    /* ---------- 道 ---------- */
    const roads: Pt[][] = [];
    for (let x = -98; x < 420; x += 44) {
      if (x === 166)
        roads.push(
          [
            [x, -80],
            [x, -6],
          ],
          [
            [x, 66],
            [x, 260],
          ],
        );
      else
        roads.push([
          [x, -80],
          [x, 260],
        ]);
    }
    for (let y = -78; y < 260; y += 36) {
      if (y === 30)
        roads.push(
          [
            [-100, y],
            [122, y],
          ],
          [
            [210, y],
            [420, y],
          ],
        );
      else if (y !== 138)
        roads.push([
          [-100, y],
          [420, y],
        ]);
    }
    for (const r of roads) p.line(I.WALK, 6, r, T('#ded8cb'));
    p.line(I.WALK, 13, AVE, T('#e2dccf'));
    p.line(I.WALK, 33, river, T('#ded8cb'));
    p.line(I.ROAD, 30.6, river, T('#83858a'));
    for (const r of roads) p.line(I.ROAD, 4, r, T('#83858a'));
    for (const r of roads) p.line(I.MARK, 0.3, r, T('#e9e6da'), [2, 2]);
    p.line(I.ROAD, 9.6, AVE, T('#777a80'));

    /* ---------- 川: 岸の緑・護岸・水 ---------- */
    p.line(I.GREEN, 25, river, T('#7fa15a'));
    p.line(I.WALK, 17.4, river, T('#a8a393'));
    p.line(I.WATER, 16, river, T('#4f8fae'));
    /* 水の深さと、流れに沿うさざ波 */
    g.save();
    g.lineCap = 'round';
    for (const [w, c] of [
      [12, 'rgb(40 104 142 / .35)'],
      [7, 'rgb(28 84 126 / .4)'],
    ] as const) {
      g.strokeStyle = c;
      g.lineWidth = w;
      g.stroke(river);
    }
    for (let i = 0; i < 420; i++) {
      const x = X0 + rnd() * W,
        y = riverY(x) + (rnd() - 0.5) * 14.5,
        l = 1.5 + 4 * rnd(),
        s = (riverY(x + 3) - riverY(x - 3)) / 6;
      g.strokeStyle = `rgb(214 240 246 / ${0.15 + 0.35 * rnd()})`;
      g.lineWidth = 0.22 + 0.2 * rnd();
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + l, y + l * s);
      g.stroke();
    }
    g.restore();

    /* ---------- 公園 ---------- */
    p.part(I.WALK, rect(121.6, -6.4, 88.8, 72.8), T('#ded8cb'));
    p.part(I.GREEN, rect(123.6, -4.4, 84.8, 68.8), p.lin(124, -4, 208, 64, [0, T('#93b862')], [1, T('#7ba452')]));
    g.save();
    for (let i = 0; i < 9; i++) {
      g.fillStyle = `rgb(255 255 200 / ${i % 2 ? 0.07 : 0})`;
      g.fillRect(123.6 + i * 9.4, -4.4, 9.4, 68.8);
    }
    g.restore();
    const paths: Pt[][] = [
      [
        [122, 30],
        [146, 30],
        [164, 40],
        [184, 30],
        [210, 30],
      ],
      [
        [164, 40],
        [166, 66],
      ],
      [
        [146, 30],
        [150, -5],
      ],
      [
        [184, 30],
        [190, -5],
      ],
    ];
    for (const q of paths) p.line(I.WALK, 3, q, T('#efe0c0'));
    p.both(I.WALK, T('#efe0c0'), (c) => {
      c.beginPath();
      c.arc(164, 40, 7, 0, TAU);
      c.fill();
    });
    p.both(I.WATER, T('#5fa3bf'), (c) => {
      c.beginPath();
      c.arc(164, 40, 4, 0, TAU);
      c.fill();
    });
    p.both(I.MARK, '#f2fbff', (c) => {
      c.beginPath();
      for (let k = 0; k < 8; k++)
        c.ellipse(164 + 2 * Math.cos((k * TAU) / 8), 40 + 2 * Math.sin((k * TAU) / 8), 0.5, 0.5, 0, 0, TAU);
      c.fill();
    });
    p.both(I.WALK, T('#c9c0a6'), (c) => {
      c.beginPath();
      c.ellipse(188, 49, 14, 8, -0.35, 0, TAU);
      c.fill();
    });
    p.both(I.WATER, T('#5b9dbc'), (c) => {
      c.beginPath();
      c.ellipse(188, 49, 13, 7, -0.35, 0, TAU);
      c.fill();
    });

    /* ---------- 橋 ---------- */
    const bridges: [Pt, Pt, number][] = [34, 166, 298].map((x) => [[x, riverY(x) - 13], [x, riverY(x) + 13], 5.4]);
    {
      const [[ax, ay], [bx, by]] = AVE,
        at = (x: number): Pt => [x, ay + ((by - ay) * (x - ax)) / (bx - ax)];
      let x = 60;
      while (at(x)[1] - riverY(x) > 0) x += 0.5;
      bridges.push([at(x - 17), at(x + 17), 11]);
    }
    for (const [a, b, w] of bridges) {
      p.tint(null, (c) => {
        c.strokeStyle = 'rgb(10 34 60 / .42)';
        c.lineWidth = w;
        c.beginPath();
        c.moveTo(a[0] + 2.4, a[1] + 1.6);
        c.lineTo(b[0] + 2.4, b[1] + 1.6);
        c.stroke();
      });
      p.line(I.BRIDGE, w, [a, b], T('#f1ecdf'));
      p.line(I.ROAD, w - 1.5, [a, b], T('#83858a'));
    }
    /* 大通りの車道は、岸の緑と橋の影の上を途切れずに渡る */
    p.line(I.ROAD, 9.6, AVE, T('#777a80'));
    /* 大通り: 白い破線と、中央の黄色い 2 本線 */
    const aside = (d: number): Pt[] => {
      const [[ax, ay], [bx, by]] = AVE,
        l = Math.hypot(bx - ax, by - ay),
        nx = -(by - ay) / l,
        ny = (bx - ax) / l;
      return [
        [ax + nx * d, ay + ny * d],
        [bx + nx * d, by + ny * d],
      ];
    };
    for (const d of [-0.35, 0.35]) p.line(I.MARK, 0.32, aside(d), T('#f0bd3c'));
    for (const d of [-2.5, 2.5]) p.line(I.MARK, 0.32, aside(d), T('#f4f1e6'), [3, 3]);
    for (const d of [-4.4, 4.4]) p.line(I.MARK, 0.28, aside(d), T('#f4f1e6'));
    /* 横断歩道 */
    for (let x = -10; x < 360; x += 44)
      for (let y = -42; y < 250; y += 36) {
        if (y === 138 || Math.abs(y - riverY(x)) < 24 || toLine(x, y, AVE) < 13 || toLine(x, y, RAIL) < 9) continue;
        if (x > 120 && x < 212 && y > -8 && y < 68) continue;
        for (let k = -1.5; k <= 1.5; k += 0.75) {
          for (const s of [-3.3, 3.3]) {
            p.part(I.MARK, rect(x + k - 0.2, y + s - 0.8, 0.4, 1.6), T('#f4f1e6'));
            p.part(I.MARK, rect(x + s - 0.8, y + k - 0.2, 1.6, 0.4), T('#f4f1e6'));
          }
        }
      }

    /* ---------- 木の場所 ---------- */
    const trees: [number, number, number][] = [];
    const put = (x: number, y: number, r: number) => trees.push([x, y, r]);
    for (const [x, y, w, h] of lawns)
      for (let i = 0; i < (w * h) / 16; i++) {
        const tx = x + 1 + rnd() * (w - 2),
          ty = y + 1 + rnd() * (h - 2);
        if (toLine(tx, ty, AVE) > 8.4 && toLine(tx, ty, RAIL) > 6 && Math.abs(ty - riverY(tx)) > 18.6)
          put(tx, ty, 1.5 + 1.1 * rnd());
      }
    for (let x = X0; x < X0 + W; x += 5.2)
      for (const s of [-10.8, 10.8]) {
        const y = riverY(x) + s;
        if (bridges.some(([a, b, w]) => toLine(x, y, [a, b]) < w / 2 + 2 && Math.abs(y - (a[1] + b[1]) / 2) < 18))
          continue;
        put(x, y, 1.5 + 0.7 * rnd());
      }
    /* 公園の木立。地名を重ねる上の中央は空ける */
    for (let i = 0; i < 150; i++) {
      const x = 126 + rnd() * 80,
        y = -2 + rnd() * 64,
        onWay = paths.some((q) =>
          q.some(
            (a, k) =>
              k > 0 &&
              toLine(x, y, [q[k - 1], a]) < 3.6 &&
              x > Math.min(q[k - 1][0], a[0]) - 3 &&
              x < Math.max(q[k - 1][0], a[0]) + 3,
          ),
        );
      if (onWay || Math.hypot(x - 164, y - 40) < 11 || Math.hypot((x - 188) / 16, (y - 49) / 10) < 1.1) continue;
      if (x > 124 && x < 164 && Math.abs(y - 55) < 5.5) continue;
      put(x, y, 1.8 + 1.5 * rnd());
    }

    /* ---------- 影 ---------- */
    const hull = (q: readonly Pt[], h: number): Path2D => {
      /* 直方体の影: 底と、ずらした底と、そのあいだ */
      const s = new Path2D(),
        t = q.map(([x, y]): Pt => [x + SHX * h, y + SHY * h]);
      const add = (r: readonly Pt[]) => {
        /* 向きをそろえて重ねる（重なりが抜けないように） */
        let ar = 0;
        r.forEach(([x, y], i) => {
          const [u, v] = r[(i + 1) % r.length];
          ar += x * v - u * y;
        });
        (ar < 0 ? [...r].reverse() : r).forEach(([x, y], i) => {
          if (i) s.lineTo(x, y);
          else s.moveTo(x, y);
        });
        s.closePath();
      };
      add(t);
      q.forEach((a, i) => {
        const j = (i + 1) % q.length;
        add([a, q[j], t[j], t[i]]);
      });
      return s;
    };
    {
      /* 影をまとめて 1 枚にし、重なっても濃くならないようにする */
      const all = new Path2D();
      for (const b of blds) all.addPath(hull(b.q, b.h));
      for (const [x, y, r] of trees) {
        const s = new Path2D();
        s.ellipse(x + SHX * 2.6, y + SHY * 2.6, r * 1.15, r, 0.6, 0, TAU);
        all.addPath(s);
      }
      p.tint(null, (c) => {
        c.fillStyle = 'rgb(34 40 84 / .46)';
        c.fill(all);
      });
    }

    /* ---------- 車 ---------- */
    const car = (x: number, y: number, a: number, c: string, bus = false) => {
      const l = bus ? 4.6 : 2.2,
        w = bus ? 1.35 : 1.05;
      p.tint(null, (q) => {
        q.fillStyle = 'rgb(20 24 50 / .4)';
        q.translate(x + 0.5, y + 0.4);
        q.rotate(a);
        q.fillRect(-l / 2, -w / 2, l, w);
      });
      const box = (id: number, x0: number, y0: number, x1: number, y1: number, f: string) =>
        p.both(id, f, (q) => {
          q.translate(x, y);
          q.rotate(a);
          q.beginPath();
          q.roundRect(x0, y0, x1 - x0, y1 - y0, 0.25);
          q.fill();
        });
      box(I.CAR, -l / 2, -w / 2, l / 2, w / 2, c);
      if (!bus) box(I.CAR + 1, -l * 0.28, -w * 0.4, l * 0.2, w * 0.4, '#2c3a48');
      else box(I.CAR + 1, -l * 0.42, -w * 0.3, l * 0.42, w * 0.3, '#eef1ee');
    };
    const CARS = ['#e9e7e0', '#c93f35', '#3f74b5', '#2f3237', '#e6b93c', '#aeb6bb', '#f3f2ee'];
    {
      const a = Math.atan2(AVE[1][1] - AVE[0][1], AVE[1][0] - AVE[0][0]),
        ux = Math.cos(a),
        uy = Math.sin(a),
        x0 = AVE[0][0],
        y0 = AVE[0][1];
      /* 左側通行。進む向きの左の 2 車線に置く */
      for (const [side, dir] of [
        [-1, 0],
        [1, Math.PI],
      ])
        for (const lane of [1.45, 3.45])
          for (let s = 20 + rnd() * 14; s < 540; s += 20 + rnd() * 34) {
            const d = side * lane;
            car(x0 + ux * s - uy * d, y0 + uy * s + ux * d, a + dir, CARS[Math.floor(rnd() * 7)], rnd() < 0.09);
          }
    }
    for (const r of roads) {
      const [[ax, ay], [bx, by]] = r,
        vert = ax === bx;
      for (let s = 8 + rnd() * 30; s < Math.hypot(bx - ax, by - ay) - 6; s += 34 + rnd() * 70) {
        const fw = rnd() < 0.5,
          x = vert ? ax + (fw ? 0.95 : -0.95) : ax + s,
          y = vert ? ay + s : ay + (fw ? -0.95 : 0.95);
        if (Math.abs(y - riverY(x)) < 16 || toLine(x, y, AVE) < 9 || toLine(x, y, RAIL) < 5) continue;
        car(
          x,
          y,
          vert ? (fw ? Math.PI / 2 : -Math.PI / 2) + (fw ? 0 : 0) : fw ? 0 : Math.PI,
          CARS[Math.floor(rnd() * 7)],
        );
      }
    }

    /* ---------- 舟 ---------- */
    for (const [x, d] of [
      [120, 1],
      [246, -1],
      [8, 1],
    ]) {
      const y = riverY(x) + 2 * d,
        a = Math.atan2(riverY(x + 4) - riverY(x - 4), 8) + (d < 0 ? Math.PI : 0);
      p.tint(null, (c) => {
        c.translate(x, y);
        c.rotate(a);
        c.strokeStyle = 'rgb(240 250 252 / .75)';
        c.lineWidth = 0.45;
        for (const s of [-1, 1]) {
          c.beginPath();
          c.moveTo(3.5, 0);
          c.quadraticCurveTo(-4, s * 1.8, -13, s * 4);
          c.stroke();
        }
      });
      for (const [id, l, w, c] of [
        [I.BOAT, 4, 1.35, '#f4f1ea'],
        [I.BOAT + 1, 2, 0.85, '#b9533c'],
      ] as const)
        p.both(id, T(c), (q) => {
          q.translate(x, y);
          q.rotate(a);
          q.beginPath();
          q.moveTo(l, 0);
          q.quadraticCurveTo(l * 0.4, -w, -l * 0.9, -w);
          q.lineTo(-l * 0.9, w);
          q.quadraticCurveTo(l * 0.4, w, l, 0);
          q.fill();
        });
    }

    /* ---------- 木と建物を、中心から遠い順に ---------- */
    const tree = (x: number, y: number, r: number, k: number) => {
      const [tx, ty] = up([x, y], 3);
      for (const [dx, dy, s, c] of [
        [0, 0, 1, '#3f6a35'],
        [-0.12, -0.12, 0.86, '#557f3c'],
        [-0.26, -0.3, 0.55, '#769d4a'],
        [-0.36, -0.42, 0.26, '#97b85c'],
      ] as const)
        p.both(I.TREE + (k % 4), T(c), (q) => {
          q.beginPath();
          for (let i = 0; i < 7; i++) {
            const a = (i / 7) * TAU + k;
            q.moveTo(tx + dx * r, ty + dy * r);
            q.arc(
              tx + dx * r + Math.cos(a) * r * 0.5 * s,
              ty + dy * r + Math.sin(a) * r * 0.5 * s,
              r * 0.55 * s,
              0,
              TAU,
            );
          }
          q.fill();
        });
    };
    let nid = 0;
    const next = () => I.B0 + (nid++ % 200);
    const building = (b: Bld) => {
      const { q, h } = b,
        top = q.map((c) => up(c, h));
      /* 壁: 中心を向く面だけが見える。向きで明るさを変える */
      q.forEach((a, i) => {
        const j = (i + 1) % 4,
          c = q[j],
          nx = c[1] - a[1],
          ny = -(c[0] - a[0]),
          l = Math.hypot(nx, ny);
        if (nx * (160 - (a[0] + c[0]) / 2) + ny * (CY - (a[1] + c[1]) / 2) <= 0) return;
        const lit = clamp01(0.66 + 0.36 * ((-nx * 0.82 - ny * 0.57) / l)),
          col = b.wall.map((v) => v * lit) as RGB,
          face = p.part(next(), [a, c, top[j], top[i]], css(col));
        /* 階ごとの窓 */
        p.tint(face, (g) => {
          const fl = Math.max(1, Math.round(h / 1.9)),
            cols = Math.max(2, Math.round(l / 1.5));
          for (let f = 0; f < fl; f++) {
            const z0 = ((f + 0.3) / fl) * h,
              z1 = ((f + 0.78) / fl) * h;
            for (let k = 0; k < cols; k++) {
              const u0 = (k + 0.18) / cols,
                u1 = (k + 0.82) / cols,
                at = (u: number, z: number) => up([a[0] + (c[0] - a[0]) * u, a[1] + (c[1] - a[1]) * u], z);
              g.fillStyle = `rgb(44 66 92 / ${0.5 + 0.35 * rnd()})`;
              g.fill(p.poly([at(u0, z0), at(u1, z0), at(u1, z1), at(u0, z1)]));
            }
          }
        });
      });
      const rf = css(b.roof.map((v) => v * 1.02) as RGB),
        cx = (top[0][0] + top[2][0]) / 2,
        cy = (top[0][1] + top[2][1]) / 2;
      if (b.kind) {
        /* 切妻か寄棟の屋根: 日の向きで面ごとに明るさを変える */
        const w = top[1][0] - top[0][0],
          d = top[3][1] - top[0][1],
          k = h + 1.6,
          wide = w > d,
          e = Math.min(w, d) * 0.42;
        const r0 = up(wide ? [q[0][0] + e, (q[0][1] + q[2][1]) / 2] : [(q[0][0] + q[2][0]) / 2, q[0][1] + e], k),
          r1 = up(wide ? [q[1][0] - e, (q[0][1] + q[2][1]) / 2] : [(q[0][0] + q[2][0]) / 2, q[3][1] - e], k);
        const face = (pts: Pt[], l: number) => {
          const f = p.part(next(), pts, css(b.roof.map((v) => v * l) as RGB));
          p.tint(f, (g) => {
            g.strokeStyle = `rgb(40 20 30 / ${0.16})`;
            g.lineWidth = 0.22;
            for (let s = 0.6; s < 18; s += 0.7) {
              g.beginPath();
              if (wide) {
                g.moveTo(top[0][0], top[0][1] + s);
                g.lineTo(top[1][0], top[0][1] + s);
              } else {
                g.moveTo(top[0][0] + s, top[0][1]);
                g.lineTo(top[0][0] + s, top[3][1]);
              }
              g.stroke();
            }
          });
        };
        if (wide) {
          face([top[0], top[1], r1, r0], 1.14);
          face([top[3], top[2], r1, r0], 0.72);
          face([top[0], r0, top[3]], 1.04);
          face([top[1], r1, top[2]], 0.82);
        } else {
          face([top[0], r0, r1, top[3]], 1.14);
          face([top[1], r0, r1, top[2]], 0.74);
          face([top[0], r0, top[1]], 1.02);
          face([top[3], r1, top[2]], 0.8);
        }
        return;
      }
      /* 陸屋根: 明るい縁・内側の面・縁の影・設備 */
      const inset = (m: number) => top.map(([x, y]): Pt => [x + Math.sign(cx - x) * m, y + Math.sign(cy - y) * m]);
      p.part(next(), top, css(b.roof.map((v) => v * 1.18) as RGB));
      const inner = p.part(next(), inset(0.55), rf);
      const w = top[1][0] - top[0][0],
        d = top[3][1] - top[0][1],
        [ix, iy] = inset(0.55)[0];
      p.tint(inner, (g) => {
        g.fillStyle = 'rgb(30 34 70 / .34)';
        g.fillRect(ix, iy, w, 0.6);
        g.fillRect(ix, iy, 0.75, d);
      });
      const n = Math.floor((w * d) / 34);
      for (let i = 0; i < n; i++) {
        const uw = 1 + 1.6 * rnd(),
          ud = 0.9 + 1.2 * rnd(),
          ux = ix + 1 + rnd() * Math.max(0, w - uw - 3.4),
          uy = iy + 1 + rnd() * Math.max(0, d - ud - 3.4);
        p.tint(inner, (g) => {
          g.fillStyle = 'rgb(30 34 70 / .38)';
          g.fillRect(ux + 0.5, uy + 0.35, uw, ud);
        });
        const v = rnd();
        p.part(next(), rect(ux, uy, uw, ud), T(v < 0.55 ? '#dfe1e0' : v < 0.8 ? '#9ea4a8' : '#6f8fa8'));
      }
      if (w > 9 && d > 8 && rnd() < 0.3) {
        /* 屋上の庭 */
        const gd = p.part(next(), rect(ix + w * 0.42, iy + d * 0.4, w * 0.42, d * 0.4), T('#86ab58'));
        p.tint(gd, (g) => {
          for (let i = 0; i < 9; i++) {
            g.fillStyle = T('#4f7a3a');
            g.beginPath();
            g.arc(ix + w * (0.45 + 0.36 * rnd()), iy + d * (0.43 + 0.34 * rnd()), 0.6, 0, TAU);
            g.fill();
          }
        });
      }
      if (h > 21) {
        /* 高い建物の屋上のヘリポート */
        const r = Math.min(w, d) * 0.28;
        p.both(next(), T('#5d7f6d'), (c) => {
          c.beginPath();
          c.arc(cx, cy, r, 0, TAU);
          c.fill();
        });
        p.both(next(), T('#f5f3ea'), (c) => {
          c.lineWidth = 0.4;
          c.beginPath();
          c.arc(cx, cy, r * 0.8, 0, TAU);
          c.stroke();
          c.fillRect(cx - r * 0.4, cy - r * 0.45, r * 0.2, r * 0.9);
          c.fillRect(cx + r * 0.2, cy - r * 0.45, r * 0.2, r * 0.9);
          c.fillRect(cx - r * 0.3, cy - r * 0.09, r * 0.6, r * 0.18);
        });
      }
    };
    const items: { d: number; f: () => void }[] = [
      ...trees.map(([x, y, r], i) => ({ d: Math.hypot(x - 160, y - CY), f: () => tree(x, y, r, i) })),
      ...blds.map((b) => ({ d: b.d, f: () => building(b) })),
    ];
    items.sort((a, b) => b.d - a.d);
    for (const { f } of items) f();

    /* ---------- 線路: 高さ 3 の高架。バラストの上に枕木と 2 組のレール ---------- */
    const VH = 3,
      [ra, rb] = RAIL,
      rl = Math.hypot(rb[0] - ra[0], rb[1] - ra[1]),
      dx = (rb[0] - ra[0]) / rl,
      dy = (rb[1] - ra[1]) / rl;
    /** 線路に沿って s 進み、右へ d ずれた所 */
    const along = (s: number, d: number, h = VH): Pt => up([ra[0] + dx * s - dy * d, ra[1] + dy * s + dx * d], h);
    const strip = (s0: number, s1: number, d0: number, d1: number, h = VH): Pt[] => [
      along(s0, d0, h),
      along(s1, d0, h),
      along(s1, d1, h),
      along(s0, d1, h),
    ];
    p.tint(null, (c) => {
      c.fillStyle = 'rgb(34 40 84 / .46)';
      c.fill(p.poly(strip(0, rl, -3.4, 5, 0)));
    });
    p.part(I.RAILB, strip(0, rl, -4, 4), T('#d9d3c5'));
    p.part(I.RAILB + 90, strip(0, rl, -3.4, 3.4), T('#9b8f82'));
    for (let s = 0; s < rl; s += 1.5)
      for (const c of [-1.75, 1.75]) p.part(I.RAIL + 91, strip(s, s + 0.6, c - 1.25, c + 1.25), T('#6b5b4e'));
    for (const c of [-1.75, 1.75])
      for (const r of [-0.72, 0.72]) p.part(I.RAIL, strip(0, rl, c + r - 0.15, c + r + 0.15), '#e6e9ec');

    /* ---------- 駅: 線路をまたぐホームの屋根と駅舎、入ってくる電車 ---------- */
    const ST = 243;
    const train = (s: number, n: number, d: number, c: string) => {
      for (let k = 0; k < n; k++) {
        const a = s + k * 17.6,
          q = strip(a, a + 17, d - 1.25, d + 1.25, VH + 2);
        p.tint(null, (g) => {
          g.fillStyle = 'rgb(24 28 60 / .42)';
          g.fill(p.poly(strip(a + 0.8, a + 18, d - 0.4, d + 2.3)));
        });
        p.part(I.TRAIN, q, p.lin(...q[0], ...q[3], [0, T('#f7f7f4')], [0.6, T('#d9dcdc')], [1, T('#a9afb4')]));
        p.part(I.TRAIN + 1, strip(a, a + 17, d - 1.25, d - 0.8, VH + 2), T(c));
        p.part(I.TRAIN + 1, strip(a, a + 17, d + 0.8, d + 1.25, VH + 2), T(c));

        for (const o of [4, 11])
          p.part(I.TRAIN + 2, strip(a + o, a + o + 3, d - 0.55, d + 0.55, VH + 2.3), T('#a8adb0'));
      }
    };
    train(ST - 26, 3, -1.75, '#d0342c');
    train(330, 5, 1.75, '#2f7f5a');
    /** 直方体の屋根つきの箱（線路に沿う） */
    const shed = (s0: number, s1: number, d0: number, d1: number, h: number, roof: string, rib: string) => {
      p.tint(null, (g) => {
        g.fillStyle = 'rgb(34 40 84 / .42)';
        const o = h * 0.5;
        g.fill(p.poly(strip(s0 + o * 1.4, s1 + o * 1.4, d0 + o, d1 + o, 0)));
      });
      const q = strip(s0, s1, d0, d1, h),
        a = p.part(next(), q, p.lin(...q[0], ...q[3], [0, T(roof)], [1, T(rib)]));
      p.tint(a, (g) => {
        g.strokeStyle = 'rgb(255 255 255 / .55)';
        g.lineWidth = 0.35;

        for (let s = s0; s <= s1; s += 2.2) {
          const u = along(s, d0, h),
            v = along(s, d1, h);
          g.beginPath();
          g.moveTo(...u);
          g.lineTo(...v);
          g.stroke();
        }
      });
    };
    shed(ST - 19, ST + 19, 4.2, 7.4, VH + 3, '#6fa3b5', '#4a7d92');
    shed(ST - 19, ST + 19, -7.4, -4.2, VH + 3, '#6fa3b5', '#4a7d92');
    shed(ST - 9, ST + 9, 7.6, 14.5, 7, '#d8765b', '#b25541');

    /* ---------- 地名。濃い縁取りのラベルを建物より上に置く ---------- */
    const txt = (s: string, x: number, y: number, size: number, c: string, halo: string, ang = 0) => {
      const set = (q: CanvasRenderingContext2D) => {
        q.translate(x, y);
        q.rotate(ang);
        q.font = `700 ${size}px "Yu Gothic UI","Hiragino Sans","Noto Sans JP",Meiryo,sans-serif`;
        q.textBaseline = 'middle';
        q.textAlign = 'center';
        q.lineJoin = 'round';
      };
      p.both(I.HALO, halo, (q) => {
        set(q);
        q.lineWidth = size * 0.36;
        q.strokeText(s, 0, 0);
      });
      p.both(I.TEXT, c, (q) => {
        set(q);
        q.fillText(s, 0, 0);
      });
    };
    const ink = '#ffffff',
      dark = '#26324a',
      green = '#1f5233',
      blue = '#1d4f7a';
    txt('中央駅', 143, 70, 7.6, ink, '#b9352b');
    txt('市役所', 87, 65, 7, ink, dark);
    txt('みなと公園', 144, 55, 7, ink, green);
    txt('桜川', 226, 138, 7.4, ink, blue, -0.4);
    txt('青葉通り', 157, 119, 7, ink, dark, -0.54);
    txt('1丁目', 110, 30, 6, ink, dark);
    txt('2丁目', 236, 57, 6, ink, dark);
    txt('3丁目', 214, 121, 6, ink, dark);
    txt('4丁目', 212, 157, 6, ink, dark);
    txt('図書館', 78, 116, 7, ink, dark);
    txt('郵便局', 236, 93, 7, ink, dark);
  }

  let layer: Layer | null = null;
  /* 画面の点を地図の点 (mx, my) へ。1 画素に何度も呼ぶので、配列を作らずに外の変数へ書く */
  let mx = 0,
    my = 0,
    lx = Number.NaN,
    ly = 0,
    ls: MapSt | null = null;
  const toMap = (sx: number, sy: number, st: MapSt): void => {
    /* 番号のすぐ後に同じ点の色を聞かれるので、同じ点なら計算し直さない */
    if (sx === lx && sy === ly && st === ls) return;
    lx = sx;
    ly = sy;
    ls = st;
    const x = (sx - 160) / st.z,
      y = (sy - 90) / st.z;
    mx = 160 + x * st.c + y * st.s;
    my = CY - x * st.s + y * st.c;
  };
  return {
    key: 'map',
    init() {
      layer ??= bakeLayer(30, 8, 260, 188, 6.5, draw);
    },
    state(t, mv) {
      const a = mv ? 0.24 * Math.sin(t * 0.25) : 0.08;
      return { a, z: ZOOM * (mv ? 1 + 0.12 * Math.sin(t * 0.17) : 1.05), c: Math.cos(a), s: Math.sin(a) };
    },
    top(sx, sy, st) {
      toMap(sx, sy, st);
      return (layer as Layer).id(mx, my) || I.GROUND;
    },
    shade(id, sx, sy, st) {
      toMap(sx, sy, st);
      return (layer as Layer).color(id, mx, my);
    },
    prev(_id, sx, sy, st, ps) {
      toMap(sx, sy, st);
      const x = mx - 160,
        y = my - CY;
      return [160 + (x * ps.c - y * ps.s) * ps.z, 90 + (x * ps.s + y * ps.c) * ps.z];
    },
  };
}
