import { nn, type Part, Song, type SongMeta } from './lib';

export const meta: SongMeta = {
  id: 'baroque',
  name: '鍵盤と弦の協奏曲',
  genre: 'バロック（合奏協奏曲風）',
  credit:
    'このページのために作った 8 パートの曲です（ハープシコードの独奏・ハープシコードの通奏低音・ヴァイオリン 1・ヴァイオリン 2・ヴィオラ・チェロ・コントラバス・ピッツィカートストリングス）。',
};

/** 和音（調の主音・音階・根音の度数・転回・7 の和音か） */
interface Ch {
  b: number;
  d: number;
  t: number;
  sc: readonly number[];
  root: number;
  inv: number;
  sev: boolean;
}
type Mel = readonly (readonly [number | null, number])[];
interface St {
  /** 最後の音 */
  m: number;
  /** 分散和音の中心 */
  c: number;
  dir: number;
  lo: number;
  hi: number;
}

const MAJ = [0, 2, 4, 5, 7, 9, 11],
  NAT = [0, 2, 3, 5, 7, 8, 10],
  MEL = [0, 2, 3, 5, 7, 9, 11],
  ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'],
  FIG: Record<string, readonly [number, boolean]> = {
    '': [0, false],
    '6': [1, false],
    '64': [2, false],
    '7': [0, true],
    '65': [1, true],
    '43': [2, true],
    '42': [3, true],
  };
const mod = (a: number, n: number) => ((a % n) + n) % n;

