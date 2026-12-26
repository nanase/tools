/**
 * 文の声の高さ（DOM に依存しない）。藤崎・広瀬 (1984) の生成過程モデル: 句の始まりで上がってゆっくり下がる動きと、
 * アクセントの高い所の階段を、対数の高さで足し合わせる。値の範囲は同じ論文の表 2
 */
import { type Mora, VLESS } from './kana';

const ALPHA = 3,
  BETA = 20,
  GAMMA = 0.9;
/** 句の指令への応答（t = 1/α で最大） */
const Gp = (t: number): number => (t > 0 ? ALPHA * ALPHA * t * Math.exp(-ALPHA * t) : 0);
/** アクセントの指令への応答 */
const Ga = (t: number): number => (t > 0 ? Math.min(GAMMA, 1 - (1 + BETA * t) * Math.exp(-BETA * t)) : 0);
/** 指定した高さに対する、いちばん低い所の割合。文のあいだの平均が、指定した高さに近くなるように決めた */
const FLOOR = 0.65;

export class Pitch {
  private readonly ph: { t: number; a: number }[] = [];
  private readonly ac: { a: number; t0: number; t1: number }[] = [];
  /** 子音と母音ごとの小さな上下 */
  private readonly dip: { t: number; w: number; a: number }[] = [];
  /** 文の始まりと終わり */
  private readonly span: { a: number; b: number }[] = [];
  constructor(
    list: readonly Mora[],
    at: readonly number[],
    private readonly f0: number,
  ) {
    let fall = 1,
      since = 0,
      a = -1;
    list.forEach((m, i) => {
      const t = at[i],
        e = at[i + 1],
        next = list[i + 1];
      if (m.v === '-') return;
      if (!i || list[i - 1].v === '-') {
        /* 休みのあと: 声の 0.2 秒前に句の指令。文の途中の休みのあとは小さい */
        const mid = i > 0 && list[i - 1].rest < 2;
        this.ph.push({ t: t - 0.2, a: mid ? 0.3 : 0.45 });
        this.span.push({ a: t, b: t });
        if (!mid) fall = 1;
        else fall = 0.9;
        since = 0;
      } else if (m.br && since >= 9) {
        /* 長い文では、語の切れ目で少し立て直す */
        this.ph.push({ t: t - 0.15, a: 0.18 });
        since = 0;
      }
      since++;
      this.span[this.span.length - 1].b = e;
      if (m.hi && (a < 0 || m.br)) {
        if (a >= 0) this.rise(at[a], t, false, fall);
        a = i;
      }
      if (m.hi && !(next?.hi && next.v !== '-')) {
        /* 次が低い拍なら下がり目がある。下がり目のあとは、次の語の山が低くなる */
        const drop = !!next && next.v !== '-';
        this.rise(at[a], e, drop, fall);
        if (drop) fall *= 0.8;
        a = -1;
      }
      if (m.ask) this.ac.push({ a: 0.62, t0: t + (e - t) * 0.25, t1: e + 0.12 });
      else if (!next || (next.v === '-' && next.rest > 2)) this.ph.push({ t: e - 0.12, a: -0.3 });
      /* 声を使う閉じる子音では下がり、声を使わない子音のあとは少し高く始まる。「い」「う」は高く「あ」は低い */
      if ('bdgzZ'.includes(m.c) && m.c) this.dip.push({ t: t + 0.03, w: 0.03, a: -0.05 });
      else if (VLESS.has(m.c)) this.dip.push({ t: t + 0.08, w: 0.035, a: 0.03 });
      const v = m.v === 'i' || m.v === 'u' ? 0.02 : m.v === 'a' ? -0.02 : 0;
      if (v) this.dip.push({ t: (t + e) / 2, w: (e - t) / 2.5, a: v });
    });
  }
  /** 高い拍の続き */
  private rise(t0: number, t1: number, drop: boolean, fall: number): void {
    this.ac.push({ a: (drop ? 0.5 : 0.3) * fall, t0: t0 - 0.06, t1: t1 - 0.05 });
  }
  /** 高さ [Hz]。lift はアクセントの山の高さ（0〜1）、tail は文の終わりへの近さ（0〜1） */
  at(t: number): { f: number; lift: number; tail: number } {
    let y = 0,
      up = 0;
    for (const p of this.ph) y += p.a * Gp(t - p.t);
    for (const c of this.ac) up += c.a * (Ga(t - c.t0) - Ga(t - c.t1));
    for (const d of this.dip) y += d.a * Math.exp(-(((t - d.t) / d.w) ** 2));
    let tail = 0;
    for (const s of this.span)
      if (t > s.a - 0.05)
        tail =
          0.45 * Math.min(1, Math.max(0, (t - s.a) / Math.max(0.6, s.b - s.a))) +
          0.55 * Math.min(1, Math.max(0, 1 - (s.b - t) / 0.22));
    return { f: this.f0 * FLOOR * Math.exp(y + up), lift: Math.min(1, up / 0.45), tail };
  }
}
