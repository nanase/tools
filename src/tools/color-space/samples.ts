/**
 * サンプル画像。写真はホワイトバランスのページの public/white-balance/<photo>.jpg（800 × 500、画像生成で作ったもの）を同じ URL で読む。
 * 色票はコードで描く（写真では色の値が決まらないため）
 */
import { mulberry32 } from '@lib/num/rng';

export interface Sample {
  id: string;
  name: string;
  /** public/white-balance/ の写真の名前。無ければ draw で描く */
  photo?: string;
  draw?: (c: CanvasRenderingContext2D) => void;
}

/** 色票の大きさ */
export const CHART_W = 320,
  CHART_H = 200;

/** 色票の 24 色（ColorChecker Classic の 2014 年 11 月より前の製造元の sRGB の値。出典は SOURCES.md） */
export const CHART_HEX = [
  '#735244',
  '#c29682',
  '#627a9d',
  '#576c43',
  '#8580b1',
  '#67bdaa',
  '#d67e2c',
  '#505ba6',
  '#c15a63',
  '#5e3c6c',
  '#9dbc40',
  '#e0a32e',
  '#383d96',
  '#469449',
  '#af363c',
  '#e7c71f',
  '#bb5695',
  '#0885a1',
  '#f3f3f3',
  '#c8c8c8',
  '#a0a0a0',
  '#7a7a7a',
  '#555555',
  '#343434',
] as const;

/**
 * 色票を描く。背景は暗い灰色。面ごとの色が立体の 1 点に重ならないよう、±3 の小さなノイズを足す
 * （シードを固定した乱数で毎回同じ画像にする）
 */
export function drawChart(c: CanvasRenderingContext2D): void {
  c.fillStyle = '#262626';
  c.fillRect(0, 0, CHART_W, CHART_H);
  CHART_HEX.forEach((h, i) => {
    const x = 12 + (i % 6) * 50,
      y = 12 + Math.floor(i / 6) * 46;
    c.fillStyle = h;
    c.beginPath();
    c.roundRect(x, y, 44, 40, 4);
    c.fill();
  });
  const rnd = mulberry32(5),
    d = c.getImageData(0, 0, CHART_W, CHART_H),
    p = d.data;
  for (let i = 0; i < p.length; i += 4) {
    const n = (rnd() - 0.5) * 6;
    p[i] += n;
    p[i + 1] += n;
    p[i + 2] += n;
  }
  c.putImageData(d, 0, 0);
}

export const SAMPLES: readonly Sample[] = [
  { id: 'table', name: '食卓', photo: 'table' },
  { id: 'autumn', name: '紅葉の林', photo: 'autumn' },
  { id: 'beach', name: '海辺', photo: 'beach' },
  { id: 'aquarium', name: '水槽', photo: 'aquarium' },
  { id: 'chart', name: '色票', draw: drawChart },
];
