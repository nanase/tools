/**
 * しくみの枠の工程。絵は viewBox 0 0 150 84 の SVG で、線と塗りの class は style.css の .ld-how にある:
 * ld-e 電子、ld-h 正孔、ld-ue・ld-lh 電子と正孔のいる段、ld-w 光、ld-ln 線、ld-gd 目印、ld-tx 文字。
 * 押すと動く部品には ld-k-* を付ける（動きは style.css の keyframes、決まりは styles/how.css）
 */
import type { HowStep } from '@lib/ui/how';
import { currentAt } from './circuit';
import { css, hue, kindOf, photonEnergy } from './kinds';
import { trace } from './optics';

type XY = readonly [x: number, y: number];
const f = (v: number): string => String(Math.round(v * 10) / 10);
const line = (ps: readonly XY[]): string => `M${ps.map(([x, y]) => `${f(x)} ${f(y)}`).join('L')}`;
const path = (cls: string, d: string, more = ''): string => `<path class="${cls}" d="${d}"${more}/>`;
const text = (x: number, y: number, s: string, cls = ''): string =>
  `<text class="ld-tx${cls && ` ${cls}`}" x="${f(x)}" y="${f(y)}">${s}</text>`;
const g = (cls: string, body: string): string => `<g class="${cls}">${body}</g>`;
const svg = (body: string): string => `<svg viewBox="0 0 150 84" aria-hidden="true">${body}</svg>`;
const electron = (x: number, y: number): string =>
  `<circle class="ld-e" cx="${f(x)}" cy="${f(y)}" r="4"/>${path('ld-mk', `M${f(x - 2)} ${f(y)}h4`)}`;
const hole = (x: number, y: number): string =>
  `<circle class="ld-h" cx="${f(x)}" cy="${f(y)}" r="3.6"/>${path('ld-hk', `M${f(x - 1.8)} ${f(y)}h3.6M${f(x)} ${f(y - 1.8)}v3.6`)}`;
/** (x, y) から a [rad] の向きへ飛ぶ光の粒。尾の先から粒までが l */
const ray = (x: number, y: number, a: number, l: number, color = ''): string => {
  const [X, Y] = [x + l * Math.cos(a), y + l * Math.sin(a)],
    paint = color && ` style="--w:${color}"`;
  return `<g class="ld-w"${paint}>${path(
    '',
    line([
      [x, y],
      [X, Y],
    ]),
  )}<circle cx="${f(X)}" cy="${f(Y)}" r="3"/></g>`;
};

/** p 型（左）から n 型（右）へ下がる段。h は坂の高さ */
const ramp = (cls: string, y: number, h: number): string =>
  path(cls, `M8 ${y - h / 2}H52C62 ${y - h / 2} 66 ${y} 75 ${y}S88 ${y + h / 2} 98 ${y + h / 2}H142`);
const UP = 26,
  LOW = 62;
/** エネルギーの向きの矢印 */
const energy = path('ld-ln', 'M4 64V30M1 34L4 29L7 34') + text(30, 48, 'エネルギー', 'ld-sm');
/** 両側の名前と、つないだ電池の極 */
const poles = (p: string, n: string): string =>
  text(36, 81, `p 型（${p}）`, 'ld-th') + text(114, 81, `n 型（${n}）`, 'ld-te');

/* 1: p 型と n 型 */
const P_AT: readonly XY[] = [
    [20, 26],
    [42, 22],
    [60, 34],
    [28, 46],
    [50, 54],
    [18, 62],
  ],
  types =
    '<rect class="ld-p" x="6" y="10" width="66" height="60" rx="3"/><rect class="ld-n" x="78" y="10" width="66" height="60" rx="3"/>' +
    g('ld-k-show', P_AT.map(([x, y]) => hole(x, y)).join('') + P_AT.map(([x, y]) => electron(150 - x, y)).join('')) +
    text(39, 81, 'p 型', 'ld-th') +
    text(111, 81, 'n 型', 'ld-te');

