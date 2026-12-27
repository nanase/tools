/** 4 つの音の調整値と、1 コマごとに音源へ書く値の計算 */
import { noteHz } from '@lib/music/note';
import { FPS, pulseHz, pulsePeriod, R, triHz, triPeriod } from './chip';
export type Kind = 'pulse' | 'tri' | 'noise';
export const KIND: readonly Kind[] = ['pulse', 'pulse', 'tri', 'noise'];
/** 1 つの音の調整値。時間はコマの数 */
export interface Patch {
  /** デューティ比の番号 */
  duty: number;
  /** 最大の音量 1〜15 */
  vol: number;
  atk: number;
  dec: number;
  /** 減衰した後の音量 [最大の音量に対する %] */
  sus: number;
  /** ビブラートの深さ [セント] と速さ [Hz] */
  vd: number;
  vr: number;
  /** アルペジオ 0 なし・1 オクターブ・2 和音 と、1 音の長さ */
  arp: number;
  as: number;
  /** 前の音の高さから移る時間 */
  sl: number;
  /** エコーの音量 [%] */
  ec: number;
  /** 音符の長さのうち鳴らす割合 [%]。ノイズでは減衰の長さの倍率 */
  len: number;
  /** 三角波でバスドラムを鳴らすか */
  kick: number;
  /** ノイズの周期の番号のずれ。正で高い音 */
  pit: number;
  /** ノイズの短い周期 */
  mode: number;
}
export type Key = keyof Patch;
const BASE: Patch = {
  duty: 1,
  vol: 12,
  atk: 0,
  dec: 24,
  sus: 60,
  vd: 0,
  vr: 6,
  arp: 0,
  as: 1,
  sl: 0,
  ec: 0,
  len: 100,
  kick: 1,
  pit: 0,
  mode: 0,
};
export interface Preset {
  k: string;
  name: string;
  note: string;
  p: Patch;
}
const P = (k: string, name: string, note: string, p: Partial<Patch>): Preset => ({
  k,
  name,
  note,
  p: { ...BASE, ...p },
});
export const PRESETS: Record<Kind, readonly Preset[]> = {
  pulse: [
    P('lead', 'リード', '細い波形と浅いビブラート', { duty: 0, vol: 13, sus: 65, vd: 20, vr: 7 }),
    P('square', '矩形波', '音量が一定', { duty: 2, vol: 10, sus: 100 }),
    P('bell', '鉄琴', '長い減衰', { duty: 2, vol: 14, dec: 40, sus: 0 }),
    P('pluck', '弦をはじく', '速い減衰', { duty: 1, vol: 14, dec: 24, sus: 10 }),
    P('brass', 'ラッパ', '短い立ち上がり', { duty: 1, vol: 13, atk: 4, dec: 20, sus: 80, vd: 15, vr: 6 }),
    P('flute', '笛', '遅い立ち上がりとビブラート', { duty: 2, vol: 10, atk: 6, sus: 100, vd: 25, vr: 5 }),
    P('chord', '速い和音', '速いアルペジオ', { duty: 1, vol: 10, dec: 40, sus: 25, arp: 2, as: 1 }),
    P('broken', '分散和音', '遅いアルペジオ', { duty: 0, vol: 12, dec: 30, sus: 45, arp: 2, as: 4 }),
    P('octave', 'オクターブの往復', '1 オクターブ上と交互', { duty: 1, vol: 11, dec: 30, sus: 50, arp: 1, as: 3 }),
    P('slide', 'すべる音', '前の音からのポルタメント', { duty: 2, vol: 11, sus: 80, sl: 8, vd: 20 }),
    P('short', 'スタッカート', 'ごく短い減衰', { duty: 0, vol: 14, dec: 8, sus: 0 }),
    P('echo', 'エコー', '遅れて鳴る小さな音', { duty: 1, vol: 14, dec: 12, sus: 0, ec: 50 }),
  ],
  tri: [
    P('bass', 'ベース', '音符の長さいっぱい', { len: 100 }),
    P('short', '短いベース', '音符の半分の長さ', { len: 45 }),
    P('octave', 'オクターブの往復', '1 オクターブ上と交互', { len: 100, arp: 1, as: 4 }),
    P('chord', '速い和音', '速いアルペジオ', { len: 100, arp: 2, as: 1 }),
    P('slide', 'すべるベース', '前の音からのポルタメント', { len: 100, sl: 6 }),
    P('wave', 'ゆれるベース', '深いビブラート', { len: 100, vd: 60, vr: 6 }),
  ],
  noise: [
    P('drum', '標準', '長い周期', { vol: 14 }),
    P('tight', '短い太鼓', '速い減衰', { vol: 14, len: 50 }),
    P('long', '長い余韻', '遅い減衰', { vol: 13, len: 250 }),
    P('low', '低い太鼓', '低いノイズ', { vol: 15, len: 140, pit: -4 }),
    P('high', '高い太鼓', '高いノイズ', { vol: 13, len: 80, pit: 2 }),
    P('metal', '金属音', '短い周期', { vol: 12, len: 160, mode: 1 }),
  ],
};
export const preset = (c: number, k: string): Patch => {
  const p = PRESETS[KIND[c]].find((x) => x.k === k);
  if (!p) throw new Error(`音色 ${k}`);
  return { ...p.p };
};
export interface Note {
  /** 始まりの行と長さ。1 行は 16 分音符 1 つ分で、3 連符などでは端数になる */
  t: number;
  d: number;
  /** 高さ（MIDI の番号）。ノイズでは周期の番号 */
  n: number;
  /** 太鼓: 音量 [%] と減衰 [コマ] */
  v?: number;
  q?: number;
  /** 三角波のバスドラム */
  hit?: boolean;
}
export interface Tune {
  k: string;
  name: string;
  fpr: number;
  bar: number;
  rows: number;
  /** 終わりまで鳴らした後に戻る行 */
  loop: number;
  /** 1 拍の行数 */
  beat: number;
  /** エコーの遅れ [行] */
  echo: number;
  /** 曲どうしの聞こえの大きさをそろえる補正 [dB] */
  db: number;
  tr: Note[][];
  /** 行ごとの和音の構成音 */
  chd: (readonly number[] | null)[];
  pat: Patch[];
}
export interface Take {
  /** 曲の長さと、終わりから戻る先 */
  n: number;
  loop: number;
  /**
   * 曲の後に続く、戻った直後の 1 小節の長さ。曲の終わりのエコーと太鼓の余韻が重なるので、
   * 1 周目の同じ小節とは別に持つ
   */
  tail: number;
  f: Float32Array;
  /** 高さ（MIDI の番号、ノイズは周期の番号）・音量・デューティ比 */
  pit: Float32Array[];
  vol: Uint8Array[];
  /** 音符の番号 + 1。エコーでは 0 */
  who: Uint16Array[];
}
const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));
/** 鳴らし始めから k コマ目の音量 0〜15 */
export function env(p: Patch, k: number): number {
  const s = (p.vol * p.sus) / 100;
  if (k < p.atk) return Math.max(1, Math.round((p.vol * (k + 1)) / (p.atk + 1)));
  const u = 1 - Math.min(1, (k - p.atk) / Math.max(1, p.dec));
  return Math.round(s + (p.vol - s) * u * u);
}
/** 和音の構成音を、音符 n から上へ順に並べたときの n との差 */
export function above(chd: readonly number[] | null, n: number): number[] {
  const up = (chd ?? []).map((c) => (((c - n) % 12) + 12) % 12).filter((x) => x > 0);
  up.sort((a, b) => a - b);
  return [0, ...up.slice(0, up.length > 3 ? 3 : up.length)];
}
/** 高さのずれ [半音]。prev は前の音の高さとの差 */
export function bend(p: Patch, k: number, steps: readonly number[], prev: number): number {
  let y = 0;
  if (p.arp) y += steps[Math.floor(k / p.as) % steps.length];
  if (p.vd && k > 10) y += (p.vd / 100) * Math.sin((2 * Math.PI * p.vr * (k - 10)) / FPS);
  if (p.sl && k < p.sl) y += prev * (1 - k / p.sl);
  return y;
}
const OCT = [0, 12];
export const stepsOf = (p: Patch, chd: readonly number[] | null, n: number): readonly number[] =>
  p.arp === 1 ? OCT : p.arp === 2 ? above(chd, n) : [0];
