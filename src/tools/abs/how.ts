/**
 * しくみの工程。絵は viewBox 0 0 150 84 の SVG で、線と塗りの class は style.css の .ab-how にある:
 * ab-ti タイヤ、ab-g 路面と石、ab-w 線、ab-ar 矢印、ab-f 路面の力、ab-x 文字。
 * 押すと動く部品には ab-k-* を付ける（動きは style.css の keyframes、決まりは styles/how.css）
 */
import type { HowStep } from '@lib/ui/how';
import { grip, ROADS } from './road';

const f = (v: number): string => String(Math.round(v * 10) / 10);
const path = (cls: string, d: string): string => `<path class="${cls}" d="${d}"/>`;
const text = (x: number, y: number, s: string, cls = ''): string =>
  `<text class="ab-x${cls && ` ${cls}`}" x="${f(x)}" y="${f(y)}">${s}</text>`;
const g = (cls: string, body: string): string => `<g class="${cls}">${body}</g>`;
const svg = (body: string): string => `<svg viewBox="0 0 150 84" aria-hidden="true">${body}</svg>`;
/** (x, y) から角 a [度] の向きへ長さ l の矢印 */
const arrow = (cls: string, x: number, y: number, a: number, l: number): string =>
  `<g transform="translate(${x} ${y}) rotate(${a})">${path(cls, `M0 0H${l}M${l - 5} -4L${l} 0L${l - 5} 4`)}</g>`;
/** 横から見た車輪 */
const wheel = (x: number, y: number, r: number): string =>
  `<circle class="ab-ti" cx="${x}" cy="${y}" r="${r}"/><circle class="ab-ho" cx="${x}" cy="${y}" r="${f(r * 0.62)}"/>` +
  path(
    'ab-sp',
    [0, 60, 120]
      .map((d) => {
        const a = (d * Math.PI) / 180,
          c = Math.cos(a) * r * 0.62,
          s = Math.sin(a) * r * 0.62;
        return `M${f(x - c)} ${f(y - s)}L${f(x + c)} ${f(y + s)}`;
      })
      .join(''),
  );

/* 1: 滑り */
const slip =
  path('ab-w', 'M4 66H60') +
  g('ab-k-turn', wheel(31, 42, 24)) +
  text(106, 17, '車の速さ') +
  '<rect class="ab-v" x="68" y="22" width="76" height="11"/>' +
  text(106, 51, '車輪の外周の速さ') +
  '<rect class="ab-gap" x="122" y="56" width="22" height="11"/>' +
  g('ab-k-slow', '<rect class="ab-v" x="68" y="56" width="54" height="11"/>') +
  text(133, 79, '滑り', 'ab-hot');

/* 2: 摩擦の曲線 */
const wet = ROADS.wet;
const X = (s: number): number => 26 + s * 114;
const Y = (m: number): number => 66 - m * 58;
const bend = Array.from({ length: 61 }, (_, i) => (i / 60) ** 1.8)
  .map((s, i) => `${i ? 'L' : 'M'}${f(X(s))} ${f(Y(grip(wet, s)))}`)
  .join('');
const hill =
  path('ab-w', 'M26 8V66H142') +
  g('ab-k-wipe', path('ab-cu', bend)) +
  `<circle class="ab-top" cx="${f(X(wet.best))}" cy="${f(Y(wet.peak))}" r="4.4"/>` +
  text(X(wet.best) + 4, Y(wet.peak) - 8, 'ピーク') +
  text(13, 16, '摩擦') +
  text(84, 79, '滑り →');

/* 3: 上から見た前輪。右へ進み、右へハンドルを切っている */
const tread = (y: number): string =>
  `<rect class="ab-ti" x="-14" y="-6" width="28" height="12" rx="3" transform="translate(58 ${y}) rotate(20)"/>`;
const steer =
  tread(22) +
  g('ab-k-pull', arrow('ab-f', 40, 22, 180, 24)) +
  path('ab-ar', 'M80 22H112M107 18L112 22L107 26') +
  text(131, 25.5, '直進') +
  tread(60) +
  g('ab-k-pull', arrow('ab-f', 42, 64, 140, 24)) +
  path('ab-ar', 'M80 58Q100 60 111 72M111.4 65.6L111 72L105 70.4') +
  text(131, 63.5, '曲がる') +
  text(22, 13, '路面の力');

