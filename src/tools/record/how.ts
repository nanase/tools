/**
 * 「しくみ」パネルの工程。図は viewBox 0 0 150 84 の SVG で、線と塗りの class は style.css の .rd-how にある:
 * rd-hl・rd-hr 左と右の音、rd-disc 盤、rd-ln 線、rd-gd 目印、rd-tip 針先、rd-tx 文字。
 * 押すと動く部品には rd-k-* を付ける（動きは style.css の keyframes、決まりは styles/how.css）
 */
import type { HowStep } from '@lib/ui/how';
import { FS, speedAt } from './disc';
import { gainAt, riaa } from './riaa';

type XY = readonly [x: number, y: number];
const TAU = 2 * Math.PI,
  Q = Math.SQRT1_2;
const f = (v: number): string => String(Math.round(v * 100) / 100);
const line = (ps: readonly XY[]): string => `M${ps.map(([x, y]) => `${f(x)} ${f(y)}`).join('L')}`;
const path = (cls: string, d: string, more = ''): string => `<path class="${cls}" d="${d}"${more}/>`;
const text = (x: number, y: number, s: string, cls = ''): string =>
  `<text class="rd-tx${cls && ` ${cls}`}" x="${f(x)}" y="${f(y)}">${s}</text>`;
const svg = (body: string): string => `<svg viewBox="0 0 150 84" aria-hidden="true">${body}</svg>`;
/** 筆で引くように現れる線 */
const drawn = (cls: string, d: string): string => path(`${cls} rd-k-draw`, d, ' pathLength="1"');
/** x0 から x1 までの曲線 */
const plot = (x0: number, x1: number, y: (x: number) => number, step = 1): XY[] =>
  Array.from({ length: Math.round((x1 - x0) / step) + 1 }, (_, i): XY => [x0 + i * step, y(x0 + i * step)]);

/** 1 周の 65% までで動き、残りは完成した絵で止まる */
const DONE = 65;
/**
 * 決めた動きで揺れる部品。by は進み具合 u（0〜1）での位置（u = 1 で 0）、kind は揺れる向き。
 * keyframes は始まりの姿しか持たないので、揺れは進み方（linear()）で作る
 */
function sway(kind: 'bob' | 'side' | 'rock' | 'wall', by: (u: number) => number, body: string, n = 36): string {
  const ys = Array.from({ length: n + 1 }, (_, i) => by(i / n)),
    top = Math.max(...ys.map(Math.abs), 1e-6),
    e = ys.map((y, i) => `${f(1 - y / top)} ${f((i / n) * DONE)}%`).join(',');
  return `<g class="rd-k-${kind}" style="--rd-by:${f(top)};--how-e:linear(${e},1)">${body}</g>`;
}
const sine = (a: number, turns: number) => (u: number) => a * Math.sin(TAU * turns * u);

/* 1: 刃が音の波のとおりに振れて、溝を刻む */
const WAVE = 122 / 3,
  wave = (a: number, y: number) => (x: number) => y + a * Math.sin((TAU * (x - 14)) / WAVE);
const band = (x0: number, x1: number, a: number, y: number, half: number): string =>
  `${line([...plot(x0, x1, wave(a, y - half)), ...plot(x0, x1, wave(a, y + half)).reverse()])}Z`;
const cutting =
  drawn('rd-ink', line(plot(14, 136, wave(8, 17)))) +
  '<rect class="rd-disc" x="4" y="36" width="142" height="44" rx="3"/>' +
  drawn('rd-cut', line(plot(14, 136, wave(6, 58)))) +
  `<g class="rd-k-go">${sway('bob', sine(6, 3), path('rd-knife', 'M136 50L144 54V62L136 66Z'))}${text(140, 77, 'カッター')}</g>` +
  text(8, 9, '音', 'rd-st') +
  text(9, 46, '溝', 'rd-st');

