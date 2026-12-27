/** アンチエイリアスのページの手法・年表・工程の文。工程と図の上の説明は体言止めで句点を付けない */

export const METHODS = ['none', 'ssaa', 'msaa', 'fxaa', 'smaa', 'taa'] as const;
export type Method = (typeof METHODS)[number];

export const NAME: Record<Method, string> = {
  none: 'なし',
  ssaa: 'SSAA',
  msaa: 'MSAA',
  fxaa: 'FXAA',
  smaa: 'SMAA',
  taa: 'TAA',
};
/** サンプル点の数を使う手法 */
export const usesN = (m: Method): boolean => m === 'ssaa' || m === 'msaa';
/** ラベルの名前（サンプル点の数を使う手法は数を添える） */
export const label = (m: Method, n: number): string => (usesN(m) ? `${NAME[m]} ${n}x` : NAME[m]);

/** 年表の行。y 年、w 生まれたところ、got 解いたこと、weak 残った弱点、rf 出典の番号（0 はなし） */
export const HISTORY: Record<Method, { y: string; w: string; got: string; weak: string; rf: number }> = {
  none: {
    y: '1977',
    w: 'Franklin Crow の論文',
    got: 'ギザギザの原因が標本化の折り返し（エイリアシング）だと示した',
    weak: '縁が階段になり、細い線は途切れ、動くとちらつく',
    rf: 1,
  },
  ssaa: {
    y: '2000',
    w: '家庭用の GPU（3dfx Voodoo5 など）',
    got: '1 画素の中の何点もの色を計算して平均し、縁も細かな縞も滑らかになる',
    weak: '計算量もメモリもサンプル点の数だけ倍になる',
    rf: 0,
  },
  msaa: {
    y: '2001',
    w: 'NVIDIA GeForce3（原型は 1993 年の SGI RealityEngine）',
    got: '物が画素を覆うかどうかだけを複数の点で調べ、色の計算は 1 回で済む',
    weak: '物の内側の模様や光の反射のちらつきが残り、描いた後で光を計算する方式（ディファードシェーディング）とも相性が悪い',
    rf: 2,
  },
  fxaa: {
    y: '2009',
    w: 'NVIDIA の Timothy Lottes',
    got: '描き終えた画像だけから縁を探してぼかし、処理はほとんど重くならない',
    weak: '細かな模様や文字までぼけ、動くとちらつく',
    rf: 3,
  },
  smaa: {
    y: '2012',
    w: 'Jorge Jimenez ら（サラゴサ大学と Crytek）。もとは 2009 年の MLAA（Intel の Alexander Reshetov）',
    got: '縁の形（L 字・Z 字）から混ぜる割合を決め、ぼけを減らす',
    weak: '途切れた細い線はつなげない',
    rf: 5,
  },
  taa: {
    y: '2014',
    w: 'Epic Games の Brian Karis（Unreal Engine 4）',
    got: 'フレームごとにサンプル点をずらして重ね、時間をかけて点を増やす',
    weak: '動く物に残像が出て、全体もややぼける',
    rf: 6,
  },
};

/**
 * 場面。手法の差の出方が違う 3 つの種類に分ける。
 * 各種類の先頭の id は、場面が種類ごとに 1 つだったときに保存した値と同じにしてある（保存した値が残っていれば、同じ種類の先頭の場面になる）
 */
export type SceneKey = 'hill' | 'tulips' | 'map' | 'topo' | 'metal' | 'workshop' | 'ball';
export interface SceneDef {
  id: SceneKey;
  name: string;
  /** 映像の代替テキスト */
  alt: string;
}
export const KINDS: readonly { name: string; scenes: readonly SceneDef[] }[] = [
  {
    name: '細い線と縁',
    scenes: [
      { id: 'hill', name: '夕日の庭先', alt: '夕日に照らされた家と柵、奥の畑に立つ風車' },
      { id: 'tulips', name: '朝の花畑', alt: '花畑と水路のそばに立つれんがの風車' },
    ],
  },
  {
    name: '文字と線',
    scenes: [
      { id: 'map', name: '街の空撮', alt: '真上から見下ろし、ゆっくり回る街と地名の文字' },
      { id: 'topo', name: '登山地図', alt: '机に広げ、ゆっくり回る登山地図と方位磁針' },
    ],
  },
  {
    name: '光る金属',
    scenes: [
      { id: 'metal', name: '朝の台所', alt: '灯りの揺れる台所に並ぶ、やかんと銅の鍋とボウル' },
      { id: 'workshop', name: '作業台', alt: '揺れる灯りの下で鋼の作業台に並ぶ、歯車とボルトとばね' },
      { id: 'ball', name: '球と波板', alt: '灯りが映る波板の床と金属の球' },
    ],
  },
];
export const SCENE_LIST: readonly SceneDef[] = KINDS.flatMap((k) => k.scenes);

