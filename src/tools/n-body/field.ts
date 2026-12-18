/**
 * 重力場: 等ポテンシャル線（対数の間隔）と重力のベクトル。光の面に描く。
 * 重心を通る z = 一定の面での断面。天体の奥行き（z）と場面の軟化の長さを距離に含める。
 * 質量のある天体が多いときは升目にまとめ（升目の大きさを軟化に足す）、計算に時間がかかるほど描き直しの間隔をあける
 */
import type { PSys } from './scenes';

/** 等ポテンシャル線とベクトルの色（暗い青緑から水色へ） */
const FINK = ['#123038', '#18424e', '#1c5564', '#22697a', '#287e90', '#339aae', '#52c4dd'];

export type FieldMode = 'both' | 'lines' | 'vec';

/** 世界の座標 → 画面の座標 */
export type ToScreen = (wx: number, wy: number) => readonly [number, number];

export interface FieldArgs {
  S: PSys;
  /** 描いている時刻の位置 */
  D: Float64Array;
  w2s: ToScreen;
  /** 倍率 [px / 長さ] */
  s: number;
  W: number;
  H: number;
  mode: FieldMode;
  /** 描き直しの合図（時刻・視点・天体が変わると変わる文字列） */
  key: string;
  frame: number;
}

export class Field {
  private key = '';
  private paths: Path2D[] | null = null;
  private vec: [number, number, number, number, number][] | null = null;
  private f = -99;
  private every = 1;

  /** 次は必ず描き直す */
  dirty(): void {
    this.key = '';
    this.f = -99;
  }

  private sources(a: FieldArgs): [number, number, number, number][] {
    const { S, D, w2s, s, W, H } = a,
      src: [number, number, number, number][] = [];
    let Mt = 0,
      zc = 0;
    for (let q = 0; q < S.nm; q++) {
      const i = S.mi[q];
      Mt += S.m[i];
      zc += S.m[i] * D[3 * i + 2];
    }
    if (!(Mt > 0)) return src;
    zc /= Mt;
    const soft = Math.max(3, Math.sqrt(S.eps2) * s),
      many = S.nm > 150,
      cs = Math.max(40, Math.sqrt((W * H) / 150)),
      bins = new Map<string, [number, number, number, number]>();
    for (let q = 0; q < S.nm; q++) {
      const i = S.mi[q],
        p = w2s(D[3 * i], D[3 * i + 1]),
        f = S.m[i] / Mt,
        z = (D[3 * i + 2] - zc) * s;
      if (!many || f > 0.01) {
        src.push([p[0], p[1], z * z + soft * soft, f]);
        continue;
      }
      /* 升目の番号は x と y の組（図から遠い天体でも別の升目と重ならない） */
      const id = `${Math.floor(p[0] / cs)},${Math.floor(p[1] / cs)}`;
      let b = bins.get(id);
      if (!b) {
        b = [0, 0, 0, 0];
        bins.set(id, b);
      }
      b[0] += p[0] * f;
      b[1] += p[1] * f;
      b[2] += f;
      b[3] += z * z * f;
    }
    for (const [x, y, f, z2] of bins.values()) src.push([x / f, y / f, z2 / f + (cs * cs) / 4 + soft * soft, f]);
    return src;
  }

