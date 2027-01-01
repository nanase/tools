/**
 * 電極・ガラス・触れるものの断面の電位を差分法で解く。長さは mm。
 * 横は 0〜72.5、高さは電極の面を 0 として −1〜12。断面は指の軸に沿い、付け根が左、指先が右である。
 * 送信電極を 1 V、受信電極・ディスプレイ・指を 0 V とし、断面に直角な方向には同じ形が続くとみなす。
 * 使うのは電気力線の形と電位の色だけで、画面の数値は model.ts で計算する
 */
import type { Kind } from './model';
import { Relax } from './relax';
import { inner, outer, type Skin, type Span } from './shape';

/** 格子の間隔 */
export const D = 0.125;
export const NX = 580;
export const NY = 104;
/** 電極の面の行 */
export const BASE = 8;
/** カバーガラスの厚さ */
export const GLASS = 0.75;
/** 範囲の中央 */
export const MID = (NX * D) / 2;
/** 電極 1 本分の点の数。送信電極と受信電極が交互に並ぶ */
const PAD = 20;
/** 送信電極と受信電極の 1 組分の点の数 */
const PAIR = PAD * 2;
/** 中央の受信電極の番号 */
const CORE = 14;
/** ガラスの上の面より上にある、初めの行 */
const AIR = BASE + GLASS / D + 1;
/** 比誘電率。下は基板、導体は十分に大きい値とする */
const EPS = { base: 3, glass: 7, metal: 1e4, skin: 1.5, pen: 1.8, water: 79 };

/** 断面にあるもの。x は触れている中心の位置、z はガラスとの距離、dy は断面に直角な向きの、中心から断面までの距離 */
export interface Thing {
  kind: Kind;
  x: number;
  z: number;
  dy: number;
}
const isSkin = (k: Kind): k is Skin => k === 'finger' || k === 'thin' || k === 'thick';

/** 手袋やペンを含む断面。中心から横へ u の位置での、下の面と上の面の高さ（t.z から測る） */
export function hull(t: Thing, u: number): Span | null {
  if (isSkin(t.kind)) return outer(t.kind, t.dy, -u, t.z);
  const a = Math.hypot(u, t.dy);
  return t.kind === 'water' || a > 2 ? null : [a < 0.4 ? 0 : (a - 0.4) * 2.6, 99];
}
/** 手袋の中の、指そのものの断面 */
export const skin = (t: Thing, u: number): Span | null => (isSkin(t.kind) ? inner(t.kind, t.dy, -u, t.z) : null);
/** 水滴の半径と高さ */
export const DROP = 3.2;
const DROP_H = 1.4;
/** 水滴の中心から u の位置での高さ */
export const dome = (u: number): number =>
  Math.abs(u) < DROP ? Math.sqrt(Math.max(0, 1 - (u / DROP) ** 2)) * DROP_H : 0;

/** 点 i にある電極の番号。偶数が受信、奇数が送信。すき間は −1 */
export function pad(i: number): number {
  const r = i % PAD;
  return r < 1 || r > PAD - 2 ? -1 : Math.floor(i / PAD);
}

/** ガラスから下の行を書く。電極の並びは i0 からとする */
function floor(r: Relax, i0: number): void {
  for (let j = 0; j < AIR; j++)
    for (let i = 0; i < r.nx; i++) {
      const k = j * r.nx + i,
        n = j === BASE ? pad(i + i0) : -1;
      r.fix[k] = !j || n >= 0 ? 1 : 0;
      r.e[k] = n >= 0 ? EPS.metal : j <= BASE ? EPS.base : EPS.glass;
      if (r.fix[k]) r.p[k] = n >= 0 ? n % 2 : 0;
    }
}

/**
 * 触れるものがないときの電位。受信電極の中央から隣の送信電極の中央までの 20 点を解く。
 * 両端で左右対称なので、折り返して並べると全体の電位になる
 */
function rest(): Relax {
  const r = new Relax(PAD, NY),
    half = PAD / 2;
  r.e.fill(1);
  floor(r, half);
  for (let j = 1; j < NY; j++)
    for (let i = 0; i < PAD; i++) {
      const k = j * PAD + i,
        wave = Math.cos((Math.PI * (i + 0.5)) / PAD) * Math.exp((-Math.PI * Math.abs(j - BASE)) / PAD);
      if (!r.fix[k]) r.p[k] = 0.5 * (Math.min(1, j / BASE) - wave);
    }
  r.link();
  r.solve(500);
  return r;
}

