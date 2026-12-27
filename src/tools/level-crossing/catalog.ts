/** 設備の名前と解説・視点の名前・「もしも」の場面の名前。画面とテストの両方から使う */
import type { Dev } from './places';
import type { Story } from './sim';

export interface Info {
  id: Dev;
  name: string;
  text: string;
}
/** 設備の一覧の順。前後のボタンもこの順に移る */
export const INFOS: readonly Info[] = [
  {
    id: 'lamp',
    name: '警報灯',
    text: '2 つの赤いランプが交互に点滅し、列車が近いことを知らせます。45 m 以上離れた所から見えるように付けます。',
  },
  {
    id: 'cross',
    name: '踏切警標',
    text: '踏切の場所を示す黄と黒の標識です。警報機のない踏切にも立っています。',
  },
  {
    id: 'arrow',
    name: '列車進行方向指示器',
    text: '列車の進む向きを矢印で示します。両方の矢印が点いたときは両方向から列車が来ます。',
  },
  {
    id: 'horn',
    name: 'スピーカ',
    text: '高さの近い 2 つの音を重ねて 1 分間に約 130 回鳴らします。遮断が終わると音を小さくする踏切もあります。',
  },
  {
    id: 'button',
    name: '非常ボタン',
    text: '踏切の中で車などが動けなくなったときに押します。近づく列車の運転士へ停止の信号を出します。',
  },
  {
    id: 'gate',
    name: '遮断機',
    text: 'モータで遮断かんを上げ下げします。電源が切れると遮断かんが自分の重さで下りる機種が基本です。',
  },
  {
    id: 'pole',
    name: '遮断かん',
    text: '長さ 8 m で 5 kg に満たない樹脂製の軽いものもあります。踏切に閉じ込められたときは車でゆっくり押して外へ出ます。根元が斜め上に曲がり、車を通すものもあります。',
  },
  {
    id: 'eye',
    name: '障害物検知装置',
    text: '踏切に残った車を光などで見つけ、列車に知らせます。付いていない踏切もあり、すべての物を検知できるわけではありません。',
  },
  {
    id: 'flash',
    name: '特殊信号発光機',
    text: '非常ボタンや障害物検知装置が働くと赤く光り、運転士に停止を伝えます。ふだんは消えています。',
  },
  {
    id: 'sensor',
    name: '踏切制御子',
    text: '車輪と車軸が左右のレールを電気的につなぐと、列車が来たと分かります。警報を始める所と終える所に置きます。',
  },
  { id: 'box', name: '器具箱', text: '列車の検知を受けて警報機と遮断機を動かす装置を収めています。' },
];
export const infoOf = (id: Dev): Info => INFOS.find((q) => q.id === id) ?? INFOS[0];

/** ふだんの映像の視点と、「しくみ」の視点。auto は場面に合わせて切り替える */
export type View = 'front' | 'top' | 'driver' | 'gate';
export type Mech = 'all' | 'detect';
export type Pick = 'auto' | View | Mech;
export const VIEWS: readonly { v: Pick; name: string }[] = [
  { v: 'auto', name: 'おまかせ' },
  { v: 'front', name: '踏切の前' },
  { v: 'top', name: '上から' },
  { v: 'driver', name: '列車の運転台' },
  { v: 'gate', name: '遮断機の前' },
  { v: 'all', name: '踏切の全体' },
  { v: 'detect', name: '警報開始点' },
];
/** 場面ごとに選べる視点 */
export function viewsOf(story: boolean, xray: boolean): readonly Pick[] {
  if (story) return ['auto', 'front', 'top', 'driver', 'gate'];
  return xray ? ['auto', 'all', 'detect'] : ['front', 'top', 'driver', 'gate'];
}
export const IFS: readonly { v: Story; name: string }[] = [
  { v: 'escape', name: '踏切に閉じ込められたら' },
  { v: 'button', name: '踏切で動けなくなったら' },
];