  private build(a: FieldArgs): void {
    const t0 = performance.now(),
      { W, H, S, s, mode } = a;
    this.key = a.key;
    this.f = a.frame;
    this.paths = null;
    this.vec = null;
    const src = this.sources(a);
    if (src.length) {
      const L0 = (S.L0 || 1) * s;
      if (mode !== 'vec') {
        const step = src.length > 40 ? 10 : 6,
          nx = Math.ceil(W / step) + 1,
          ny = Math.ceil(H / step) + 1,
          val = new Float32Array(nx * ny);
        for (const [x, y, s2, f] of src) {
          const c = f * L0;
          for (let j = 0, k = 0; j < ny; j++) {
            const v = (j * step - y) ** 2 + s2;
            for (let i = 0; i < nx; i++, k++) val[k] += c / Math.sqrt((i * step - x) ** 2 + v);
          }
        }
        const lg = Math.log(1.15),
          NL = 48,
          paths = Array.from({ length: NL }, () => new Path2D());
        for (let k = 0; k < val.length; k++) val[k] = Math.log(Math.max(1e-12, val[k]) / 0.4) / lg;
        /* 升目ごとに線を切る（marching squares） */
        for (let j = 0; j < ny - 1; j++)
          for (let i = 0, k = j * nx; i < nx - 1; i++, k++) {
            const a0 = val[k],
              b0 = val[k + 1],
              c0 = val[k + nx + 1],
              d0 = val[k + nx];
            const lo = Math.max(0, Math.ceil(Math.min(a0, b0, c0, d0))),
              hi = Math.min(NL - 1, Math.max(a0, b0, c0, d0));
            if (lo > hi) continue;
            const x = i * step,
              y = j * step;
            for (let v = lo; v <= hi; v++) {
              const p = paths[v];
              let odd = false;
              const emit = (u: number, w: number): void => {
                if (odd) p.lineTo(u, w);
                else p.moveTo(u, w);
                odd = !odd;
              };
              if (a0 < v !== b0 < v) emit(x + (step * (v - a0)) / (b0 - a0), y);
              if (b0 < v !== c0 < v) emit(x + step, y + (step * (v - b0)) / (c0 - b0));
              if (c0 < v !== d0 < v) emit(x + (step * (v - d0)) / (c0 - d0), y + step);
              if (d0 < v !== a0 < v) emit(x, y + (step * (v - a0)) / (d0 - a0));
            }
          }
        this.paths = paths;
      }
      if (mode !== 'lines') {
        const out: [number, number, number, number, number][] = [];
        for (let x = 16; x < W; x += 32)
          for (let y = 18; y < H; y += 32) {
            let ax = 0,
              ay = 0;
            for (const [sx, sy, s2, f] of src) {
              const dx = sx - x,
                dy = sy - y,
                d = dx * dx + dy * dy + s2,
                g = f / (d * Math.sqrt(d));
              ax += dx * g;
              ay += dy * g;
            }
            const l = Math.hypot(ax, ay);
            if (!(l > 0)) continue;
            const z = Math.atan(l * L0 * L0 * 0.5) * 0.637,
              r = (6 + 15 * z) / l;
            out.push([x - (ax * r) / 2, y - (ay * r) / 2, x + (ax * r) / 2, y + (ay * r) / 2, Math.round(6 * z)]);
          }
        this.vec = out;
      }
    }
    const ms = performance.now() - t0;
    this.every = Math.max(1, Math.min(12, Math.round(ms / 4)));
  }

  draw(g: CanvasRenderingContext2D, a: FieldArgs): void {
    if (this.key !== a.key && a.frame - this.f >= this.every) this.build(a);
    if (this.paths)
      for (let i = 0; i < this.paths.length; i++) {
        const major = i % 4 === 0;
        g.strokeStyle = FINK[Math.max(0, Math.min(6, Math.floor(i / 6) + (major ? 2 : 0)))];
        g.lineWidth = major ? 1.25 : 0.85;
        g.stroke(this.paths[i]);
      }
    if (this.vec) {
      g.lineWidth = 1.15;
      for (const [x0, y0, x1, y1, c] of this.vec) {
        const a0 = Math.atan2(y1 - y0, x1 - x0),
          L = Math.hypot(x1 - x0, y1 - y0);
        g.strokeStyle = FINK[Math.max(1, Math.min(6, c + 1))];
        g.beginPath();
        g.moveTo(x0, y0);
        g.lineTo(x1, y1);
        if (L > 6) {
          const h = Math.min(5, L * 0.4);
          g.moveTo(x1, y1);
          g.lineTo(x1 - h * Math.cos(a0 - 0.45), y1 - h * Math.sin(a0 - 0.45));
          g.moveTo(x1, y1);
          g.lineTo(x1 - h * Math.cos(a0 + 0.45), y1 - h * Math.sin(a0 + 0.45));
        }
        g.stroke();
      }
    }
  }
}