/** 盤の断面に V 字の溝を掘った絵。中の線は左右の壁 */
const TOP = 26;
const vee = (x: number, depth: number): string =>
  path(
    'rd-air',
    line([
      [x - 40, TOP + depth - 40],
      [x, TOP + depth],
      [x + 40, TOP + depth - 40],
    ]),
  ) +
  path(
    'rd-hl',
    line([
      [x - 40, TOP + depth - 40],
      [x, TOP + depth],
    ]),
  ) +
  path(
    'rd-hr',
    line([
      [x, TOP + depth],
      [x + 40, TOP + depth - 40],
    ]),
  );
const slab = (x: number, w: number): string => `<rect class="rd-disc" x="${x}" y="${TOP}" width="${w}" height="44"/>`;
const cover = `<rect class="rd-air" x="0" y="0" width="150" height="${TOP}"/>`;
/** 溝に触れた針先。r は丸みの半径、(x, y) は溝の底 */
const seated = (x: number, y: number, r: number): string => {
  const c = y - r * Math.SQRT2,
    s = r * Math.cos(0.44),
    h = r * Math.sin(0.44);
  return path(
    'rd-tip',
    `M${f(x - s - 7)} 10L${f(x - s)} ${f(c + h)}A${r} ${r} 0 0 0 ${f(x + s)} ${f(c + h)}L${f(x + s + 7)} 10Z`,
  );
};

/* 2: 左右の壁に別の音を刻む。壁は、面に垂直な向きに動く */
const half = (side: 1 | -1): string => {
  const x = (v: number): number => 75 + side * v;
  return path(
    'rd-disc',
    `${line([
      [x(90), 14],
      [x(90), 84],
      [x(-20), 84],
      [x(50), 14],
    ])}Z`,
  );
};
/** 壁の線。半分は後から重ねる盤に隠れるので、溝の底では 2 本がいつも交わって見える */
const face = (side: 1 | -1): string =>
  path(
    `rd-face ${side < 0 ? 'rd-hl' : 'rd-hr'}`,
    line([
      [75 + side * 50, 14],
      [75 - side * 12, 76],
    ]),
  );
const arrow = (side: 1 | -1): string => {
  const at = (v: number): XY => [75 + side * (25 - v * Q), 39 - v * Q],
    [a, b] = [at(13), at(-13)],
    head = (p: XY, k: 1 | -1): string => line([[p[0], p[1] + k * 5], p, [p[0] + k * side * 5, p[1]]]);
  return path('rd-ln rd-arrow', `${line([a, b])}${head(a, 1)}${head(b, -1)}`);
};
const move = (side: 1 | -1, body: string): string =>
  side < 0
    ? sway('wall', sine(4, 3), body, 50).replace('<g class="', '<g class="rd-left ')
    : sway('wall', sine(3, 5), body, 50);
const walls =
  move(-1, face(-1)) +
  move(1, face(1)) +
  move(-1, half(-1)) +
  move(1, half(1)) +
  cover +
  '<rect class="rd-air" x="-20" y="70" width="190" height="30"/>' +
  arrow(-1) +
  arrow(1) +
  text(26, 18, 'L 左の音', 'rd-tl') +
  text(124, 18, 'R 右の音', 'rd-tr') +
  text(27, 81, '内周側') +
  text(123, 81, '外周側');

/* 3: 左右が同じ音なら横へ、逆向きなら縦へ動く */
const modes =
  slab(6, 64) +
  slab(80, 64) +
  `<svg x="6" y="0" width="64" height="70" viewBox="6 0 64 70">${sway('side', sine(7, 3), vee(38, 22))}</svg>` +
  `<svg x="80" y="0" width="64" height="70" viewBox="80 0 64 70">${sway('bob', sine(7, 3), vee(112, 22))}</svg>` +
  cover +
  sway('side', sine(7, 3), seated(38, TOP + 22, 9)) +
  sway('bob', sine(7, 3), seated(112, TOP + 22, 9)) +
  path('rd-ln', 'M26 64H50M26 64l5 -4M26 64l5 4M50 64l-5 -4M50 64l-5 4') +
  path('rd-ln', 'M138 40V64M138 40l-4 5M138 40l4 5M138 64l-4 -5M138 64l4 -5') +
  text(38, 81, '同じ音') +
  text(112, 81, '逆向きの音');

