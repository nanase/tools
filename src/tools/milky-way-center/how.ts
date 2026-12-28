/**
 * 「しくみ」の 9 つの図（172 × 104）。文は steps.ts にある。
 * 止まっているときは完成した絵で、図を押すと初めから順に進む。S2 の軌道は orbit.ts の計算、8 つ目の光の道筋は lens.ts と同じ式の計算で、ほかの形は図のために決めた値
 */
import { type HowFig, mountHowAnim } from '@lib/ui/how-anim';
import { cssVars } from '@lib/ui/theme';
import { S2, starOf } from './orbit';
import { smooth } from './view';

type G = CanvasRenderingContext2D;
const W = 172,
  H = 104,
  TAU = 2 * Math.PI;
/** テーマの色（prepare で読む） */
const C = { a: '', b: '', ink: '', dim: '', bg: '', sans: '' };

/** 1 周の a から b までの間の進み。初めと終わりはゆるめる */
const part = (k: number, a: number, b: number): number => smooth(a, b, k);
/** 決まった並びの乱数 */
const rand = (i: number): number => {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
function text(c: G, s: string, x: number, y: number, col = C.ink, al: CanvasTextAlign = 'left', size = 11): void {
  c.font = `500 ${size}px ${C.sans}`;
  c.textAlign = al;
  c.textBaseline = 'alphabetic';
  c.lineJoin = 'round';
  c.lineWidth = 3.5;
  c.strokeStyle = C.bg;
  c.strokeText(s, x, y);
  c.fillStyle = col;
  c.fillText(s, x, y);
}
function dot(c: G, x: number, y: number, r: number, col: string): void {
  c.fillStyle = col;
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
  c.fill();
}
function line(c: G, pts: readonly (readonly [number, number])[], col: string, w = 1.5): void {
  c.strokeStyle = col;
  c.lineWidth = w;
  c.lineJoin = 'round';
  c.lineCap = 'round';
  c.beginPath();
  for (const [i, [x, y]] of pts.entries()) {
    if (i) c.lineTo(x, y);
    else c.moveTo(x, y);
  }
  c.stroke();
}
function cross(c: G, x: number, y: number, col: string): void {
  for (const [dx, dy] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ])
    line(
      c,
      [
        [x + dx * 3, y + dy * 3],
        [x + dx * 7, y + dy * 7],
      ],
      col,
      1.8,
    );
}
/** 透けた塗りで描く */
function faint(c: G, a: number, draw: () => void): void {
  c.save();
  c.globalAlpha = a;
  draw();
  c.restore();
}

/* 1 円盤を斜め上から見て、太陽の位置から中心へ視線を伸ばす */
const F1: HowFig = {
  dur: 3,
  draw(c, k) {
    const cx = 92,
      cy = 46,
      flat = 0.34;
    c.save();
    c.translate(cx, cy);
    c.scale(1, flat);
    faint(c, 0.16, () => dot(c, 0, 0, 72, C.b));
    /* 渦を巻く 2 本の腕 */
    for (const s of [0, Math.PI]) {
      const arm: [number, number][] = [];
      for (let i = 0; i <= 60; i++) {
        const r = 14 + (54 * i) / 60,
          a = s + Math.log(r / 14) * 2.7;
        arm.push([r * Math.cos(a), r * Math.sin(a)]);
      }
      faint(c, 0.45, () => line(c, arm, C.b, 9));
    }
    c.restore();
    c.save();
    c.translate(cx, cy);
    c.scale(1, 0.62);
    faint(c, 0.55, () => dot(c, 0, 0, 12, C.b));
    c.restore();
    /* 円盤の半径を 5 万光年としたときの、太陽の位置 */
    const sx = cx - 39,
      sy = cy + 6,
      q = part(k, 0.15, 0.85);
    line(
      c,
      [
        [sx, sy],
        [sx + (cx - sx - 6) * q, sy + (cy - sy) * q],
      ],
      C.a,
      1.8,
    );
    dot(c, sx, sy, 3.2, C.a);
    cross(c, cx, cy, C.ink);
    text(c, '太陽と地球', sx + 4, sy + 24, C.a, 'center');
    text(c, 'いて座A*', cx + 11, cy + 4);
    if (q > 0.98) text(c, '約 2 万 7000 光年', W / 2, H - 7, C.ink, 'center');
  },
};