/* 2: 順方向の電圧で坂が低くなり、中央へ進む */
const forward =
  energy +
  g('ld-k-lower', ramp('ld-ue', UP, 6)) +
  g('ld-k-lower2', ramp('ld-lh', LOW, 6)) +
  g('ld-k-rise', g('ld-k-left', electron(82, UP - 6) + electron(101, UP - 3) + electron(120, UP - 3))) +
  g('ld-k-sink', g('ld-k-right', hole(68, LOW + 6) + hole(49, LOW + 3) + hole(30, LOW + 3))) +
  poles('+', '−');

/* 3: 電子が正孔へ落ち、光になる */
const fall =
  path('ld-ue', `M8 ${UP - 6}H142`) +
  path('ld-lh', `M8 ${LOW + 6}H142`) +
  path('ld-gd ld-k-fade', `M62 ${UP}V${LOW - 5}`) +
  hole(62, LOW + 11) +
  g('ld-k-fall', electron(62, LOW)) +
  g('ld-k-fly', ray(74, 52, -0.45, 46)) +
  text(118, 52, '光');

/* 4: 落ちる高さと色 */
const COLORS = (['r', 'g', 'b'] as const).map(kindOf);
const gaps = COLORS.map((k, i) => {
  const x = 28 + i * 47,
    h = photonEnergy(k) * 21,
    top = 68 - h,
    c = css(hue(k));
  return (
    path('ld-ue', `M${x - 16} ${f(top)}h32`) +
    path('ld-lh', `M${x - 16} 68h32`) +
    `<g style="--drop:${f(-(h - 12))}px">${g('ld-k-drop', electron(x - 7, 62))}</g>` +
    g('ld-k-fly2', ray(x + 1, 58, -0.95, 21, c)) +
    text(x, 81, k.name)
  );
}).join('');

/* 5: 色と電圧。曲線はページの計算と同じ */
const AX = { x: 16, y: 68, w: 128, h: 58, v: 4, mA: 30 };
const sx = (v: number): number => AX.x + (v / AX.v) * AX.w;
const curve = (id: 'r' | 'b'): string => {
  const k = kindOf(id),
    ps: XY[] = [[AX.x, AX.y]];
  for (let v = 1.5; v <= AX.v; v += 0.02) {
    const y = AX.y - (currentAt(k, v) * 1000 * AX.h) / AX.mA;
    if (y < 8) break;
    ps.push([sx(v), y]);
  }
  return `<g style="--w:${css(hue(k))}">${path('ld-cv ld-k-draw', line(ps), ' pathLength="1"')}</g>`;
};
const colors =
  path('ld-ln', `M${AX.x} 8V${AX.y}H${AX.x + AX.w}`) +
  path('ld-gd', `M${sx(2)} 8V${AX.y}M${sx(3)} 8V${AX.y}`) +
  curve('r') +
  curve('b') +
  text(sx(2), 80, '2 V') +
  text(sx(3), 80, '3 V') +
  text(sx(2) - 18, 26, '赤') +
  text(sx(3) + 26, 26, '青') +
  text(137, 80, '電圧') +
  text(28, 16, '電流');

/* 6: 抵抗器の有無 */
const LED = (x: number): string =>
  path('ld-bulb', `M${x - 9} 30V21a9 9 0 0 1 18 0V30Z`) + path('ld-ln', `M${x - 11} 30h22`);
const loop = (x: number, resistor: boolean): string =>
  path('ld-ln', `M${x - 5} 30V38H${x - 24}V61H${x - 6}M${x + 6} 61H${x + 24}V38H${x + 5}V30`) +
  path('ld-ln', `M${x - 6} 53V69`) +
  path('ld-ln ld-bold', `M${x + 6} 57V65`) +
  (resistor ? `<rect class="ld-res" x="${x - 29}" y="41" width="10" height="16" rx="2"/>` : '');
const limit =
  `<g style="--w:${css(hue(kindOf('r')))}">` +
  LED(38) +
  g(
    'ld-k-burn',
    path('ld-char', 'M31 30V21a7 7 0 0 1 14 0V30Z') + path('ld-smk', 'M32 9c-4 -3 4 -4 0 -8M44 9c-4 -3 4 -4 0 -8'),
  ) +
  g('ld-k-out', path('ld-lit', 'M29 30V21a9 9 0 0 1 18 0V30Z')) +
  loop(38, false) +
  LED(112) +
  path('ld-lit', 'M103 30V21a9 9 0 0 1 18 0V30Z') +
  loop(112, true) +
  '</g>' +
  text(38, 81, '抵抗器なし') +
  text(112, 81, '抵抗器あり');