/* 4: 溝が針の下を流れ、針先が押されて動く。真上から見た絵 */
const follow =
  '<rect class="rd-disc" x="4" y="10" width="142" height="60" rx="3"/>' +
  `<svg x="4" y="10" width="142" height="60" viewBox="4 10 142 60"><g class="rd-k-flow">${path('rd-groove', band(-130, 156, 10, 40, 9))}${path('rd-hl', line(plot(-130, 156, wave(10, 49))))}${path('rd-hr', line(plot(-130, 156, wave(10, 31))))}</g></svg>` +
  sway('bob', sine(-10, 3), `<circle class="rd-tip" cx="${f(14 + 1.5 * WAVE)}" cy="40" r="8"/>`) +
  path('rd-ln rd-arrow', 'M52 78H82M52 78l5 -4M52 78l5 4') +
  text(108, 81, '溝の流れ');

/* 5: 針と一緒に磁石が動き、コイルに電圧が生まれる */
const coil = (y: number): string =>
  `<rect class="rd-core" x="82" y="${y}" width="24" height="14" rx="1.5"/>` +
  path('rd-wire', [0, 1, 2, 3, 4].map((i) => `M${84.5 + i * 4.8} ${y - 1.5}v17`).join(''));
const electric =
  coil(9) +
  coil(55) +
  sway(
    'rock',
    sine(8, 3),
    path('rd-rod', 'M16 39H94') +
      path('rd-tip', 'M12 39H20L17.500 52a1.600 1.600 0 0 1 -3 0Z') +
      '<rect class="rd-north" x="84" y="32" width="20" height="7"/><rect class="rd-south" x="84" y="39" width="20" height="7"/>',
  ) +
  '<circle class="rd-hinge" cx="56" cy="39" r="4.500"/>' +
  drawn('rd-ink', line(plot(113, 146, (x) => 39 - 12 * Math.cos((TAU * 3 * (x - 113)) / 33), 0.5))) +
  text(24, 73, '針') +
  text(68, 27, '磁石') +
  text(94, 81, 'コイル') +
  text(130, 66, '電圧');

/* 6: 録音と再生の補正。曲線は音の計算と同じ */
const play = riaa(true),
  FX = (hz: number): number => 12 + (Math.log10(hz / 20) / 3) * 126,
  gain = (sign: 1 | -1): XY[] =>
    Array.from({ length: 61 }, (_, i): XY => {
      const hz = 20 * 10 ** (i / 20);
      return [FX(hz), 39 - sign * 20 * Math.log10(gainAt(play, hz, FS)) * 1.25];
    });
const equalize =
  path('rd-gd', `M12 39H138M${f(FX(1000))} 6V70`) +
  drawn('rd-warm', line(gain(-1))) +
  drawn('rd-cool', line(gain(1))) +
  text(50, 13, '再生', 'rd-tc') +
  text(100, 13, '録音', 'rd-tw') +
  text(4, 18, '強') +
  text(4, 66, '弱') +
  text(21, 82, '20 Hz') +
  text(FX(1000), 82, '1 kHz') +
  text(128, 82, '20 kHz');

/* 7: 同じ高さの音 4 つぶんの溝の長さ。比は半径 146 mm と 62 mm での速さの比 */
const LONG = 116,
  SHORT = (LONG * speedAt(62)) / speedAt(146);
const inner =
  text(8, 10, '外側', 'rd-st') +
  drawn('rd-ink', line(plot(12, 12 + LONG, (x) => 25 - 6 * Math.sin((TAU * 4 * (x - 12)) / LONG), 0.5))) +
  path('rd-gd', `M12 38H${12 + LONG}M12 35v6M${12 + LONG} 35v6`) +
  text(8, 57, '内側', 'rd-st') +
  drawn('rd-ink', line(plot(12, 12 + SHORT, (x) => 69 - 6 * Math.sin((TAU * 4 * (x - 12)) / SHORT), 0.25))) +
  path('rd-gd', `M12 82H${f(12 + SHORT)}M12 79v5M${f(12 + SHORT)} 79v5`);