/** 高さ lo〜lo + D の区間のうち、spans（下の面と上の面の高さ）のどれかが占める割合の最大 */
function cover(spans: readonly Span[], lo: number): number {
  let m = 0;
  for (const [a, b] of spans) m = Math.max(m, Math.min(1, (Math.min(lo + D, b) - Math.max(lo, a)) / D));
  return m;
}

export class Field {
  private readonly r = new Relax(NX, NY);
  /** 電位 */
  readonly p = this.r.p;
  /** 各列の近くにある皮膚の、最も低い高さ（ガラスの面から測る）。電気力線が皮膚から離れていることを調べる */
  readonly low = new Float32Array(NX);
  /** 触れるものがないときに、中央の受信電極へ届く電束 */
  readonly base: number;
  private things: readonly Thing[] = [];

  constructor() {
    const r = rest(),
      half = PAD / 2;
    floor(this.r, 0);
    for (let i = 0; i < NX; i++) {
      const c = (((i - half) % PAIR) + PAIR) % PAIR,
        q = c < PAD ? c : PAIR - 1 - c;
      for (let j = 0; j < NY; j++) this.p[j * NX + i] = r.p[j * PAD + q];
    }
    this.set([]);
    this.base = this.charge();
  }

  /** 電極 n 組（5 mm ごと）だけ横へずらす。早く解き終わるように、電位も一緒に動かす */
  pan(n: number): void {
    const q = this.p.slice(),
      from = Int32Array.from({ length: NX }, (_, i) => {
        const k = i + n * PAIR;
        return k < 0 ? ((k % PAIR) + PAIR) % PAIR : k < NX ? k : NX - PAIR + ((k - NX) % PAIR);
      });
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) this.p[j * NX + i] = q[j * NX + from[i]];
  }

  /** 断面にあるものを置く */
  set(things: readonly Thing[]): void {
    const { e, fix, p } = this.r,
      lows = new Float32Array(NX).fill(1e3);
    this.things = things;
    for (let i = 0; i < NX; i++) {
      const outs: Span[] = [],
        skins: Span[] = [];
      let wet = 0,
        eps = EPS.skin;
      for (const t of things) {
        const u = (i + 0.5) * D - t.x,
          o = hull(t, u),
          s = skin(t, u);
        if (o) outs.push([t.z + o[0], t.z + o[1]]);
        if (o && t.kind === 'pen') eps = EPS.pen;
        if (s) skins.push([t.z + s[0], t.z + s[1]]);
        if (s) lows[i] = Math.min(lows[i], t.z + s[0]);
        if (t.kind === 'water') wet = Math.max(wet, dome(Math.hypot(u, t.dy)));
      }
      for (let j = AIR, k = AIR * NX + i; j < NY; j++, k += NX) {
        const lo = (j - BASE - 1) * D - GLASS;
        fix[k] = 0;
        e[k] = 1;
        if (lo < wet) e[k] += EPS.water * Math.min(1, (wet - lo) / D);
        if (outs.length) e[k] += cover(outs, lo) * eps;
        if (!skins.length) continue;
        const f = cover(skins, lo);
        if (f >= 1) {
          fix[k] = 1;
          p[k] = 0;
          e[k] = EPS.metal;
        } else if (f > 0) e[k] /= Math.max(0.04, 1 - f);
      }
    }
    for (let i = 0; i < NX; i++) {
      let m = 1e3;
      for (let n = Math.max(0, i - 5); n <= Math.min(NX - 1, i + 5); n++) m = Math.min(m, lows[n]);
      this.low[i] = m;
    }
    this.r.link();
  }

  /** n 回繰り返して解く。返す値は Relax.solve と同じ */
  solve(n: number): number {
    return this.r.solve(n);
  }

  /** 中央の受信電極へ届く電束。送信電極との静電容量に比例する */
  charge(): number {
    const { right, up, p } = this.r;
    let q = 0;
    for (let i = CORE * PAD; i < (CORE + 1) * PAD; i++) {
      if (pad(i) !== CORE) continue;
      const k = BASE * NX + i;
      q += up[k] * p[k + NX] + up[k - NX] * p[k - NX];
      if (pad(i - 1) !== CORE) q += right[k - 1] * p[k - 1];
      if (pad(i + 1) !== CORE) q += right[k] * p[k + 1];
    }
    return q;
  }

  /** 皮膚の中にあり、電位を固定している点か */
  inside(i: number, j: number): boolean {
    return j >= AIR && !!this.r.fix[j * NX + i];
  }

  /** 位置 (x, y) の電位。まわりの 4 点から求める */
  at(x: number, y: number): number {
    const u = Math.max(0, Math.min(NX - 1.001, x / D - 0.5)),
      v = Math.max(0, Math.min(NY - 1.001, y / D + BASE)),
      i = Math.floor(u),
      j = Math.floor(v),
      a = u - i,
      b = v - j,
      k = j * NX + i,
      { p } = this;
    return (p[k] * (1 - a) + p[k + 1] * a) * (1 - b) + (p[k + NX] * (1 - a) + p[k + NX + 1] * a) * b;
  }

  /** 送信電極の上の面から、電束が unit ずつになる間隔で電気力線を引く */
  lines(unit: number): Line[] {
    const out: Line[] = [],
      { up, p } = this.r;
    for (let n = 1; n < NX / PAD; n += 2) {
      let q = unit / 2;
      for (let i = n * PAD + 1; i < (n + 1) * PAD - 1; i++) {
        const k = BASE * NX + i,
          f = up[k] * (1 - p[k + NX]);
        let c = 0;
        while (q <= f - c) {
          c += q;
          out.push(trace(this, this.things, (i + Math.min(0.98, c / f)) * D));
          q = unit;
        }
        q -= f - c;
      }
    }
    return out;
  }
}