/* 7: 逆方向では坂が高くなる */
const reverse =
  g('ld-k-raise', ramp('ld-ue', UP - 1, 28)) +
  g('ld-k-raise2', ramp('ld-lh', LOW - 9, 28)) +
  g('ld-k-fell', g('ld-k-back', electron(110, UP + 7) + electron(128, UP + 7))) +
  g('ld-k-rose', g('ld-k-back2', hole(40, LOW - 17) + hole(22, LOW - 17))) +
  poles('−', '+');

/* 8: 樹脂の形。光の道はページの図と同じ計算で、絵の目盛りを 0.3 倍にして置く。樹脂の下のほうは省く */
const S = 0.3,
  at = ([x, y]: XY): XY => [75 + (x - 210) * S, 80 + (y - 245) * S];
const dome = (() => {
  const rays = [-0.66, -0.44, -0.22, 0, 0.22, 0.44, 0.66]
    .map((a) => trace(210, a))
    .filter((r) => r !== null)
    .map((r) => {
      const ps = r.points.map(at),
        [a, b] = ps.slice(-2),
        /* 樹脂を出た後は、図の上の端で止める */
        u = Math.min(1, (a[1] - 2) / Math.max(a[1] - b[1], 1e-6));
      return path(
        'ld-beam ld-k-draw',
        line([...ps.slice(0, -1), [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]]),
        ' pathLength="1"',
      );
    })
    .join('');
  return (
    path('ld-bulb', `M${f(at([122, 0])[0])} 80V${f(at([0, 128])[1])}a26.4 26.4 0 0 1 52.8 0V80Z`) +
    rays +
    path(
      'ld-cup',
      line(
        (
          [
            [182, 178],
            [190, 198],
            [230, 198],
            [238, 178],
          ] as const
        ).map(at),
      ),
    ) +
    path('ld-ln', 'M44 80H106')
  );
})();

export const STEPS: readonly HowStep[] = [
  {
    h: 'p 型と n 型',
    fig: svg(types),
    p: 'p 型の半導体には電子の抜けた穴である正孔が多く、n 型には電子が多くあります。境目にはエネルギーの坂ができ、行き来を妨げます。',
    anim: 4,
  },
  {
    h: '順方向の電圧',
    fig: svg(forward),
    p: '電池のプラス極を p 型、マイナス極を n 型につなぐと坂が低くなり、電子と正孔が中央へ進みます。',
    anim: 4,
  },
  {
    h: '再結合と光',
    fig: svg(fall),
    p: '中央の発光層で電子が正孔へ落ちて結びつき、余ったエネルギーが光になります。',
    anim: 4,
  },
  {
    h: '逆方向の電圧',
    fig: svg(reverse),
    p: '電池を逆につなぐと坂が高くなり、電子と正孔が中央へ進めないので光りません。',
    anim: 4,
  },
  {
    h: 'バンドギャップと色',
    fig: svg(gaps),
    p: '電子が落ちる高さをバンドギャップといいます。材料で決まり、高いほど波長の短い光になります。',
    anim: 4,
  },
  {
    h: '色と電圧',
    fig: svg(colors),
    p: 'バンドギャップの大きい青は、赤より高い電圧が必要です。赤は約 2\u00a0V、青は約 3\u00a0V で光ります。',
    anim: 4,
  },
  {
    h: '抵抗器の役目',
    fig: svg(limit),
    p: 'LED は電圧が少し高いだけで電流が急に増え、壊れます。抵抗器はその電流を抑えます。',
    anim: 4,
  },
  {
    h: '樹脂の形',
    fig: svg(dome),
    p: 'チップを包む樹脂は光を外へ出やすくし、丸い先で光を前へ集めます。',
    anim: 4,
  },
];