/* 8: 細かい波と針先の丸み。半径 62 mm での 10 kHz の波の長さと、丸針・ラインコンタクト針の丸みを同じ縮尺で描く。波の高さは誇張 */
const UNIT = 1.25,
  FINE = (speedAt(62) / 10000) * UNIT,
  AMP = 3.2,
  bump = (x: number): number => -AMP * Math.cos((TAU * x) / FINE);
/** 丸み r の針先が、x の所で波に触れて止まる高さ（針先の下の端。上がマイナス） */
const rest = (x: number, r: number): number => {
  let y = Number.POSITIVE_INFINITY;
  for (let u = -0.95 * r; u <= 0.95 * r; u += r / 60) y = Math.min(y, bump(x + u) + r - Math.sqrt(r * r - u * u));
  return y;
};
const tipShape = (x: number, r: number): string => {
  const y = 56 + rest(FINE / 2, r),
    s = r * Math.cos(0.44),
    h = r * (1 - Math.sin(0.44));
  return path(
    'rd-tip',
    `M${f(x - s - (y - h - 9) * 0.2)} 9L${f(x - s)} ${f(y - h)}A${f(r)} ${f(r)} 0 0 0 ${f(x + s)} ${f(y - h)}L${f(x + s + (y - h - 9) * 0.2)} 9Z`,
  );
};
const panel = (x: number, um: number): string => {
  const r = um * UNIT,
    at = rest(FINE / 2, r);
  return (
    `<svg x="${x - 34}" y="0" width="68" height="70" viewBox="${x - 34} 0 68 70"><g class="rd-k-fine" style="--rd-by:${f(3 * FINE)}">` +
    path(
      'rd-disc rd-edge',
      `${line([...plot(x - 34 - 3 * FINE, x + 36, (v) => 56 + bump(v - x + FINE / 2), 0.5), [x + 36, 90], [x - 34 - 3 * FINE, 90]])}Z`,
    ) +
    '</g></svg>' +
    sway('bob', (u) => rest(FINE / 2 + 3 * FINE * (u - 1), r) - at, tipShape(x, r), 60)
  );
};
const shapes = panel(38, 18) + panel(112, 5) + text(38, 81, '丸針') + text(112, 81, 'ラインコンタクト針', 'rd-sm');

export const STEPS: readonly HowStep[] = [
  {
    h: '音を溝に刻む',
    fig: svg(cutting),
    p: '音の波に合わせて刃（カッター針）を動かし、盤の表面に波打つ溝を刻みます。',
    anim: 4,
  },
  {
    h: '左右の壁',
    fig: svg(walls),
    p: '溝は 90° の V 字です。内周側の壁に左の音、外周側の壁に右の音を刻みます。',
    anim: 4,
  },
  {
    h: '横揺れと縦揺れ',
    fig: svg(modes),
    p: '左右が同じ音なら溝は横に揺れ、逆向きの音なら溝の深さが変わります。',
    anim: 4,
  },
  {
    h: '溝をたどる針',
    fig: svg(follow),
    p: '盤が回ると溝が針の下を流れ、針先が左右の壁に押されて動きます。',
    anim: 4,
  },
  {
    h: '電気への変換',
    fig: svg(electric),
    p: '針と一緒に磁石が動くと、その速さに比例した電圧がコイルに生じます。',
    anim: 4,
  },
  {
    h: '録音と再生の補正',
    fig: svg(equalize),
    p: '低い音は小さく、高い音は大きく刻んでおき、再生するときに元の大きさへ戻します。',
    anim: 4,
  },
  {
    h: '内側ほど遅い溝',
    fig: svg(inner),
    p: '回転数が同じなら内側ほど溝が遅く流れ、同じ高さの音でも波が短くなります。',
    anim: 4,
  },
  {
    h: '針先の形',
    fig: svg(shapes),
    p: '丸針は細かい波の谷に届きませんが、丸みの小さい針は波の形に沿って動きます。',
    anim: 4,
  },
];
