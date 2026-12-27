/**
 * 「しくみ」の工程。絵は viewBox 0 0 150 84 の SVG で、線と塗りの class は style.css の .fl-how にある。
 * 押すと動く部品には fl-k-* を付ける（動きは style.css の keyframes、決まりは styles/how.css）
 */

import { mulberry32 } from '@lib/num/rng';
import type { HowStep } from '@lib/ui/how';

const f = (v: number): string => String(Math.round(v * 10) / 10);
const svg = (body: string): string => `<svg viewBox="0 0 150 84" aria-hidden="true">${body}</svg>`;
const g = (cls: string, body: string): string => `<g class="${cls}">${body}</g>`;
const path = (cls: string, d: string, more = ''): string => `<path class="${cls}" d="${d}"${more}/>`;
/** 引いていく線。長さを 1 とみなす */
const drawn = (cls: string, d: string): string => path(`${cls} fl-k-draw`, d, ' pathLength="1"');
const dot = (cls: string, x: number, y: number, r: number): string =>
  `<circle class="${cls}" cx="${f(x)}" cy="${f(y)}" r="${f(r)}"/>`;
const text = (x: number, y: number, s: string, cls = ''): string =>
  `<text class="fl-h-tx${cls && ` ${cls}`}" x="${f(x)}" y="${f(y)}">${s}</text>`;
const electron = (x: number, y: number): string =>
  dot('fl-h-e', x, y, 3.6) + path('fl-h-mk', `M${f(x - 1.8)} ${f(y)}h3.6`);
/** (x, y) から a [°] の向きへ l だけ進む紫外線の波。先に粒を付ける */
function uv(x: number, y: number, a: number, l: number): string {
  const n = 24,
    p: string[] = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    p.push(`${f(u * l)} ${f(2.4 * Math.sin(u * Math.PI * 5) * Math.sin(u * Math.PI))}`);
  }
  return `<g transform="translate(${x} ${y}) rotate(${a})">${path('fl-h-uv', `M${p.join('L')}`)}${dot('fl-h-ud', l, 0, 2.6)}</g>`;
}

/* 1: 点灯管の放電。U 字のバイメタルが曲がって、右の電極に近づく */
const starter =
  path('fl-h-glass', 'M50 74V26Q50 8 75 8Q100 8 100 26V74Z') +
  g('fl-k-show', dot('fl-h-warm', 78, 34, 17)) +
  path('fl-h-ln', 'M88 80V22') +
  path('fl-h-ln', 'M62 80V66') +
  g('fl-k-bend', path('fl-h-metal', 'M62 66V36Q62 20 72 20Q82 20 83 33V42')) +
  text(24, 34, 'バイ') +
  text(24, 45, 'メタル') +
  path('fl-h-gd', 'M40 38H60') +
  text(124, 30, '放電', 'fl-h-ot') +
  path('fl-h-gd', 'M112 30L92 34');

/** 横に置いた管。両端の電極は x = 30 と 120 */
const TUBE = path('fl-h-glass', 'M18 16H132V44H18Z');
const coil = (x: number, cls: string): string => path(cls, `M${x} 22q5 2 0 4q-5 2 0 4q5 2 0 4q-5 2 0 4`);
const leads =
  path('fl-h-ln', 'M30 22H10V8H34') +
  path('fl-h-ln', 'M120 22H140V8H116') +
  path('fl-h-ln', 'M30 38H10V66H64M86 66H140V38H120');

/* 2: 接点が閉じ、電流が両端の電極を通る */
const preheat =
  TUBE +
  leads +
  g('fl-k-show', dot('fl-h-warm', 30, 30, 11) + dot('fl-h-warm', 120, 30, 11)) +
  coil(30, 'fl-h-hot') +
  coil(120, 'fl-h-hot') +
  path('fl-h-ln', 'M64 66H86') +
  dot('fl-h-pt', 64, 66, 2.4) +
  dot('fl-h-pt', 86, 66, 2.4) +
  path('fl-h-flow fl-k-run', 'M34 8H10V22H30M30 38H10V66H140V38H120M120 22H140V8H116') +
  text(75, 11, '電源と安定器へ') +
  text(75, 79, '点灯管の接点') +
  text(75, 57, '電流', 'fl-h-ct');

/* 3: 接点が開いた瞬間の高い電圧 */
const KICK = 92;
const wave = (from: number, to: number): string => {
  const p: string[] = [];
  for (let x = from; x <= to; x += 1.5) p.push(`${f(x)} ${f(62 - 5 * Math.sin((x - 14) / 5))}`);
  return p.join('L');
};
const kick =
  path('fl-h-ax', 'M12 8V76H142') +
  path('fl-h-gd', `M${KICK} 10V76`) +
  drawn('fl-h-volt', `M14 62H${KICK}L${KICK + 2} 14L${KICK + 5} 62L${wave(KICK + 6, 140)}`) +
  text(118, 20, '約 800 V', 'fl-h-vt') +
  text(58, 32, '接点が開く') +
  path('fl-h-ar', `M83 29H${KICK - 3}M${KICK - 7} 25.500L${KICK - 3} 29L${KICK - 7} 32.500`) +
  text(50, 55, '閉じている間') +
  text(25, 14, '電圧', 'fl-h-sm');

