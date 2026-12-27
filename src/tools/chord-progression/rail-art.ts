/**
 * 緊張のレールの絵: 木を組んだ遊園地のコースターと、人の乗った車。右上の奥へ少し見込んだ立体で描く。
 * レールの高さ・駅の位置・ラベルや旗の位置は coaster.ts が決める。しくみの図も同じ部品で描く（how-solid.ts）
 */

type Ctx = CanvasRenderingContext2D;
/** 奥への向き [px]。線路の幅ぶん */
const DX = 9,
  DY = -6;

export interface Line {
  /** 左の端の x と、そこから 1 px ごとのレールの高さ */
  x0: number;
  y: Float32Array;
  /** 拍の境目の x */
  beats: number[];
  /** 拍の境目のレールの高さ。骨組みの段数と筋交いの向きを決めるので、画素に丸めた y からは取らず、流れても同じ値を渡す */
  tops: number[];
  /** 拍の番号が奇数か（筋交いの向き。流れても変わらないように、曲の先頭から数える） */
  odd: boolean[];
  /** 地面の高さ */
  ground: number;
}
const at = (l: Line, x: number): number => l.y[Math.max(0, Math.min(l.y.length - 1, Math.round(x - l.x0)))];

/** レールに沿った線。dx・dy だけずらす */
function trace(c: Ctx, l: Line, dx: number, dy: number, back = false): void {
  const n = l.y.length - 1;
  for (let k = 0; k <= n; k += 2) {
    const i = back ? n - k : k;
    c.lineTo(l.x0 + i + dx, l.y[i] + dy);
  }
}
function rails(c: Ctx, l: Line, tie: string, steel: string): void {
  c.strokeStyle = tie;
  c.lineWidth = 2;
  c.beginPath();
  /* 枕木は拍の 4 分の 1 ごと。流れても線路に付いて動く */
  const b0 = l.beats[0] ?? l.x0,
    st = 5;
  for (let x = b0 - Math.floor((b0 - l.x0) / st) * st; x < l.x0 + l.y.length - 1; x += st) {
    const y = at(l, x);
    c.moveTo(x - 1.5, y + 1);
    c.lineTo(x + DX + 1.5, y + DY - 1);
  }
  c.stroke();
  c.strokeStyle = steel;
  c.lineWidth = 1.6;
  for (const [dx, dy] of [
    [DX, DY],
    [0, 0],
  ]) {
    c.beginPath();
    trace(c, l, dx, dy);
    c.stroke();
  }
}

export interface WoodColors {
  front: string;
  back: string;
  brace: string;
  tie: string;
  steel: string;
}
/** 木の柱・横木・筋交いの骨組みと線路 */
export function coaster(c: Ctx, l: Line, w: WoodColors): void {
  const { beats, tops, ground } = l,
    STEP = 13;
  const frame = (dx: number, dy: number, post: string, brace: string, cross: boolean) => {
    c.strokeStyle = brace;
    c.lineWidth = 1.4;
    c.beginPath();
    for (let i = 0; i + 1 < beats.length; i++) {
      const [a, b] = [beats[i], beats[i + 1]],
        [ya, yb] = [tops[i], tops[i + 1]];
      /* 横木は決まった高さに渡し、レールより上へは出さない */
      let low = ground;
      for (let y = ground - STEP; y > Math.max(ya, yb) + 3; y -= STEP) {
        c.moveTo(a + dx, y + dy);
        c.lineTo(b + dx, y + dy);
        if (cross) {
          const s = (Math.round((ground - y) / STEP) % 2 === 0) !== l.odd[i];
          c.moveTo(a + dx, (s ? low : y) + dy);
          c.lineTo(b + dx, (s ? y : low) + dy);
        }
        low = y;
      }
      if (cross) {
        const up = ya < yb;
        c.moveTo((up ? a : b) + dx, Math.min(ya, yb) + 3 + dy);
        c.lineTo((up ? b : a) + dx, low + dy);
      }
    }
    c.stroke();
    c.strokeStyle = post;
    c.lineWidth = 2.4;
    c.beginPath();
    beats.forEach((x, i) => {
      c.moveTo(x + dx, tops[i] + 2 + dy);
      c.lineTo(x + dx, ground + dy);
    });
    c.stroke();
  };
  c.lineCap = 'butt';
  frame(DX, DY, w.back, w.back, false);
  /* レールを受ける縦の板 */
  c.strokeStyle = w.back;
  c.lineWidth = 3;
  c.beginPath();
  trace(c, l, DX, DY + 2.5);
  c.stroke();
  frame(0, 0, w.front, w.brace, true);
  rails(c, l, w.tie, w.steel);
  c.strokeStyle = w.front;
  c.lineWidth = 3.4;
  c.beginPath();
  trace(c, l, 0, 2.6);
  c.stroke();
}