/* 2 塵の雲に、可視光と近赤外線の波が入る */
const F2: HowFig = {
  dur: 3,
  draw(c, k) {
    faint(c, 0.2, () => {
      for (const [x, y, r] of [
        [84, 34, 21],
        [92, 56, 23],
        [78, 74, 18],
        [98, 26, 15],
      ])
        dot(c, x, y, r, C.ink);
    });
    faint(c, 0.7, () => {
      for (let i = 0; i < 46; i++) dot(c, 66 + rand(i) * 46, 16 + rand(i + 60) * 72, 0.9, C.ink);
    });
    const wave = (y: number, len: number, amp: number, col: string, fade: (x: number) => number): void => {
      const end = 20 + (132 * part(k, 0, 0.85)) / 1;
      for (let x = 20; x < end; x += 1.5) {
        const f = (u: number): number => y + amp * fade(u) * Math.sin(((u - 20) / len) * TAU);
        faint(c, 0.12 + 0.88 * fade(x), () =>
          line(
            c,
            [
              [x, f(x)],
              [x + 1.5, f(x + 1.5)],
            ],
            col,
            1.8,
          ),
        );
      }
    };
    wave(36, 7, 5, C.b, (x) => 1 - smooth(66, 98, x));
    wave(70, 19, 7, C.a, (x) => 1 - 0.25 * smooth(66, 112, x));
    text(c, '可視光', 14, 22, C.b);
    text(c, '近赤外線', 14, 94, C.a);
    text(c, '塵', 90, 101, C.ink, 'center');
    if (k > 0.85) text(c, '届く', 166, 60, C.a, 'right');
  },
};

/* 3 ぼやけた 3 つの星が、鏡の補正で分かれる */
const F3: HowFig = {
  dur: 3.2,
  draw(c, k) {
    const fix = part(k, 0.35, 0.8),
      shake = (1 - fix) * 5;
    c.save();
    c.beginPath();
    c.rect(0, 0, W, 62);
    c.clip();
    for (const [i, [x, y, r]] of (
      [
        [68, 32, 5],
        [84, 26, 4],
        [96, 40, 4.6],
        [116, 30, 3.4],
      ] as const
    ).entries()) {
      const s = 5.5 * (1 - fix);
      const px = x + (rand(i + Math.round(k * 12)) - 0.5) * shake,
        py = y + (rand(i + 9 + Math.round(k * 12)) - 0.5) * shake;
      for (let q = 6; q > 0; q--) faint(c, 0.1 + 0.1 * fix, () => dot(c, px, py, (r + s * 2.2) * (q / 6), C.ink));
      dot(c, px, py, Math.max(0.1, r * 0.55 * fix), C.ink);
    }
    c.restore();
    /* 揺らいだ光の波と、それを打ち消す形の鏡 */
    const bend = (x: number): number => 5 * Math.sin(x / 11 + 0.8) + 3 * Math.sin(x / 6.3);
    const pts = (y: number, a: number): [number, number][] =>
      Array.from({ length: 61 }, (_, i) => [26 + i * 2, y + bend(26 + i * 2) * a]);
    line(c, pts(72, 1), C.b, 1.6);
    line(c, pts(92, 0.55 * fix), C.a, 3.2);
    text(c, '空気の揺らぎ', 8, 62, C.b, 'left', 10);
    text(c, '鏡', 160, 96, C.a, 'center');
  },
};

/* 4 S2 の軌道。計算した軌道を 1 周する */
const F4: HowFig = {
  dur: 4,
  draw(c, k) {
    const s = starOf('S2'),
      z = 530,
      x0 = 100,
      y0 = 86,
      at = (p: readonly [number, number, ...number[]]): [number, number] => [x0 + p[0] * z, y0 - p[1] * z];
    faint(c, 0.45, () =>
      line(
        c,
        s.path.map((p) => at([p[0], p[1]])),
        C.b,
        1.4,
      ),
    );
    const t0 = S2.tp + S2.period * 0.35,
      trail: [number, number][] = [];
    for (let i = 0; i <= 400 * k; i++) trail.push(at(s.at(t0 + (S2.period * i) / 400)));
    if (trail.length > 1) line(c, trail, C.a, 2.4);
    const p = at(s.at(t0 + S2.period * k));
    cross(c, x0, y0, C.ink);
    dot(c, p[0], p[1], 4, C.a);
    text(c, 'いて座A*', x0 + 15, y0 + 4);
    text(c, `${Math.round(16 * k)} 年`, W - 8, 20, C.a, 'right', 13);
    text(c, 'S2', p[0] + 9, p[1] + 10, C.a);
  },
};

