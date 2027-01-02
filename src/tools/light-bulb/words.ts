/** 図の中の名前と解説の文 */
import type { Note } from '@lib/ui/figure-notes';
import type { Kind } from './lamp';

type Pair = Record<Kind, Note>;

const filament: Note = {
  id: 'fil',
  name: 'フィラメント',
  text: 'タングステンの細い線を巻いたものです。電流が流れると 2000 ℃ を超えて光を出します。',
};
const glass: Pair = {
  home: {
    id: 'glass',
    name: 'ガラス球',
    text: '空気があるとフィラメントは燃えて切れるため、空気を抜いてアルゴンと少しの窒素を入れてあります。',
  },
  mini: {
    id: 'glass',
    name: 'ガラス球',
    text: '空気があるとフィラメントは燃えて切れるため、中を真空にしてあります。',
  },
};
const lead: Note = {
  id: 'lead',
  name: '導入線',
  text: '口金とフィラメントをつなぐ 2 本の線です。電流は片方から入ってもう片方から出ます。',
};
const shell: Note = {
  id: 'shell',
  name: '口金の側面',
  text: '電気の通り道の一方です。導入線がはんだでつながり、ねじの部分がソケットに触れます。',
};
const tip: Note = {
  id: 'tip',
  name: '中心の接点',
  text: '電気の通り道のもう一方です。黒いガラスが側面との間を絶縁しています。',
};
const anchor: Note = {
  id: 'anchor',
  name: 'アンカー',
  text: 'フィラメントが垂れないように支えるモリブデンの線です。電流は流れません。',
};
const stem: Pair = {
  home: {
    id: 'stem',
    name: 'ステム',
    text: 'フィラメントと導入線を支えるガラスの台です。空気が入らないように導入線のまわりを密封しています。',
  },
  mini: {
    id: 'stem',
    name: 'ガラスビーズ',
    text: '2 本の導入線の間隔を保つガラスの玉です。電気を通さないので線どうしはつながりません。',
  },
};
const coil: Pair = {
  home: {
    id: 'coil',
    name: '二重コイル',
    text: '伸ばすと約 46 cm の線をコイル状に巻き、そのコイルをもう一度巻いて長さ 2 cm にしてあります。隣の線が近いので気体に熱を奪われにくくなります。',
  },
  mini: {
    id: 'coil',
    name: 'コイル',
    text: '伸ばすと約 1.4 cm の線を長さ 2 mm ほどに巻いてあります。',
  },
};
const cool: Note = {
  id: 'cool',
  name: '端の暗い部分',
  text: '熱が太い導入線へ逃げるため、端ほど温度が低くなります。短いフィラメントほど影響が大きく出ます。',
};
const wire: Pair = {
  home: {
    id: 'wire',
    name: 'タングステンの線',
    text: '太さは約 0.05 mm で髪の毛の半分ほどです。金属の中で最も融点が高く、約 3400 ℃ まで溶けません。',
  },
  mini: {
    id: 'wire',
    name: 'タングステンの線',
    text: '太さは約 0.04 mm です。金属の中で最も融点が高く、約 3400 ℃ まで溶けません。',
  },
};
const inside: Note = {
  id: 'gap',
  name: 'コイルの内側',
  text: '向かい合う線からの光も届くので外側より明るく見えます。',
};
const ATOMS: readonly Note[] = [
  {
    id: 'surf',
    name: 'フィラメントの表面',
    text: '温度が高いとタングステンの原子が少しずつ飛び出します。線はだんだん細くなって最後に切れます。',
  },
  {
    id: 'gas',
    name: 'アルゴンの原子',
    text: '飛び出したタングステンの原子に当たって一部をフィラメントの表面へ押し戻します。熱を少し奪いますが、フィラメントは長持ちします。',
  },
  {
    id: 'fly',
    name: '飛び出した原子',
    text: '戻らなかった原子はガラスの内側に付きます。長く使った電球が黒ずむのはこのためです。',
  },
];

/** 「電球の拡大」の解説。段（全体・フィラメント・コイル・表面）ごとに並べる */
export const ZOOM_NOTES: Record<Kind, readonly (readonly Note[])[]> = {
  home: [
    [filament, glass.home, lead, anchor, stem.home, shell, tip],
    [coil.home, lead, anchor],
    [wire.home, inside],
    ATOMS,
  ],
  mini: [
    [filament, glass.mini, lead, stem.mini, shell, tip],
    [coil.mini, cool, lead],
    [wire.mini, inside],
    ATOMS.filter((n) => n.id !== 'gas'),
  ],
};
/** 「光のスペクトル」の解説 */
export const PRISM_NOTES: readonly Note[] = [
  {
    id: 'slit',
    name: 'スリット',
    text: '細いすき間です。光を細くして、分けた色が重ならないようにします。',
  },
  {
    id: 'prism',
    name: 'プリズム',
    text: '屈折する角度が色によって違うので光が色ごとに分かれます。図の角度は実際より大きくしてあります。',
  },
  {
    id: 'ir',
    name: '赤外線',
    text: '赤の外側にある目に見えない光です。電球が放つエネルギーの大部分を占めます。',
  },
  {
    id: 'thermo',
    name: '温度計',
    text: '光を吸収して温まります。1800 年にハーシェルがこの方法で赤外線を発見しました。',
  },
];

/** 図の読み上げ */
export const HELP = {
  zoom: '電球の拡大。ホイールか＋・−キーで拡大・縮小、ドラッグか左右の矢印キーで向きを変更',
  prism: 'プリズムで分けた光と 3 本の温度計。1〜3 キーで温度計を選択、ドラッグか左右の矢印キーで移動',
} as const;
/** 封入ガスが製品と違うときに、スペクトルの図の上に出す文 */
export const gasNote = (gas: boolean): string => (gas ? 'アルゴン入り' : '封入ガスなし（真空）');