/** 工程で映像に重ねるもの */
export type Overlay = 'none' | 'loupe' | 'luma' | 'edge' | 'weight' | 'raw';
/** 工程。[名前, ボタンの補足, 図の上の説明, 重ね]。N はサンプル点の数に置き換える */
export type Step = readonly [string, string, string, Overlay];

/** 初めの「映像」の工程の説明 */
const CAP0: Record<Method, string> = {
  none: '画素の中心の 1 点で描いた映像',
  ssaa: '1 画素に N 点の色を平均した映像',
  msaa: '物が覆う範囲を N 点で調べ、色は 1 回だけ計算した映像',
  fxaa: '描いた後で縁を探してぼかした映像',
  smaa: '描いた後で縁の形に合わせて混ぜた映像',
  taa: '点をずらして描いたフレームを何枚も重ねた映像',
};
const MORE: Record<Method, readonly Step[]> = {
  none: [['サンプル点', '中心の 1 点', '拡大した画素（白い丸は色を決める点）', 'loupe']],
  ssaa: [['サンプル点', '1 画素に N 点', '1 画素に N 点、すべての点で色を計算', 'loupe']],
  msaa: [
    ['覆う範囲', '縁だけ細かく', '点は覆われているかを調べる位置、× は色を計算する位置、数字は計算の回数', 'loupe'],
  ],
  fxaa: [
    ['明るさ', '白黒にする', '明るさだけにした映像', 'luma'],
    ['縁を探す', '明るさの差', '明るさの差が大きい画素（桃色が濃いほど強くぼかす）', 'edge'],
  ],
  smaa: [
    ['縁を探す', '境目の線', '桃色は横の縁、水色は縦の縁', 'edge'],
    ['形を見る', 'L 字と Z 字', '縁の形から決めた混ぜる割合（黄色が濃いほど多く混ぜる）', 'weight'],
  ],
  taa: [
    ['ずらした 1 枚', '毎回ずらす', 'サンプル点を毎回少しずらして描いた 1 枚', 'raw'],
    [
      '前と混ぜる',
      '動いた分ずらす',
      '動いた分ずらした前のフレームを 9 割、今のフレームを 1 割（黄色の点は最近 8 回のサンプル点）',
      'loupe',
    ],
  ],
};
/** 手法 m の工程（初めは「映像」） */
export function steps(m: Method, n: number): Step[] {
  const put = (s: string) => s.replace('N', String(n));
  return [['映像', '設定どおり', CAP0[m], 'none'] as Step, ...MORE[m]].map(
    ([a, b, c, o]) => [a, put(b), put(c), o] as const,
  );
}
/** 工程の説明で最も長い文（場所を取っておくため） */
export const LONGEST = [...Object.values(CAP0), ...Object.values(MORE).flatMap((s) => s.map((x) => x[2]))].reduce(
  (a, s) => (s.length > a.length ? s : a),
  '',
);
/** 工程のボタンの数の最大 */
export const MAX_STEPS = 1 + Math.max(...Object.values(MORE).map((s) => s.length));

/**
 * 1 画素で色を計算する回数と、使うメモリ（なしとの比）。
 * MSAA の回数は実際に数えた値（shades）を使う。SMAA は縁と混ぜる量の画像、TAA は前のフレームの分を足す
 */
export function cost(m: Method, n: number, shades?: number): { shade: string; mem: string } {
  switch (m) {
    case 'ssaa':
      return { shade: String(n), mem: String(n) };
    case 'msaa':
      return { shade: (shades ?? 1).toFixed(2), mem: String(n) };
    case 'smaa':
      return { shade: '1', mem: '1.5' };
    case 'taa':
      return { shade: '1', mem: '2' };
    default:
      return { shade: '1', mem: '1' };
  }
}
/** 計算結果の補足 */
export const COST_NOTE: Record<Method, string> = {
  none: '画素の中心の 1 点だけ',
  ssaa: 'サンプル点の数だけ',
  msaa: '縁の画素だけ増える',
  fxaa: '描いた後に縁を探す',
  smaa: '描いた後に縁の形を見る',
  taa: '前のフレームを読む',
};