/* 5 目から同じ角度に広がる 2 本の線の間に、月面のドーナツと高温のガスが入る */
const F5: HowFig = {
  dur: 3,
  draw(c, k) {
    const ex = 12,
      ey = 50,
      q = part(k, 0.05, 0.7),
      x1 = ex + 132 * q,
      half = 0.24;
    for (const s of [1, -1])
      line(
        c,
        [
          [ex, ey],
          [x1, ey + s * (x1 - ex) * half],
        ],
        C.dim,
        1.2,
      );
    const hoop = (x: number, r: number, col: string, w: number): void => {
      c.strokeStyle = col;
      c.lineWidth = w;
      c.beginPath();
      c.ellipse(x, ey, r * 0.42, r - w / 2, 0, 0, TAU);
      c.stroke();
    };
    dot(c, ex, ey, 3, C.ink);
    if (q > 0.36) hoop(ex + 46, 46 * half, C.b, 4.5);
    if (q > 0.98) hoop(ex + 132, 132 * half, C.a, 9);
    text(c, '地球', ex - 6, ey + 20);
    text(c, 'ドーナツ', ex + 46, 24, C.b, 'center');
    text(c, '月', ex + 46, 78, C.b, 'center');
    text(c, '高温のガス', W - 8, 12, C.a, 'right');
    text(c, 'いて座A*', W - 8, 99, C.a, 'right');
  },
};

/* 6 地球の各地の望遠鏡を線で結ぶと、ガスの明るい輪の形がはっきりする */
const SITES: readonly (readonly [number, number])[] = [
  [-20, -14],
  [-9, -19],
  [10, 12],
  [2, 27],
  [-28, 5],
  [22, -14],
];
const F6: HowFig = {
  dur: 3.4,
  draw(c, k) {
    const cx = 44,
      cy = 50,
      r = 36,
      pairs = SITES.flatMap((a, i) => SITES.slice(i + 1).map((b) => [a, b] as const)),
      n = Math.round(pairs.length * part(k, 0.05, 0.85));
    faint(c, 0.18, () => dot(c, cx, cy, r, C.b));
    c.strokeStyle = C.b;
    c.lineWidth = 1.4;
    c.beginPath();
    c.arc(cx, cy, r, 0, TAU);
    c.stroke();
    for (const [a, b] of pairs.slice(0, n))
      faint(c, 0.75, () =>
        line(
          c,
          [
            [cx + a[0], cy + a[1]],
            [cx + b[0], cy + b[1]],
          ],
          C.a,
          1,
        ),
      );
    for (const [x, y] of SITES) dot(c, cx + x, cy + y, 2.8, C.ink);
    /* 輪。組が増えるほどぼけが減る */
    const q = n / pairs.length,
      blur = 22 * (1 - q) + 9;
    for (let i = 6; i > 0; i--) {
      const w = (blur * i) / 6;
      c.save();
      c.globalAlpha = 0.09 + 0.17 * q;
      c.strokeStyle = C.a;
      c.lineWidth = w;
      c.beginPath();
      c.arc(130, cy, 20, 0, TAU);
      c.stroke();
      c.restore();
    }
    text(c, '電波望遠鏡', cx, H - 4, C.ink, 'center');
    text(c, '撮影した画像', 130, H - 4, C.a, 'center');
  },
};

/* 7 奥の銀河の光が、ブラックホールの両側を通って届く */
const F7: HowFig = {
  dur: 3.2,
  draw(c, k) {
    const eye = [16, 52] as const,
      hx = 84,
      gal = [150, 52] as const,
      q = part(k, 0, 0.6),
      seen = part(k, 0.6, 0.85);
    for (const s of [-1, 1]) {
      const top = 52 + s * 25,
        ray: [number, number][] = [];
      for (let i = 0; i <= 60 * q; i++) {
        const t = i / 60,
          u = 1 - t;
        ray.push([u * u * gal[0] + 2 * u * t * hx + t * t * eye[0], u * u * gal[1] + 2 * u * t * top + t * t * eye[1]]);
      }
      /* 目に届いた向きをまっすぐ延ばした先に、銀河が見える */
      const far = 124,
        fx = eye[0] + far * seen,
        fy = eye[1] + ((top - eye[1]) / (hx - eye[0])) * far * seen;
      c.save();
      c.setLineDash([3, 4]);
      if (seen > 0) line(c, [eye, [fx, fy]], C.b, 1.2);
      c.restore();
      if (ray.length > 1) line(c, ray, C.a, 2);
      if (seen === 1) spiral(c, fx + 5, fy + s * 2, C.b);
    }
    spiral(c, gal[0], gal[1], C.a);
    hole(c, hx, 52, 8);
    dot(c, eye[0], eye[1], 3, C.ink);
    text(c, '見る位置', 4, 70);
    text(c, '銀河', 166, 72, C.a, 'right');
    if (seen === 1) {
      text(c, '見える位置', 124, 12, C.b, 'right');
      text(c, '見える位置', 124, 100, C.b, 'right');
    }
  },
};
/** ブラックホール。暗い配色でも見えるように、ふちに線を付ける */
function hole(c: G, x: number, y: number, r: number): void {
  dot(c, x, y, r, '#0b0e12');
  c.strokeStyle = C.ink;
  c.lineWidth = 1.3;
  c.stroke();
}
/** 小さな銀河 */
function spiral(c: G, x: number, y: number, col: string): void {
  c.save();
  c.translate(x, y);
  c.rotate(-0.5);
  c.scale(1, 0.42);
  faint(c, 0.45, () => dot(c, 0, 0, 10, col));
  dot(c, 0, 0, 4.5, col);
  c.restore();
}

