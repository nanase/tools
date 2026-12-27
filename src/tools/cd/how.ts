/**
 * 「しくみ」パネルの工程。図は viewBox 0 0 150 84 の SVG で、線と塗りの class は style.css の .cd-how にある。
 * 押すと動く部品には cd-k-* を付ける（動きは style.css の keyframes、決まりは styles/how.css）
 */
import type { HowStep } from '@lib/ui/how';
import { EFM } from './efm-table';
import { ORDER } from './encode';
import { R_IN, R_OUT } from './travel';

const f = (v: number): string => String(Math.round(v * 10) / 10);
const path = (cls: string, d: string, more = ''): string => `<path class="${cls}" d="${d}"${more}/>`;
const text = (x: number, y: number, s: string, cls = ''): string =>
  `<text class="cd-tx${cls && ` ${cls}`}" x="${f(x)}" y="${f(y)}">${s}</text>`;
const rect = (cls: string, x: number, y: number, w: number, h: number, r = 0): string =>
  `<rect class="${cls}" x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}"${r ? ` rx="${r}"` : ''}/>`;
const circle = (cls: string, x: number, y: number, r: number): string =>
  `<circle class="${cls}" cx="${f(x)}" cy="${f(y)}" r="${f(r)}"/>`;
const g = (cls: string, body: string): string => `<g class="${cls}">${body}</g>`;
const svg = (body: string): string => `<svg viewBox="0 0 150 84" aria-hidden="true">${body}</svg>`;
/** 関数のグラフの線 */
const curve = (x0: number, x1: number, y: (x: number) => number): string => {
  const n = Math.ceil((x1 - x0) / 1.5);
  return `M${Array.from({ length: n + 1 }, (_, i) => {
    const x = x0 + ((x1 - x0) * i) / n;
    return `${f(x)} ${f(y(x))}`;
  }).join('L')}`;
};
const DRAW = ' pathLength="1"';

/* 1: らせんに並ぶピット */
const spiral = `M36 28${Array.from({ length: 96 }, (_, i) => {
  const a = (i / 24) * 2 * Math.PI,
    r = 14 + (i / 95) * 13;
  return `L${f(36 + r * Math.sin(a))} ${f(42 - r * Math.cos(a))}`;
}).join('')}`;
/** 3 列のピット [列, 左の端, 長さ] */
const ROWS: readonly (readonly [row: number, x: number, w: number])[] = [
  [0, 84, 12],
  [0, 104, 22],
  [1, 82, 24],
  [1, 114, 9],
  [1, 130, 12],
  [2, 88, 9],
  [2, 106, 16],
  [2, 130, 10],
];
const lanes =
  circle('cd-face', 36, 42, 32) +
  path('cd-gd', spiral) +
  circle('cd-hole', 36, 42, 5) +
  path('cd-ln', 'M57 32L78 10M57 32L78 74') +
  rect('cd-sheet', 78, 10, 68, 64) +
  g('cd-k-show', ROWS.map(([r, x, w]) => rect('cd-pt', x, 19 + r * 20, w, 8, 4)).join('')) +
  circle('cd-dot', 57, 32, 2);

/* 2: 集まるレーザーの光 */
const focus =
  rect('cd-resin', 16, 16, 118, 22) +
  path('cd-mirror', 'M16 15H34V18H40V15H53V18H59V15H72V18H78V15H91V18H97V15H110V18H116V15H134') +
  g('cd-k-rise', path('cd-beam', 'M61 84L54 56L64 17H86L96 56L89 84Z')) +
  path('cd-glass', 'M50 60Q75 40 100 60Z') +
  text(124, 30, '樹脂') +
  text(122, 62, 'レンズ') +
  text(30, 10, '反射膜');

/* 3: 山と谷の重なり */
const TAU = 2 * Math.PI;
const wave = (cls: string, x: number, y: number, a: number, phase: number): string =>
  path(
    cls,
    curve(x, x + 56, (v) => y - a * Math.sin(((v - x) / 14) * TAU + phase)),
    DRAW,
  );
const cancel =
  wave('cd-wa cd-k-draw', 12, 16, 6, 0) +
  wave('cd-wb cd-k-draw', 12, 34, 6, 0) +
  wave('cd-sum cd-k-late', 12, 57, 11, 0) +
  wave('cd-wa cd-k-draw', 84, 16, 6, 0) +
  wave('cd-wb cd-k-draw', 84, 34, 6, Math.PI) +
  wave('cd-sum cd-k-late', 84, 57, 1.2, 0) +
  path('cd-gd', 'M76 6V70') +
  text(40, 81, '平らな所') +
  text(112, 81, 'ピットの上');

/* 4: ピットの端が 1 */
const UNIT = 8.6,
  X0 = 14.8,
  PITS = [
    [1, 5],
    [8, 13],
  ] as const,
  back = (x: number): number => {
    const b = (x - X0) / UNIT;
    let v = 1;
    for (const [p, q] of PITS) v -= 0.5 * (Math.tanh((b - p) * 1.6) - Math.tanh((b - q) * 1.6));
    return 52 - 24 * v;
  };
const digits = Array.from({ length: 15 }, (_, i) => {
  const one = PITS.some((p) => p.includes(i as never));
  return (
    (one ? path('cd-gd', `M${f(X0 + i * UNIT)} 18V66`) : '') +
    text(X0 + i * UNIT, 77, one ? '1' : '0', one ? 'cd-one cd-num' : 'cd-num')
  );
}).join('');
const edges =
  PITS.map(([p, q]) => rect('cd-pt', X0 + p * UNIT, 8, (q - p) * UNIT, 9, 4.5)).join('') +
  digits +
  path('cd-sum cd-k-draw', curve(8, 142, back), DRAW);

