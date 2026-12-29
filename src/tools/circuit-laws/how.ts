/**
 * 「しくみ」のパネルの工程。図は viewBox 0 0 150 84 の SVG で、線と塗りの class は style.css の .ohm-how にある。
 * 粒は、先の丸い破線を導線に沿ってずらして動かす。ずらす長さが電流に比例する（ohm-k-r1〜r3 は 1〜3 倍）。
 * 押すと動く部品には ohm-k-* を付ける（動きは style.css の keyframes、決まりは styles/how.css）
 */
import type { HowStep } from '@lib/ui/how';

const svg = (body: string): string => `<svg viewBox="0 0 150 84" aria-hidden="true">${body}</svg>`;
const path = (c: string, d: string): string => `<path class="${c}" d="${d}"/>`;
const text = (x: number, y: number, s: string, c = ''): string =>
  `<text class="ohm-tx${c && ` ${c}`}" x="${x}" y="${y}">${s}</text>`;
/** 導線。hi は電圧の高い側、lo は低い側、mid はその間 */
const wire = (d: string, c: 'hi' | 'mid' | 'lo'): string => path(`ohm-w ohm-${c}`, d);
/** 導線に沿って流れる粒。rate は電流の比 */
const flow = (d: string, rate: 1 | 2 | 3): string => path(`ohm-i ohm-k-r${rate}`, d);
/** 抵抗の値ごとの色。1 kΩ・2 kΩ・4 kΩ の順で、0 は値を書かない抵抗器 */
type Hue = 0 | 1 | 2 | 3;
/** 横向きの抵抗器（中心の座標） */
const resH = (x: number, y: number, k: Hue, w = 30): string =>
  `<rect class="ohm-r ohm-r${k}" x="${x - w / 2}" y="${y - 6}" width="${w}" height="12" rx="3.5"/>`;
const resV = (x: number, y: number, k: Hue, h = 26): string =>
  `<rect class="ohm-r ohm-r${k}" x="${x - 6}" y="${y - h / 2}" width="12" height="${h}" rx="3.5"/>`;
/** 縦向きの電池。＋ が上 */
const cell = (x: number, y: number): string =>
  `<rect class="ohm-b1" x="${x - 7}" y="${y - 14}" width="14" height="19" rx="2"/><rect class="ohm-b2" x="${x - 7}" y="${y + 4}" width="14" height="10" rx="2"/>` +
  path('ohm-pl', `M${x - 3} ${y - 7}h6M${x} ${y - 10}v6`);

const HOLD = 'M24 42V14H126V70H24V42';

/* 1: 電池が高低を作り、電流が 1 周する */
const source =
  wire('M24 28V14H126V29', 'hi') +
  wire('M126 55V70H24V56', 'lo') +
  flow(HOLD, 2) +
  cell(24, 42) +
  resV(126, 42, 1) +
  text(75, 30, '電圧が高い') +
  text(75, 60, '電圧が低い');

/* 2: 電圧と電流のグラフ。傾きは抵抗で決まる */
const ohm =
  path('ohm-ax', 'M26 8V70H138') +
  path('ohm-gd', 'M106 70V12') +
  path('ohm-g ohm-g1', 'M26 70L114 12') +
  path('ohm-g ohm-g2', 'M26 70L132 35') +
  `<circle class="ohm-dt ohm-r1 ohm-k-p1" cx="106" cy="17.3" r="4.4"/><circle class="ohm-dt ohm-r2 ohm-k-p2" cx="106" cy="43.6" r="4.4"/>` +
  text(74, 26, '1 kΩ') +
  text(132, 53, '2 kΩ') +
  text(75, 81, '電圧') +
  `<text class="ohm-tx" transform="translate(16 40) rotate(-90)">電流</text>`;

/* 3: 分岐点。幅が電流の大きさ */
const junction =
  path('ohm-st ohm-s3', 'M8 34H75') +
  path('ohm-st ohm-s2', 'M75 31H134') +
  path('ohm-st ohm-s1', 'M72 40Q78 40 78 48V74') +
  path('ohm-hd', 'M132 22L145 31L132 40ZM71 70L78 81L85 70Z') +
  flow('M8 34H75', 3) +
  flow('M78 31H130', 2) +
  flow('M78 46V72', 1) +
  text(38, 17, '3 mA') +
  text(108, 17, '2 mA') +
  text(103, 66, '1 mA');

