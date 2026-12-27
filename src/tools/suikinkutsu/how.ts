/**
 * しくみの図の工程。絵は viewBox 0 0 160 86 の SVG の中身で、線と塗りの class は style.css の .sk-how にある:
 * sk-so 土、sk-cy かめ、sk-in かめの中、sk-wt 水、sk-sf 水面、sk-dp しずく、sk-bb 泡、sk-hz 泡の揺れる範囲、sk-wv 音の波、
 * sk-gd 道すじ、sk-ar 矢印、sk-br・sk-lo2 残る音と消える音、sk-ax 軸、sk-tx 文字。
 * 押すと動く部品には sk-k-* を付ける（動きは style.css の keyframes、決まりは styles/how.css）
 */
import type { HowStep } from '@lib/ui/how';

type XY = readonly [x: number, y: number];
const f = (v: number): string => String(Math.round(v * 10) / 10);
const line = (p: readonly XY[]): string => `M${p.map(([x, y]) => `${f(x)} ${f(y)}`).join('L')}`;
const path = (c: string, d: string, ex = ''): string => `<path class="${c}" d="${d}"${ex}/>`;
const text = (x: number, y: number, s: string, anchor = 'start'): string =>
  `<text class="sk-tx" x="${x}" y="${y}" text-anchor="${anchor}">${s}</text>`;
const g = (c: string, body: string): string => `<g class="${c}">${body}</g>`;
/** 先に矢じりの付いた矢印 */
const arrow = ([x0, y0]: XY, [x1, y1]: XY): string => {
  const a = Math.atan2(y1 - y0, x1 - x0),
    tip = (d: number): XY => [x1 - 5 * Math.cos(a + d), y1 - 5 * Math.sin(a + d)];
  return path(
    'sk-ar',
    `${line([
      [x0, y0],
      [x1, y1],
    ])}${line([tip(0.5), [x1, y1], tip(-0.5)])}`,
  );
};

/** かめの内側の [高さ, 中心からの幅]。天井から底へ並べる */
const JAR: readonly XY[] = [
  [24, 13],
  [28, 20],
  [35, 26],
  [46, 29],
  [58, 28],
  [68, 25],
  [78, 21],
];
/** 高さ y でのかめの内側の幅 */
const half = (y: number): number => {
  let i = 0;
  while (i < JAR.length - 2 && y > JAR[i + 1][0]) i++;
  const [a, b] = [JAR[i], JAR[i + 1]];
  return a[1] + ((b[1] - a[1]) * (y - a[0])) / (b[0] - a[0]);
};
const WATER = 70;
/** 地面の中のかめ。cx は中心の横の位置、top は地面の高さ */
function jar(cx: number, ground = 14): string {
  const wall = (w: number, dy: number): string =>
    `${line([...JAR.map(([y, x], i): XY => [cx - x - w, y - (i ? 0 : dy)]).reverse(), ...JAR.map(([y, x], i): XY => [cx + x + w, y - (i ? 0 : dy)])])}Z`;
  return (
    path('sk-so', `M-40 ${ground}H200V120H-40Z`) +
    path('sk-cy', wall(3, 3)) +
    path('sk-in', wall(0, 0)) +
    path('sk-in', `M${cx - 3} ${ground - 1}H${cx + 3}V25H${cx - 3}Z`) +
    path(
      'sk-wt',
      `${line([
        [cx - half(WATER), WATER],
        [cx - JAR[6][1], 78],
        [cx + JAR[6][1], 78],
        [cx + half(WATER), WATER],
      ])}Z`,
    ) +
    path('sk-sf', `M${f(cx - half(WATER))} ${WATER}H${f(cx + half(WATER))}`)
  );
}
const drop = (x: number, y: number, r: number): string =>
  path(
    'sk-dp',
    `M${x} ${f(y - r * 2)}Q${f(x + r)} ${f(y - r * 0.5)} ${f(x + r)} ${y}A${r} ${r} 0 1 1 ${f(x - r)} ${y}Q${f(x - r)} ${f(y - r * 0.5)} ${x} ${f(y - r * 2)}Z`,
  );

/* 1: 穴から 1 滴ずつ落ちる */
const falling = (): string =>
  jar(80) +
  path('sk-gd', 'M80 30V62') +
  g('sk-k-fall', drop(80, 58, 3.4)) +
  path('sk-sf', 'M20 10Q48 7 74 12.5') +
  arrow([50, 9], [66, 10.4]) +
  text(16, 24, '水') +
  text(114, 46, 'かめ');