/* 5: 14 個を 8 ビットに。値は本物の表から引く */
const BYTE = 0x4d,
  cells = (v: number, n: number, x: number, y: number, w: number): string =>
    Array.from({ length: n }, (_, i) => {
      const b = (v >> (n - 1 - i)) & 1;
      return (
        rect('cd-cell', x + i * w, y, w, 16) +
        text(x + (i + 0.5) * w, y + 11.5, String(b), b ? 'cd-one cd-num' : 'cd-num')
      );
    }).join('');
const table =
  cells(EFM[BYTE], 14, 12, 8, 9) +
  path('cd-ln', 'M12 28L39 52M138 28L111 52') +
  text(75, 43, '対応表') +
  g('cd-k-show', cells(BYTE, 8, 39, 56, 9));

/* 6: 離して記録したデータ。番号は曲の順、塗りつぶしは傷で読めなかった所 */
const BAD = [3, 4, 5],
  block = (cls: string, i: number, y: number, n: number): string =>
    rect(cls, 9 + i * 11, y, 11, 14) + text(14.5 + i * 11, y + 10.5, String(n + 1), 'cd-num cd-sm');
const repair =
  text(42, 9, 'ディスクの上の順') +
  ORDER.map((n, i) => block(BAD.includes(i) ? 'cd-bad' : 'cd-cell', i, 13, n)).join('') +
  path('cd-scr', 'M40.5 11L43.5 30M51.5 11L54.5 30M62.5 11L65.5 30') +
  BAD.map((i) => path('cd-ln cd-k-late', `M${f(14.5 + i * 11)} 29L${f(14.5 + ORDER[i] * 11)} 55`, DRAW)).join('') +
  ORDER.map((_, i) => block('cd-cell', i, 56, i)).join('') +
  g('cd-k-show', BAD.map((i) => rect('cd-fix', 9 + ORDER[i] * 11, 56, 11, 14)).join('')) +
  text(33, 81, '曲の順に戻す');

/* 7: 受光部の光の形 */
const eye = (x: number, name: string, k: number, cls = ''): string =>
  rect('cd-pd', x - 19, 14, 38, 38) +
  `<g transform="translate(${x} 33) rotate(-45)"><ellipse class="cd-beam${cls && ` ${cls}`}" rx="${f(11 * (1 + k))}" ry="${f(11 * (1 - k))}"/></g>` +
  path('cd-gd', `M${x} 14V52M${x - 19} 33H${x + 19}`) +
  text(x, 68, name);
const sense = eye(27, '近い', -0.5, 'cd-k-near') + eye(75, '合う', 0) + eye(123, '遠い', 0.5, 'cd-k-far');

/* 8: 内側と外側で、同じ時間に進む長さ */
const arc = (r: number, len: number): string => {
  const a = len / r,
    at = (t: number): string => `${f(60 + r * Math.cos(t))} ${f(44 - r * Math.sin(t))}`;
  return `M${at(-a / 2)}A${f(r)} ${f(r)} 0 0 0 ${at(a / 2)}`;
};
const OUTER = 34,
  INNER = (OUTER * R_IN) / R_OUT;
const steady =
  circle('cd-face', 60, 44, 37) +
  circle('cd-gd', 60, 44, INNER) +
  circle('cd-gd', 60, 44, OUTER) +
  circle('cd-hole', 60, 44, 6) +
  g('cd-k-in', path('cd-arc', arc(INNER, 24))) +
  g('cd-k-out', path('cd-arc', arc(OUTER, 24))) +
  path('cd-ln', `M${f(60 + INNER + 3)} 40L104 24M${60 + OUTER + 2} 50L106 58`) +
  text(125, 22, '内側は速く') +
  text(127, 63, '外側は遅く');

export const STEPS: readonly HowStep[] = [
  {
    h: 'ピットの並び',
    fig: svg(lanes),
    p: 'ピットという小さな突起が、内側から外側へらせん状に並んでいます。突起に見えるのは光の側からで、印刷面の側から見るとくぼみです。',
    anim: 4,
  },
  {
    h: 'レーザーの光',
    fig: svg(focus),
    p: '赤外線のレーザーの光が下から樹脂を通り、反射膜の所で直径 2 µm ほどに集まります。目に見えない光なので、図では赤で示します。',
    anim: 4,
  },
  {
    h: '光の打ち消し合い',
    fig: svg(cancel),
    p: 'ピットの上では、ピットから戻る光と周りの平らな所（ランド）から戻る光の山と谷が重なり、弱くなります。',
    anim: 4,
  },
  {
    h: '0 と 1',
    fig: svg(edges),
    p: '光の強さが切り替わる所、つまりピットの端が 1 です。それ以外は 0 と読みます。',
    anim: 4,
  },
  {
    h: '8 ビットへの変換',
    fig: svg(table),
    p: '0 と 1 を 14 個ずつ取り出し、対応表で 8 ビットに戻します。14 個にするのは、1 が近づきすぎない並びだけを使うためです。',
    anim: 4,
  },
  {
    h: '誤り訂正',
    fig: svg(repair),
    p: 'データには検査用の値を加え、順番を入れ替えて記録します。傷で連続して読めなくても、曲の順に戻すと誤りが散らばり、計算で訂正できます。',
    anim: 4,
  },
  {
    h: 'ピント合わせ',
    fig: svg(sense),
    p: '円柱レンズを通すと、受光部に当たる光の形がディスクまでの距離で変わります。その形を見て、対物レンズを上下に動かします。',
    anim: 4,
  },
  {
    h: '回転の速さ',
    fig: svg(steady),
    p: '外側は 1 周が長いので、ゆっくり回します。同じ時間に光の下を通る長さ（赤い弧）は、どこを読んでいても同じです。',
    anim: 4,
  },
];
