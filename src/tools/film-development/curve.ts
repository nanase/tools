/**
 * フィルムの特性曲線（光の量と濃度の関係）と印画紙の曲線。値の出どころは SOURCES.md。
 * 露光量は lx·s の常用対数、濃度は光を通す割合の常用対数の符号を変えた値で表す
 */

/** 1 段（光の量が 2 倍）を常用対数で表した値 */
export const STOP = Math.log10(2);
/** 現像していないフィルムの濃度（ベース） */
export const BASE = 0.2706;
/** 像のない所の濃度（かぶり）が 1 分で増える量 */
const FOG = 0.0023;
/** 時間が十分に長いときの傾きと、傾きが伸びる速さ [1/分] */
const SLOPE = 3.9839,
  RATE = 0.0864;
/** 曲線の立ち上がりと頭打ちの、位置と丸み */
const TOE = -2.6297,
  TOE_W = 0.2237,
  SHOULDER = 0.4135,
  SHOULDER_W = 0.3776;
/** 時間を延ばすと曲線が左へずれる量 */
const SHIFT = 0.6167;
/** 温度が 1 °C 上がると、現像の速さが exp(HEAT) 倍になる */
export const HEAT = 0.0867;
/** 20 °C の標準の時間 [分] */
export const T_STD = 7.75;
/** 測光どおりの露出で、写真の基準の明るさが当たる露光量の対数 */
export const MID = -1.7;
/** すべての粒が銀になったときの、ベースからの濃度 */
export const FULL = 3.6;

/** 温度 c の液で min 分現像したときと同じ仕上がりになる、20 °C の時間 [分] */
export const at20 = (min: number, c: number): number => min * Math.exp(HEAT * (c - 20));
/** 温度 c で、標準の仕上がりになる時間 [分] */
export const standard = (c: number): number => T_STD * Math.exp(-HEAT * (c - 20));

const softplus = (u: number): number => (u > 30 ? u : Math.log1p(Math.exp(u)));
/** 露光量の対数 x と、20 °C に直した時間 t [分] から求めた濃度 */
export function density(x: number, t: number): number {
  if (t <= 0) return BASE;
  const u = x + SHIFT * Math.log(t / 8),
    rise = TOE_W * softplus((u - TOE) / TOE_W) - SHOULDER_W * softplus((u - SHOULDER) / SHOULDER_W);
  return BASE + FOG * t + (SLOPE * (1 - Math.exp(-RATE * t)) * rise) / (SHOULDER - TOE);
}
/** 基準の明るさから stops 段離れた所の濃度 */
export const densityAt = (stops: number, t: number): number => density(MID + stops * STOP, t);
/** 光が当たっていない所の濃度 */
export const fogOf = (t: number): number => density(-9, t);

/** 明暗の差の強さ。像のない所より 0.1 濃い点から、露光量の対数で 1.3 先までの平均の傾き */
export function gradient(t: number): number {
  const goal = fogOf(t) + 0.1;
  let lo = -5,
    hi = 3;
  for (let i = 0; i < 40; i++) {
    const m = (lo + hi) / 2;
    if (density(m, t) < goal) lo = m;
    else hi = m;
  }
  return (density(lo + 1.3, t) - goal) / 1.3;
}

/** 印画紙の濃度。min は紙の白、range は黒までの幅、g は曲線の急さ、mid は中間の灰色になるネガの濃度 */
const PAPER = { min: 0.05, range: 2.05, g: 2.28, mid: 0.77 };
export const paper = (d: number): number => PAPER.min + PAPER.range / (1 + 10 ** (-PAPER.g * (PAPER.mid - d)));

/** 同じ計算の GLSL（density と paper） */
export const CURVE_GLSL = `
const float BASE=${BASE},FULL=${FULL.toFixed(1)},MID=${MID},STOP=${STOP};
float softplus(float u){return u>30.?u:log(1.+exp(u));}
float density(float x,float t){
 if(t<=0.)return BASE;
 float u=x+${SHIFT}*log(t/8.);
 float rise=${TOE_W}*softplus((u-(${TOE}))/${TOE_W})-${SHOULDER_W}*softplus((u-${SHOULDER})/${SHOULDER_W});
 return BASE+${FOG}*t+${SLOPE}*(1.-exp(-${RATE}*t))*rise/${(SHOULDER - TOE).toFixed(4)};
}
float paper(float d){return ${PAPER.min}+${PAPER.range}/(1.+pow(10.,-${PAPER.g}*(${PAPER.mid}-d)));}
`;
