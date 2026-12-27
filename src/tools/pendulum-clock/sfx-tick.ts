/**
 * 振り子時計の音。録音は使わず、計算した接触の力を源にし、部品から箱までの伝わりを振動の型（モード）で解いて作る。
 * 刻む音: 脱進機の計算（esc.ts）の当たりごとの力積（hit）と、爪が歯を放すときの力の抜け（free）が源。
 *   当たりの形はヘルツの接触（真鍮の歯と鋼の爪）の長さ数十 µs の山で、力積は計算の値から（cue）。
 *   伝わり: 歯 → がんぎ車の軸・アンクルの軸（横の曲げの型）→ ほぞ → 地板（軸の傾きと柱の曲げで面外へ）→ ねじで前板・足で底板。
 *   がんぎ車とアンクルの面外の型は直接鳴る。地板と前板の音は、聞く向きのレイリー積分で求める。箱の中の空気の型も足す。
 * 時打ち: 革のハンマーと渦巻きのゴングの接触を、ゴングの型と一緒に時間で解く。
 *   ゴングは曲げの向きで 2 つの型の族（巻きの面内・面外）に分かれ、根元の力が台から箱の裏板へ伝わって鳴る。
 *   型ごとの減衰は、鋼の内部摩擦・熱弾性・空気・裏板へ逃げる分の和
 * このファイルは音の種類（SfxKind）・イベントから音への振り分け（cue）・音の合成（makeSfx）を持つ。
 * 計算は sfx-plate.ts（板の型と放射）・sfx-parts.ts（部品から箱までの伝わり）・sfx-grid.ts（周波数の格子）・
 * sfx-contact.ts（ヘルツの接触）・sfx-gong.ts（ゴング）に分けてある
 */

import type { EscType } from './esc';
import type { ClockEvent } from './model';
import { hertzTau, meff, REST, RTIP } from './sfx-contact';
import { gongSound } from './sfx-gong';
import { halfSine, partGrid, release, synth, tickGrid } from './sfx-grid';
import { type Arbor, NOM } from './sfx-parts';

/* ===== 音の種類 ===== */
type Var = 0 | 1;
export type SfxKind =
  | 'tickL'
  | 'tickR'
  | `h-${EscType}-${0 | 1}-${Var}`
  | `r-${EscType}-${0 | 1}`
  | 'gong'
  | 'clickT'
  | 'clickS'
  | 'lock'
  | 'bank';
const TYPES_: EscType[] = ['recoil', 'graham', 'brocot'];
/** 開いたときに作っておく音（時打ちの音は初めて鳴らすときに作る） */
export const SFX_PRELOAD: readonly SfxKind[] = [
  ...TYPES_.flatMap((t) =>
    ([0, 1] as const).flatMap((s) => [`h-${t}-${s}-0`, `h-${t}-${s}-1`, `r-${t}-${s}`] as SfxKind[]),
  ),
  'clickT',
  'clickS',
  'lock',
  'bank',
];
/** イベント 1 つで鳴らす音。dt はイベントの時刻からのずれ [s] */
export interface Cue {
  kind: SfxKind;
  gain: number;
  dt?: number;
}
/**
 * 音の全体の大きさ: 1 Pa を何倍して鳴らすか。ページの既定の大きさ（−26 LUFS ほど）に合わせた値
 */
const CAL = 0.38,
  /* 弱い当たり（跳ね返り）の型は近づく速さ 1/4 で作る */
  VWEAK = 0.25;
/** 当たりの力積 J [N·s] のうち、衝突の分（(1 + e) m v を超える分は静かに押す力なので除く） */
function impactJ(e: Extract<ClockEvent, { k: 'hit' }>, type: EscType): number {
  const m = meff([e.x, e.y], [e.nx, e.ny]),
    nm = NOM[type][e.side],
    /* 動かし始め（型を替えたとき）の大きな食い込みは数えない: 定常の落ちる当たりの 1.3 倍で頭打ち */
    jn = (1 + REST) * meff(nm.p, nm.n) * nm.v * 1e-3;
  return Math.min(e.J, (1 + REST) * m * Math.abs(e.v) * 1e-3, 1.3 * jn);
}
/**
 * 型ごとの大きさの補正。計算どおりの力積ではグラハム式とブロコ式の差が 15 dB になる（グラハム式は力が歯先の円に沿い、
 * 車の慣性の効く腕が長く質量が小さい。ブロコ式は落ちる速さが大きい）。聞き比べやすいよう、リコイル式との差を dB で半分にする
 */
const TYPE_EQ: Record<EscType, number> = { recoil: 1, graham: 1.5, brocot: 0.64 };
/**
 * イベントを音へ割り当てる。live は実際の速さ以下で動かしているとき（刻む音と時打ちはそのときだけ鳴らす）
 */
