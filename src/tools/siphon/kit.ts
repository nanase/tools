/**
 * 断面図の道具: 動かない絵のためおき・線の形・落ちる水・管。
 * 動かない絵（容器・部屋・地層）は 1 回だけ描いてためておき、毎フレーム描くのは水と流れだけにする
 */
import { COL, type G, sAtZ, tubeSeg, type View } from './fig';
import type { Pt, Siphon } from './model';

export type Stop = readonly [number, string];
/** ダークの配色か（画面の地の明るさで見分ける） */
export function isDark(): boolean {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(COL.screen);
  return !!m && Number.parseInt(m[1], 16) + Number.parseInt(m[2], 16) + Number.parseInt(m[3], 16) < 384;
}
/** 明るい配色と暗い配色の値を選ぶ */
export const pick = <T>(l: T, d: T): T => (isDark() ? d : l);

export function lin(g: G, x0: number, y0: number, x1: number, y1: number, stops: readonly Stop[]): CanvasGradient {
  const q = g.createLinearGradient(x0, y0, x1, y1);
  for (const [o, c] of stops) q.addColorStop(o, c);
  return q;
}

/* ---------- 動かない絵のためおき ---------- */
/* 大きな図（条件を動かすと増える）は少なく、例の選択の小さな絵は全部の例の分をためる */
const BIG = new Map<string, HTMLCanvasElement>(),
  THUMB = new Map<string, HTMLCanvasElement>();
/** 動かない絵を貼る。key が同じ間は描き直さない。dim は暗い配色のときに重ねる黒の濃さ */
export function layer(g: G, W: number, H: number, key: string, dim: number, draw: (g: G) => void): void {
  const r = g.getTransform().a || 1,
    id = `${key}|${W}|${H}|${r}|${COL.screen}`,
    LAYERS = W > 160 ? BIG : THUMB;
  let cv = LAYERS.get(id);
  if (!cv) {
    cv = document.createElement('canvas');
    cv.width = Math.round(W * r);
    cv.height = Math.round(H * r);
    const q = cv.getContext('2d') as G;
    q.setTransform(r, 0, 0, r, 0, 0);
    q.lineJoin = 'round';
    draw(q);
    if (dim && dim < 0.5 && isDark()) {
      q.globalAlpha = 1;
      q.globalCompositeOperation = 'source-atop';
      q.fillStyle = `rgba(7,11,17,${dim})`;
      q.fillRect(0, 0, W, H);
    } else if (dim && isDark()) {
      /* 乗算で暗くし、描いた所の外へはみ出した色を元の絵の形で切り落とす */
      const src = document.createElement('canvas'),
        v = (c: number): number => Math.round(255 - (255 - c) * dim);
      src.width = cv.width;
      src.height = cv.height;
      src.getContext('2d')?.drawImage(cv, 0, 0);
      q.globalAlpha = 1;
      q.globalCompositeOperation = 'multiply';
      q.fillStyle = `rgb(${v(18)},${v(28)},${v(48)})`;
      q.fillRect(0, 0, W, H);
      q.globalCompositeOperation = 'destination-in';
      q.drawImage(src, 0, 0, W, H);
    }
    if (LAYERS.size >= (W > 160 ? 8 : 40)) LAYERS.delete(LAYERS.keys().next().value as string);
  } else LAYERS.delete(id);
  LAYERS.set(id, cv);
  g.drawImage(cv, 0, 0, W, H);
}

