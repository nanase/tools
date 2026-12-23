/**
 * 場面の絵の下ごしらえ。形と塗りをキャンバスに 1 回だけ大きく描き、点ごとに引く表にする。
 * 1 枚の層は「部品の番号」と「色」の 2 つの表を持つ。手法は番号で縁を調べ、色で塗る
 */
import type { RGB } from '../methods';

export const TAU = Math.PI * 2;
export const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
export const lerp = (a: number, b: number, u: number): number => a + (b - a) * u;
export const mix = (a: RGB, b: RGB, u: number): RGB => [
  a[0] + (b[0] - a[0]) * u,
  a[1] + (b[1] - a[1]) * u,
  a[2] + (b[2] - a[2]) * u,
];
export const sstep = (a: number, b: number, x: number): number => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** 決まった並びの乱数（0〜1） */
export function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------- くり返すむらの表 ---------- */
const NS = 256;
let noiseT: Float32Array | null = null;
/** 256 × 256 でくり返す、なめらかなむらの表（0〜1、粗さ 4 段の足し合わせ） */
export function noise(): Float32Array {
  if (noiseT) return noiseT;
  const out = new Float32Array(NS * NS),
    rnd = rng(7);
  let amp = 0.5;
  for (const n of [16, 32, 64, 128]) {
    const v = Float32Array.from({ length: n * n }, rnd),
      st = NS / n;
    for (let y = 0; y < NS; y++)
      for (let x = 0; x < NS; x++) {
        const i = Math.floor(x / st),
          j = Math.floor(y / st);
        let fx = x / st - i,
          fy = y / st - j;
        fx = fx * fx * (3 - 2 * fx);
        fy = fy * fy * (3 - 2 * fy);
        const i1 = (i + 1) % n,
          j1 = (j + 1) % n;
        out[y * NS + x] +=
          amp * lerp(lerp(v[j * n + i], v[j * n + i1], fx), lerp(v[j1 * n + i], v[j1 * n + i1], fx), fy);
      }
    amp *= 0.5;
  }
  noiseT = out;
  return out;
}
/** むらの表を (x, y)（表の画素）で引く。近い 4 点は混ぜない */
export const noiseAt = (t: Float32Array, x: number, y: number): number =>
  t[((Math.floor(y) & 255) << 8) | (Math.floor(x) & 255)];
/** むらの表を 4 点で混ぜて引く */
export function noiseLerp(t: Float32Array, x: number, y: number): number {
  const i = Math.floor(x),
    j = Math.floor(y),
    fx = x - i,
    fy = y - j,
    a = (j & 255) << 8,
    b = ((j + 1) & 255) << 8,
    c = i & 255,
    d = (i + 1) & 255;
  return lerp(lerp(t[a | c], t[a | d], fx), lerp(t[b | c], t[b | d], fx), fy);
}

/* ---------- くり返す模様（草の葉先・花の頭） ---------- */
/** 256 × 256 でくり返す模様。one が 1 つを描き、端をまたぐ物は反対の端にも描く。引くと 0〜1 の明るさ */
function tile(back: string, n: number, one: (g: CanvasRenderingContext2D, r: () => number) => void): Float32Array {
  const cv = document.createElement('canvas');
  cv.width = cv.height = NS;
  const g = cv.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
  g.fillStyle = back;
  g.fillRect(0, 0, NS, NS);
  const pos = rng(17);
  /* 上（奥）から順に重ねる */
  for (let i = 0; i < n; i++) {
    const x = pos() * NS,
      y = (i / n) * NS;
    for (const ox of [-NS, 0, NS])
      for (const oy of [-NS, 0, NS]) {
        if (x + ox < -20 || x + ox > NS + 20 || y + oy < -20 || y + oy > NS + 20) continue;
        g.save();
        g.translate(x + ox, y + oy);
        one(g, rng(i * 7 + 1));
        g.restore();
      }
  }
  const d = g.getImageData(0, 0, NS, NS).data;
  return Float32Array.from({ length: NS * NS }, (_, i) => d[i * 4] / 255);
}
let grassT: Float32Array | null = null,
  flowerT: Float32Array | null = null;
