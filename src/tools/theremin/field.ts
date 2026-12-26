/**
 * 手の位置から音の高さまでの計算。
 * 手とアンテナの静電容量 → 発振の周波数 → 固定の発振との差、の順に求める。長さは cm、静電容量は pF
 */
const E0 = 8.854; /* pF/m */
/** 縦のアンテナ。長さと直径 [cm] */
export const ROD = { h: 45, d: 1 };
/** 発振の回路。コイル [H] と、手がないときの静電容量 [pF]（アンテナと配線の合計） */
export const TANK = { L: 0.039, C: 21.37 };
/** 手をいちばん近づけたときの距離 [cm] */
export const NEAR = 2.5;
export const FAR = 62;

/** 手とアンテナの間の静電容量 [pF]。x は手までの距離 [cm]。長い棒と、棒に向けた手の近似 */
export const handC = (x: number): number =>
  (Math.PI * E0 * (ROD.h / 100)) / (10 * Math.log((4 * Math.max(x, 0.6)) / ROD.d));
const osc = (c: number): number => 1 / (2 * Math.PI * Math.sqrt(TANK.L * (TANK.C + c) * 1e-12));
/** 手で変わる発振 [Hz] */
export const varHz = (x: number): number => osc(handC(x));

export class Tuning {
  /** 距離と、そこで鳴る高さの表 */
  private readonly tab: [number, number][] = [];
  /** 固定の発振 [Hz] */
  readonly fix: number;
  /** @param zero 2 つの発振がそろって音が消える距離 [cm]。固定の発振をその値に合わせる */
  constructor(zero = 60) {
    this.fix = varHz(zero);
    for (let i = 0; i <= 400; i++) {
      const x = NEAR * 0.6 * (zero / (NEAR * 0.6)) ** (i / 400);
      this.tab.push([x, this.beat(x)]);
    }
  }
  /** 2 つの発振の差 [Hz] */
  beat(x: number): number {
    return Math.abs(this.fix - varHz(x));
  }
  /** その高さになる手の距離 [cm]（音が消える距離より手前の側） */
  dist(hz: number): number {
    const t = this.tab;
    let a = 0,
      b = t.length - 1;
    if (hz >= t[0][1]) return t[0][0];
    while (b - a > 1) {
      const m = (a + b) >> 1;
      if (t[m][1] > hz) a = m;
      else b = m;
    }
    const k = (t[a][1] - hz) / (t[a][1] - t[b][1] || 1);
    return t[a][0] + (t[b][0] - t[a][0]) * k;
  }
}
/* ---------- 音量の側。輪のアンテナに手を近づけると、共振がずれて弱まる ---------- */
const CUT = 7.6; /* 音が消える高さ [cm]。RCA の調整値 3 インチ */
const res = (h: number): number => {
  const u = ((handC(h) - handC(FAR)) / (2 * TANK.C)) * 2 * 200;
  return 1 / Math.sqrt(1 + u * u);
};
/** 左手の高さ [cm] から音の大きさ（0〜1） */
export const loud = (h: number): number => Math.max(0, Math.min(1, (res(h) - res(CUT)) / (res(26) - res(CUT))));

/* ---------- 音の名前 ---------- */
const KANA = ['ド', 'ド♯', 'レ', 'ミ♭', 'ミ', 'ファ', 'ファ♯', 'ソ', 'ソ♯', 'ラ', 'シ♭', 'シ'];
export const hzMidi = (f: number): number => 69 + 12 * Math.log2(Math.max(f, 1) / 440);
export const kana = (m: number): string => KANA[((Math.round(m) % 12) + 12) % 12];
export const fmtHz = (f: number): string => (f < 10 ? '0' : f.toFixed(0));
export const kHz = (f: number): string => (f / 1000).toFixed(2);