/* ---------- 決まった並びの乱数 ---------- */
let seed = 1;
export const reseed = (s: number): void => {
  seed = s;
};
export function rand(): number {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
}
/* ---------- 形 ---------- */
export function path(g: G, V: View, pts: readonly Pt[], close = true): void {
  g.beginPath();
  add(g, V, pts, close);
}
export function add(g: G, V: View, pts: readonly Pt[], close = true): void {
  pts.forEach(([x, z], i) => {
    if (i) g.lineTo(V.X(x), V.Z(z));
    else g.moveTo(V.X(x), V.Z(z));
  });
  if (close) g.closePath();
}
/** 点を通るなめらかな線（Catmull-Rom）。閉じない */
export function smooth(p: readonly Pt[], n = 8): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[Math.max(0, i - 1)],
      b = p[i],
      c = p[i + 1],
      d = p[Math.min(p.length - 1, i + 2)];
    for (let j = 0; j < n; j++) {
      const t = j / n,
        f = (k: 0 | 1) =>
          0.5 *
          (2 * b[k] +
            (c[k] - a[k]) * t +
            (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t +
            (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t);
      out.push([f(0), f(1)]);
    }
  }
  out.push(p[p.length - 1]);
  return out;
}
/* ---------- 水 ---------- */
export interface Hit {
  /** 落ちてくる水が当たる所（画面の x）と、その太さ */
  x: number;
  w: number;
}
/** 水面のゆれ [px] */
export function wave(x: number, phase: number, amp: number, hit?: Hit): number {
  let y = amp * (0.6 * Math.sin(x * 0.045 + phase * 1.1) + 0.4 * Math.sin(x * 0.118 - phase * 1.9));
  if (hit) {
    const d = Math.abs(x - hit.x);
    y += Math.min(3, hit.w * 0.45) * Math.exp(-d / 34) * Math.sin(d * 0.26 - phase * 5);
  }
  return y;
}
/** 水に落ちた所の泡（水の中）と、しぶき（水の上） */
export function splash(g: G, x: number, y: number, w: number, depth: number, phase: number, power = 1): void {
  g.save();
  /* 泡 */
  const n = 12;
  for (let i = 0; i < n; i++) {
    const p = (phase * 0.42 + i / n + ((i * 0.618) % 1)) % 1,
      a = (i * 2.4) % 6.28,
      d =
        Math.min(depth * 0.7, 26 * power) * Math.sin(Math.PI * Math.min(1, p * 1.15)) * (0.5 + ((i * 0.37) % 1) * 0.5),
      bx = x + Math.cos(a) * (w * 0.6 + 11 * power * p);
    g.globalAlpha = 0.75 * (1 - p);
    g.fillStyle = 'rgba(255,255,255,.55)';
    g.strokeStyle = 'rgba(255,255,255,.95)';
    g.lineWidth = 0.7;
    g.beginPath();
    g.arc(bx, y + 2 + d, 0.9 + ((i * 0.73) % 1) * 1.6, 0, 7);
    g.fill();
    g.stroke();
  }
  /* 白い泡立ち */
  g.globalAlpha = 0.6;
  g.fillStyle = '#fff';
  g.beginPath();
  g.ellipse(x, y, w * 1.1 + 4 * power, 1.7, 0, 0, 7);
  g.fill();
  /* しぶき */
  for (let i = 0; i < 9; i++) {
    const p = (phase * 0.55 + ((i * 0.618) % 1)) % 1,
      vx = (((i * 0.73) % 1) - 0.5) * 34 * power,
      up = (7 + ((i * 0.41) % 1) * 10) * power;
    g.globalAlpha = 0.95 * (1 - p * p);
    g.fillStyle = pick('#5cb9cc', '#a9e9f2');
    g.beginPath();
    g.arc(x + vx * p, y - 4 * up * p * (1 - p), 1.25 - 0.4 * p, 0, 7);
    g.fill();
  }
  g.restore();
}
/** 空中を落ちる水。先へ行くほど細くなり、光の筋が下へ走る。dx は横へ飛ぶ距離 [m] */
export function jet(g: G, V: View, x: number, z0: number, z1: number, w: number, phase: number, dx = 0): void {
  const X = V.X(x),
    y0 = V.Z(z0),
    y1 = V.Z(z1),
    ex = V.X(x + dx * 1.3),
    N = 14;
  if (y1 - y0 < 0.5) return;
  const c = (t: number): [number, number] => [X + (ex - X) * (1 - (1 - t) ** 2), y0 + (y1 - y0) * (dx ? t * t : t)];
  g.save();
  g.beginPath();
  for (let i = 0; i <= N; i++) {
    const [a, b] = c(i / N);
    g.lineTo(a - w * (0.5 - (0.12 * i) / N), b);
  }
  for (let i = N; i >= 0; i--) {
    const [a, b] = c(i / N);
    g.lineTo(a + w * (0.5 - (0.12 * i) / N), b);
  }
  g.closePath();
  g.fillStyle = pick('#7fd0de', '#2f93a9');
  g.fill();
  g.strokeStyle = COL.ch2;
  g.globalAlpha = 0.55;
  g.lineWidth = 0.9;
  g.stroke();
  g.clip();
  g.globalAlpha = 0.85;
  g.strokeStyle = '#f4ffff';
  g.lineCap = 'round';
  for (const [o, lw, sp] of [
    [-0.2, 0.18, 1],
    [0.17, 0.12, 1.4],
  ] as const) {
    g.lineWidth = Math.max(0.7, w * lw);
    g.setLineDash([9, 7]);
    g.lineDashOffset = -phase * 16 * sp;
    g.beginPath();
    for (let i = 0; i <= N; i++) {
      const [a, b] = c(i / N);
      g.lineTo(a + w * o, b);
    }
    g.stroke();
  }
  g.restore();
}