export function cue(e: ClockEvent, type: EscType, live: boolean): Cue[] {
  if (e.k === 'click') return [{ kind: e.w === 'T' ? 'clickT' : 'clickS', gain: 0.22 }];
  if (!live) return [];
  switch (e.k) {
    case 'hit': {
      /* 刻む音: 当たりの始まり（t − d）に、衝突の力積に比例した大きさで鳴らす。単位は 1e-5 N·s */
      const J = impactJ(e, type) / 1e-5,
        nom = NOM[type][e.side].v,
        vr: Var = Math.abs(e.v) > nom * 0.45 ? 0 : 1;
      if (J < 0.01) return [];
      return [{ kind: `h-${type}-${e.side}-${vr}`, gain: CAL * TYPE_EQ[type] * J, dt: -e.d }];
    }
    case 'free':
      /* 爪が歯を放す: 押していた力 F [N] が抜ける */
      return e.F && e.F > 2e-4 ? [{ kind: `r-${type}-${e.side}`, gain: CAL * TYPE_EQ[type] * (e.F / 0.01) }] : [];
    case 'bank':
      return [{ kind: 'bank', gain: Math.min(1, 0.4 + 2 * e.v) }];
    case 'gong':
      return [{ kind: 'gong', gain: 0.5 * Math.min(1, 0.5 + 0.5 * e.f) }];
    case 'warn':
      return [{ kind: 'lock', gain: 0.12 }];
    case 'lock':
    case 'unlock':
      return [{ kind: 'lock', gain: 0.18 }];
    default:
      return [];
  }
}
/** 刻む音の音圧のものさし: 単位の力積 1e-5 N·s・当たり 1 つで出る音圧 [Pa] をこの倍にして返す */
const TICK_SCALE = 1e-5 * 100,
  REL_SCALE = 100;
/** 刻む音の FFT の長さ（0.34 s ほど） */
const fftN = (fs: number) => {
  let N = 1;
  while (N < 0.33 * fs) N <<= 1;
  return N;
};
function tickKind(type: EscType, side: 0 | 1, vr: Var, fs: number): Float32Array {
  const nm = NOM[type][side],
    g = tickGrid(type, side, fs, fftN(fs)),
    tau = hertzTau(meff(nm.p, nm.n), RTIP[type], (nm.v * (vr ? VWEAK : 1)) / 1000);
  return synth(
    g,
    (f) => {
      const s = halfSine(f, tau);
      return [s[0] * TICK_SCALE, s[1] * TICK_SCALE];
    },
    0.3,
  );
}
/** 爪が歯を放すとき、力 0.01 N が 0.4 ms で抜ける（歯先が爪の端を滑り落ちる） */
function releaseKind(type: EscType, side: 0 | 1, fs: number): Float32Array {
  const g = tickGrid(type, side, fs, fftN(fs));
  return synth(
    g,
    (f) => {
      const s = release(f, 4e-4);
      /* 抜けるのは押していた向き（当たりと逆の符号）。大きさは 0.01 N あたり */
      return [-s[0] * 0.01 * REL_SCALE, -s[1] * 0.01 * REL_SCALE];
    },
    0.3,
  );
}
function partKind(key: string, b: number, arbor: Arbor | null, tau: number, own: [number, number][], fs: number) {
  const g = partGrid(key, b, arbor, own, fs, fftN(fs));
  return synth(g, (f) => halfSine(f, tau), 0.3);
}
const peak1 = (b: Float32Array) => {
  let mx = 0;
  for (const v of b) mx = Math.max(mx, Math.abs(v));
  if (mx > 0) for (let i = 0; i < b.length; i++) b[i] /= mx;
  return b;
};
/** 効果音を作る */
export function makeSfx(kind: SfxKind, fs: number): Float32Array {
  switch (kind) {
    case 'tickL':
      return peak1(tickKind('recoil', 0, 0, fs));
    case 'tickR':
      return peak1(tickKind('recoil', 1, 0, fs));
    case 'gong': {
      const b = gongSound(fs, 7);
      let mx = 0;
      for (const v of b) mx = Math.max(mx, Math.abs(v));
      for (let i = 0; i < b.length; i++) b[i] /= mx;
      return b;
    }
    /* こはぜ: 鋼のこはぜ（約 0.2 g）が角穴車の歯へ落ちる。香箱の軸は太く短い（2.2 kHz）。こはぜのばねの型 3.1・7.4 kHz */
    case 'clickT':
      return peak1(
        partKind(
          'cT',
          4,
          { f: [2200], w: [1], eta: 0.06 },
          3e-5,
          [
            [3100, 1],
            [7400, 0.5],
          ],
          fs,
        ),
      );
    case 'clickS':
      return peak1(
        partKind(
          'cS',
          5,
          { f: [2200], w: [1], eta: 0.06 },
          3e-5,
          [
            [3300, 1],
            [7900, 0.5],
          ],
          fs,
        ),
      );
    /* 止め: 鋼の止めレバーが止め車のピンに当たる（レバーの型 2.6・5.8 kHz） */
    case 'lock':
      return peak1(
        partKind(
          'lk',
          6,
          { f: [1300, 4200], w: [0.8, 0.2], eta: 0.05 },
          8e-5,
          [
            [2600, 1],
            [5800, 0.5],
          ],
          fs,
        ),
      );
    /* 竿が当たり止め（箱の側）に当たる: 前板の下を長さ 2 ms の力で打つ */
    case 'bank':
      return peak1(partKind('bk', 7, null, 0.002, [], fs));
    default: {
      const [h, t, s, v] = kind.split('-') as [string, EscType, string, string];
      if (h === 'h') return tickKind(t, +s as 0 | 1, +v as Var, fs);
      return releaseKind(t, +s as 0 | 1, fs);
    }
  }
}
