/**
 * 拍の並びから、舌・唇・軟口蓋・声門の動きを作る（DOM に依存しない）。音にするのは speaker.ts、声の高さは pitch.ts、鳴らし分けの記号は ipa.ts。
 * 子音は Story (2005) の重ね合わせ: 母音から母音へ動く形に、狭い所を作る山を掛ける（位置 lc・面積 ac・幅 rc・偏り sc・強さ mc は表 I）
 */
import { looseZ, nasalOf } from './ipa';
import type { Cons, Mora } from './kana';
import { Pitch } from './pitch';
import { area, N, reach } from './tract';
import { type Form, formOf } from './vowels';

export interface Narrow {
  lc: number;
  ac: number;
  rc: number;
  sc: number;
  mc: number;
  /** 舌の形を寄せる先（表 I の q1・q2） */
  q1: number;
  q2: number;
  /** 息の音の強さの補正（1 次元の計算では出ない、息の当たり方の違い）。閉じる子音では、開く瞬間の音の強さ */
  g: number;
}
const n = (q1: number, q2: number, lc: number, ac: number, rc: number, sc: number, mc: number, g = 1): Narrow => ({
  lc,
  ac,
  rc,
  sc,
  mc,
  q1,
  q2,
  g,
});
const PLACE = {
  p: n(-1.5, 0.5, 44, 0, 4, 1, 1.15, 1),
  t: n(-1.5, 2, 39, 0, 6, 1.1, 1.3, 1),
  k: n(0, 0, 30, 0, 6, 1, 1.15, 1),
  m: n(0, -3, 44, 0, 4, 1, 1.15),
  n: n(-1.5, 2, 39, 0, 6, 1.1, 1.3),
  N: n(3, -1, 29, 0, 8, 1.5, 1.6),
  /* に・にゃ の舌（硬口蓋）と、文の終わりの「ん」（口蓋垂） */
  J: n(-4, 1, 35, 0, 8, 1, 1.35),
  U: n(3, -2, 26, 0, 7, 1, 1.5),
  F: n(-3, -1.2, 44, 0.12, 4, 1, 1, 7),
  s: n(0.5, 3.5, 41, 0.07, 9, 0.6, 1, 3.4),
  S: n(-4, 3.5, 36, 0.08, 11, 0.4, 1),
  H: n(-6.5, -1.5, 32, 0.13, 9, 1, 1, 4),
  r: n(0, 1, 39, 0.01, 5, 1, 1),
  w: n(-1, -2, 44, 0.35, 5, 1, 1),
  y: n(-6.6, -2, 32, 0.25, 9, 1, 1),
};
type Pl = keyof typeof PLACE;
interface Kind {
  pl: Pl;
  /** 閉じている（狭い）時間・息がもれて声が出るまでの時間 [ms] */
  hold: number;
  vot: number;
  voiced: boolean;
  nasal?: boolean;
  /** 閉じたあとに続く摩擦の形と時間（つ・ち・じ） */
  next?: Pl;
  fric?: number;
  /** 声門の開き [cm²] */
  ag?: number;
}
/** 時間の合計は、平戸・匂坂 (1990) の表 3.1（朗読、通常の速さ）の音ごとの平均に合わせる */
const K: Record<Exclude<Cons, ''>, Kind> = {
  p: { pl: 'p', hold: 62, vot: 16, voiced: false, ag: 0.13 },
  t: { pl: 't', hold: 53, vot: 20, voiced: false, ag: 0.13 },
  k: { pl: 'k', hold: 52, vot: 30, voiced: false, ag: 0.16 },
  b: { pl: 'p', hold: 50, vot: 0, voiced: true },
  d: { pl: 't', hold: 45, vot: 0, voiced: true },
  g: { pl: 'k', hold: 50, vot: 0, voiced: true },
  s: { pl: 's', hold: 95, vot: 8, voiced: false, ag: 0.26 },
  S: { pl: 'S', hold: 122, vot: 10, voiced: false, ag: 0.26 },
  T: { pl: 't', hold: 48, vot: 8, voiced: false, next: 's', fric: 60, ag: 0.22 },
  C: { pl: 't', hold: 50, vot: 10, voiced: false, next: 'S', fric: 62, ag: 0.22 },
  z: { pl: 't', hold: 28, vot: 0, voiced: true, next: 's', fric: 48, ag: 0.14 },
  Z: { pl: 't', hold: 34, vot: 0, voiced: true, next: 'S', fric: 52, ag: 0.14 },
  h: { pl: 'k', hold: 66, vot: 14, voiced: false, ag: 0.24 },
  H: { pl: 'H', hold: 72, vot: 10, voiced: false, ag: 0.26 },
  F: { pl: 'F', hold: 68, vot: 10, voiced: false, ag: 0.24 },
  m: { pl: 'm', hold: 53, vot: 0, voiced: true, nasal: true },
  n: { pl: 'n', hold: 46, vot: 0, voiced: true, nasal: true },
  r: { pl: 'r', hold: 20, vot: 0, voiced: true },
  y: { pl: 'y', hold: 40, vot: 0, voiced: true },
  w: { pl: 'w', hold: 40, vot: 0, voiced: true },
};
/** 母音の平均の長さ [ms]（同じ表） */
const VOWEL: Record<string, number> = { a: 90, i: 74, u: 51, e: 88, o: 84 };
/** 子音と母音を足した長さのおよその平均。話す速さの 1 拍を、この長さに当てる */
const BASE = 150;
/** 1 拍の長さ（1 で平均）。拍はそろえようとする力が働くので、音ごとの長さの差を 6 割だけ出す */
function weight(m: Mora): number {
  if (m.v === 'Q') return 0.8;
  if (m.v === 'N') return 0.82;
  if (m.long) return 0.86;
  const k = m.c ? K[m.c] : null,
    raw = (k ? k.hold + k.vot + (k.fric ?? 0) : 12) + (m.mute ? 26 : VOWEL[m.v]);
  return 0.4 + (0.6 * raw) / BASE;
}
/** ある時刻の口の状態 */
export interface Pose {
  form: Form;
  /** 狭める山（強さ 0〜1 と形）。2 つまで重なる */
  nar: { m: number; p: Narrow; g: number }[];
  /** 鼻への道の開き 0〜1 と、声門の開き [cm²] */
  nose: number;
  ag: number;
  /** 肺が息を押す強さ（0〜1） */
  air: number;
  /** 声の大きさ 0〜1 と高さ [Hz] */
  amp: number;
  f0: number;
  /** 声帯の音の形 Rd（大きいほど息まじり） */
  rd: number;
  /** 今の拍 */
  i: number;
}
interface Gest {
  p: Narrow;
  a: number;
  b: number;
  up: number;
  dn: number;
  /** 摩擦へ続く破裂（つ・ち・じ） */
  soft?: boolean;
}
const sm = (x: number): number => {
  const y = Math.min(1, Math.max(0, x));
  return y * y * (3 - 2 * y);
};
/** 折れ線（時刻と値）を、なめらかにつないで読む */
class Track {
  private readonly p: [number, number][] = [];
  add(t: number, v: number): void {
    const last = this.p.at(-1);
    this.p.push([last ? Math.max(t, last[0] + 1e-4) : t, v]);
  }
  at(t: number): number {
    const { p } = this;
    if (!p.length || t <= p[0][0]) return p[0]?.[1] ?? 0;
    let i = p.length - 1;
    while (i > 0 && p[i][0] > t) i--;
    const a = p[i],
      b = p[i + 1];
    return b ? a[1] + (b[1] - a[1]) * sm((t - a[0]) / (b[0] - a[0])) : a[1];
  }
}
export interface Voicing {
  /** 文のあいだの平均の高さ [Hz] */
  f0: number;
  len: number;
  rd: number;
  /** 話す速さ（1 で 1 秒に 6 拍） */
  rate: number;
  whisper?: boolean;
}