/** 草の葉先（平均はおよそ 0.5） */
export function grass(): Float32Array {
  grassT ??= tile('#585858', 2600, (g, r) => {
    const v = Math.round(60 + 170 * r()),
      h = 9 + 12 * r(),
      b = (r() - 0.5) * 9;
    g.strokeStyle = `rgb(${v} ${v} ${v})`;
    g.lineWidth = 1.3 + r();
    g.beginPath();
    g.moveTo(0, 0);
    g.quadraticCurveTo(b * 0.2, -h * 0.6, b, -h);
    g.stroke();
  });
  return grassT;
}
/** 花の頭。0.2 より暗い所は葉のすき間 */
export function flowers(): Float32Array {
  flowerT ??= tile('#141414', 900, (g, r) => {
    const v = 130 + 90 * r(),
      s = 4.6 + 1.8 * r(),
      col = (k: number) => {
        const q = Math.round(Math.min(255, v * k));
        return `rgb(${q} ${q} ${q})`;
      };
    g.fillStyle = col(0.62);
    g.beginPath();
    g.ellipse(0, 0, s, s * 1.15, 0, 0, TAU);
    g.fill();
    g.fillStyle = col(1);
    g.beginPath();
    g.ellipse(-s * 0.22, -s * 0.25, s * 0.68, s * 0.8, 0, 0, TAU);
    g.fill();
    g.fillStyle = col(1.18);
    g.beginPath();
    g.ellipse(-s * 0.35, -s * 0.5, s * 0.3, s * 0.4, 0, 0, TAU);
    g.fill();
  });
  return flowerT;
}

/**
 * 平らな地面に立つ草や花を引く。奥行きで分けた列ごとに模様を立てて置くので、消える点へ流れない。
 * hz 地平線の行、f 焦点距離、eye 目の高さ [m]、cx カメラの横の位置 [m]、s 1 m あたりの模様の画素
 */
export function standing(
  t: Float32Array,
  sx: number,
  sy: number,
  hz: number,
  f: number,
  eye: number,
  cx: number,
  s: number,
): number {
  const k = s * eye,
    v = k * Math.log(Math.max(1, sy - hz)),
    r = Math.floor(v / 32),
    z = (f * eye) / Math.exp((r * 32 + 16) / k);
  return noiseAt(t, (((sx - 160) * z) / f + cx) * s + r * 61, v);
}

/* ---------- 色だけの表（空・床など、部品の番号が 1 つの面） ---------- */
export interface Tex {
  /** 横 x・縦 y（表の範囲の座標）の色。範囲の外は端の色 */
  at(x: number, y: number): RGB;
}
/** 範囲 (x0, y0, w, h) を sc 倍の細かさで持つ表。paint はキャンバスに描くか、画素を直に書く */
export function bakeTex(
  x0: number,
  y0: number,
  w: number,
  h: number,
  sc: number,
  paint: (g: CanvasRenderingContext2D) => void,
  pixel?: (x: number, y: number, c: RGB) => void,
): Tex {
  const { cv, g } = sheet(x0, y0, w, h, sc);
  paint(g);
  const W = cv.width,
    H = cv.height,
    d = g.getImageData(0, 0, W, H).data;
  const px = new Float32Array(W * H * 3),
    c: RGB = [0, 0, 0];
  for (let j = 0, i = 0, o = 0; j < H; j++)
    for (let k = 0; k < W; k++, i += 4, o += 3) {
      c[0] = d[i] / 255;
      c[1] = d[i + 1] / 255;
      c[2] = d[i + 2] / 255;
      pixel?.(x0 + (k + 0.5) / sc, y0 + (j + 0.5) / sc, c);
      px[o] = c[0];
      px[o + 1] = c[1];
      px[o + 2] = c[2];
    }
  return {
    at(x, y) {
      let i = Math.floor((x - x0) * sc),
        j = Math.floor((y - y0) * sc);
      i = i < 0 ? 0 : i >= W ? W - 1 : i;
      j = j < 0 ? 0 : j >= H ? H - 1 : j;
      const o = (j * W + i) * 3;
      return [px[o], px[o + 1], px[o + 2]];
    },
  };
}
function sheet(x0: number, y0: number, w: number, h: number, sc: number) {
  const cv = document.createElement('canvas');
  cv.width = Math.ceil(w * sc);
  cv.height = Math.ceil(h * sc);
  const g = cv.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
  g.setTransform(sc, 0, 0, sc, -x0 * sc, -y0 * sc);
  return { cv, g };
}

