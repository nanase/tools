/**
 * しくみの 1 枚目の、ケースを外したリレーを真横から見た絵。部品の構成・巻き数・材質の色は parts.ts の立体のリレーとそろえる。
 * 大きさは幅 78・高さ 80。左から、復帰の側の端子・動作の側の端子・コイル・継鉄・戻しばね
 */
import { f1 } from '@lib/gfx/iso';
import { AG, BK, BOB, BR, CU, CU1, FE, lin } from './parts';

type Tone = readonly [string, string, string];
const ramp = (id: string, [a, b, c]: Tone, v = false): string =>
  lin(
    id,
    [
      [0, a],
      [0.5, b],
      [1, c],
    ],
    v,
  );
/** 巻き線の塗り。左寄りがいちばん明るい */
const wound = (id: string, [hi, mid, lo]: Tone): string =>
  lin(id, [
    [0, lo],
    [0.2, mid],
    [0.38, hi],
    [0.6, mid],
    [1, lo],
  ]);
export const SIDE_DEFS =
  wound('rl-cu', CU) +
  wound('rl-cu1', CU1) +
  ramp('rl-fe', FE) +
  ramp('rl-fev', FE, true) +
  ramp('rl-br', BR, true) +
  ramp('rl-ag', AG, true) +
  ramp('rl-bk', BK, true);

/** 接極子の支点 */
export const HINGE = [64, 25] as const;
const silver = (y: number): string =>
  `<rect x="8" y="${y}" width="7" height="2.8" rx="1" fill="url(#rl-ag)" class="rl-edge"/>`;
/** 接極子と板ばね（動作した姿）。先の両面に接点が付く */
export const sideArm = (): string =>
  `<path d="M9 23.2H36V25H9Z" fill="url(#rl-br)"/>${silver(20.6)}${silver(24.8)}` +
  '<path d="M31 22H70Q72.5 22 72.5 24V27H31Z" fill="url(#rl-fev)" class="rl-edge"/>';

let turns = '';
for (let k = 0; k < 8; k++) turns += `M31 ${f1(37 + k * 3.9)}Q43 ${f1(38.8 + k * 3.9)} 55 ${f1(37 + k * 3.9)}`;
/** 巻き線。電流の通る色は、動かすときに重ねて出し入れする */
export const sideCoil = (): string =>
  `<rect x="31" y="35" width="24" height="33" class="rl-cu"/><path d="${turns}" class="rl-turn"/>`;

let spring = 'M71 27';
for (let k = 1; k < 9; k++) spring += `L${k % 2 ? 73.4 : 68.6} ${f1(27 + k * 2.8)}`;
/** 接極子のほかの部品。上の端子は、復帰した接極子（9°）の接点が下から触れる高さ。lead はコイルの引き出し線の動きの class */
export const sideBody = (lead: string): string =>
  /* 復帰の側の端子（上からかぶさる）と動作の側の端子 */
  `<path d="M2.8 7.2H15V9.8H5.4V77H2.8Z" fill="url(#rl-br)"/>${silver(9.6)}<path d="M8 29.8H20.6V77H18V32.4H8Z" fill="url(#rl-br)"/>${silver(27.4)}` +
  /* 継鉄と鉄心 */
  '<path d="M34 71H61.6V24.5H66.6V76H34Z" fill="url(#rl-fe)" class="rl-edge"/><rect x="37" y="27" width="12" height="6" rx=".8" fill="url(#rl-fe)" class="rl-edge"/>' +
  sideCoil() +
  [32, 67.5]
    .map((y) => `<rect x="28" y="${y}" width="30" height="3.5" rx="1" fill="${BOB[1]}" class="rl-edge"/>`)
    .join('') +
  /* コイルの引き出し線・戻しばねとその爪・台 */
  `<path d="M30.5 70.5V77M26 77V69.5H29" class="rl-lead${lead}"/><path d="M66.6 51.6H73.6V53.6H66.6Z" fill="${FE[2]}"/><path d="${spring}L71 52" class="rl-spr"/><path d="M0 76H78V80H0Z" fill="url(#rl-bk)"/>`;