/* ---------- 管 ---------- */
export interface TubeLook {
  /** 壁の色と太さ（片側 [px]） */
  wall: string;
  wallW: number;
  /** 空のときの中の色 */
  air: string;
  /** 管の壁のつや（岩の水路は付けない） */
  gloss: boolean;
  minW?: number;
}
const seg = (g: G, V: View, S: Siphon, a: number, b: number, w: number, col: string, dx = 0, alpha = 1): void => {
  g.save();
  if (dx) g.translate(dx, dx * 0.8);
  g.globalAlpha *= alpha;
  g.strokeStyle = col;
  g.lineWidth = w;
  tubeSeg(g, V, S, a, b);
  g.restore();
};
/** 管の本体。中の太さを返す */
export function pipe(g: G, V: View, S: Siphon, phase: number, small: boolean, L: TubeLook): number {
  const inner = Math.max(small ? 1.45 : (L.minW ?? 6) - 1, S.c.d * V.k),
    wallW = small ? Math.min(0.6, L.wallW) : L.wallW,
    sC = S.s[S.ic],
    W = pick('#5fbfd1', '#2a8ba2');
  g.save();
  g.lineCap = 'butt';
  g.lineJoin = 'round';
  if (wallW) seg(g, V, S, 0, S.L, inner + wallW * 2, L.wall);
  seg(g, V, S, 0, S.L, inner, L.air);
  /* 太さの違う線を重ねて、管の中を丸く見せる */
  const round = (a: number, b: number, dark: string): void => {
    if (small || inner <= 7) return;
    seg(g, V, S, a, b, inner, dark);
    seg(g, V, S, a, b, inner * 0.78, 'rgba(255,255,255,.1)');
    seg(g, V, S, a, b, inner * 0.52, 'rgba(255,255,255,.13)');
    seg(g, V, S, a, b, inner * 0.26, 'rgba(255,255,255,.14)');
  };
  const water = (a: number, b: number): void => {
    seg(g, V, S, a, b, inner, W);
    round(a, b, 'rgba(10,72,98,.3)');
  };
  const below = (h: number, a: number, b: number): void => {
    g.save();
    g.beginPath();
    g.rect(-1e4, V.Z(h), 2e4, 1e4);
    g.clip();
    water(a, b);
    g.restore();
  };
  if (S.full) {
    water(0, S.L);
    /* 上の水面より高い区間は大気圧より低い（負圧）。管が満ちている間だけ紫で描く */
    if (!small && S.zC > S.h1) {
      g.save();
      g.beginPath();
      g.rect(-1e4, -1e4, 2e4, 1e4 + V.Z(S.h1));
      g.clip();
      seg(g, V, S, 0, S.L, inner, COL.low);
      round(0, S.L, 'rgba(30,6,70,.3)');
      g.restore();
    }
  } else if (S.vapor) {
    below(S.h1 + S.lift, 0, sC);
    below(S.outRef + S.lift, sC, S.L);
  } else {
    if (S.h1 > S.zIn) below(S.h1, 0, sC);
    if (S.h1 >= S.zC - 1e-4 && S.q > 0) water(sAtZ(S, S.zC - 0.02, 0, sC), sC + (S.L - sC) * 0.04);
    /* 満ちていない下りは、壁を伝う水がとぎれとぎれに流れる */
    if (S.phi > 0.01) {
      const w = inner * Math.min(0.9, 0.25 + 0.65 * S.phi);
      seg(g, V, S, sC, S.L, w, W, 0, 0.55);
      g.lineCap = 'round';
      for (const [o, f] of [
        [-0.22, 1],
        [0.2, 1.35],
      ] as const) {
        g.setLineDash([inner * (0.4 + S.phi * 1.6), inner * (0.4 + (1 - S.phi) * 1.4)]);
        g.lineDashOffset = -phase * 34 * f;
        seg(g, V, S, sC, S.L, Math.max(1, w * 0.36), o < 0 ? pick('#d9f7fa', '#7fd6e4') : W, inner * o);
      }
      g.setLineDash([]);
      g.lineCap = 'butt';
    }
  }
  if (S.dst && S.h2 > S.zOut && !S.full) below(S.h2, sC, S.L);
  /* 流れの光 */
  if (S.q > 1e-9 && !S.vapor && S.full) {
    const w = small ? 0.55 : Math.min(3, Math.max(1.2, inner * 0.26)),
      on = w * 2.4,
      off = w * 6;
    g.lineCap = 'round';
    g.setLineDash([on, off]);
    g.lineDashOffset = -(phase % 1) * (on + off);
    seg(g, V, S, 0, S.L, w, 'rgba(250,255,255,.95)');
    g.setLineDash([]);
    g.lineCap = 'butt';
  }
  /* 管の壁のつや */
  if (L.gloss && !small) {
    seg(g, V, S, 0, S.L, Math.max(0.9, inner * 0.14), 'rgba(255,255,255,.75)', -inner * 0.36);
    seg(g, V, S, 0, S.L, Math.max(0.8, inner * 0.14), 'rgba(20,40,60,.22)', inner * 0.38);
  }
  g.restore();
  return inner;
}

/** 管の出口から先の排水管を、同じ見た目の水で下へ続ける */
export function drain(g: G, V: View, S: Siphon, z1: number, phase: number, small: boolean): void {
  const o = S.pts[S.pts.length - 1],
    L = o[1] - z1;
  if (S.q <= 1e-9) return;
  const q: Siphon = Object.create(S, {
    pts: { value: [o, [o[0], z1]] },
    s: { value: [0, L] },
    ic: { value: 0 },
    L: { value: L },
    dst: { value: null },
    zC: { value: -9 },
    h1: { value: -9 },
    zIn: { value: 0 },
  });
  pipe(g, V, q, phase, small, { wall: '', wallW: 0, air: 'rgba(0,0,0,0)', gloss: false });
}
/** 空洞の天井の高さ（x の真上で、多角形のいちばん上の辺） */
export function roofAt(pts: readonly Pt[], x: number): number {
  let z = -Infinity;
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length];
    if (a[0] > x !== b[0] > x) z = Math.max(z, a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]));
  });
  return z;
}
