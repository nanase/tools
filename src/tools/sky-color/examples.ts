/** 選んで見られる例と、いまの条件で何が起きているかの説明 */
import type { Air, Planet } from './air';
import { direct } from './scatter';
import { dip, isDark, moonUp, RAD, type Shot, SPACE, sky } from './view';

const EARTH: Air = { planet: 'earth', air: 1, tau: 0.06, dust: 'haze', du: 300 },
  MARS: Air = { planet: 'mars', air: 1, tau: 0.6, dust: 'mars', du: 0 };
/** 惑星を選んだときの空気 */
export const AIRS: Record<Planet, Air> = { earth: EARTH, mars: MARS };

export interface Example {
  k: string;
  name: string;
  s: Shot;
}
const ex = (
  k: string,
  name: string,
  air: Air,
  [sun, h]: [number, number],
  [az, el, fov = 50, ev = 0]: [number, number, number?, number?],
): Example => ({ k, name, s: { air, sun, h, az, el, fov, ev, moon: false } });

const smooth = (a: number, b: number, v: number): number => {
  const q = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return q * q * (3 - 2 * q);
};
/**
 * 太陽の高さに合う、カメラの向きと露出。太陽が低いほど太陽の側へ向け、沈んだ後は少し見上げる。
 * 空の絵で太陽をつまんでいる間にも向きが変わるので、仰角は太陽より速く動かさない（速いと指の位置に落ち着かない）
 */
export function framing(air: Air, sun: number, moon = false): Pick<Shot, 'az' | 'el' | 'fov' | 'ev'> {
  const k = smooth(12, 38, sun),
    n = smooth(-7, -20, sun),
    ev = air.planet === 'mars' ? -1.5 + 1.5 * k : air.dust === 'dust' && air.tau > 0.4 ? 0.1 : -0.4 + 0.2 * k;
  return { az: 4 + 106 * k, el: 11 + 3 * k + 10 * smooth(-7, -32, sun), fov: 50, ev: ev + ((moon ? -1 : -2) - ev) * n };
}
const dark = (k: string, name: string, air: Air, sun: number, moon = false): Example => ({
  k,
  name,
  s: { air, sun, h: 0.05, ...framing(air, sun, moon), moon },
});

export const EXAMPLES: readonly Example[] = [
  ex('noon', '昼', EARTH, [55, 0.05], [110, 14, 50, -0.2]),
  ex('late', '夕方', EARTH, [2.5, 0.05], [12, 11, 50, -0.8]),
  ex('set', '日の入り', { ...EARTH, tau: 0.08 }, [0.5, 0.05], [0, 11, 50, -0.3]),
  ex('twi', '薄明', EARTH, [-5, 0.05], [0, 15]),
  dark('night', '真夜中', EARTH, -90),
  dark('moon', '満月の夜', EARTH, -50, true),
  ex('mtn', '高い山の上', EARTH, [35, 3.8], [60, 5, 50, -0.4]),
  ex('plane', '飛行機', EARTH, [25, 11], [60, 6, 50, -0.9]),
  ex('space', '宇宙', EARTH, [-19, 400], [0, -18.8, 24, -3.2]),
  ex('kosa', '黄砂の日', { ...EARTH, tau: 1.2, dust: 'dust' }, [30, 0.05], [75, 12, 50, 0.1]),
  ex('thick', '空気が 6 倍の地球', { ...EARTH, air: 6 }, [35, 0.05], [70, 14]),
  ex('noo3', 'オゾンのない薄明', { ...EARTH, du: 0 }, [-5, 0.05], [0, 15]),
  ex('mars', '火星の昼', MARS, [45, 0.05], [100, 10]),
  ex('marsset', '火星の夕方', { ...MARS, tau: 0.5 }, [4, 0.05], [0, 4, 14, -1.7]),
];
export const FIRST = 'late';
export const example = (k: string): Example => EXAMPLES.find((e) => e.k === k) ?? EXAMPLES[1];