/* 8 見る位置から逆にたどった光の道筋。影の内側をねらうと、ブラックホールに入る */
const PX = 4.7;
const RAYS = [-7.4, -5.8, -4.2, -2.2, 0, 2.2, 4.2, 5.8, 7.4].map((b) => {
  const h2 = b * b,
    pts: [number, number][] = [];
  let x = -16.5,
    y = b,
    vx = 1,
    vy = 0,
    r = 20;
  for (let n = 0; n < 900 && r > 2 && r < 26; n++) {
    r = Math.hypot(x, y);
    const g = (-3 * h2) / r ** 5,
      d = 0.05;
    vx += g * x * d;
    vy += g * y * d;
    x += vx * d;
    y += vy * d;
    if (n % 4 === 0) pts.push([98 + x * PX, 44 + y * PX]);
  }
  return { pts, lost: r <= 2 };
});
const F8: HowFig = {
  dur: 3.2,
  draw(c, k) {
    const q = part(k, 0, 0.8),
      half = Math.sqrt(27) * PX;
    c.save();
    c.beginPath();
    c.rect(0, 0, W, 86);
    c.clip();
    for (const { pts, lost } of RAYS)
      faint(c, lost ? 0.9 : 0.75, () =>
        line(c, pts.slice(0, Math.max(2, Math.round(pts.length * q))), lost ? C.a : C.b, 1.5),
      );
    c.restore();
    hole(c, 98, 44, 2 * PX);
    line(
      c,
      [
        [16, 44 - half],
        [11, 44 - half],
        [11, 44 + half],
        [16, 44 + half],
      ],
      C.a,
      1.8,
    );
    text(c, '影の大きさ', 8, 100, C.a);
    line(
      c,
      [
        [100, 54],
        [112, 88],
      ],
      C.ink,
      1.2,
    );
    text(c, 'ブラックホール', 118, 100, C.ink, 'center');
  },
};

/* 9 横から見たガスの円盤。裏側の部分は、影の上と下に回り込んで見える */
const F9: HowFig = {
  dur: 3.2,
  draw(c, k) {
    const cx = 86,
      cy = 52,
      r = 19,
      q = part(k, 0.1, 0.75),
      /* こちらへ向かう右側ほど明るい */
      light = (x: number): number => 0.2 + 0.8 * smooth(-46, 50, x);
    const arc = (up: number, rx: number, ry: number, w: number): void => {
      const n = 40;
      for (let i = 0; i < n * q; i++) {
        const at = (j: number): [number, number] => [
          cx + rx * Math.cos((Math.PI * j) / n),
          cy - up * ry * Math.sin((Math.PI * j) / n),
        ];
        faint(c, light(at(i)[0] - cx), () => line(c, [at(i), at(i + 1)], C.a, w));
      }
    };
    arc(1, 36, 31, 9);
    arc(-1, 25, 24, 3.5);
    hole(c, cx, cy, r);
    /* 手前の部分は、影の前を横切る */
    for (let x = -62; x < 62; x += 2) {
      const w = 8 * Math.sqrt(1 - (x / 64) ** 2);
      c.globalAlpha = light(x);
      c.fillStyle = C.a;
      c.fillRect(cx + x, cy - w / 2 + 2, 2.3, w);
    }
    c.globalAlpha = 1;
    if (q > 0.6) text(c, '裏側のガス', cx, 12, C.a, 'center');
    text(c, 'こちらへ向かう側', W - 4, 98, C.a, 'right');
    text(c, '影', 52, 88, C.ink, 'center');
    line(
      c,
      [
        [57, 80],
        [76, 65],
      ],
      C.ink,
      1.2,
    );
  },
};

/** しくみの図を動かす */
export function mountHow(host: HTMLElement): void {
  mountHowAnim(host, HOW, {
    w: W,
    h: H,
    prepare() {
      const v = cssVars();
      Object.assign(C, {
        a: v('--ch1'),
        b: v('--ch2'),
        ink: v('--screen-ink'),
        dim: v('--ink-3'),
        bg: v('--screen'),
        sans: v('--sans'),
      });
    },
  });
}
export const HOW: readonly HowFig[] = [F1, F2, F3, F4, F5, F6, F7, F8, F9];
