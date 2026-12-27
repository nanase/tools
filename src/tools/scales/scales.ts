/** 音階の一覧。高さはすべて、いちばん下の音からのセント（1 オクターブ = 1200）で持つ */
import { SPREAD } from './spread';

export type Basis = 'mean' | 'one' | 'theory';
export interface Scale {
  id: string;
  name: string;
  area: string;
  /** 一覧に出す短い地名 */
  place: string;
  basis: Basis;
  /** 上の音の手前まで */
  c: readonly number[];
  /** 上の音。実測では 1200 からずれることがある */
  oct: number;
  /** 下りで高さが替わる音 */
  down?: Readonly<Record<number, number>>;
  /** 5 音の旋律に使う音（省くと、5 音はそのまま、7 音は 7 音の旋律を使う） */
  pick?: readonly number[];
  /** 上りで飛ばす音 */
  skip?: readonly number[];
  /** よりどころになる音の番号 */
  core: readonly number[];
  /** 楽器や記録ごとの値 */
  dots?: readonly (readonly number[])[];
  about: string;
  src: string;
}
/** 楽器ごとの値の平均 */
const mean = (d: readonly (readonly number[])[]): { c: number[]; oct: number } => {
  const m = d[0].map((_, i) => Math.round(d.reduce((a, r) => a + r[i], 0) / d.length));
  return { c: m.slice(0, -1), oct: m[m.length - 1] };
};
/** 1885 年の論文にある箏の 3 つの調弦。第 5 弦から数え直した */
const KOTO = [
  [0, 112, 498, 702, 814, 1200],
  [0, 82, 481, 674, 838, 1200],
  [0, 107, 517, 702, 854, 1200],
];
export const SCALES: readonly Scale[] = [
  {
    id: 'major',
    name: '長音階',
    area: 'ピアノの音階',
    place: '西洋音楽',
    basis: 'theory',
    c: [0, 200, 400, 500, 700, 900, 1100],
    oct: 1200,
    core: [0, 4],
    about: 'ピアノの白い鍵盤をドから順に弾いた並びです。どの音も 1 オクターブを 12 等分した位置にあります。',
    src: '12 平均律の計算値',
  },
  {
    id: 'minor',
    name: '旋律的短音階',
    area: 'ピアノの音階',
    place: '西洋音楽',
    basis: 'theory',
    c: [0, 200, 300, 500, 700, 900, 1100],
    oct: 1200,
    down: { 5: 800, 6: 1000 },
    core: [0, 4],
    about: '6 番目と 7 番目の音が下りでは半音低くなります。',
    src: '12 平均律の計算値',
  },
  {
    id: 'miyako',
    name: '都節音階',
    area: '日本',
    place: '箏・三味線',
    basis: 'theory',
    c: [0, 112, 498, 702, 814],
    oct: 1200,
    core: [0, 2, 3],
    dots: KOTO,
    about:
      '箏や三味線の曲に多い並びです。いちばん下の音のすぐ上は間隔が狭く、その先は大きく開きます。1885 年の論文にある 3 つの箏の調弦は互いに少しずつ違います。',
    src: 'Ellis 1885（箏の平調子）・小泉文夫の説（植村幸生 2017 の解説による）',
  },
  {
    id: 'minyo',
    name: '民謡音階',
    area: '日本',
    place: '民謡・わらべ歌',
    basis: 'theory',
    c: [0, 294, 498, 702, 996],
    oct: 1200,
    core: [0, 2, 3],
    about:
      '民謡やわらべ歌に多い並びです。ドとファのように離れた 2 つの音がよりどころで、その間に 1 つだけ音が入ります。',
    src: '小泉文夫の説（植村幸生 2017 の解説による）の並びを 5 度の積み重ねで計算',
  },
  {
    id: 'ritsu',
    name: '律音階',
    area: '日本',
    place: '雅楽・声明',
    basis: 'theory',
    c: [0, 204, 498, 702, 906],
    oct: 1200,
    core: [0, 2, 3],
    about: '雅楽や声明に多い並びです。よりどころの音は民謡音階と同じで、間に入る音だけが低くなります。',
    src: '小泉文夫の説（植村幸生 2017 の解説による）の並びを 5 度の積み重ねで計算',
  },
  {
    id: 'ryukyu',
    name: '琉球音階',
    area: '日本',
    place: '沖縄',
    basis: 'theory',
    c: [0, 408, 498, 702, 1110],
    oct: 1200,
    core: [0, 2, 3],
    about:
      '沖縄の音楽に多い並びです。間に入る音が高く、すぐ上のよりどころの音に近づきます。どの音をよりどころとみるかには別の説もあり、3 番目の音は歌で高めになることがあります。',
    src: '小泉文夫の説（植村幸生 2017 の解説による）の並びを 5 度の積み重ねで計算（別の説は金城厚 1990）',
  },
  {
    id: 'gong',
    name: '五声の宮調式',
    area: '東・東南アジア',
    place: '中国',
    basis: 'theory',
    c: [0, 204, 408, 702, 906],
    oct: 1200,
    core: [0, 3],
    about:
      'ドとソの間隔を積み重ねて決めた 5 つの音の並びです。同じ 5 音でも、どの音を中心にするかで別の音階になります。',
    src: '三分損益法の計算値',
  },
  {
    id: 'slendro',
    name: 'スレンドロ',
    area: '東・東南アジア',
    place: 'ジャワ',
    basis: 'mean',
    ...mean(SPREAD.slendro),
    core: [],
    dots: SPREAD.slendro,
    about:
      'ガムランの 5 音の調律です。5 つの間隔がどれも近い広さで、いちばん上の音は 1 オクターブより少し高くなります。値は 28 組の楽器の平均で、組ごとに少しずつ違います。',
    src: 'Surjodiningrat ほか 1972（28 組の平均・データベース DaMuSc に収録）',
  },
  {
    id: 'pelog',
    name: 'ペロッグ',
    area: '東・東南アジア',
    place: 'ジャワ',
    basis: 'mean',
    ...mean(SPREAD.pelog),
    pick: [0, 1, 2, 4, 5],
    core: [],
    dots: SPREAD.pelog,
    about:
      'ガムランの 7 音の調律です。狭い間隔と広い間隔が混ざります。曲ではおもに 5 つの音を選んで使うため、旋律もそのうちの 5 音で鳴らします。',
    src: 'Surjodiningrat ほか 1972（23 組の平均・データベース DaMuSc に収録）',
  },
  {
    id: 'thai',
    name: 'タイの 7 音',
    area: '東・東南アジア',
    place: 'タイ',
    basis: 'one',
    c: [0, 180, 364, 528, 699, 898, 1055],
    oct: 1218,
    core: [],
    dots: SPREAD.thai,
    about:
      'ゴングを並べた楽器コーン・ウォン・ヤイ 1 台の値です。1 オクターブを 7 等分した調律といわれてきましたが、測った間隔はそろっていません。',
    src: 'Garzoli の実測（データベース DaMuSc に収録）',
  },
  {
    id: 'bhupali',
    name: 'ブーパーリー',
    area: 'インド',
    place: '北インド',
    basis: 'theory',
    c: [0, 204, 386, 702, 884],
    oct: 1200,
    core: [0, 2, 4],
    about:
      '5 つの音を使うラーガ（節回しの決まりも含む旋律の型）です。中国の宮調式と並びはほぼ同じですが、3 番目と 5 番目の音を大事にします。',
    src: '純正律の計算値',
  },
  {
    id: 'bhairav',
    name: 'バイラヴ',
    area: 'インド',
    place: '北インド',
    basis: 'theory',
    c: [0, 112, 386, 498, 702, 814, 1088],
    oct: 1200,
    core: [0, 1, 5],
    about: '長音階に比べて 2 番目と 6 番目の音が低いラーガです。歌や弦楽器では、この 2 つの音をゆっくり揺らします。',
    src: '純正律の計算値',
  },
  {
    id: 'bhimpalasi',
    name: 'ビームパラーシー',
    area: 'インド',
    place: '北インド',
    basis: 'theory',
    c: [0, 204, 316, 498, 702, 906, 1018],
    oct: 1200,
    pick: [0, 2, 3, 4, 6],
    skip: [1, 5],
    core: [0, 3],
    about:
      '上りでは 2 番目と 6 番目の音を飛ばし、下りでは 7 つの音をすべて使うラーガです。旋律に「上りと下り」を選ぶと違いが分かります。',
    src: '純正律の計算値',
  },
  {
    id: 'rast',
    name: 'ラスト（エジプト）',
    area: 'アラブ・トルコ',
    place: 'アラブ音楽',
    basis: 'one',
    c: [0, 201, 356, 494, 700, 903, 1047],
    oct: 1200,
    down: { 6: 997 },
    core: [0, 4],
    about: '3 番目の音が鍵盤のミ♭とミの間にあります。下りでは 7 番目の音が低くなります。',
    src: 'Mokhtar & Mosharrafa 1937（カーヌーンの実測・データベース DaMuSc に収録）',
  },
  {
    id: 'rastt',
    name: 'ラスト（トルコ）',
    area: 'アラブ・トルコ',
    place: 'トルコの古典音楽',
    basis: 'theory',
    c: [0, 204, 385, 498, 702, 906, 1087],
    oct: 1200,
    down: { 6: 996 },
    core: [0, 4],
    about: 'エジプトのラストと同じ名前でも、3 番目の音は高くなります。置く場所は地域によって違います。',
    src: 'トルコの理論（1 オクターブを 53 に分ける数え方）',
  },
  {
    id: 'bayati',
    name: 'バヤーティー',
    area: 'アラブ・トルコ',
    place: 'アラブ音楽',
    basis: 'one',
    c: [0, 155, 293, 499, 702, 796, 999],
    oct: 1200,
    core: [0, 3],
    about: '2 番目の音が鍵盤のレ♭とレの間にあります。4 番目の音もよりどころになります。',
    src: 'Mokhtar & Mosharrafa 1937 の実測（データベース DaMuSc に収録）から計算',
  },
  {
    id: 'hijaz',
    name: 'ヒジャーズ',
    area: 'アラブ・トルコ',
    place: 'アラブ音楽',
    basis: 'one',
    c: [0, 115, 403, 499, 702, 796, 999],
    oct: 1200,
    core: [0, 3],
    about: '2 番目と 3 番目の音の間が大きく開きます。演奏では、この間を少し狭めることが多いといわれます。',
    src: 'Mokhtar & Mosharrafa 1937 の実測（データベース DaMuSc に収録）から計算',
  },
  {
    id: 'tizita',
    name: 'ティジータ',
    area: 'アフリカ',
    place: 'エチオピア',
    basis: 'one',
    c: [0, 210, 385, 725, 865],
    oct: 1190,
    core: [0],
    about: 'アムハラの人びとの歌に使われる 5 音のケニェット（音階の型）です。値は録音から求めたおよその間隔です。',
    src: 'Kimberlin のレコードの解説書（Kimberlin 1976 の値）',
  },
  {
    id: 'ambassel',
    name: 'アンバッセル',
    area: 'アフリカ',
    place: 'エチオピア',
    basis: 'one',
    c: [0, 120, 465, 700, 835],
    oct: 1195,
    core: [0],
    about: 'ティジータと同じケニェットの 1 つです。いちばん下の音のすぐ上は間隔が狭く、日本の都節音階に似ています。',
    src: 'Kimberlin のレコードの解説書（Kimberlin 1976 の値）',
  },
  {
    id: 'asena',
    name: 'ヴァリンバの 7 音',
    area: 'アフリカ',
    place: 'マラウイ',
    basis: 'mean',
    ...mean(SPREAD.asena),
    core: [],
    dots: SPREAD.asena,
    about:
      'アセナの人びとの木琴ヴァリンバの調律です。7 つの間隔がどれも近い広さになります。値は 11 台の平均で、いちばん低い鍵から 8 本分を並べました。',
    src: 'Van Zanten 1980（データベース DaMuSc に収録）',
  },
  {
    id: 'dorian',
    name: 'ドリア旋法',
    area: 'ヨーロッパ・アメリカ',
    place: '教会の聖歌',
    basis: 'theory',
    c: [0, 204, 294, 498, 702, 906, 996],
    oct: 1200,
    core: [0, 4],
    about: '中世の聖歌の旋法です。終わりの音と、同じ高さで長く唱える音がよりどころになります。',
    src: 'ピタゴラス音律の計算値',
  },
  {
    id: 'phrygian',
    name: 'フリギア旋法',
    area: 'ヨーロッパ・アメリカ',
    place: '教会の聖歌',
    basis: 'theory',
    c: [0, 90, 294, 498, 702, 792, 996],
    oct: 1200,
    core: [0, 5],
    about: '中世の聖歌の旋法です。終わりの音のすぐ上に狭い間隔があります。',
    src: 'ピタゴラス音律の計算値',
  },
  {
    id: 'blues',
    name: 'ブルース',
    area: 'ヨーロッパ・アメリカ',
    place: 'アメリカ',
    basis: 'mean',
    c: [0, 319, 498, 583, 702, 1038],
    oct: 1200,
    pick: [0, 1, 2, 4, 5],
    core: [0, 4],
    about:
      '2 番目・4 番目・6 番目の音は古いブルースの録音 15 曲の平均です。歌い手が音の高さを動かしながら歌うため、高さは 1 つに決まりません。',
    src: 'Cutting 2018 の要旨（3 番目と 5 番目の音は計算値）',
  },
];
export const AREAS = [...new Set(SCALES.map((s) => s.area))];
export const BASIS: Record<Basis, string> = { mean: '実測の平均', one: '実測の 1 例', theory: '理論値' };
/** 値の性質の説明。鍵盤の音階には付けない */
export const NOTE: Record<Basis, string> = {
  mean: '楽器や録音ごとの値は少しずつ違います。',
  one: '別の楽器や演奏では少し違う値になります。',
  theory: '計算で求めた目安で、実際の演奏では高さが少しずつ違います。',
};
/** 上の音まで入れた並び */
export const full = (s: Scale): number[] => [...s.c, s.oct];
