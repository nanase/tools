/**
 * 「I2C のしくみ」の小さな図（ビルド時に SVG にする）。1 文字が 1 単位の時間で、'1' が High。
 * 押すと動く部品には i2c-k-* を付ける（動きは style.css の keyframes、決まりは styles/how.css）
 */
import { miniSvg, stepPath } from '@lib/bus/mini';
import type { HowStep } from '@lib/ui/how';
import { openDrainFig, pullUpFig } from './how-parts';

const H = 16;
/**
 * 左から描く線（i2c-k-sweep）が x に着く時（1 周の %）。線は x0 から x1 までを 0% から 65% で描き、
 * 描く範囲は両端の 4px の余白を含む（style.css の i2c-k-sweep）
 */
const at = (x: number, x0: number, x1: number) => +((65 * (x - x0 + 4)) / (x1 - x0 + 8)).toFixed(1);
/** 1 周のうち a% から b% の間に動く（描く線がその部品を通る間） */
const pass = (a: number, b: number) => ` style="--how-e:linear(0,0 ${a}%,1 ${b}%,1)"`;
/** 2 本の線の図。mark: [位置, 幅, 色の種類] のバー、txt: [位置, 文字]。バーと文字は描く線が通るときに表示する。1 単位は 12 で、長い列は幅 152 に収まるよう縮める */
function mini(scl: string, sda: string, mark: [number, number, string][] = [], txt: [number, string][] = []): string {
  const U = Math.min(12, Math.floor(144 / scl.length)),
    w = scl.length * U + 8,
    h = 2 * H + 26,
    t = (x: number) => at(x, 4, w - 4),
    steps = (s: string, y0: number) => stepPath(s, y0, U, H);
  const mk = mark
    .map(([k, n, c]) => {
      const x = 4 + k * U;
      return `<rect x="${x}" y="2" width="${n * U}" height="${h - 2}" class="i2-mk ${c} i2c-k-sweep"${pass(t(x - 4), t(x + n * U + 4))}/>`;
    })
    .join('');
  const tx = txt
    .map(([k, s]) => {
      const x = 4 + (k + 0.5) * U;
      return `<text x="${x}" y="${h - 2}" class="i2-mt i2c-k-pop"${pass(t(x - U / 2), t(x + U / 2))}>${s}</text>`;
    })
    .join('');
  return miniSvg(
    'i2-mini',
    w,
    h,
    `${mk}<path d="${steps(scl, 4)}" class="i2-l1 i2c-k-sweep"/><path d="${steps(sda, H + 14)}" class="i2-l2 i2c-k-sweep"/>${tx}`,
  );
}
/** tr の文字は、描く線が 47 kΩ の立ち上がりを通る間に出す */
const trAt = pass(at(56, 42, 148), at(72, 42, 148));

/** 押すと動く。anim は動きの 1 周の秒数 */
export const HOW: readonly HowStep[] = [
  {
    h: 'オープンドレイン',
    fig: openDrainFig(),
    anim: 4,
    p: '各機器は線を GND につないで Low に下げるか線から切り離すかだけを選び、1 台でも下げれば線は Low になります。',
  },
  {
    h: '開始と終了',
    fig: mini(
      '11111111111',
      '11100001111',
      [
        [3, 1, 'a'],
        [7, 1, 'a'],
      ],
      [
        [3, 'S'],
        [7, 'P'],
      ],
    ),
    anim: 4.5,
    p: 'SCL が High のまま SDA を Low へ変えると開始、High へ変えると終了です。',
  },
  {
    h: 'ビット',
    fig: mini(
      '00110011001',
      '00001111000',
      [
        [2, 2, 'b'],
        [6, 2, 'b'],
      ],
      [
        [2.5, '0'],
        [6.5, '1'],
      ],
    ),
    anim: 4.5,
    p: 'SDA は SCL が Low の間に変えて High の間に読みます。',
  },
  {
    h: 'アドレス',
    fig: mini('0101010101010101', '0011000000000011', [[14, 2, 'b']], [[14.5, 'R/W']]),
    anim: 5,
    p: '最初の 8 ビットで宛先の 7 ビットのアドレスと読み書きの 1 ビットを送ります。',
  },
  {
    h: 'ACK と NACK',
    fig: mini('0010100', '1100011', [[2, 2, 's']], [[2.5, 'A']]),
    anim: 4,
    p: '受け手は 9 ビット目に SDA を Low にして ACK を、High のままにして NACK を返します。',
  },
  {
    h: 'クロックストレッチ',
    fig: mini('0010000000100', '1110000001111', [[3, 7, 's']]),
    anim: 4.5,
    p: 'スレーブが SCL を Low のまま保持し、マスタは High になるまで待ちます。',
  },
  {
    h: '調停',
    fig: mini('0101010101', '1100111100', [[4, 2, 'w']]),
    anim: 4.5,
    p: '1 を送ったのに SDA が Low なら負けで、負けたマスタは送信をやめます。',
  },
  {
    h: 'プルアップ抵抗',
    fig: pullUpFig(trAt),
    anim: 4,
    p: 'プルアップ抵抗が大きいほど線が High へ戻る立ち上がりが遅くなります。',
  },
];