/** 大気の外から、日が差す側の地平線を見る絵の条件。大気の中と同じ式で描けない高さは避ける */
export function orbit(air: Air, h: number): Shot {
  const v = Math.max(110, h),
    d = dip(air.planet, v);
  return { ...example('space').s, air, h: v, sun: 0.8 - d, el: 1 - d };
}

const SAY = {
  none: '光を散らすものがないので、昼でも空は黒く見えます。',
  noAir: '空気の分子がないので、ちりの散らした光だけが見えます。',
  noDust: 'ちりがないと、薄い空気の散らした弱い光だけが見えます。',
  marsDay: 'ちりが青い光を吸収し、残った光で空が黄褐色に見えます。',
  marsLow: 'ちりが青い光を進む向きの近くへ集めるので、太陽のまわりだけが青白く見えます。',
  marsTwi: '高い所のちりだけに光が当たり、空がかすかに光ります。',
  space: '見る人のまわりに空気がないので空は黒く、大気の縁だけが青く光ります。',
  dust: '大きなちりの粒はどの色の光も同じように散らすので、空は白っぽく見えます。',
  thick: '青い光は何度も散らばって減り、空の青が薄れます。',
  twilight: '高い所だけに光が当たり、オゾンが橙色の光を吸収して青い光が残ります。',
  noOzone: 'オゾンがないと橙色の光も残り、空の青が薄れます。',
  low: '光が空気の中を長く通り、青い光が途中で散らばって赤い光が残ります。',
  high: '目より上の空気が少ないので、空は暗く濃い青に見えます。',
  night: '太陽が沈みきった空は、星の光と高い所の空気が自ら出す大気光で弱く光ります。',
  stars: '太陽が沈みきった空は星の光で弱く光ります。',
  moon: '月の光も空気の分子で散らばるので、空は昼と同じように青くなります。',
  dim: '暗い所では、目は色をほとんど見分けられません。',
  day: '青い光は空気の分子で散らばりやすく、空のどこからも目に届きます。',
} as const;
/** いちばん長い説明。場所を先に取るのに使う */
export const LONGEST = Object.values(SAY).reduce((a, b) => (b.length > a.length ? b : a));
/** 太陽がこれより下なら、空は夜の光で光る [°]。火星では高い所のちりが長く光を受ける */
const NIGHT: Record<Planet, number> = { earth: -17, mars: -30 },
  /** 太陽がこれより下なら、空は目で色を見分けられない暗さ（0.04 cd/m²）になる [°] */
  DIM: Record<Planet, number> = { earth: -10, mars: -18 };
/** いまの条件で何が起きているか。bare は目で見た暗さと色で描いているとき */
export function explain(s: Shot, bare = false): string {
  const { air: a, sun, h } = s;
  if (h <= SPACE) {
    const mars = a.planet === 'mars';
    if (bare && sun < DIM[a.planet]) return SAY.dim;
    if (a.air >= 0.02 && moonUp(s) && sun < -12) return SAY.moon;
    if (sun < NIGHT[a.planet]) return mars || a.air <= 0 ? SAY.stars : SAY.night;
    if (mars && a.tau >= 0.02 && sun < -8) return SAY.marsTwi;
  }
  if (a.air < 0.02 && a.tau < 0.02) return SAY.none;
  if (a.planet === 'mars' && a.tau < 0.02) return SAY.noDust;
  if (a.planet === 'mars') return sun > 12 ? SAY.marsDay : SAY.marsLow;
  if (h > SPACE) return SAY.space;
  if (a.air < 0.02) return SAY.noAir;
  if (a.dust === 'dust' && a.tau > 0.4) return SAY.dust;
  if (a.air > 2 && sun > 10) return SAY.thick;
  if (isDark(s)) return a.du > 100 ? SAY.twilight : SAY.noOzone;
  /* 太陽が低くても、高い所では通る空気が少ない。海面で高さ 12° のときの量で分ける */
  if ((direct(sky(a).o, h, Math.sin(sun * RAD))?.col[0] ?? 9) > 4.6) return SAY.low;
  return h > 2.5 ? SAY.high : SAY.day;
}