/* 4: 車輪速センサー */
const teeth = Array.from({ length: 16 }, (_, i) => {
  const a = ((i * 22.5 + 11.25) * Math.PI) / 180;
  return `M${f(32 + 20 * Math.cos(a))} ${f(40 + 20 * Math.sin(a))}L${f(32 + 25 * Math.cos(a))} ${f(40 + 25 * Math.sin(a))}`;
}).join('');
const pulses = [0, 7, 14, 21, 31, 46].map((x) => `H${78 + x}V30H${f(81.5 + x)}V48`).join('');
const sensor =
  g('ab-k-spin', `<circle class="ab-ring" cx="32" cy="40" r="17"/>${path('ab-tooth', teeth)}`) +
  '<rect class="ab-ti" x="59" y="34" width="12" height="12" rx="2"/>' +
  text(62, 79, 'センサー') +
  path('ab-w', 'M65 46V69') +
  g('ab-k-wipe', path('ab-cu', `M74 48${pulses}H146`)) +
  text(112, 22, '間隔が開く');

/* 5: 圧力の加減。色は「ブレーキの中」のランプと同じ */
const press =
  path('ab-w', 'M8 8V68H146') +
  path('ab-dash', 'M8 24H146') +
  g(
    'ab-k-wipe',
    path('ab-up', 'M8 68L36 20') +
      path('ab-down', 'M36 20L46 50') +
      path('ab-hold', 'M46 50H62') +
      path('ab-up', 'M62 50L70 31L92 21') +
      path('ab-down', 'M92 21L101 50') +
      path('ab-hold', 'M101 50H116') +
      path('ab-up', 'M116 50L123 31L143 22'),
  ) +
  text(106, 15, '滑り出す圧力') +
  text(27, 79, '上げる', 'ab-tu') +
  text(76, 79, '下げる', 'ab-td') +
  text(122, 79, '保つ', 'ab-th');

/* 6: 砂利 */
const stones = (list: readonly (readonly [number, number, number])[]): string =>
  list.map(([x, y, r]) => `<ellipse class="ab-g" cx="${x}" cy="${y}" rx="${r}" ry="${f(r * 0.72)}"/>`).join('');
const gravel =
  stones(Array.from({ length: 17 }, (_, i) => [6 + i * 8.7, 74 + (i % 3) * 2, 5] as const)) +
  g(
    'ab-k-heap',
    stones([
      [84, 67, 5],
      [93, 68, 5],
      [102, 69, 4.6],
      [88, 60, 4.8],
      [96, 62, 4.4],
      [91, 54, 4],
    ]),
  ) +
  wheel(62, 45, 26) +
  arrow('ab-ar', 104, 34, 0, 30) +
  text(119, 26, '進む向き');

export const STEPS: readonly HowStep[] = [
  {
    h: '車輪の滑り',
    fig: svg(slip),
    p: 'ブレーキを強く踏むと、車輪の外周が車より遅くなり、路面の上を滑ります。',
    sub: '車の速さに対する差の割合を、滑りといいます。',
    anim: 4,
  },
  {
    h: '摩擦のピーク',
    fig: svg(hill),
    p: '摩擦は少し滑ったときに最も大きく、車輪が止まるまで滑ると小さくなります。',
    sub: `濡れた舗装では、滑りが ${Math.round(wet.best * 100)} % ほどのときにピークになります。`,
    anim: 5,
  },
  {
    h: '曲がる力',
    fig: svg(steer),
    p: '止まった車輪には進行方向と逆の力しか働かず、ハンドルを切っても曲がれません。',
    sub: '回っている車輪には、横へ向ける力も働きます。',
    anim: 4,
  },
  {
    h: '滑りの検出',
    fig: svg(sensor),
    p: 'ABS は車輪の回る速さを測り続け、急に遅くなると滑り始めたと判断します。',
    anim: 5,
  },
  {
    h: '圧力の加減',
    fig: svg(press),
    p: '圧力を下げて保ち、また上げる動きを繰り返し、滑りをピークの近くに保ちます。',
    sub: '1 秒に何回も繰り返します。',
    anim: 5,
  },
  {
    h: '砂利の上',
    fig: svg(gravel),
    p: '止まった車輪は前に砂利を集め、ABS のない車のほうが短く止まる傾向があります。',
    sub: '砂利の上でも、ブレーキ中に曲がれるのは ABS のある車です。',
    anim: 4,
  },
];
