/** 空間ごとの名前・軸・凡例の文言と、同じ色の座標の書き方（DOM に依存しない） */
import { polar, rgb2hsl, rgb2hsv, rgb2lab, rgb2oklab, rgb2xy, type Vec3 } from './color';
import { dominant } from './locus';
import type { SolidKey, Space } from './solid';

export interface SpaceText {
  name: string;
  /** 色の一覧の 3 つの欄の見出し */
  axes: [string, string, string];
  /** 立体の下の凡例（HTML） */
  leg: (cone: boolean) => string;
  /** 断面の高さの表示 */
  cut: (y: number) => string;
  /** 分布の見出し（HTML） */
  hue: string;
  lt: string;
  /** 選択の見出しの前置き（HTML） */
  hueSel: string;
  ltSel: string;
  /** 高さの目盛りの名前と倍率 */
  ruler: [string, number];
}

export const SPACES: Record<Space, SpaceText> = {
  rgb: {
    name: 'sRGB',
    axes: ['R', 'G', 'B'],
    leg: () => '<b>sRGB</b> 立方体 · 高さ (R+G+B)/3 · 縦軸は黒と白の対角線',
    cut: (y) => `(R+G+B)/3 ${y.toFixed(3)}`,
    hue: '色相 H（HSV）',
    lt: 'RGB の平均 (R+G+B)/3',
    hueSel: 'HSV の色相 H',
    ltSel: 'sRGB の (R+G+B)/3',
    ruler: ['(R+G+B)/3', 1],
  },
  hsv: {
    name: 'HSV',
    axes: ['H', 'S', 'V'],
    leg: (cone) => `<b>HSV</b> ${cone ? '円錐' : '円柱'} · 高さ V · 半径 ${cone ? 'max − min' : 'S'} · 角度 H`,
    cut: (y) => `V ${y.toFixed(3)}`,
    hue: '色相 H',
    lt: 'V = max(R, G, B)',
    hueSel: 'HSV の色相 H',
    ltSel: 'HSV の V',
    ruler: ['V', 1],
  },
  hsl: {
    name: 'HSL',
    axes: ['H', 'S', 'L'],
    leg: (cone) => `<b>HSL</b> ${cone ? '双円錐' : '円柱'} · 高さ L · 半径 ${cone ? 'max − min' : 'S'} · 角度 H`,
    cut: (y) => `L ${y.toFixed(3)}`,
    hue: '色相 H',
    lt: 'L = (max + min)/2',
    hueSel: 'HSL の色相 H',
    ltSel: 'HSL の L',
    ruler: ['L', 1],
  },
  lab: {
    name: 'CIELAB',
    axes: ['L*', 'a*', 'b*'],
    leg: () => '<b>CIELAB</b> D65 · 高さ L* · 横 a* · 奥 b*',
    cut: (y) => `L* ${(y * 100).toFixed(1)}`,
    hue: '色相角 h<sub>ab</sub>',
    lt: 'CIELAB の明度 L*',
    hueSel: 'CIELAB の色相角 h<sub>ab</sub>',
    ltSel: 'CIELAB の明度 L*',
    ruler: ['L*', 100],
  },
  ok: {
    name: 'OKLCH',
    axes: ['L', 'C', 'h'],
    leg: () => '<b>OKLCH</b> · 高さ L · 半径 C · 角度 h',
    cut: (y) => `L ${y.toFixed(3)}`,
    hue: '色相 h（OKLCH）',
    lt: '明度 L（OKLab）',
    hueSel: 'OKLCH の色相 h',
    ltSel: 'OKLCH の L',
    ruler: ['L', 1],
  },
};

/** 立体の名前（図の左上） */
export function solidName(k: SolidKey): string {
  const s = k.split('-')[0] as Space;
  return (
    SPACES[s].name +
    (s === 'lab' ? ' D65' : '') +
    (k.endsWith('-cone') ? (s === 'hsl' ? ' 双円錐' : ' 円錐') : k.endsWith('-cyl') ? ' 円柱' : '')
  );
}

/** 小数 d 桁。−0 は 0 にし、負の符号は − にする */
export const fix = (v: number, d: number): string =>
  (Math.abs(v) < 0.5 * 10 ** -d ? 0 : v).toFixed(d).replace('-', '−');

/** 座標の表の欄。xy（CIE 1931）と dw（主波長）も扱う */
export type CoordKey = Space | 'xy' | 'dw';

/** 色の座標の文字列。角度は「12°」、% は「91 %」と書く。決まらない値（無彩色の色相・黒の xy）は — */
export function coords(sp: CoordKey, rgb: Vec3): string[] {
  const [r, g, b] = rgb;
  if (sp === 'rgb') return rgb.map((v) => String(Math.round(v * 255)));
  if (sp === 'hsv' || sp === 'hsl') {
    const c = sp === 'hsv' ? rgb2hsv(r, g, b) : rgb2hsl(r, g, b),
      /* 無彩色（max = min）は色相が決まらない */
      gray = Math.max(r, g, b) - Math.min(r, g, b) < 1e-9;
    return [gray ? '—' : `${fix(c[0], 0)}°`, `${fix(c[1] * 100, 0)} %`, `${fix(c[2] * 100, 0)} %`];
  }
  if (sp === 'lab') return rgb2lab(r, g, b).map((v) => fix(v, 1));
  if (sp === 'xy') {
    const p = rgb2xy(r, g, b);
    return p ? [fix(p[0], 4), fix(p[1], 4)] : ['—'];
  }
  if (sp === 'dw') {
    const p = rgb2xy(r, g, b),
      d = p && dominant(p[0], p[1]);
    return [d ? `${d.comp ? '補色主波長 ' : ''}${d.nm.toFixed(0)} nm` : '—'];
  }
  const ok = rgb2oklab(r, g, b),
    p = polar(ok[1], ok[2]);
  return [fix(ok[0], 3), fix(p[0], 3), p[0] < 2e-4 ? '—' : `${fix(p[1], 1)}°`];
}

/** 座標の表の列: [欄, 見出し, 軸] */
export const TABLE_COLS: readonly [CoordKey, string, string][] = [
  ['rgb', 'sRGB', 'R G B'],
  ['hsv', 'HSV', 'H S V'],
  ['hsl', 'HSL', 'H S L'],
  ['lab', 'CIELAB', 'L* a* b*'],
  ['ok', 'OKLCH', 'L C h'],
  ['xy', 'CIE 1931', 'x y'],
  ['dw', '主波長', 'nm'],
];