/** 動きの予定。時刻はすべて秒 */
export class Plan {
  /** 拍の始まり（最後に終わりを足した長さ + 1） */
  readonly at: number[] = [];
  readonly end: number;
  private readonly gest: Gest[] = [];
  /** 閉じた所が開く瞬間（時刻と、はじける音の強さ） */
  readonly pops: { t: number; g: number; p: Narrow }[] = [];
  private readonly vow: { t: number; T: number; f: Form }[] = [];
  private readonly nose = new Track();
  private readonly ag = new Track();
  private readonly amp = new Track();
  /** 肺が息を押す強さ。休みの間は 0 */
  private readonly lung = new Track();
  private readonly pitch: Pitch;
  constructor(
    readonly list: readonly Mora[],
    readonly o: Voicing,
  ) {
    const R = 1 / o.rate,
      MORA = R / 6;
    let t = 0.12;
    this.nose.add(0, 0);
    this.ag.add(0, 0.05);
    this.amp.add(0, 0);
    this.lung.add(0.06, 0);
    this.lung.add(0.1, 1);
    let on = false,
      cur: Form = formOf('a');
    const first = list.find((m) => m.v !== '-');
    if (first && first.v !== 'N' && first.v !== 'Q' && first.v !== '-') cur = first.f ?? formOf(first.v);
    this.vow.push({ t: 0, T: 0.001, f: cur });
    const voice = (at: number, up: boolean, T = 0.014): void => {
      if (up === on) return;
      this.amp.add(at, up ? 0 : 1);
      this.amp.add(at + T, up ? 1 : 0);
      on = up;
    };
    const vowel = (f: Form, at: number, T: number): void => {
      this.vow.push({ t: at, T, f });
      cur = f;
    };
    /** 前後の母音へ少し寄せた、その拍の母音の形（短い拍ほど、目標の形まで届かない） */
    const aim = (i: number): Form => {
      const m = list[i],
        f = m.f ?? formOf(m.v),
        k = 0.09 * Math.min(1.5, 1 / R);
      if (m.f || m.long) return f;
      const o = { ...f };
      for (const [j, w] of [
        [i - 1, 0.7 * k],
        [i + 1, k],
      ] as const) {
        const q = list[j];
        if (!q || !'aiueo'.includes(q.v) || q.v === '-') continue;
        const g = formOf(q.v);
        for (const n of ['q1', 'q2', 'lip'] as const) o[n] += (g[n] - f[n]) * w;
      }
      return o;
    };
    list.forEach((m, i) => {
      const prev = list[i - 1],
        next = list[i + 1],
        held = prev?.v === 'Q' ? this.at[i - 1] : -1,
        last = !next || next.v === '-';
      this.at.push(t);
      if (m.v === '-') {
        voice(t - 0.02, false, 0.09);
        this.ag.add(t, 0.05);
        this.ag.add(t + 0.06, 0.05);
        this.hush(t, t + m.rest * MORA);
        t += m.rest * MORA;
        return;
      }
      /* 休みの前では最後の拍を伸ばす。文の終わりより、文の途中の休みの前のほうが長く伸ばす */
      const T =
        MORA *
        weight(m) *
        (last
          ? m.ask
            ? 1.7
            : !next || next.rest > 2
              ? 1.35
              : 1.5
          : next && (!list[i + 2] || list[i + 2].v === '-') && next.v !== '-'
            ? 1.06
            : 1);
      if (m.v === 'Q') {
        /* 促音: 次の子音の構えのまま待つ。次に閉じる子音がなければ、声門を閉じて声を切る */
        if (last || !next?.c) voice(t - 0.005, false, 0.018);
        t += T;
        return;
      }
      if (m.v === 'N') {
        /* 撥音: 次の子音と同じ所を閉じ、鼻へ抜く。母音や息の音の前では閉じ切らない */
        const s = nasalOf(next),
          pl: Pl = ({ m: 'm', n: 'n', ɲ: 'J', ŋ: 'N', ɰ̃: 'N', ɴ: 'U' } as const)[s],
          half = s === 'ɰ̃';
        this.gest.push({
          p: { ...PLACE[pl], ...(half ? { ac: 0.25, mc: 1, q1: cur.q1, q2: cur.q2 } : {}) },
          a: t + 0.012,
          b: t + T - (half ? 0.02 : 0),
          up: 0.055,
          dn: 0.04,
        });
        this.nose.add(t - 0.06, this.nose.at(9e9));
        this.nose.add(t + 0.02, 1);
        voice(t, true);
        const stay = next && (next.c === 'm' || next.c === 'n');
        if (!stay) {
          this.nose.add(t + T - 0.025, 1);
          this.nose.add(t + T + 0.03, 0);
        }
        t += T;
        return;
      }
      const target = aim(i),
        quiet = !!m.mute;
      if (m.c === '') {
        voice(t, true, 0.05);
        if (!m.long) vowel(target, t - 0.045, 0.11 * Math.min(1.3, R));
        this.ag.add(t, 0.05);
      } else {
        /* 「ざ」「じ」は、母音のあとでは舌を付けずに、すき間のまま鳴らす */
        const loose = looseZ(m, prev),
          k: Kind = loose
            ? { pl: m.c === 'z' ? 's' : 'S', hold: m.c === 'z' ? 72 : 80, vot: 0, voiced: true, ag: 0.15 }
            : m.c === 'n' && (m.pal || m.v === 'i')
              ? { ...K.n, pl: 'J' }
              : K[m.c],
          s = Math.min(1.8, R),
          hold = (k.hold / 1000) * s,
          fr = ((k.fric ?? 0) / 1000) * s,
          vot = (k.vot / 1000) * Math.min(1.3, s),
          a = held >= 0 ? held + 0.02 : t,
          b = t + hold,
          fast = k.pl === 'k' ? 0.036 : k.pl === 'm' ? 0.024 : k.voiced ? 0.032 : 0.022,
          i0 = formOf('i');
        /* 母音の動きは、子音の間に進む */
        if (m.pal || ((m.c === 'S' || m.c === 'C' || m.c === 'Z' || m.c === 'H') && m.v !== 'i') || m.c === 'y') {
          vowel({ q1: i0.q1 * 0.85, q2: i0.q2 * 0.6, lip: (1 + target.lip) / 2 }, t - 0.06, 0.09);
          vowel(target, b + fr + 0.002, 0.08 * s);
        } else vowel(target, t - 0.055, 0.055 + hold + fr + 0.03);
        if (m.c !== 'h') {
          const p = PLACE[k.pl];
          this.gest.push({
            p:
              m.c === 'k' || m.c === 'g'
                ? { ...p, lc: m.v === 'i' || m.pal ? 33 : m.v === 'e' ? 32 : m.v === 'o' || m.v === 'u' ? 28.5 : 30 }
                : p,
            a,
            b,
            up: m.c === 'r' ? 0.022 : 0.042,
            dn: k.next ? 0.012 : m.c === 'y' || m.c === 'w' ? 0.07 * s : m.c === 'r' ? 0.024 : fast,
            soft: !!k.next,
          });
          if (p.ac === 0 && !k.nasal)
            this.pops.push({
              t: b + 0.004,
              g: k.voiced ? 0.55 : k.next ? 0.5 : 1,
              p: this.gest[this.gest.length - 1].p,
            });
          if (k.next) this.gest.push({ p: PLACE[k.next], a: b - 0.004, b: b + fr, up: 0.03, dn: 0.03 });
        }
        if (k.nasal) {
          if (this.nose.at(9e9) < 0.5) {
            this.nose.add(a - 0.035, 0);
            this.nose.add(a + 0.01, 1);
          }
          this.nose.add(b - 0.015, 1);
          this.nose.add(b + 0.028, 0);
        }
        if (k.voiced) {
          if (!on)
            voice(
              m.c === 'm' || m.c === 'n' || m.c === 'y' || m.c === 'w' || m.c === 'r' ? t : t + hold * 0.25,
              true,
              0.03,
            );
          if (k.ag) {
            this.ag.add(loose ? a - 0.02 : b - 0.02, 0.05);
            this.ag.add(loose ? a + 0.012 : b, k.ag);
            this.ag.add(b + fr - 0.01, k.ag);
            this.ag.add(b + fr + 0.02, 0.05);
          }
        } else {
          const g = k.ag ?? 0.15,
            v = b + fr + vot;
          voice(a - 0.012, false, 0.03);
          this.ag.add(a - 0.03, 0.05);
          this.ag.add(Math.min(a + 0.05, b), g);
          if (quiet) this.ag.add(Math.max(v, t + T - 0.02), g);
          else {
            this.ag.add(b + fr * 0.6, g);
            this.ag.add(v + 0.022, 0.05);
            voice(v, true, 0.024);
          }
        }
      }
      t += T;
    });
    voice(t - 0.07, false, 0.14);
    this.ag.add(t - 0.02, this.ag.at(9e9));
    this.ag.add(t + 0.09, 0.07);
    this.hush(t);
    this.at.push(t);
    this.end = t + 0.3;
    this.pitch = new Pitch(list, this.at, o.f0);
  }
  private hush(a: number, b = 0): void {
    this.lung.add(a + 0.02, 1);
    this.lung.add(a + 0.13, 0);
    if (b) {
      this.lung.add(Math.max(a + 0.14, b - 0.08), 0);
      this.lung.add(Math.max(a + 0.16, b - 0.03), 1);
    }
  }
  /** 舌と唇の形。隣の形へ折れずに動くように、前後 14 ms をならす */
  private form(t: number): Form {
    const a = this.vowelAt(t - 0.014),
      b = this.vowelAt(t),
      c = this.vowelAt(t + 0.014),
      m = (n: 'q1' | 'q2' | 'lip'): number => 0.25 * a[n] + 0.5 * b[n] + 0.25 * c[n];
    return { q1: m('q1'), q2: m('q2'), lip: m('lip') };
  }
  /** 同じ拍の並びで長さの違う予定 p の時刻 t が、ここではいつか（文が短くなっていれば、終わりまでに収める） */
  like(p: Plan, t: number): number {
    const i = Math.max(
        0,
        p.at.findLastIndex((x) => x <= t),
      ),
      [a, b] = [p.at[i], p.at[i + 1] ?? p.end],
      [c, d] = [this.at[i] ?? this.end, this.at[i + 1] ?? this.end];
    return Math.min(this.end, Math.max(0, c + ((d - c) * (t - a)) / Math.max(1e-6, b - a)));
  }
  private vowelAt(t: number): Form {
    let f = this.vow[0].f;
    for (const v of this.vow) {
      if (t <= v.t) break;
      const k = sm((t - v.t) / v.T);
      f =
        k >= 1
          ? v.f
          : { q1: f.q1 + (v.f.q1 - f.q1) * k, q2: f.q2 + (v.f.q2 - f.q2) * k, lip: f.lip + (v.f.lip - f.lip) * k };
    }
    return f;
  }
  pose(t: number): Pose {
    const f = this.form(t);
    const nar: Pose['nar'] = [];
    for (const g of this.gest) {
      const m = Math.min(sm((t - g.a + g.up) / g.up), sm((g.b + g.dn - t) / g.dn));
      if (m > 0.001) nar.push({ m, p: g.p, g: g.p.ac < 0.005 ? 0.5 : g.p.g });
    }
    let i = 0;
    while (i < this.list.length - 1 && t >= this.at[i + 1]) i++;
    const amp = this.amp.at(t),
      p = this.pitch.at(t);
    return {
      form: f,
      nar,
      nose: this.nose.at(t),
      ag: this.ag.at(t),
      air: this.lung.at(t),
      amp,
      f0: p.f,
      rd: this.o.rd * (1 + 0.35 * p.tail - 0.3 * p.lift) + 0.7 * (1 - amp),
      i,
    };
  }
}
/** 口の状態から断面積 [cm²] を作る */
export function shapeOf(p: Pose, len: number): { a: Float64Array; len: number; form: Form } {
  const f = { ...p.form };
  /* 子音ごとの舌の形へ少し寄せる。唇の子音では、舌は次の母音のまま動ける */
  for (const { m, p: c } of p.nar) {
    const w = (c.lc > 42 ? 0.06 : 0.3) * m;
    f.q1 += (c.q1 - f.q1) * w;
    f.q2 += (c.q2 - f.q2) * w;
  }
  const s = { ...f, len },
    a = area(s),
    V = a.slice();
  for (const { m, p: c } of p.nar) {
    const j = Math.min(N, Math.max(1, Math.round(c.lc))) - 1,
      d = Math.max(0, 1 - c.ac / Math.max(c.ac + 0.01, V[j])) * c.mc * m,
      rb = c.rc / (1 + c.sc),
      rf = (c.sc * c.rc) / (1 + c.sc);
    for (let i = 0; i < N; i++) {
      const x = i + 1 - c.lc,
        q = x / (x > 0 ? rf : rb);
      a[i] = Math.max(1e-4, a[i] * (1 - Math.min(1, d * Math.exp(-Math.LN2 * q * q))));
    }
  }
  return { a, len: reach(s), form: f };
}