/* ---------- 部品の番号と色を持つ層 ---------- */
type Pt = readonly [number, number];
type Fill = string | CanvasGradient | CanvasPattern;
/** 部品の番号を、混ざったときに見分けられる色にする */
const code = (id: number): [number, number, number] => [id, (id * 97) & 255, (id * 193 + 11) & 255];

/** 層に描く道具。part は番号と色の両方に、tint は色だけに描く */
export class Painter {
  constructor(
    readonly g: CanvasRenderingContext2D,
    private m: CanvasRenderingContext2D,
  ) {}
  /** 頂点の並びを閉じた道筋にする */
  poly(pts: readonly Pt[]): Path2D {
    const p = new Path2D();
    pts.forEach(([x, y], i) => {
      if (i) p.lineTo(x, y);
      else p.moveTo(x, y);
    });
    p.closePath();
    return p;
  }
  part(id: number, path: Path2D | readonly Pt[], paint: Fill): Path2D {
    const p = path instanceof Path2D ? path : this.poly(path);
    this.g.fillStyle = paint;
    this.g.fill(p);
    this.m.fillStyle = `rgb(${code(id).join(' ')})`;
    this.m.fill(p);
    return p;
  }
  line(
    id: number,
    w: number,
    path: Path2D | readonly Pt[],
    paint: Fill,
    dash: number[] = [],
    cap: CanvasLineCap = 'butt',
  ): void {
    let p: Path2D;
    if (path instanceof Path2D) p = path;
    else {
      p = new Path2D();
      path.forEach(([x, y], i) => {
        if (i) p.lineTo(x, y);
        else p.moveTo(x, y);
      });
    }
    for (const [c, s] of [
      [this.g, paint],
      [this.m, `rgb(${code(id).join(' ')})`],
    ] as const) {
      c.lineWidth = w;
      c.strokeStyle = s;
      c.lineCap = cap;
      c.setLineDash(dash);
      c.stroke(p);
      c.setLineDash([]);
    }
  }
  /** 描いた所の上だけに色を重ねる。clip を渡すとその形の中だけ */
  tint(
    clip: Path2D | null,
    f: (g: CanvasRenderingContext2D) => void,
    op: GlobalCompositeOperation = 'source-atop',
  ): void {
    const g = this.g;
    g.save();
    if (clip) g.clip(clip);
    g.globalCompositeOperation = op;
    f(g);
    g.restore();
  }
  /** 番号と色の両方を、形の中だけに描くようにする。unclip で戻す */
  clip(path: Path2D): void {
    for (const c of [this.g, this.m]) {
      c.save();
      c.clip(path);
    }
  }
  unclip(): void {
    this.g.restore();
    this.m.restore();
  }
  /** 2 点を結ぶ向きの色の移り変わり */
  lin(x0: number, y0: number, x1: number, y1: number, ...stops: [number, string][]): CanvasGradient {
    const l = this.g.createLinearGradient(x0, y0, x1, y1);
    for (const [o, c] of stops) l.addColorStop(o, c);
    return l;
  }
  rad(x: number, y: number, r: number, ...stops: [number, string][]): CanvasGradient {
    const l = this.g.createRadialGradient(x, y, 0, x, y, r);
    for (const [o, c] of stops) l.addColorStop(o, c);
    return l;
  }
  /** 番号の側の文字や回した形のために、両方のキャンバスへ同じ操作をする */
  both(id: number, paint: Fill, f: (g: CanvasRenderingContext2D) => void): void {
    for (const [c, s] of [
      [this.g, paint],
      [this.m, `rgb(${code(id).join(' ')})`],
    ] as const) {
      c.save();
      c.fillStyle = s;
      c.strokeStyle = s;
      f(c);
      c.restore();
    }
  }
}

