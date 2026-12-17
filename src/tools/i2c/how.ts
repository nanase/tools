/**
 * 「I2C のしくみ」の小さな図（ビルド時に SVG にする）。1 文字が 1 単位の時間で、'1' が High。
 * 押すと動く部品には i2c-k-* を付ける（動きは style.css の keyframes、決まりは styles/how.css）
 */
import { stepPath } from '@lib/bus/mini';
import type { HowStep } from '@lib/ui/how';

const U = 12,
  H = 16;
const steps = (s: string, y0: number): string => stepPath(s, y0, U, H);
/**
 * 左から描く線（i2c-k-sweep）が x に着く時（1 周の %）。線は x0 から x1 までを 0% から 65% で描き、
 * 描く範囲は両端の 4px の余白を含む（style.css の i2c-k-sweep）
 */
const at = (x: number, x0: number, x1: number) => +((65 * (x - x0 + 4)) / (x1 - x0 + 8)).toFixed(1);
/** 1 周のうち a% から b% の間に動く（描く線がその部品を通る間） */
const pass = (a: number, b: number) => ` style="--how-e:linear(0,0 ${a}%,1 ${b}%,1)"`;
/** 2 本の線の図。mark: [位置, 幅, 色の種類] の帯、txt: [位置, 文字]。帯と文字は描く線が通るときに出す */
function mini(scl: string, sda: string, mark: [number, number, string][] = [], txt: [number, string][] = []): string {
  const w = scl.length * U + 8,
    h = 2 * H + 26,
    t = (x: number) => at(x, 4, w - 4);
  const mk = mark
    .map(([k, n, c]) => {
      const x = 4 + k * U;
      return `<rect x="${x}" y="2" width="${n * U}" height="${h - 4}" class="i2-mk ${c} i2c-k-sweep"${pass(t(x - 4), t(x + n * U + 4))}/>`;
    })
    .join('');
  const tx = txt
    .map(([k, s]) => {
      const x = 4 + (k + 0.5) * U;
      return `<text x="${x}" y="${h - 2}" class="i2-mt i2c-k-pop"${pass(t(x - U / 2), t(x + U / 2))}>${s}</text>`;
    })
    .join('');
  return `<svg class="i2-mini" viewBox="0 0 ${w} ${h + 10}" aria-hidden="true">${mk}<path d="${steps(scl, 4)}" class="i2-l1 i2c-k-sweep"/><path d="${steps(sda, H + 14)}" class="i2-l2 i2c-k-sweep"/>${tx}</svg>`;
}
/**
 * オープンドレイン。線と抵抗の色は電位を表す（VDD と同じ電位は ch1、GND と同じ電位は ch2。スイッチは部品の色）。
 * 押すと右のスイッチが閉じ、閉じた瞬間に SDA が VDD の色から GND の色へ、抵抗が VDD の色から上下のグラデーションへ変わり、High が Low になる
 */
const OD =
  '<svg class="i2-mini" viewBox="0 0 150 68" aria-hidden="true"><path class="i2-l1" d="M12 6H28M20 6v6"/><text x="40" y="10" class="i2-mt">VDD</text><defs><linearGradient id="i2c-od-r" gradientUnits="userSpaceOnUse" x1="0" y1="12" x2="0" y2="33"><stop offset="0" class="i2c-hi-s"/><stop offset="1" class="i2c-lo-s i2c-k-los"/></linearGradient></defs><path stroke="url(#i2c-od-r)" d="M20 12l5 3-10 5 10 5-10 5 5 3"/><path class="i2-l2 i2c-k-lo" d="M20 33v6H142M60 39V46M100 39V46"/><text x="132" y="34" class="i2-mt">SDA</text><path class="i2-l2" d="M60 56V60M54 60h12M57 63h6M59 66h2M100 56V60M94 60h12M97 63h6M99 66h2"/><path class="i2-l0" d="M60 46L67 55"/><path class="i2-l0 i2c-k-close" d="M100 46V56"/><circle cx="60" cy="39" r="3" class="i2-f2 i2c-k-lof"/><circle cx="100" cy="39" r="3" class="i2-f2 i2c-k-lof"/><text x="128" y="54" class="i2-mt i2c-k-hi">High</text><text x="128" y="54" class="i2-mt i2c-k-pop i2c-k-end">Low</text></svg>';
/** 立ち上がりの鈍り（点線は理想の形）。押すと鈍った線を左から描く */
const RC = `<svg class="i2-mini" viewBox="0 0 150 68" aria-hidden="true"><path class="i2-l0 i2-dash" d="M6 52H40V12H90V52H144"/><path class="i2-l1 i2c-k-sweep" d="M6 52H40C48 24 60 14 90 13V52H144"/><text x="56" y="64" class="i2-mt i2c-k-pop"${pass(at(50, 6, 144), at(62, 6, 144))}>tr</text></svg>`;

/** 押すと動く。anim は動きの 1 周の秒数 */
export const HOW: readonly HowStep[] = [
  {
    h: 'オープンドレイン',
    fig: OD,
    anim: 4,
    p: '各機器は線を Low に短絡させるかどうかだけを選び、1 台でも短絡させれば線は Low になります。',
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
    fig: RC,
    anim: 4,
    p: 'プルアップ抵抗が大きいほど線が High へ戻る立ち上がりが遅くなります。',
  },
];
