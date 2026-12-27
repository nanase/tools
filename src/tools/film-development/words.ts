/** 仕上がりの判定と、工程の説明の文 */

import { fixedMinus } from '@lib/ui/param-def';
import { at20, densityAt, fogOf, gradient, paper } from './curve';
import { type Course, DEVELOP, LEAK_AT, type Setup } from './process';

/** 判定に使う所の明るさ（基準からの段） */
export const LIGHT = 2,
  DARK = -3;

/** 判定の名前と、その理由 */
export function verdict(q: Setup): readonly [name: string, why: string] {
  if (q.course === 'fixfirst') return ['像が出ない', '現像の前に結晶が溶け、透明なフィルムだけが残りました。'];
  if (q.course === 'nofix') return ['濁ったまま', '残った結晶が光で黒ずんでいき、やがて像が見えなくなります。'];
  if (q.course === 'light') return ['光かぶり', '光が入った所は、写真と関係なく黒くなりました。'];
  const t = at20(q.min, q.c),
    g = gradient(t),
    lost = densityAt(DARK + q.ev, t) - fogOf(t) < 0.05,
    /* 中くらいの明るさの、プリントの濃度。標準の条件では 0.81 */
    mid = paper(densityAt(q.ev, t));
  if (q.ev <= -1.5) {
    if (g < 0.42) return ['露出不足と現像不足', 'ネガが薄く、像がほとんど見えません。'];
    if (g > 0.72)
      return ['コントラストが強すぎる', '露出の不足を長い現像で補いましたが、明暗の差が大きくなりすぎました。'];
    if (lost) return ['露出不足', '暗い所に像が残らず、プリントでは黒くつぶれます。'];
    if (mid > 0.95) return ['やや露出不足', '暗い所の像が薄く、プリントが暗くなります。'];
  }
  if (g < 0.4) return ['現像不足', '明暗の差が小さく、プリントがメリハリのない調子になります。'];
  if (g > 0.76)
    return q.ev >= 2
      ? ['露出過多と現像過多', 'ネガが濃く、プリントでは明るい所が白く飛びます。']
      : ['現像過多', '明るい所が濃くなりすぎ、プリントでは白く飛びます。'];
  if (mid < 0.3) {
    if (q.ev >= 2) return ['露出過多', 'ネガ全体が濃く、プリントが白っぽくなります。'];
    return [q.ev > 0 ? 'やや露出過多' : 'やや現像過多', 'ネガが濃いめで、プリントが白っぽくなります。'];
  }
  if (lost)
    return q.ev < 0 && g > 0.5
      ? ['やや露出不足', '暗い所の像が薄く、プリントが暗くなります。']
      : ['やや現像不足', '明暗の差がやや小さく、暗い所の像が薄くなります。'];
  return ['良好', '明るい所にも暗い所にも像が残っています。'];
}
/** 判定の理由のうち、いちばん長い文（高さを先に取る） */
export const LONGEST_WHY = '露出の不足を長い現像で補いましたが、明暗の差が大きくなりすぎました。';

/** 時間は、入力欄と同じ 0.25 分の刻みで書く */
export const minutes = (v: number): string => `${Math.round(v * 4) / 4} 分`;

/** 失敗したときも含めた、プリントの説明 */
const PRINT: Readonly<Record<Course, string>> = {
  none: 'ネガを通した光を印画紙に当てて現像すると、明暗がもう一度逆になります。',
  light: '光が入って黒くなった所は、プリントでは白く抜けます。',
  nofix: '濁ったネガは光をほとんど通さないので、印画紙は白いままです。',
  fixfirst: '透明なフィルムは光をよく通すので、印画紙は真っ黒になります。',
};
export interface Caption {
  title: string;
  text: string;
  /** 工程の中の時刻や温度 */
  note: string;
}
/** 工程 i の、中の進み f での説明 */
export function caption(i: number, f: number, q: Setup): Caption {
  const { course } = q,
    now = minutes(q.min * Math.min(1, f / DEVELOP));
  if (i === 0)
    return {
      title: '撮影',
      text:
        f < 0.25
          ? 'フィルムには、光に反応する小さな結晶が詰まっています。'
          : '光が当たった結晶に、銀の原子の小さな集まり（橙の点）ができます。像はまだ見えません。',
      note: '1/250 秒',
    };
  if (i === 1) {
    if (course === 'fixfirst')
      return { title: '先に定着液', text: '結晶がすべて溶けてしまい、現像液を入れても像は出ません。', note: now };
    if (course === 'light' && f > LEAK_AT * DEVELOP)
      return {
        title: '現像中に光が入る',
        text: '光が当たった所の結晶が、写真と関係なく銀に変わります。',
        note: now,
      };
    return {
      title: '現像',
      text: '橙の点ができた結晶だけが、現像液の中で黒い銀に変わっていきます。',
      note: `${now}・${fixedMinus(q.c, 1)} °C`,
    };
  }
  if (i === 2) return { title: '停止', text: '酸性の液で現像を止めます。', note: '約 30 秒' };
  if (i === 3 && course === 'fixfirst')
    return { title: '定着', text: '結晶は先に溶けていて、もう残っていません。', note: '約 5 分' };
  if (i === 3)
    return course === 'nofix'
      ? { title: '定着を忘れる', text: '銀にならなかった結晶が、そのまま残ります。', note: '' }
      : {
          title: '定着',
          text: '銀にならなかった結晶を溶かし、光に当てても変わらないようにします。',
          note: '約 5 分',
        };
  if (i === 4)
    return {
      title: '水洗',
      text:
        course === 'nofix'
          ? '残った結晶が光に当たり、黒ずんでいきます。'
          : course === 'fixfirst'
            ? '薬品を洗い流して乾かすと、透明なフィルムだけが残ります。'
            : '薬品を洗い流して乾かすと、ネガのでき上がりです。',
      note: '約 10 分',
    };
  return { title: 'プリント', text: PRINT[course], note: '' };
}
/** 工程の説明のうち、いちばん長い文（高さを先に取る） */
export const LONGEST_TEXT = '光が当たった結晶に、銀の原子の小さな集まり（橙の点）ができます。像はまだ見えません。';

/** 見ている所の明るさの呼び名 */
export const toneName = (stops: number): string =>
  stops > 1.2 ? '明るい所' : stops > -0.8 ? '中くらいの所' : '暗い所';