/** 和声の列を読む: '[D] I:4 V I | [Bm] iv V7'。長さの既定は 2 拍。短調の V と vii は旋律的短音階 */
function prog(src: string, b0: number): Ch[] {
  const out: Ch[] = [];
  let b = b0,
    t = 2,
    minor = false;
  for (const tok of src.split(/[\s|]+/).filter(Boolean)) {
    const k = /^\[([A-G][#b]?)(m?)\]$/.exec(tok);
    if (k) {
      t = nn(`${k[1]}4`) % 12;
      minor = k[2] === 'm';
      continue;
    }
    const c = /^([ivIV]+)[°ø]?(\d*)(?::([\d.]+))?$/.exec(tok);
    if (!c) throw new Error(`和音が読めません: ${tok}`);
    const [inv, sev] = FIG[c[2]],
      d = c[3] ? Number(c[3]) : 2,
      sc = !minor ? MAJ : c[1] === 'V' || c[1] === 'vii' ? MEL : NAT;
    out.push({ b, d, t, sc, root: ROMAN.indexOf(c[1].toUpperCase()), inv, sev });
    b += d;
  }
  return out;
}

const pcOf = (c: Ch, deg: number) => (c.t + c.sc[mod(deg, 7)]) % 12;
const tones = (c: Ch) => {
  const r = [0, 2, 4].map((i) => pcOf(c, c.root + i));
  if (c.sev) r.push(pcOf(c, c.root + 6));
  return r;
};
const bassPc = (c: Ch) => tones(c)[c.inv];
/** その音名で x にいちばん近い音 */
const near = (pc: number, x: number) => {
  const lo = x - mod(x - pc, 12);
  return x - lo <= 6 ? lo : lo + 12;
};
const degMidi = (c: Ch, ref: number, deg: number) => ref + c.sc[mod(deg, 7)] + 12 * Math.floor(deg / 7);
const inSc = (c: Ch, m: number) => c.sc.includes(mod(m - c.t, 12));
const step = (c: Ch, m: number, dir: number) => {
  let x = m + dir;
  while (!inSc(c, x)) x += dir;
  return x;
};
const ctStep = (c: Ch, m: number, dir: number) => {
  const ts = tones(c);
  let x = m + dir;
  while (!ts.includes(mod(x, 12))) x += dir;
  return x;
};
const ctNear = (c: Ch, x: number) => {
  let best = 0,
    bd = Infinity;
  for (const pc of tones(c)) {
    const m = near(pc, x);
    if (Math.abs(m - x) < bd) {
      bd = Math.abs(m - x);
      best = m;
    }
  }
  return best;
};
const on = (x: number, g: number) => Math.abs(x / g - Math.round(x / g)) < 1e-6;
/** 拍の強弱 */
const acc = (b: number) => (on(b, 4) ? 8 : on(b, 2) ? 4 : on(b, 1) ? 0 : on(b, 0.5) ? -4 : -8);

/** パートと書いた音（ほかの声部から今の音を引くため） */
class V {
  readonly ns: { b: number; m: number }[] = [];
  constructor(readonly p: Part) {}
  n(b: number, d: number, m: number, v: number, sep = 0.92): void {
    this.ns.push({ b, m });
    this.p.note(b, d * sep, m, v + acc(b));
  }
  at(b: number): number | undefined {
    let r: number | undefined,
      rb = -Infinity;
    for (const x of this.ns)
      if (x.b <= b + 1e-6 && x.b >= rb) {
        rb = x.b;
        r = x.m;
      }
    return r;
  }
}

const HEAD: Mel = [
  [0, 1],
  [2, 0.5],
  [4, 0.5],
  [7, 1],
  [6, 0.25],
  [5, 0.25],
  [4, 0.25],
  [3, 0.25],
  [1, 0.5],
  [4, 0.5],
  [6, 0.5],
  [4, 0.5],
  [7, 1],
  [null, 1],
];
/** 主題の反行（属音を軸に） */
const INV: Mel = [
  [4, 1],
  [2, 0.5],
  [0, 0.5],
  [-3, 1],
  [-2, 0.25],
  [-1, 0.25],
  [0, 0.25],
  [1, 0.25],
  [1, 0.5],
  [-1, 0.5],
  [-3, 0.5],
  [-1, 0.5],
  [0, 1],
  [null, 1],
];
/** 5 度下行のゼクエンツ（掛留の線 5 5 4 4 3 3 を 16 分音符で飾る） */
const FORT: Mel = [5, 5, 4, 4, 3, 3].flatMap(
  (x) =>
    [
      [x, 0.25],
      [x + 1, 0.25],
      [x, 0.25],
      [x - 1, 0.25],
      [x - 2, 0.5],
      [x, 0.5],
    ] as const,
);
const EP8: Mel = [
  ...[2, 4, 7, 4, 2, 4, 7, 4].map((x) => [x, 0.25] as const),
  ...[3, 5, 7, 5, 3, 5, 7, 5].map((x) => [x, 0.25] as const),
];
const EP9: Mel = [
  [8, 0.5],
  [7, 0.25],
  [6, 0.25],
  [5, 0.5],
  [3, 0.5],
  ...[8, 9, 8, 9, 8, 9, 8, 6].map((x) => [x, 0.25] as const),
];
const END: Mel = [
  [7, 1],
  [null, 3],
];

export default function build(): Uint8Array {
  const BPM = 108;
  const s = new Song('Concerto with Ritornelli', BPM, { seed: 11 });
  s.jitter = 0.008;
  s.vj = 5;
  const v1 = new V(s.part('Violin I', 0, 40, 112, 38)),
    v2 = new V(s.part('Violin II', 1, 40, 106, 52)),
    va = new V(s.part('Viola', 2, 41, 106, 78)),
    vc = new V(s.part('Cello', 3, 42, 116, 88)),
    cb = new V(s.part('Contrabass', 4, 43, 104, 74)),
    so = new V(s.part('Harpsichord Solo', 5, 6, 96, 62)),
    bc = new V(s.part('Continuo', 6, 6, 66, 70)),
    pz = new V(s.part('Pizzicato', 7, 45, 112, 58));

  const H: Ch[] = [];
  const add = (src: string, b0: number) => {
    const cs = prog(src, b0);
    H.push(...cs);
    const last = cs[cs.length - 1];
    return last.b + last.d;
  };
  const at = (b: number): Ch => {
    let r = H[0];
    for (const c of H) if (c.b <= b + 1e-6) r = c;
    return r;
  };
  const segs = (b0: number, b1: number) =>
    H.filter((c) => c.b < b1 - 1e-6 && c.b + c.d > b0 + 1e-6).map((c) => ({
      c,
      s: Math.max(c.b, b0),
      e: Math.min(c.b + c.d, b1),
    }));

  /** 度数で書いた旋律 */
  const mel = (v: V, b0: number, ref: number, items: Mel, vel: number, sep = 0.95) => {
    let b = b0;
    for (const [g, d] of items) {
      if (g !== null) v.n(b, d, degMidi(at(b), ref, g), vel, sep);
      b += d;
    }
    return b;
  };
  /** 音名で書いた旋律 */
  const abs = (v: V, b0: number, items: readonly (readonly [string | null, number])[], vel: number, sep = 0.97) => {
    let b = b0;
    for (const [g, d] of items) {
      if (g !== null) v.n(b, d, nn(g), vel, sep);
      b += d;
    }
    return b;
  };
  /** 和音の音から、前の音に近く、上の声部より下の音を選ぶ内声 */
  const harm = (
    v: V,
    b0: number,
    b1: number,
    rh: readonly number[],
    lo: number,
    hi: number,
    vel: number,
    above?: V,
  ) => {
    let prev = v.at(b0 - 1e-3) ?? (lo + hi) / 2,
      i = 0;
    for (let b = b0; b < b1 - 1e-6; ) {
      const d = Math.min(rh[i++ % rh.length], b1 - b),
        c = at(b),
        up = above?.at(b),
        bp = bassPc(c),
        ts = tones(c);
      let best = prev,
        bcost = Infinity;
      for (const pc of ts)
        for (let m = lo + mod(pc - lo, 12); m <= hi; m += 12) {
          let cost = Math.abs(m - prev);
          if (up !== undefined) {
            if (m > up - 3) cost += 20;
            if (mod(m - up, 12) === 0) cost += 5;
            if (m < up - 12) cost += 4;
          }
          if (pc === bp) cost += 3;
          if (cost < bcost) {
            bcost = cost;
            best = m;
          }
        }
      v.n(b, d, best, vel, 0.95);
      prev = best;
      b += d;
    }
  };
  /** 低音（drum 8 分の連打・oct 8 分の 8 度・walk 4 分の歩み・beat 拍頭だけ・half 伸ばす） */
  const bass = (v: V, b0: number, b1: number, kind: string, lo: number, hi: number, vel: number, pedal?: number) => {
    let prev = v.at(b0 - 1e-3) ?? Math.round((lo + hi) / 2);
    for (const { c, s: s0, e } of segs(b0, b1)) {
      let m = near(pedal ?? bassPc(c), prev);
      while (m < lo) m += 12;
      while (m > hi) m -= 12;
      if (kind === 'drum') for (let t = s0; t < e - 1e-6; t += 0.5) v.n(t, 0.5, m, vel);
      else if (kind === 'oct') {
        let k = 0;
        for (let t = s0; t < e - 1e-6; t += 0.5) v.n(t, 0.5, k++ % 2 ? (m + 12 <= hi + 5 ? m + 12 : m - 12) : m, vel);
      } else if (kind === 'walk') {
        let x = m;
        for (let t = s0; t < e - 1e-6; t += 1) {
          if (t > s0 && t + 1 >= e - 1e-6 && pedal === undefined) {
            const nx = at(e),
              nb = near(bassPc(nx), x);
            x = nb === m ? ctStep(c, m, 1) : step(nx, nb, nb > m ? -1 : 1);
            if (x === m) x = ctStep(c, m, -1);
          } else if (t > s0) x = ctStep(c, x, 1);
          v.n(t, 1, x, vel);
        }
      } else if (kind === 'beat') {
        v.n(s0, 1, m, vel);
        if (e - s0 >= 4) v.n(s0 + 2, 1, m, vel - 4);
      } else v.n(s0, e - s0, m, vel, 0.97);
      prev = m;
    }
  };
  /** 通奏低音（右手の和音を拍ごとに、左手は低音） */
  let cv = [62, 66, 69];
  const voicing = (c: Ch, lo = 57, hi = 77) => {
    let best = cv,
      bcost = Infinity;
    const ts = tones(c);
    for (let m0 = lo; m0 <= lo + 12; m0++) {
      if (!ts.includes(mod(m0, 12))) continue;
      const v3 = [m0, ctStep(c, m0, 1)];
      v3.push(ctStep(c, v3[1], 1));
      if (v3[2] > hi || !v3.some((x) => mod(x, 12) === ts[1])) continue;
      const cost = v3.reduce((a, x, i) => a + Math.abs(x - cv[i]), 0);
      if (cost < bcost) {
        bcost = cost;
        best = v3;
      }
    }
    cv = best;
    return best;
  };
  const cont = (b0: number, b1: number, vel: number, every = 1) => {
    for (const { c, s: s0, e } of segs(b0, b1)) {
      const vs = voicing(c);
      for (let t = s0; t < e - 1e-6; t += every) for (const m of vs) bc.n(t, every, m, vel, 0.7);
      let m = near(bassPc(c), bc.ns.length ? 45 : 45);
      if (m > 52) m -= 12;
      bc.n(s0, e - s0, m, vel - 2, 0.9);
    }
  };
  /** 独奏の音型（2 拍ずつ） */
  const pat = (name: string, c: Ch, st: St): [number, number][] => {
    const q = 0.25,
      out = (xs: number[]) => xs.map((m) => [m, q] as [number, number]);
    if (name === 'arp' || name === 'arpD' || name === 'trip') {
      const a = [ctNear(c, name === 'arpD' ? st.c + 9 : st.c - 7)];
      const dir = name === 'arpD' ? -1 : 1;
      while (a.length < 5) a.push(ctStep(c, a[a.length - 1], dir));
      st.m = a[4];
      if (name === 'trip') return [a[0], a[1], a[2], a[3], a[2], a[1]].map((m) => [m, 2 / 6]);
      return out([a[0], a[1], a[2], a[3], a[4], a[3], a[2], a[1]]);
    }
    if (name === 'alb') {
      const a = ctNear(c, st.c - 3),
        b = ctStep(c, a, 1),
        d = ctStep(c, b, 1);
      st.m = d;
      return out([a, d, b, d, a, d, b, d]);
    }
    if (name === 'scale') {
      if (st.dir > 0 && st.m + 13 > st.hi) st.dir = -1;
      if (st.dir < 0 && st.m - 13 < st.lo) st.dir = 1;
      const xs = [ctStep(c, st.m, st.dir)];
      while (xs.length < 8) xs.push(step(c, xs[xs.length - 1], st.dir));
      st.m = xs[7];
      return out(xs);
    }
    if (name === 'turn') {
      if (st.dir > 0 && st.m + 8 > st.hi) st.dir = -1;
      if (st.dir < 0 && st.m - 8 < st.lo) st.dir = 1;
      const x = ctNear(c, st.m),
        y = ctStep(c, x, st.dir);
      st.m = y;
      return out([x, step(c, x, 1), x, step(c, x, -1), y, step(c, y, 1), y, step(c, y, -1)]);
    }
    if (name === 'pedal') {
      const p = ctNear(c, st.c + 8),
        l0 = ctStep(c, p, -1),
        l1 = step(c, l0, -1),
        l2 = step(c, l1, -1),
        l3 = step(c, l2, -1);
      st.m = l3;
      return out([l0, p, l1, p, l2, p, l3, p]);
    }
    // neigh: 16 分の回り音と 8 分
    const x = ctNear(c, st.m - 1);
    st.m = x;
    return [
      [x, q],
      [step(c, x, 1), q],
      [x, q],
      [step(c, x, -1), q],
      [ctStep(c, x, -1), 0.5],
      [x, 0.5],
    ];
  };
  const EXP: Record<string, string[]> = { arp: ['arp', 'arpD'] };
  const figs = (v: V, b0: number, bars: readonly string[], st: St, vel: number) => {
    const chunks = bars.flatMap((n) => EXP[n] ?? [n, n]);
    chunks.forEach((name, i) => {
      let b = b0 + i * 2;
      for (const [m, d] of pat(name, at(b), st)) {
        v.n(b, d, m, vel, 1);
        b += d;
      }
    });
    return b0 + chunks.length * 2;
  };
  /** 独奏の左手 */
  const lh = (b0: number, b1: number, vel: number) => {
    let prev = 48;
    for (const { c, s: s0, e } of segs(b0, b1)) {
      let m = near(bassPc(c), prev);
      if (m < 40) m += 12;
      if (m > 57) m -= 12;
      so.n(s0, Math.min(2, e - s0), m, vel, 0.95);
      if (e - s0 >= 4) so.n(s0 + 2, 2, m + 12 <= 60 ? m + 12 : m, vel - 6, 0.95);
      prev = m;
    }
  };
  /** 音階を駆け上がる（16 分） */
  const run = (v: V, b0: number, n: number, m0: number, dir: number, vel: number) => {
    let m = m0;
    for (let i = 0; i < n; i++) {
      v.n(b0 + i * 0.25, 0.25, m, vel + i, 1);
      m = step(at(b0 + i * 0.25), m, dir);
    }
  };
  /** 全員で拍頭を 1 つ打つ */
  const hit = (b: number, ref: number, vel: number) => {
    const c = at(b);
    harm(v2, b, b + 1, [1], 62, 76, vel, v1);
    harm(va, b, b + 1, [1], 55, 67, vel - 4, v2);
    bass(vc, b, b + 1, 'beat', 38, 53, vel);
    bass(cb, b, b + 1, 'beat', 31, 45, vel);
    for (const m of voicing(c)) bc.n(b, 1, m, vel - 6, 0.8);
    bc.n(b, 1, near(c.t, ref - 24), vel - 6, 0.8);
  };

  /** リトルネロ（全奏）。kind: full（反響つき）・short・inv（反行）・final（終わりの前） */
  const rit = (b0: number, key: string, kind: 'full' | 'short' | 'inv' | 'final', ref: number, f: number) => {
    const minor = key.endsWith('m'),
      I = minor ? 'i' : 'I',
      head = `[${key}] ${I}:4 V ${I}`,
      fort = minor ? 'iv VII7 III VI7 ii V7' : 'IV vii7 iii vi7 ii V7';
    let b = b0;
    // 頭（2 小節）: 全員が同じ旋律をオクターブで、または反行と正行を重ねる
    add(head, b);
    if (kind === 'inv') {
      mel(v1, b, ref + 12, INV, f);
      mel(va, b, ref - 12, HEAD, f - 6);
      harm(v2, b, b + 8, [1, 1, 1, 0.5, 0.5], 66, 79, f - 10, v1);
      bass(vc, b, b + 8, 'oct', 38, 55, f - 6);
    } else {
      mel(v1, b, ref, HEAD, f);
      mel(v2, b, ref - 12, HEAD, f - 6);
      harm(va, b, b + 8, [0.5], 52, 67, f - 14, v2);
      bass(vc, b, b + 8, 'drum', 38, 55, f - 6);
    }
    bass(cb, b, b + 8, 'beat', 31, 45, f - 4);
    cont(b, b + 8, f - 16);
    b += 8;
    // 反響（同じ頭を弱く）
    if (kind === 'full' || kind === 'final') {
      const p = f - 30;
      add(head, b);
      mel(v1, b, ref, HEAD, p);
      harm(v2, b, b + 8, [1, 0.5, 0.5], 62, 76, p - 4, v1);
      harm(va, b, b + 8, [1], 52, 67, p - 6, v2);
      bass(vc, b, b + 8, 'beat', 38, 55, p);
      cont(b, b + 8, p - 8, 2);
      b += 8;
    }
    // 紡ぎ出し（5 度下行のゼクエンツ）
    add(`[${key}] ${fort}`, b);
    mel(v1, b, ref, FORT, f - 2);
    harm(v2, b, b + 12, [0.5, 1, 0.5], 64, 79, f - 10, v1);
    harm(va, b, b + 12, [1], 52, 67, f - 14, v2);
    bass(vc, b, b + 12, 'oct', 38, 55, f - 6);
    bass(cb, b, b + 12, 'beat', 31, 45, f - 6);
    cont(b, b + 12, f - 18);
    b += 12;
    // 終止
    if (kind === 'full' || kind === 'final') {
      add(`[${key}] ${minor ? 'i6 iv' : 'I6 IV'}`, b);
      mel(v1, b, ref, EP8, f - 2);
      harm(v2, b, b + 4, [1], 60, 76, f - 10, v1);
      harm(va, b, b + 4, [0.5], 52, 67, f - 14, v2);
      bass(vc, b, b + 4, 'drum', 38, 55, f - 6);
      bass(cb, b, b + 4, 'beat', 31, 45, f - 6);
      cont(b, b + 4, f - 18);
      b += 4;
    }
    add(`[${key}] ii6 V7`, b);
    mel(v1, b, ref, EP9, f);
    harm(v2, b, b + 4, [1, 1, 2], 60, 76, f - 8, v1);
    harm(va, b, b + 4, [1], 52, 67, f - 12, v2);
    bass(vc, b, b + 4, 'walk', 38, 55, f - 4);
    bass(cb, b, b + 4, 'beat', 31, 45, f - 4);
    cont(b, b + 4, f - 16);
    b += 4;
    if (kind !== 'final') {
      add(`[${key}] ${I}:4`, b);
      mel(v1, b, ref, END, f);
      hit(b, ref, f - 4);
      b += 4;
    }
    return b;
  };

  // ---- R1 ニ長調 ----
  let b = rit(0, 'D', 'full', nn('D5'), 98);
  run(so, b - 2, 8, nn('D4'), 1, 70);

  // ---- E1 独奏（ニ長調 → イ長調） ----
  const e1 = b;
  b = add('[D] I:4 | IV V | vi ii | V7 I | I [A] ii6 | V I | IV ii | V vi | ii6 V7 | I64 V7', b);
  figs(
    so,
    e1,
    ['arp', 'arp', 'turn', 'turn', 'scale', 'scale', 'alb', 'alb', 'pedal', 'scale'],
    { m: 74, c: 74, dir: 1, lo: 60, hi: 89 },
    86,
  );
  lh(e1, b, 66);
  bass(vc, e1, e1 + 16, 'beat', 38, 55, 54);
  bass(vc, e1 + 16, e1 + 32, 'walk', 38, 55, 52);
  bass(vc, e1 + 32, b, 'beat', 38, 55, 56);
  harm(v1, e1 + 16, e1 + 32, [2], 66, 79, 50);
  harm(v2, e1 + 16, e1 + 32, [2], 59, 72, 46, v1);

  // ---- R2 イ長調 ----
  b = rit(b, 'A', 'short', nn('A4'), 94);
  run(so, b - 2, 8, nn('A3'), 1, 70);

  // ---- E2 独奏とヴァイオリンの掛け合い（イ長調 → ロ短調） ----
  const e2 = b;
  b = add('[A] I IV | vii iii | vi ii | V I | ii [Bm] V | i iv | VII III | VI ii | i64 V | V7:4', b);
  {
    let x = nn('A5');
    for (let k = 0; k < 8; k++) {
      const t = e2 + k * 2,
        c = at(t);
      x = ctNear(c, x - 1);
      if (k % 2 === 0) {
        const st: St = { m: x + 1, c: x, dir: 1, lo: 60, hi: 90 };
        let tb = t;
        for (const [m, d] of pat('neigh', c, st)) {
          v1.n(tb, d, m, 76, 0.95);
          tb += d;
        }
      } else {
        v1.n(t, 2, ctNear(c, x), 60, 0.97);
        const st: St = { m: x - 11, c: x - 12, dir: 1, lo: 55, hi: 90 };
        let tb = t;
        for (const [m, d] of pat('neigh', c, st)) {
          so.n(tb, d, m, 86, 0.95);
          tb += d;
        }
      }
    }
    lh(e2, e2 + 16, 64);
    harm(v2, e2, e2 + 16, [2], 59, 72, 46, v1);
    bass(vc, e2, e2 + 16, 'walk', 38, 55, 52);
    figs(so, e2 + 16, ['scale', 'scale', 'turn', 'turn', 'pedal', 'arp'], { m: 71, c: 74, dir: 1, lo: 59, hi: 90 }, 88);
    lh(e2 + 16, e2 + 32, 64);
    harm(v1, e2 + 16, e2 + 32, [2], 66, 79, 50);
    harm(v2, e2 + 16, e2 + 32, [2], 59, 72, 46, v1);
    harm(va, e2 + 16, e2 + 32, [4], 52, 65, 44, v2);
    bass(vc, e2 + 16, e2 + 32, 'walk', 38, 55, 52);
    const fs = nn('F#2') % 12;
    bass(vc, e2 + 32, b, 'drum', 38, 55, 58, fs);
    bass(cb, e2 + 32, b, 'beat', 31, 45, 60, fs);
    vc.p.ramp(11, e2 + 32, b, 80, 127, 0.5);
    cb.p.ramp(11, e2 + 32, b, 80, 127, 0.5);
  }

  // ---- R3 ロ短調 ----
  b = rit(b, 'Bm', 'short', nn('B4'), 96);

  // ---- E3 静かな所: 3 連符の独奏・ピッツィカート・ヴァイオリンの歌（ロ短調 → ト長調） ----
  const e3 = b;
  b = add('[Bm] i:4 | iv V | i VI | [G] IV V7 | I vi | ii V | iii vi | IV V | [Em] iv V | i [G] IV | I64 V7 | V7:4', b);
  figs(
    so,
    e3,
    ['trip', 'trip', 'trip', 'trip', 'trip', 'trip', 'trip', 'trip', 'trip', 'scale', 'scale', 'scale'],
    { m: 66, c: 71, dir: 1, lo: 57, hi: 88 },
    72,
  );
  lh(e3, b, 56);
  abs(
    v1,
    e3 + 8,
    [
      ['F#5', 1.5],
      ['E5', 0.5],
      ['D5', 2],
      ['E5', 1.5],
      ['G5', 0.5],
      ['F#5', 1],
      ['A5', 1],
      ['G5', 1.5],
      ['A5', 0.5],
      ['B5', 2],
      ['C6', 1],
      ['B5', 0.5],
      ['A5', 0.5],
      ['F#5', 2],
      ['B5', 1.5],
      ['A5', 0.5],
      ['G5', 2],
      ['E5', 1],
      ['G5', 1],
      ['A5', 1.5],
      ['F#5', 0.5],
      ['E5', 2],
      ['D#5', 1],
      ['F#5', 1],
      ['G5', 1.5],
      ['F#5', 0.5],
      ['E5', 2],
      ['D5', 1.5],
      ['E5', 0.5],
      ['F#5', 2],
    ],
    66,
  );
  harm(v2, e3 + 8, e3 + 44, [2], 57, 71, 46, v1);
  {
    let pv = [55, 59, 62],
      pm = 47;
    for (const { c, s: s0, e } of segs(e3, e3 + 36)) {
      for (let t = s0; t < e - 1e-6; t += 1) {
        if (on(t - s0, 2)) {
          pm = near(on(t - s0, 4) ? bassPc(c) : pcOf(c, c.root + 4), pm);
          if (pm > 52) pm -= 12;
          if (pm < 40) pm += 12;
          pz.n(t, 0.5, pm, 64);
        } else {
          const save = cv;
          cv = pv;
          pv = voicing(c, 53, 69);
          cv = save;
          for (const m of pv) pz.n(t, 0.5, m, 50);
        }
      }
    }
  }
  bass(vc, e3 + 36, b, 'beat', 38, 55, 54);
  harm(va, e3 + 36, b, [2], 52, 65, 46, v2);
  for (const v of [v1, v2, va, vc]) v.p.ramp(11, e3 + 44, b, 90, 127, 0.5);

  // ---- R4 ト長調（主題の反行を上に、正行をヴィオラに） ----
  for (const v of [v1, v2, va, vc]) v.p.cc(b, 11, 127);
  b = rit(b, 'G', 'inv', nn('G4'), 96);
  run(so, b - 2, 8, nn('G4'), 1, 72);

  // ---- E4 独奏の見せ場（ト長調 → ニ長調、属音の保続） ----
  const e4 = b;
  b = add('[G] I V | vi [D] V7 | I IV | ii V | vi iii | IV I6 | ii6 V | V I64 | V7 I64 | V7:4 | V7:4 | V7:4', b);
  figs(
    so,
    e4,
    ['alb', 'alb', 'turn', 'scale', 'scale', 'arp', 'turn', 'scale', 'scale', 'arp', 'pedal', 'scale'],
    { m: 79, c: 74, dir: -1, lo: 57, hi: 93 },
    90,
  );
  lh(e4, e4 + 28, 64);
  bass(vc, e4, e4 + 28, 'walk', 38, 55, 52);
  harm(va, e4, e4 + 28, [2], 52, 65, 44);
  harm(v1, e4 + 16, e4 + 28, [2], 66, 79, 48);
  harm(v2, e4 + 16, e4 + 28, [2], 59, 72, 44, v1);
  const A = nn('A2') % 12;
  bass(vc, e4 + 28, e4 + 36, 'drum', 38, 55, 58, A);
  bass(cb, e4 + 28, e4 + 36, 'beat', 31, 45, 60, A);
  harm(v1, e4 + 28, e4 + 36, [4], 66, 79, 54);
  harm(v2, e4 + 28, e4 + 36, [4], 59, 72, 50, v1);
  harm(va, e4 + 28, e4 + 36, [4], 52, 65, 48, v2);
  for (let t = e4 + 28; t < e4 + 44; t += 4) so.n(t, 4, nn('A2'), 62, 0.98);
  // 最後の小節は全員が 8 分で刻み、強めながらリトルネロへ
  const e4c = e4 + 44;
  ['A4', 'C#5', 'E5', 'G5', 'A5', 'G5', 'E5', 'C#5'].forEach((g, i) => {
    v1.n(e4c + i * 0.5, 0.5, nn(g), 80);
  });
  for (let t = e4c; t < b - 1e-6; t += 0.5) {
    v2.n(t, 0.5, nn('G4'), 76);
    va.n(t, 0.5, nn('C#4'), 74);
  }
  bass(vc, e4c, b, 'drum', 38, 55, 80, A);
  bass(cb, e4c, b, 'drum', 31, 45, 80, A);
  for (const v of [v1, v2, va, vc, cb]) v.p.ramp(11, e4c, b - 0.5, 64, 127, 0.25);

  // ---- R5 ニ長調（終わりのリトルネロ）とコーダ ----
  b = rit(b, 'D', 'final', nn('D5'), 100);
  const cd = b;
  b = add('[D] I:4 | IV V | ii6 V7 | I:4', b);
  const f = 100;
  mel(
    v1,
    cd,
    nn('D5'),
    [
      [7, 1],
      [2, 0.5],
      [4, 0.5],
      [7, 1],
      [6, 0.25],
      [5, 0.25],
      [4, 0.25],
      [3, 0.25],
      ...[5, 6, 7, 8].map((x) => [x, 0.25] as const),
      [10, 0.5],
      [7, 0.5],
      [8, 0.5],
      [6, 0.5],
      [4, 0.5],
      [6, 0.5],
      ...EP9,
      [7, 4],
    ],
    f,
  );
  mel(v2, cd, nn('D4'), HEAD.slice(0, 8), f - 6);
  harm(v2, cd + 4, cd + 12, [1, 1, 0.5, 0.5, 1], 60, 76, f - 8, v1);
  harm(va, cd, cd + 12, [0.5], 52, 67, f - 14, v2);
  bass(vc, cd, cd + 8, 'oct', 38, 55, f - 6);
  bass(vc, cd + 8, cd + 12, 'walk', 38, 55, f - 4);
  bass(cb, cd, cd + 12, 'beat', 31, 45, f - 4);
  cont(cd, cd + 12, f - 18);
  figs(so, cd, ['arp', 'arp'], { m: 74, c: 72, dir: 1, lo: 57, hi: 93 }, 84);
  for (let t = cd + 8; t < cd + 12; t += 1) for (const m of voicing(at(t), 62, 81)) so.n(t, 1, m, 72, 0.6);
  // 最後の主和音（ハープシコードはアルペジオで）
  const z = cd + 12;
  v2.n(z, 4, nn('F#5'), f - 6, 0.98);
  va.n(z, 4, nn('A4'), f - 10, 0.98);
  vc.n(z, 4, nn('D3'), f - 4, 0.98);
  cb.n(z, 4, nn('D2'), f - 4, 0.98);
  ['D2', 'A2', 'D3', 'F#3', 'A3', 'D4', 'F#4', 'A4', 'D5'].forEach((g, i) => {
    so.n(z + i * 0.06, 4 - i * 0.06, nn(g), 80, 0.98);
  });
  ['D3', 'A3', 'D4', 'F#4'].forEach((g) => {
    bc.n(z, 4, nn(g), f - 20, 0.98);
  });
  s.tempoRamp(cd + 8, z + 2, BPM, 70, 0.5);
  return s.bytes();
}
