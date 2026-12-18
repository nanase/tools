/** 表示の枠（図の右上に浮かぶ枠）の項目。.astro とブラウザの両方で使う */
import type { ChoiceList } from '@lib/ui/choice';

/** 区切りボタンの行 [k, 項目名, 補足, 選択肢, 既定] */
export const SEGS: readonly (readonly [string, string, string, ChoiceList, string])[] = [
  [
    'view',
    '視点',
    '重心: 質量のある天体の重心を中心に／回転: 重いほうから 2 つの天体を結ぶ線を横に保つ',
    [
      ['fixed', '固定'],
      ['com', '重心'],
      ['rot', '回転'],
    ],
    'fixed',
  ],
  [
    'trail',
    '軌跡',
    '',
    [
      ['long', '長い'],
      ['short', '短い'],
      ['none', 'なし'],
    ],
    'long',
  ],
  [
    'arrow',
    '速度の矢印',
    '',
    [
      ['all', 'すべて'],
      ['sel', '選択中'],
      ['none', 'なし'],
    ],
    'sel',
  ],
  [
    'scol',
    '星の色',
    '星団・円盤・星の雲の星の色。速さは星の平均から見た速さ、密度は図の上での込み具合',
    [
      ['body', '天体ごと'],
      ['speed', '速さ'],
      ['dens', '密度'],
      ['mass', '質量'],
    ],
    'body',
  ],
  [
    'field',
    '重力場',
    '図の右上の「重力場」で出す',
    [
      ['both', '両方'],
      ['lines', '等ポテンシャル線'],
      ['vec', 'ベクトル'],
    ],
    'both',
  ],
];

/** LED で入り切りする項目 [k, 名前, 補足]。どれも初めは入り */
export const LEDS: readonly (readonly [string, string, string])[] = [
  ['pred', '予測の軌道', '止めている間に、この先の軌道を破線で描く'],
  ['com', '重心', ''],
  ['names', '名前', ''],
  ['grid', '目盛り', ''],
];