/** 車の色: 前の面・上の縁・後ろの面・車輪 */
export interface CarColors {
  front: string;
  rim: string;
  side: string;
  wheel: string;
  inside: string;
  hub: string;
}
/** レールの上の車。a は坂の傾き。2 人を乗せ、下り坂では手を上げる */
export function car(c: Ctx, x: number, y: number, a: number, k: CarColors): void {
  const t = [Math.cos(a), Math.sin(a)],
    n = [Math.sin(a), -Math.cos(a)],
    /* 前後 u・高さ v・奥行き w（0〜1）の点 */
    p = (u: number, v: number, w: number): [number, number] => [
      x + t[0] * u + n[0] * v + DX * (0.06 + w * 0.88),
      y + t[1] * u + n[1] * v + DY * (0.06 + w * 0.88),
    ],
    quad = (col: string, ...ps: [number, number][]) => {
      c.fillStyle = col;
      c.beginPath();
      for (const q of ps) c.lineTo(...q);
      c.fill();
    },
    wheel = (u: number, w: number) => {
      const [wx, wy] = p(u, 2.8, w);
      c.fillStyle = k.wheel;
      c.beginPath();
      c.arc(wx, wy, 2.8, 0, 7);
      c.fill();
      c.fillStyle = k.hub;
      c.beginPath();
      c.arc(wx, wy, 1, 0, 7);
      c.fill();
    };
  const L = 11,
    B = 4,
    T = 11.5;
  wheel(-6.5, 1);
  wheel(6.5, 1);
  /* 奥の側板と中 */
  quad(k.inside, p(-L, T, 0), p(L, T, 0), p(L, T, 1), p(-L, T, 1));
  for (const [u, shirt] of [
    [5.2, '#3f6fb0'],
    [-4.6, '#c2553a'],
  ] as const) {
    const [bx, by] = p(u, T, 0.5),
      [hx, hy] = p(u, T + 8.2, 0.5);
    c.strokeStyle = c.fillStyle = shirt;
    c.lineCap = 'round';
    c.lineWidth = 6.2;
    c.beginPath();
    c.moveTo(bx, by);
    c.lineTo(...p(u, T + 2.6, 0.5));
    c.stroke();
    c.lineWidth = 2.1;
    c.beginPath();
    if (a > 0.18)
      for (const w of [-0.05, 1.05]) {
        c.moveTo(...p(u, T + 3.6, w * 0.6 + 0.2));
        c.lineTo(...p(u - 1.6, T + 12.6, w));
      }
    else {
      c.moveTo(...p(u, T + 3, 0.2));
      c.lineTo(...p(u + 4.4, T + 1.8, 0.2));
    }
    c.stroke();
    c.fillStyle = '#dcb594';
    c.beginPath();
    c.arc(hx, hy, 3.7, 0, 7);
    c.fill();
    /* 髪は頭の後ろの上 */
    c.fillStyle = '#4a3226';
    c.beginPath();
    c.arc(hx, hy, 3.9, a - 3.5, a - 0.35);
    c.fill();
  }
  quad(k.side, p(L, B, 0), p(L, T, 0), p(L, T, 1), p(L, B, 1));
  quad(k.front, p(-L, B, 0), p(L, B, 0), p(L, T, 0), p(-L, T, 0));
  c.strokeStyle = k.rim;
  c.lineWidth = 1.6;
  c.lineCap = 'butt';
  c.beginPath();
  c.moveTo(...p(-L - 0.6, T, 0));
  c.lineTo(...p(L + 0.6, T, 0));
  c.lineTo(...p(L + 0.6, T, 1));
  c.stroke();
  wheel(-6.5, 0);
  wheel(6.5, 0);
}