/** 電気力線。pts は x・y の並び、end は終点で、受信電極（rx）・皮膚（skin）・そのほか（空） */
export interface Line {
  pts: number[];
  end: 'rx' | 'skin' | '';
}
/** 1 歩の長さと、傾きを調べる間隔 */
const STEP = 0.08;
const GAP = 0.06;
/** 皮膚まで、この距離より近づいたら、最も近い点まで引く */
const REACH = 0.32;

/** 格子の粗さで生じる細かい曲がりを、前後 0.6 mm ほどの平均でならす。両端は動かさない */
function calm(p: number[]): number[] {
  const n = p.length / 2,
    out = p.slice();
  for (let i = 1; i < n - 1; i++) {
    const r = Math.min(8, Math.floor(n * 0.05), i, n - 1 - i);
    let x = 0,
      y = 0;
    for (let j = i - r; j <= i + r; j++) {
      x += p[j * 2];
      y += p[j * 2 + 1];
    }
    out[i * 2] = x / (2 * r + 1);
    out[i * 2 + 1] = y / (2 * r + 1);
  }
  return out;
}

/** (x, y) の近くの皮膚の点。届かなければ null、すでに触れていれば同じ位置を返す */
function touch(t: Thing, x: number, y: number): readonly [number, number] | null {
  const v = y - GLASS - t.z,
    q = skin(t, x - t.x);
  if (q && v >= q[0] - 0.03 && v <= q[1] + 0.03) return [x, y];
  let far = REACH,
    to: readonly [number, number] | null = null;
  for (let n = -8; n <= 8; n++) {
    const u = n * 0.04;
    for (const w of skin(t, x - t.x + u) ?? []) {
      const d = Math.hypot(u, w - v);
      if (d >= far) continue;
      far = d;
      to = [x + u, GLASS + t.z + w];
    }
  }
  return to;
}

/** 電極の上の位置 x から、電位の下がる向きへ進む */
function trace(f: Field, things: readonly Thing[], x0: number): Line {
  let x = x0,
    y = 0.07,
    dx = 0,
    dy = 0;
  const pts = [x, 0, x, y];
  const slope = (X: number, Y: number): void => {
    const a = f.at(X - GAP, Y) - f.at(X + GAP, Y),
      b = f.at(X, Y - GAP) - f.at(X, Y + GAP),
      l = Math.hypot(a, b) || 1;
    dx = (a / l) * STEP;
    dy = (b / l) * STEP;
  };
  for (let n = 0; n < 420; n++) {
    slope(x, y);
    slope(x + dx / 2, y + dy / 2);
    x += dx;
    y += dy;
    if (x < 0.05 || x > NX * D - 0.05 || y > (NY - BASE - 1) * D) break;
    pts.push(x, y);
    if (y - GLASS > f.low[Math.min(NX - 1, Math.floor(x / D))] - 0.4)
      for (const t of things) {
        const to = touch(t, x, y);
        if (!to) continue;
        const [a, b] = [x, y];
        if (to[0] !== a || to[1] !== b)
          for (let i = 1; i <= 4; i++) pts.push(a + ((to[0] - a) * i) / 4, b + ((to[1] - b) * i) / 4);
        return { pts: calm(pts), end: 'skin' };
      }
    if (y < 0.04) return { pts: calm(pts), end: pad(Math.floor(x / D)) % 2 === 0 ? 'rx' : '' };
  }
  return { pts, end: '' };
}