export function render(w: Tune): Take {
  const F = w.fpr,
    tail = w.bar * F,
    n = w.rows * F + tail,
    t: Take = {
      n: w.rows * F,
      loop: w.loop * F,
      tail,
      f: new Float32Array(n * R.size),
      pit: [0, 1, 2, 3].map(() => new Float32Array(n)),
      vol: [0, 1, 2, 3].map(() => new Uint8Array(n)),
      who: [0, 1, 2, 3].map(() => new Uint16Array(n)),
    },
    duty = [0, 1].map(() => new Uint8Array(n));
  for (let c = 0; c < 4; c++) {
    const p = w.pat[c],
      pit = t.pit[c],
      vol = t.vol[c],
      who = t.who[c];
    let last: Note | null = null;
    const put = (x: Note, i: number): void => {
      const a = Math.round(x.t * F),
        full = Math.round((x.t + x.d) * F) - a;
      if (c === 3) {
        const q = clamp(x.n - p.pit, 0, 15),
          len = Math.min(n - a, Math.round(((x.q ?? 8) * 3 * p.len) / 100));
        const v0 = (p.vol * (x.v ?? 100)) / 100,
          tau = Math.max(1, ((x.q ?? 8) * p.len) / 100);
        for (let k = 0; k < Math.max(len, full); k++) {
          const j = a + k;
          if (j >= n) break;
          /* 次の太鼓が鳴ったら、そちらに譲る（後から書いた値が残る） */
          pit[j] = q;
          vol[j] = k < len ? Math.round(v0 * Math.exp(-k / tau)) : 0;
          who[j] = i + 1;
        }
        return;
      }
      if (x.hit) {
        if (!p.kick) return;
        for (let k = 0; k < Math.min(full, 7) && a + k < n; k++) {
          pit[a + k] = x.n + 12 - k * 5;
          vol[a + k] = 15;
          who[a + k] = i + 1;
        }
        return;
      }
      const steps = stepsOf(p, w.chd[Math.floor(x.t < w.rows ? x.t : x.t - w.rows + w.loop)], x.n),
        prev = last && x.t - (last.t + last.d) <= 1 ? last.n - x.n : 0;
      last = x;
      /* 次の音との間に短いすき間を作る */
      const gap = c < 2 ? Math.max(1, Math.round(F * 0.2)) : 1,
        len = Math.max(1, Math.round(c === 2 ? ((full - gap) * p.len) / 100 : full - gap));
      for (let k = 0; k < full && a + k < n; k++) {
        const j = a + k,
          on = k < len;
        let v = !on ? 0 : c === 2 ? 15 : env(p, k);
        if (c < 2 && on && len > 8 && len - k <= 3) v = Math.round((v * (len - k)) / 4);
        pit[j] = x.n + bend(p, k, steps, prev);
        vol[j] = v;
        who[j] = i + 1;
        if (c < 2) duty[c][j] = p.duty;
      }
    };
    w.tr[c].forEach(put);
    w.tr[c].forEach((x, i) => {
      if (x.t >= w.loop && x.t < w.loop + w.bar) put({ ...x, t: x.t + w.rows - w.loop }, i);
    });
    /* エコー: 音符のない所で、少し前の音を小さく鳴らす */
    if (c < 2 && p.ec) {
      const D = w.echo * F;
      for (let j = n - 1; j >= D; j--) {
        const s = j - D;
        if (who[j] || !who[s] || !vol[s]) continue;
        vol[j] = Math.round((vol[s] * p.ec) / 100);
        pit[j] = pit[s];
        duty[c][j] = p.duty;
      }
    }
    for (let j = 0; j < n; j++) {
      const o = j * R.size;
      if (c === 3) {
        t.f[o + R.p4] = pit[j];
        t.f[o + R.v4] = vol[j];
        t.f[o + R.s4] = p.mode;
      } else {
        const hz = who[j] || vol[j] ? noteHz(pit[j]) : 440;
        if (c === 2) {
          t.f[o + R.h3] = triHz(triPeriod(hz));
          t.f[o + R.v3] = vol[j] ? 1 : 0;
        } else {
          t.f[o + c * 3] = pulseHz(pulsePeriod(hz));
          t.f[o + c * 3 + 1] = vol[j];
          t.f[o + c * 3 + 2] = duty[c][j];
        }
      }
    }
  }
  return t;
}