/* 4: 電子が管の中を流れる */
const AT: readonly (readonly [number, number])[] = [
  [48, 34],
  [62, 50],
  [78, 30],
  [92, 46],
  [106, 35],
];
const discharge =
  path('fl-h-glass', 'M10 16H140V66H10Z') +
  g('fl-k-show', path('fl-h-glow', 'M30 20H120V62H30Z')) +
  g('', `<g transform="translate(-10 11)">${coil(30, 'fl-h-hot')}${coil(140, 'fl-h-hot')}</g>`) +
  g('fl-k-right', AT.map(([x, y]) => electron(x, y) + path('fl-h-tail', `M${x - 13} ${y}h7`)).join('')) +
  text(75, 79, '電子', 'fl-h-et');

/* 5: 水銀原子と紫外線 */
const mercury =
  dot('fl-h-orbit', 66, 44, 26) +
  dot('fl-h-hg', 66, 44, 12) +
  text(66, 47.6, 'Hg', 'fl-h-sym') +
  g('fl-k-hit', electron(34, 26) + path('fl-h-tail', 'M18 17L28 22.600')) +
  g('fl-k-out', uv(82, 34, -20, 42)) +
  text(20, 44, '電子', 'fl-h-et') +
  text(118, 44, '紫外線', 'fl-h-ut');

/* 6: 蛍光体の粉の層 */
const grains = ((): string => {
  const r = mulberry32(5);
  let s = '';
  for (let k = 0; k < 2; k++)
    for (let x = 8 + 5 * k; x < 146; x += 10) s += dot('fl-h-gr', x + r() * 2, 41 + 8 * k + r() * 1.5, 4.6 + r() * 0.9);
  return s;
})();
const phosphor =
  path('fl-h-wall', 'M0 55H150V66H0Z') +
  grains +
  g('fl-k-in', uv(46, 6, 62, 32) + uv(88, 6, 74, 31)) +
  g('fl-k-show', dot('fl-h-shine', 62, 42, 9) + dot('fl-h-shine', 97, 43, 9)) +
  g('fl-k-down', path('fl-h-ray', 'M62 48L66 76M97 49L104 76M62 48L80 76')) +
  text(22, 20, '紫外線', 'fl-h-ut') +
  text(126, 32, '蛍光体') +
  text(24, 64, 'ガラス', 'fl-h-sm') +
  text(30, 79, '目に見える光', 'fl-h-yt');

/* 7: 安定器があるときとないときの電流 */
const limit =
  path('fl-h-ax', 'M14 6V72H142') +
  drawn('fl-h-bad', 'M16 70C44 68 62 56 78 8') +
  drawn('fl-h-good', 'M16 70C48 70 66 48 86 48H138') +
  text(110, 20, '安定器なし', 'fl-h-bt') +
  text(108, 42, '安定器あり', 'fl-h-gt') +
  text(26, 14, '電流', 'fl-h-sm') +
  text(130, 81, '時間', 'fl-h-sm');

/* 8: 端の黒ずみと、点滅の繰り返し */
const worn =
  path('fl-h-glass', 'M10 12H140V38H10Z') +
  path('fl-h-soot', 'M10 12H34V38H10ZM116 12H140V38H116Z') +
  `<g transform="translate(0 -5)">${coil(20, 'fl-h-dead')}${coil(128, 'fl-h-dead')}</g>` +
  text(75, 28, '両端の黒ずみ') +
  path('fl-h-ax', 'M34 48V74H142') +
  drawn('fl-h-good', 'M36 72H44V54H66V72H84V54H92V72H108V54H128V72H140') +
  text(17, 58, '点灯', 'fl-h-sm') +
  text(17, 75, '消灯', 'fl-h-sm');

const step = (h: string, fig: string, p: string): HowStep => ({ h, fig: svg(fig), p, anim: 4 });
export const STEPS: readonly HowStep[] = [
  step('点灯管の放電', starter, '点灯管の中で小さな放電が起きて、熱で曲がる金属のバイメタルが温まります。'),
  step('電極の予熱', preheat, '曲がったバイメタルで接点が閉じると電流が流れ、管の両端の電極が熱くなります。'),
  step('高い電圧', kick, 'バイメタルが冷えて接点が開いた瞬間に、安定器が約 800 V の電圧を発生させます。'),
  step('管の中の放電', discharge, '高い電圧で管の中の気体に電流が流れ始め、電極から出た電子が管の中を進みます。'),
  step('水銀と紫外線', mercury, '電子がぶつかった水銀原子はエネルギーを受け取り、元に戻るときに紫外線を出します。'),
  step('蛍光体', phosphor, '管の内側に塗った蛍光体が紫外線を吸って、目に見える光を出します。'),
  step(
    '安定器の役割',
    limit,
    '放電中の管は電流が増えるほど電流が流れやすくなるため、点いた後は安定器が電流を抑えます。',
  ),
  step('寿命', worn, '電極に塗ったエミッタ（電子を出す物質）がなくなると放電が続かず、点滅を繰り返します。'),
];
