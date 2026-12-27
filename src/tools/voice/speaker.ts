/** 口の動き（plan.ts）を音にする（DOM に依存しない）。声帯の音・息の音・閉じた所が開く瞬間の音を作り、そのときの声道の応答を掛けて足す */
import { gaussOneMinus, random } from '@lib/num/rng';
import { RHO } from './acoustic';
import { Conv, head, NF, RESP, type Spec } from './conv';
import { BREATH, flutter, JITTER, pulse, SHIMMER } from './glottis';
import { type Plan, shapeOf } from './plan';
import { solve } from './solve';
import { N } from './tract';

/** 肺の圧力 [dyn/cm²] */
const PS = 8000;
/** 狭い所での息の速さと、摩擦の音の強さ・場所。式は Stevens (1998)、係数の比は Birkholz (2014) の表 1 */
export function noise(
  a: ArrayLike<number>,
  ag: number,
  nose: number,
): { src: number; g: number; fc: number; h: number } {
  let j = 24,
    top = 9;
  for (let i = 24; i < N; i++)
    if (a[i] < top) {
      top = a[i];
      j = i;
    }
  const by = nose * 0.9,
    ac = top + by,
    U = Math.sqrt((2 * PS) / RHO) * ((ag * ac) / Math.hypot(ag, ac)),
    vc = ((U / ac) * top) / Math.max(1e-3, top),
    vg = U / ag;
  /* 狭い所の出口。歯（39 番のあたり）より奥で 2 cm 以内なら、歯に当たって強く鳴る */
  let e = j;
  while (e < N - 1 && a[e + 1] < top + 0.2) e++;
  const teeth = 40,
    near = e <= teeth && teeth - e < 6,
    lips = e >= 42 && j >= 41,
    G = lips ? 2.2 : near || j >= 38 ? 10 : 5,
    src = lips ? N - 1 : near ? teeth + 1 : Math.min(N - 1, e + 1),
    d = Math.sqrt((4 * Math.max(top, 0.02)) / Math.PI);
  return {
    src,
    g: top < 1 && top > 3e-4 && by < 0.1 ? G * (vc / 4000) ** 3 * Math.sqrt(top) : 0,
    fc: lips ? 6000 : Math.max(1200, (0.15 * vc) / d),
    h: ag > 0.065 ? 0.5 * (vg / 4000) ** 3 * Math.sqrt(ag - 0.06) : 0,
  };
}
/** 動きを計算し直す間隔 [サンプル] */
const HOP = 240;
/** 摩擦と息の音の大きさ（声との比。母音「あ」と「し」「す」の差が実際の声に近くなるように決めた） */
const MIX = { fric: 1.5e-4, asp: 1.5e-3, pop: 1.5e-3 };
/** 高さが 2 倍になると、声が何倍になるか（2 のべき） */
const EFFORT = 0.9;
/** 1 つの文を、先頭から少しずつ音にする */
export class Speaker {
  readonly length: number;
  done = 0;
  private readonly out: Float32Array;
  private next = 0;
  private pop = 0;
  private readonly cv: Conv;
  /** 応答を計算する点の数（10 kHz まで） */
  private readonly K: number;
  constructor(
    readonly plan: Plan,
    private readonly fs = 48000,
    private readonly rnd: () => number = random,
  ) {
    this.length = Math.ceil(plan.end * fs);
    this.out = new Float32Array(this.length + NF);
    this.K = Math.floor((10000 / fs) * RESP);
    this.cv = new Conv(fs);
  }
  /** 次の n サンプルまでを作る。返り値は、もう変わらない所までの音 */
  run(n: number): Float32Array {
    const { fs, plan: P, rnd, cv, out } = this,
      spread = (h: Float32Array, g: (f: number) => number = () => 1): Spec => cv.spread(h, 0.8, (x) => head(x) * g(x)),
      from = this.done,
      to = Math.min(this.length, from + n);
    for (let s = from; s < to; s += HOP) {
      const p = P.pose(s / fs),
        { a, len } = shapeOf(p, P.o.len),
        w = noise(a, p.ag, p.nose),
        wh = P.o.whisper,
        r = solve({ a, len, nose: p.nose * 0.9, ag: p.ag, src: w.src }, fs / RESP, this.K);
      /* 声 */
      if (p.amp > 0.001 && !wh) {
        const min = Math.min(...a.slice(24)),
          shut = Math.max(0, 1 - min / 0.12) * (1 - p.nose),
          h = r.v;
        /* 閉じている間も、声の低い成分は喉の壁を通して小さく聞こえる */
        if (shut > 0)
          for (let k = 1; k < 40; k++) {
            const x = (k * fs) / RESP;
            h[2 * k] += (1.6 * shut) / (1 + (x / 260) ** 4);
          }
        const hv = spread(h);
        /* 声門が少し開いた声（ざ行）は、弱くて高い成分が少ない */
        const br = Math.min(1, Math.max(0, (p.ag - 0.06) / 0.08)),
          amp = p.amp * (1 - 0.55 * br) * (1 - 0.45 * shut) * 10 ** (Math.max(0, 3.6 - p.form.q1) * 0.0225);
        while (this.next < s + HOP) {
          const at = this.next / fs,
            T = fs / (p.f0 * (1 + flutter(at) + JITTER * gaussOneMinus(rnd))),
            off = this.next - s,
            rd = Math.min(2.6, p.rd + 0.9 * br),
            q = pulse(rd),
            nz = BREATH * (0.35 + rd * rd * 0.65);
          /* 声門が開いている間は、息の雑音も一緒に出る（Gobl 2006 と同じく、流れに合わせて強くする） */
          for (let i = 0; i < Math.min(RESP, T + HOP + 1); i++) {
            const x = (i - off) / T;
            cv.x[i] = x < 0 || x >= 1 ? 0 : q.d(x) + nz * (0.25 + 0.75 * q.u(x)) * gaussOneMinus(rnd);
          }
          /* 高い声ほど強い。高い声は開閉の回数が多いぶん大きくなるので、その分はそろえる */
          cv.lay(
            hv,
            amp * (p.f0 / P.o.f0) ** EFFORT * Math.sqrt(125 / Math.max(60, p.f0)) * (1 + SHIMMER * gaussOneMinus(rnd)),
            out,
            s,
          );
          this.next += T;
        }
      } else this.next = Math.max(this.next, s + HOP);
      /* 閉じた所が開く瞬間の音: 狭いすき間を抜ける、数 ms の強い息 */
      const pop = P.pops[this.pop];
      if (pop && pop.t * fs < s + HOP) {
        this.pop++;
        const j = Math.round(pop.p.lc) - 1,
          b = a.slice();
        let e = j;
        while (e < N - 1 && a[e] < 0.12) e++;
        for (let i = j - 8; i < N; i++) b[i] = Math.max(b[i], 0.12);
        const q = solve({ a: b, len, nose: 0, ag: 0.05, src: Math.max(j, e) }, fs / RESP, this.K),
          fil = spread(q.s, (x) => (pop.p.lc < 36 ? 2 / (1 + (x / 2600) ** 2) : 1 / Math.sqrt(1 + (x / 5000) ** 2))),
          D = 0.0035 * fs;
        for (let i = 0; i < D * 6; i++) cv.x[i] = (rnd() + rnd() - 1) * 2.4 * Math.min(1, i / 12) * Math.exp(-i / D);
        cv.lay(fil, pop.g * MIX.pop * (pop.p.lc > 42 ? 2 : pop.p.lc > 36 ? 0.6 : 1), out, Math.round(pop.t * fs));
      }
      /* 息の音 */
      const gh = p.air * (w.h + (wh ? 0.5 * p.amp : 0)) * MIX.asp,
        gs =
          p.air *
          w.g *
          Math.max(0.2, ...p.nar.map((q) => q.g * Math.min(1, q.m * 1.5))) *
          MIX.fric *
          (p.amp > 0.5 ? 0.9 : 1);
      if (gh > 1e-9 || gs > 1e-9) {
        const m = new Float32Array(2 * this.K);
        for (let k = 1; k < this.K; k++) {
          const x = (k * fs) / RESP,
            ls = gs / Math.sqrt(1 + (x / w.fc) ** 2),
            lh = gh / Math.sqrt(1 + (x / 6000) ** 2);
          m[2 * k] = r.s[2 * k] * ls + r.h[2 * k] * lh;
          m[2 * k + 1] = r.s[2 * k + 1] * ls + r.h[2 * k + 1] * lh;
        }
        const f = spread(m);
        for (let i = 0; i < 2 * HOP; i++)
          cv.x[i] = (rnd() + rnd() - 1) * 2.4 * (0.5 - 0.5 * Math.cos((Math.PI * i) / HOP));
        cv.lay(f, 1, out, s);
      }
    }
    this.done = to;
    return out.subarray(from, to);
  }
}