export interface Layer {
  /** 部品の番号（何もない所と範囲の外は 0） */
  id(x: number, y: number): number;
  /** 番号 id の部品の (x, y) の色。縁で部品の外に出た点は、近くの同じ部品の色 */
  color(id: number, x: number, y: number): RGB;
}
/** 範囲 (x0, y0, w, h) を sc 倍の細かさで描いた層 */
export function bakeLayer(x0: number, y0: number, w: number, h: number, sc: number, draw: (p: Painter) => void): Layer {
  const a = sheet(x0, y0, w, h, sc),
    b = sheet(x0, y0, w, h, sc);
  draw(new Painter(a.g, b.g));
  const W = a.cv.width,
    H = a.cv.height,
    px = a.g.getImageData(0, 0, W, H).data,
    d = b.g.getImageData(0, 0, W, H).data,
    ids = new Uint8Array(W * H),
    sum = new Float64Array(256 * 4);
  /* 縁で混ざった画素（番号の色と合わない所）は、左か上の画素の番号にする */
  for (let i = 0, o = 0; i < W * H; i++, o += 4) {
    if (d[o + 3] < 128) continue;
    const r = d[o];
    if (d[o + 1] === ((r * 97) & 255) && d[o + 2] === ((r * 193 + 11) & 255)) {
      ids[i] = r;
      const s = r * 4;
      sum[s] += px[o];
      sum[s + 1] += px[o + 1];
      sum[s + 2] += px[o + 2];
      sum[s + 3]++;
    } else ids[i] = 255;
  }
  for (let i = 0; i < W * H; i++) if (ids[i] === 255) ids[i] = ids[i - 1] || (i >= W ? ids[i - W] : 0) || 255;
  for (let i = W * H - 1; i >= 0; i--)
    if (ids[i] === 255) {
      const v = ids[i + 1] || ids[i + W] || 0;
      ids[i] = v === 255 ? 0 : v;
    }
  /* 番号の側だけに残った縁の画素（色の側は透けている）は外す。使われなかった番号も同じ */
  for (let i = 0; i < W * H; i++) if (ids[i] && (px[i * 4 + 3] < 128 || !sum[ids[i] * 4 + 3])) ids[i] = 0;
  const mean = Array.from({ length: 256 }, (_, k): RGB => {
    const n = Math.max(1, sum[k * 4 + 3]) * 255;
    return [sum[k * 4] / n, sum[k * 4 + 1] / n, sum[k * 4 + 2] / n];
  });
  /* 番号は色の表の透明度の所に入れ、1 回の参照で番号と色が読めるようにする */
  for (let i = 0; i < W * H; i++) px[i * 4 + 3] = ids[i];
  /** 半径 0.3・0.6・0.9 の輪の 8 方向の、表の中でのずれ */
  const near = [0.3, 0.6, 0.9].flatMap((r) =>
    AROUND.map(([dx, dy]) => (Math.round(dy * r * sc) * W + Math.round(dx * r * sc)) * 4),
  );
  const idx = (x: number, y: number) => {
    const i = Math.floor((x - x0) * sc),
      j = Math.floor((y - y0) * sc);
    return i < 0 || j < 0 || i >= W || j >= H ? -1 : j * W + i;
  };
  return {
    id(x, y) {
      const i = idx(x, y);
      return i < 0 ? 0 : px[i * 4 + 3];
    },
    color(id, x, y) {
      const i = idx(x, y);
      if (i < 0) return [...mean[id]];
      let o = i * 4;
      if (px[o + 3] !== id) {
        /* 近い輪から順に、同じ番号の画素を探す（表の外は undefined で、番号と一致しない） */
        let k = 0;
        while (k < near.length && px[o + near[k] + 3] !== id) k++;
        if (k === near.length) return [...mean[id]];
        o += near[k];
      }
      return [px[o] / 255, px[o + 1] / 255, px[o + 2] / 255];
    },
  };
}
const AROUND: readonly Pt[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [0.7, 0.7],
  [-0.7, 0.7],
  [0.7, -0.7],
  [-0.7, -0.7],
];
