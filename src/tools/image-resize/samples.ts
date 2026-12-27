/** サンプル画像の一覧。file は画像ファイル（768 × 512）、gen はブラウザの中で描く画像。c は最初の中心と拡大鏡の位置（違いの出る所） */
import type { Img } from './resample';
import { genDusk } from './samples/dusk';
import { genNewspaper } from './samples/newspaper';
import { genTestCard } from './samples/testcard';
import { genTopo } from './samples/topo';

export type Center = readonly [cx: number, cy: number, lx: number, ly: number];
export interface Sample {
  id: string;
  n: string;
  c: Center;
  file?: string;
  gen?: () => Img;
}
export const SAMPLES: readonly Sample[] = [
  { id: 'scene', n: '湖畔', c: [514, 267, 512, 264], file: 'lakeside' },
  { id: 'station', n: '駅', c: [208, 95, 212, 90], file: 'station' },
  { id: 'moon', n: '月面', c: [652, 330, 658, 330], file: 'limb' },
  { id: 'text', n: '新聞', c: [120, 131, 114, 131], gen: genNewspaper },
  { id: 'topo', n: '地形図', c: [270, 152, 262, 166], gen: genTopo },
  { id: 'pixel', n: 'ドット絵', c: [60, 60, 64, 66], gen: genDusk },
  { id: 'chart', n: 'テストカード', c: [262, 300, 268, 290], gen: genTestCard },
  { id: 'floor', n: '市松', c: [590, 285, 598, 280], file: 'spheres' },
];