/* 2: くぼみが閉じて泡が残る。3 つの瞬間を左から並べる */
function bubble(): string {
  const S = 34,
    /* 水面の線。くぼみの所だけ替える */
    pool = (x: number, dip: string): string =>
      path('sk-wt', `M${x - 24} ${S}${dip}L${x + 24} ${S}V120H${x - 24}Z`) +
      path('sk-sf', `M${x - 24} ${S}${dip}L${x + 24} ${S}`),
    a = pool(27, `L13 ${S}Q15 ${S + 24} 27 ${S + 24}Q39 ${S + 24} 41 ${S}`),
    b = pool(
      80,
      `L70 ${S}Q77 ${S + 5} 78 ${S + 12}Q73 ${S + 16} 74 ${S + 21}Q76 ${S + 26} 80 ${S + 26}Q84 ${S + 26} 86 ${S + 21}Q87 ${S + 16} 82 ${S + 12}Q83 ${S + 5} 90 ${S}`,
    ),
    c = pool(133, `L126 ${S}Q131 ${S - 2} 131.5 ${S - 14}Q133 ${S - 18} 134.5 ${S - 14}Q135 ${S - 2} 140 ${S}`);
  return (
    g('sk-k-1', a) +
    g('sk-k-2', arrow([50.5, 22], [57.5, 22]) + b) +
    g('sk-k-3', `${arrow([103.5, 22], [110.5, 22])}${c}<circle class="sk-bb" cx="133" cy="${S + 22}" r="5"/>`) +
    text(27, 24, 'くぼむ', 'middle') +
    text(80, 24, '閉じる', 'middle') +
    text(143, 70, '泡', 'start')
  );
}

/* 3: 泡の大きさと音の高さ。右の波は、同じ時間に揺れる回数の違い */
function pitch(): string {
  const row = (y: number, r: number, n: number, name: string): string => {
    const p: XY[] = [];
    for (let i = 0; i <= 120; i++) {
      const u = i / 120;
      p.push([64 + u * 56, y - 13 * Math.exp(-2.1 * u) * Math.sin(2 * Math.PI * n * u)]);
    }
    return (
      `<circle class="sk-hz" cx="30" cy="${y}" r="${f(r * 1.45)}"/>` +
      `<circle class="sk-bb sk-k-pulse" cx="30" cy="${y}" r="${r}"/>` +
      path('sk-wv sk-k-draw', line(p), ' pathLength="1"') +
      text(126, y + 3.5, name)
    );
  };
  return path('sk-wt', 'M-40 -20H54V120H-40Z') + row(24, 5, 8, '高い音') + row(62, 11, 3.5, '低い音');
}

/* 4: かめに合う高さだけが残る。右の線は音の高さごとの強さ */
function ringing(): string {
  const cx = 42,
    LINES = [12, 44, 9, 7, 34, 8, 12, 27, 7],
    waves = [58, 48, 38]
      .map((y) => {
        const w = half(y) - 5;
        return path('sk-wv', `M${f(cx - w)} ${y}Q${cx} ${y - 9} ${f(cx + w)} ${y}`);
      })
      .join('');
  return (
    jar(cx, 14) +
    g('sk-k-wave', waves) +
    path('sk-in', 'M84 -20H200V120H84Z') +
    path('sk-ax', 'M90 72H156') +
    LINES.map((h, i) => {
      const x = 95 + i * 7,
        kept = h > 20;
      return path(kept ? 'sk-br sk-k-grow' : 'sk-lo2 sk-k-fade', `M${x} 72V${72 - h}`);
    }).join('') +
    text(89, 83, '低い') +
    text(157, 83, '高い', 'end') +
    text(123, 16, '合う高さが残る', 'middle')
  );
}

/* 5: 穴から地上へ広がる */
function rising(): string {
  const arc = (r: number): string => path('sk-wv', `M${f(80 - r)} 44A${r} ${r} 0 0 1 ${f(80 + r)} 44`);
  return (
    path('sk-so', 'M-40 48H200V120H-40Z') +
    path('sk-cy', 'M34 90Q40 62 62 59H98Q120 62 126 90Z') +
    path('sk-in', 'M38 90Q44 65 63 62H97Q116 65 122 90Z') +
    path('sk-in', 'M76 46H84V63H76Z') +
    path('sk-wv', 'M58 82Q80 70 102 82M66 73Q80 65 94 73') +
    [12, 23, 34].map((r, i) => g(`sk-k-${i + 1}`, arc(r))).join('') +
    text(134, 40, '地上', 'middle') +
    text(142, 64, '土', 'middle')
  );
}

const svg = (body: string): string => `<svg viewBox="0 0 160 86" aria-hidden="true">${body}</svg>`;

export const STEPS: readonly HowStep[] = [
  {
    h: 'しずく',
    fig: svg(falling()),
    p: '手水鉢からあふれた水が小さな穴に集まり、かめの中へ 1 滴ずつ落ちます。',
    anim: 3.5,
  },
  {
    h: '泡ができる',
    fig: svg(bubble()),
    p: 'しずくが水面をくぼませ、くぼみが閉じるときに小さな泡が水の中に残ります。',
    anim: 4,
  },
  {
    h: '泡の音',
    fig: svg(pitch()),
    p: '泡は膨らんだり縮んだりして音を出します。小さな泡ほど速く振動し、高い音になります。',
    anim: 4,
  },
  {
    h: 'かめの響き',
    fig: svg(ringing()),
    p: 'かめの大きさと形に合う高さの音だけが、壁と水面の間で反射しながら長く響きます。',
    anim: 4,
  },
  {
    h: '地上の音',
    fig: svg(rising()),
    p: '響いた音は天井の穴から少しずつ外へ出て、手水鉢のまわりに広がります。',
    anim: 4,
  },
];
