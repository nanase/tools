/**
 * 画面の文言と場面: 周期表の形の説明（「?」のポップアップ）、温度と圧力の場面、つまみの目盛りと吸着の値
 */
import { PMAX, PMIN, sup } from './format';
import type { LayoutKey } from './layouts';
import { LAMP, LAMT } from './phase';

export interface Help {
  t: string;
  /** 箇条書き。関数は開くときに作る（ずらした元素の数） */
  l: readonly (string | ((n: number) => string))[];
  s: string;
}

export const HELP: Readonly<Record<LayoutKey, Help>> = {
  std: {
    t: '長周期型（18 列）',
    l: [
      '現在広く使われる 18 族の表',
      'ランタノイドのうち La〜Yb（57–70）と、アクチノイドのうち Ac〜No（89–102）は 3 族の左に入る元素。表が横に長くならないよう本体の下に分け、Ba・Ra の右の欄から破線で接続',
      '3 族は Sc・Y・Lu・Lr',
    ],
    s: '名前: コトバンク「長周期型周期表」（世界大百科事典・デジタル大辞泉）',
  },
  long: {
    t: 'Long form（32 列）',
    l: [
      'f ブロックを本体の中に入れた 32 列の表',
      '英語の資料の分け方（long・medium・short）の long。日本語の「長周期型」は 18 列の表を指すため、英語の名前で表示',
      'He は p ブロックの列の上にあるが、s ブロックの元素',
    ],
    s: '名前と形: 英語版 Wikipedia「Types of periodic tables」',
  },
  ext: {
    t: '拡張周期表',
    l: [
      '第 8 周期（119 番以降）は未発見の元素の予想の位置',
      '最下段の 121–138 は g ブロック、その上の 139–152 は第 8 周期の f ブロック',
      '未発見の元素も仮の名前・予想の電子配置を表示',
      '第 8 周期の並び方は研究者によって異なり、この表はその一案',
    ],
    s: '名前と形: 日本語版 Wikipedia「拡張周期表」・英語版 Wikipedia「Extended periodic table」',
  },
  janet: {
    t: 'Left-Step（Janet）',
    l: [
      'Charles Janet の 1928 年の表',
      '行は n + ℓ（主量子数と方位量子数の和）が同じ元素の並び',
      '左から f・d・p・s ブロック。He は s ブロックで Be の上',
      '日本語で広く使われる名前がないため、英語圏の一般名で表示。Janet の原典の名前ではない',
    ],
    s: '名前と形: 英語版 Wikipedia「Types of periodic tables」。綴りは Stewart, J. Chem. Educ. 87, 783 (2010)',
  },
  short: {
    t: '短周期型',
    l: [
      'Mendeleev の 1871 年の 8 族の表をもとにした現代版',
      'I〜VII 族は A と B の 2 列。VIII 族は 3 元素で 1 組、0 族は貴ガス',
      '族の下は最高酸化物の一般式（R は元素）',
      '＊ はランタノイドのうち Ce〜Lu（58–71）、＊＊ はアクチノイドのうち Th〜Lr（90–103）の行の入る位置',
      '0 族と 1871 年より後の元素を足し、Cu・Ag・Au の重複などを整理した形',
    ],
    s: '名前: コトバンク「短周期型周期表」。形: 英語版 Wikipedia「Types of periodic tables」の図',
  },
  pyr: {
    t: 'ピラミッド型',
    l: [
      'Thomsen（1895 年）と Bohr（1922 年）の表をもとに再構成',
      '周期を横の行に置き、同じ族の元素を線で接続（族は現行の族で再構成）',
      '破線は水素とハロゲンの関係',
    ],
    s: '名前: 日本語版 Wikipedia「周期表」の図の説明。形: The INTERNET Database of Periodic Tables の 368 番と 285 番',
  },
  spiral: {
    t: 'スパイラル周期表',
    l: [
      'Benfey の 1964 年の表をもとにした配置',
      '1 周で 1 周期。中心は水素',
      '遷移元素とランタノイド・アクチノイドは輪の外への張り出し',
    ],
    s: '名前: 日本語版 Wikipedia「周期表」の図の説明。形: 英語版 Wikipedia「Types of periodic tables」の図',
  },
  tell: {
    t: '地のらせん（vis tellurique）',
    l: [
      'Béguyer de Chancourtois の 1862 年の表',
      '原子量 16 で 1 周する円筒のらせんを切り開いた形。上の目盛りは原子量を 16 で割った余り',
      (n) => `黒い点は原子量どおりの位置。重なりを避けて右へずらした元素は ${n} 個`,
    ],
    s: '名前: 日本語版 Wikipedia「周期表」。形: The INTERNET Database of Periodic Tables の 7 番',
  },
};

export interface Scene {
  n: string;
  T: number;
  P: number;
  note?: string;
}
/** 場面（温度と圧力の組） */
export const SCENES: readonly Scene[] = [
  { n: '固体ヘリウム', T: 1.0, P: 30 },
  { n: '超流動ヘリウム', T: 1.8, P: 0.05 },
  { n: '液体ヘリウム', T: 4.2, P: 1 },
  { n: '液体窒素', T: 77, P: 1 },
  { n: '月の夜', T: 100, P: 3e-15, note: '圧力は月面付近の希薄な大気を想定した目安です。' },
  { n: '南極の冬', T: 184, P: 0.6 },
  { n: '火星の地表', T: 210, P: 0.006 },
  { n: '室温', T: 298.15, P: 1 },
  { n: '金星の地表', T: 737, P: 92 / 1.01325 },
  { n: '製鋼炉', T: 1873, P: 1 },
  { n: '太陽の表面', T: 5772, P: 0.1, note: '電離によるプラズマの生成は扱いません。' },
];
/** 温度と圧力が場面と同じか（0.1 % 以内） */
export const sceneAt = (T: number, P: number): number =>
  SCENES.findIndex((s) => Math.abs(s.T - T) / s.T < 1e-3 && Math.abs(Math.log10(s.P / P)) < 1e-3);

/** 既定の温度と圧力（ダブルクリック・Enter で戻る値） */
export const T0 = 298.15,
  P0 = 1;

/** つまみの目盛り [温度 K, 文字] */
export const T_TICKS: readonly (readonly [number, string])[] = [
  [0, '0'],
  [1, '1'],
  [3, '3'],
  [10, '10'],
  [30, '30'],
  [100, '100'],
  [300, '300'],
  [1000, '1000'],
  [3000, '3000'],
  [10000, '1万 K'],
];
/** 圧力のつまみの目盛り [位置 %, 文字] */
export const P_TICKS: readonly (readonly [string, string])[] = [-15, -12, -9, -6, -3, 0, 3].map(
  (x) => [(((x - PMIN) / (PMAX - PMIN)) * 100).toFixed(2), x === 0 ? '1 atm' : `10${sup(x)}`] as const,
);
/** つまみが近くに来たら合わせる値（1 atm・25 atm・0 ℃・25 ℃ など） */
export const T_SNAP = [1, LAMT, 4.2221, 77.355, 273.15, 298.15, 373.15, 1000],
  P_SNAP = [1e-15, 1e-12, 1e-9, 1e-6, 1e-3, LAMP, 1, 25, 92 / 1.01325, 1000];