/* 4: 1 周の電圧の高さ */
const loop =
  path('ohm-gd', 'M10 70H142') +
  path('ohm-ar ohm-r1', 'M64 14L84 32V70H64Z') +
  path('ohm-ar ohm-r2', 'M96 32L126 70H96Z') +
  path('ohm-ln ohm-k-draw', 'M10 70H30L44 14H64L84 32H96L126 70H142') +
  '<circle class="ohm-nd" cx="10" cy="70" r="4"/><circle class="ohm-nd" cx="142" cy="70" r="4"/>' +
  text(19, 40, '+6 V') +
  text(92, 20, '−2 V') +
  text(130, 48, '−4 V');

/* 5: 直列。電流は同じで、電圧の幅が抵抗に比例する */
const series =
  wire('M6 26H30', 'hi') +
  wire('M58 26H82', 'mid') +
  wire('M118 26H144', 'lo') +
  flow('M6 26H144', 2) +
  resH(44, 26, 1, 28) +
  resH(100, 26, 2, 36) +
  text(44, 14, '1 kΩ') +
  text(100, 14, '2 kΩ') +
  '<rect class="ohm-v ohm-r1 ohm-k-w" x="12" y="46" width="42" height="14"/><rect class="ohm-v ohm-r2 ohm-k-w2" x="54" y="46" width="84" height="14"/>' +
  text(33, 74, '2 V') +
  text(96, 74, '4 V');

/* 6: 並列。電圧は同じで、小さい抵抗に多く流れる */
const parallel =
  wire('M6 42H30V20H62M30 42V64H62', 'hi') +
  wire('M88 20H120V42H144M88 64H120V42', 'lo') +
  flow('M30 42V20H120V42', 2) +
  flow('M30 42V64H120V42', 1) +
  flow('M6 42H30', 3) +
  flow('M120 42H144', 3) +
  resH(75, 20, 1) +
  resH(75, 64, 2) +
  text(75, 9, '1 kΩ') +
  text(75, 36, '2 mA', 'ohm-am') +
  text(75, 54, '1 mA', 'ohm-am') +
  text(75, 80, '2 kΩ');

/* 7: ブリッジ。左右の途中の電圧がそろう */
const bridge =
  wire('M75 5H40V16M75 5H110V16', 'hi') +
  wire('M40 32V52M110 32V52M40 42H60M90 42H110', 'mid') +
  wire('M40 68V79H110V68', 'lo') +
  flow('M75 5H40V79H75', 2) +
  flow('M75 5H110V79H75', 1) +
  resV(40, 24, 1, 18) +
  resV(40, 60, 2, 18) +
  resV(110, 24, 2, 18) +
  resV(110, 60, 3, 18) +
  resH(75, 42, 0) +
  text(18, 27, '1 kΩ') +
  text(18, 63, '2 kΩ') +
  text(132, 27, '2 kΩ') +
  text(132, 63, '4 kΩ') +
  text(75, 60, '0 mA', 'ohm-am');

/* 8: ショート。抵抗のない導線を大きな電流が流れる */
const short =
  path('ohm-w ohm-bad', 'M24 28V14H84V70H24V56') +
  wire('M84 14H126V29M126 55V70H84', 'lo') +
  path('ohm-i ohm-bi ohm-k-r3', 'M24 42V14H84V70H24V42') +
  cell(24, 42) +
  resV(126, 42, 2) +
  text(66, 45, '0 Ω') +
  text(103, 45, '2 kΩ');

/** 押すと動く。anim は動きの 1 周の秒数 */
export const HOW: readonly HowStep[] = [
  {
    h: '電池の役割',
    fig: svg(source),
    anim: 4,
    p: '電池が ＋ 側の電圧を高く保つので、外の回路では高い方から低い方へ電流が流れます。',
  },
  { h: 'オームの法則', fig: svg(ohm), anim: 4, p: '抵抗器を流れる電流は両端の電圧に比例し抵抗に反比例します。' },
  { h: '電流則', fig: svg(junction), anim: 4, p: '分岐点に入る電流の合計は出る電流の合計と同じです。' },
  { h: '電圧則', fig: svg(loop), anim: 4.5, p: '閉回路を 1 周すると、電圧の上がった分と下がった分が等しくなります。' },
  { h: '直列', fig: svg(series), anim: 4, p: '直列の抵抗器には同じ電流が流れ、電圧は抵抗に比例して分かれます。' },
  {
    h: '並列',
    fig: svg(parallel),
    anim: 4,
    p: '並列の抵抗器には同じ電圧がかかり、抵抗が小さいほど多くの電流が流れます。',
  },
  {
    h: 'ブリッジのつり合い',
    fig: svg(bridge),
    anim: 4,
    p: '左右の抵抗の比が同じなら両側の電圧がそろい、中央には電流が流れません。',
  },
  {
    h: 'ショート',
    fig: svg(short),
    anim: 3.5,
    p: '抵抗のない導線で電池の両端をつなぐと、電池の内部抵抗だけで決まる大きな電流が流れます。',
  },
];
