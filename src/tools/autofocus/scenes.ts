/** 選べる写真と、合わせる場所の候補。場面ごとに奥行きの差とピントの合いにくさが違う */

/** 合いにくい理由。flat 模様がない、line 横じま、grid 同じ模様のくり返し */
export type Why = 'flat' | 'line' | 'grid';
export interface Spot {
  k: string;
  name: string;
  /** 写真の中の位置 [mm]。写真の中央が原点で、y は上が正 */
  x: number;
  y: number;
  /** そこにある物の距離 [m]。写真の層の距離とそろえる */
  u: number;
  why?: Why;
  /** 手前の細い物を通して見る場所。合うと、手前の物は大きくぼけて見えなくなる */
  through?: true;
}
export interface Scene {
  k: string;
  name: string;
  spots: readonly Spot[];
}

export const SCENES: readonly Scene[] = [
  {
    k: 'street',
    name: '街角',
    spots: [
      { k: 'cat', name: '猫', x: 0.2, y: -4.4, u: 2.5 },
      { k: 'bush', name: '花の植木箱', x: -13, y: -0.2, u: 3.4 },
      { k: 'town', name: '遠くの建物', x: 0.4, y: 7.8, u: 120 },
      { k: 'wall', name: '白い壁', x: 15.6, y: 9.2, u: 5, why: 'flat' },
      { k: 'grid', name: '縦格子', x: 15.9, y: 1.8, u: 5, why: 'grid' },
    ],
  },
  /* 近い物どうしは距離の差が小さくても、レンズが大きく動く */
  {
    k: 'cafe',
    name: '喫茶店',
    spots: [
      { k: 'cup', name: 'カップの模様', x: -1.6, y: -6.8, u: 1.15 },
      { k: 'plant', name: '鉢植えの葉', x: -13, y: -1.2, u: 0.98 },
      { k: 'book', name: '本の背', x: 10, y: 1.6, u: 1.6 },
      { k: 'tree', name: '窓の外の花', x: -7.6, y: 6.2, u: 25 },
      { k: 'blind', name: 'ブラインド', x: 1.6, y: 6.6, u: 4, why: 'line' },
    ],
  },
  /* 遠い物どうしは距離が大きく違っても、レンズの位置がほとんど同じ */
  {
    k: 'lake',
    name: '湖',
    spots: [
      { k: 'gull', name: 'カモメ', x: 8.9, y: -6.4, u: 5 },
      { k: 'boat', name: 'ヨット', x: -3.6, y: 1.2, u: 90 },
      { k: 'peak', name: '雪の山', x: 5.7, y: 8.4, u: 3000 },
      { k: 'flower', name: '手前の花', x: -14.4, y: -5.6, u: 1.8 },
      { k: 'sky', name: '雲のない空', x: -14, y: 10, u: 3000, why: 'flat' },
    ],
  },
  /* 手前の金網と奥の動物が、測る範囲に両方入る */
  {
    k: 'zoo',
    name: '動物園',
    spots: [
      { k: 'zebra', name: '金網越しのシマウマ', x: -9.4, y: -1.2, u: 10, through: true },
      { k: 'giraffe', name: 'キリンの首', x: -14, y: 7.8, u: 18 },
      { k: 'sign', name: '看板', x: 12.7, y: -6.9, u: 1.3 },
      { k: 'roof', name: '遠くの屋根', x: 13.6, y: 9.6, u: 40 },
    ],
  },
];
