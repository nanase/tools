/**
 * しくみの工程。絵は viewBox 0 0 160 86 の SVG の中身で、線と塗りの class は style.css の .sky-how にある:
 * sky-h-l 線、sky-h-f 塗り、sky-h-t 文字、sky-h-g 案内の線。色は包む g の sky-h-b（青い光）・sky-h-r（赤い光）・
 * sky-h-y（太陽）・sky-h-i（そのほか）・sky-h-d（ちり）で決める。
 * 押すと動く部品には sky-k-* を付ける（動きは style.css の keyframes、決まりは styles/how.css）
 */
import type { HowStep } from '@lib/ui/how';

type Tone = 'b' | 'r' | 'y' | 'i' | 'd';
const n1 = (v: number): string => String(Math.round(v * 10) / 10);
const tone = (t: Tone, ...s: string[]): string => `<g class="sky-h-${t}">${s.join('')}</g>`;
const path = (d: string, c = 'sky-h-l', more = ''): string => `<path class="${c}" d="${d}"${more}/>`;
const dot = (x: number, y: number, r: number, c = 'sky-h-f'): string =>
  `<circle class="${c}" cx="${n1(x)}" cy="${n1(y)}" r="${r}"/>`;
const text = (x: number, y: number, s: string, anchor = 'middle'): string =>
  `<text class="sky-h-t" x="${x}" y="${y}" text-anchor="${anchor}">${s}</text>`;
/** 1 周の a% から b% までの間に動かす */
const span = (a: number, b: number): string => `--how-e:linear(0,0 ${n1(a)}%,1 ${n1(b)}%,1)`;
/** 途中から現れる部品 */
const appear = (a: number, ...s: string[]): string => `<g class="sky-k-in" style="${span(a, a + 6)}">${s.join('')}</g>`;
/** 先へ伸びていく線 */
const drawn = (d: string, a: number, b: number, c = ''): string =>
  path(d, `sky-h-l sky-k-dr ${c}`, ` pathLength="1" stroke-dasharray="1" style="${span(a, b)}"`);
/** 波の線。len は波長 */
function wave(x0: number, x1: number, y: number, len: number, amp: number): string {
  let d = `M${n1(x0)} ${n1(y)}`;
  for (let x = x0, up = true; x + len / 2 <= x1 + 0.1; x += len / 2, up = !up)
    d += `q${n1(len / 4)} ${up ? -2 * amp : 2 * amp} ${n1(len / 2)} 0`;
  return d;
}
/** (x, y) から角度 a（右が 0、上が正）へ伸びる矢印 */
function arrow(x: number, y: number, a: number, r0: number, r1: number): string {
  const at = (r: number, b = a): string => `${n1(x + r * Math.cos(b))} ${n1(y - r * Math.sin(b))}`,
    [ex, ey] = [x + r1 * Math.cos(a), y - r1 * Math.sin(a)],
    wing = (b: number): string => `${n1(ex - 4 * Math.cos(a + b))} ${n1(ey + 4 * Math.sin(a + b))}`;
  return `M${at(r0)}L${at(r1)}M${wing(0.6)}L${at(r1)}L${wing(-0.6)}`;
}
const turn = (n: number, f: (a: number, i: number) => string): string =>
  Array.from({ length: n }, (_, i) => f((i / n) * 2 * Math.PI, i)).join('');
/** 目 */
const eye = (x: number, y: number): string =>
  tone('i', path(`M${x - 8} ${y}Q${x} ${y - 9} ${x + 8} ${y}Q${x} ${y + 9} ${x - 8} ${y}Z`, 'sky-h-w'), dot(x, y, 2.6));
/** 地面と空気の層。真ん中が高い弧で描く */
const GROUND = 'M-4 74Q80 52 164 74V90H-4Z';
const AIRY = 'M-4 74Q80 52 164 74V52Q80 30 -4 52Z';

/* 1: 白い光は、いろいろな色の光が混ざったもの */
const mixed = (): string =>
  tone('y', dot(20, 43, 11)) +
  [
    ['b', 12, 8, '青'],
    ['i', 32, 10, '緑'],
    ['y', 54, 12, '黄'],
    ['r', 74, 15, '赤'],
  ]
    .map(([t, y, len, s], i) =>
      tone(
        t as Tone,
        drawn(wave(44, 134, y as number, len as number, 3.4), 4 + i * 8, 34 + i * 8),
        text(146, (y as number) + 4, s as string),
      ),
    )
    .join('');

/* 2: 分子に当たると、青い光は四方へ散らばり、赤い光はほとんど通り抜ける */
const rayleigh = (): string =>
  tone('b', text(10, 29, '青'), drawn(wave(20, 78, 25, 8, 3.6), 2, 26)) +
  tone(
    'b',
    /* 入ってくる光と重なる左向きの矢印は描かない */
    turn(8, (a, i) => (i === 4 ? '' : appear(26, path(arrow(82, 25, a, 6, 19))))),
  ) +
  tone('i', dot(82, 25, 3)) +
  tone('r', text(10, 69, '赤'), drawn(wave(20, 148, 65, 16, 3.6), 14, 62)) +
  tone('r', appear(40, path(arrow(82, 65, 1.2, 8, 15)))) +
  tone('i', dot(82, 65, 3), text(118, 14, '空気の分子', 'start').replace('x="118"', 'x="104"'));

/* 3: 昼は、空のどこを見ても散らばった青い光が届く */
const noon = (): string =>
  tone('y', dot(136, 14, 9), path('M124 20L20 58', 'sky-h-g')) +
  tone(
    'b',
    [
      [16, 34],
      [40, 14],
      [74, 8],
      [104, 26],
      [142, 46],
    ]
      .map(([x, y], i) => {
        const [dx, dy] = [80 - x, 66 - y],
          r = Math.hypot(dx, dy);
        return dot(x, y, 2.6) + appear(6 + i * 10, path(arrow(x, y, Math.atan2(-dy, dx), 6, r - 13)));
      })
      .join(''),
  ) +
  tone('i', path('M4 80H156')) +
  eye(80, 70);

/* 4: 夕方は空気の中を長く通り、青い光が途中で抜ける */
const evening = (): string =>
  tone('b', path(AIRY, 'sky-h-a')) +
  tone('i', path(GROUND, 'sky-h-s')) +
  tone('y', drawn('M158 40L110 45', 2, 16)) +
  tone('r', drawn('M110 45L30 55', 16, 52)) +
  tone(
    'b',
    [
      [128, 43],
      [106, 45.5],
      [84, 48],
    ]
      .map(([x, y], i) => appear(10 + i * 11, path(arrow(x, y, 1.95, 4, 19)), path(arrow(x, y, 1.25, 4, 19))))
      .join(''),
  ) +
  tone('y', dot(150, 40.5, 7)) +
  eye(20, 56);

/* 5: 日が沈んだ後は高い所だけに光が当たり、オゾンが橙色の光を吸収する */
const twilight = (): string =>
  tone('b', path(AIRY, 'sky-h-a')) +
  tone('i', path(GROUND, 'sky-h-s')) +
  path('M-4 58Q80 36 164 58', 'sky-h-z') +
  tone('i', text(80, 28, 'オゾンの多い高さ')) +
  tone('y', drawn('M160 62L96 47', 2, 22)) +
  tone('b', drawn('M96 47L26 33', 22, 44), appear(46, path(arrow(48, 38, -1.72, 3, 23)))) +
  eye(45, 71);

/* 6: 火星のちりは光の波長と同じくらい大きく、青い光を吸収する */
const grain = (x: number, y: number): string =>
  path(
    `M${x - 11} ${y - 3}L${x - 5} ${y - 11}L${x + 6} ${y - 10}L${x + 12} ${y - 1}L${x + 6} ${y + 10}L${x - 6} ${y + 9}Z`,
    'sky-h-f',
  );
const marsDust = (): string =>
  tone('b', text(10, 26, '青'), drawn(wave(20, 60, 22, 8, 3.6), 2, 24)) +
  tone('b', appear(28, path(arrow(74, 22, 0.1, 14, 34)), path(arrow(74, 22, -0.1, 14, 34)))) +
  tone('r', text(10, 68, '赤'), drawn(wave(20, 60, 64, 16, 3.6), 14, 36)) +
  tone(
    'r',
    [-0.75, -0.38, 0, 0.38, 0.75]
      .map((a) => appear(40, path(arrow(74, 64, a, 14, Math.abs(a) > 0.5 ? 28 : 44))))
      .join(''),
    appear(40, path(arrow(74, 64, 2.2, 14, 23))),
  ) +
  tone('d', grain(74, 22), grain(74, 64)) +
  tone('i', text(136, 26, '吸収'), text(140, 48, 'ちりの粒'));

/* 7: 青い光は太陽のすぐ近くの向きへ集まって散らばる */
const blueSun = (): string =>
  '<rect class="sky-h-m" x="4" y="4" width="152" height="78" rx="3"/>' +
  tone('b', ...[30, 22, 15].map((r, i) => appear(34 - i * 12, dot(80, 44, r, 'sky-h-o')))) +
  tone('y', dot(80, 44, 7, 'sky-h-c')) +
  tone('d', path('M4 66Q30 58 56 65T108 63T156 66V79Q156 82 153 82H7Q4 82 4 79Z', 'sky-h-f'));

const svg = (s: string): string => `<svg viewBox="0 0 160 86" aria-hidden="true">${s}</svg>`;

export const STEPS: readonly HowStep[] = [
  {
    h: '太陽の光',
    fig: svg(mixed()),
    p: '白く見える太陽の光には、青から赤までの色が混ざっています。',
    anim: 4,
  },
  {
    h: 'レイリー散乱',
    fig: svg(rayleigh()),
    p: '光の波長よりずっと小さい空気の分子は、波長の短い青い光ほど強く散らします。',
    anim: 4,
  },
  {
    h: '昼の空',
    fig: svg(noon()),
    p: '散らばった青い光が、空のあらゆる向きから目に届きます。',
    anim: 4,
  },
  {
    h: '夕方の空',
    fig: svg(evening()),
    p: '光が空気の中を長く通るので、青い光が途中で減って赤い光が残ります。',
    anim: 4.5,
  },
  {
    h: '日が沈んだ後の空',
    fig: svg(twilight()),
    p: '高い所だけに当たる光からオゾンが橙色の光を吸収し、青い光が残ります。',
    anim: 4.5,
  },
  {
    h: '火星のちりのミー散乱',
    fig: svg(marsDust()),
    p: '光の波長より大きいちりが、青い光を吸収してほかの色の光を散らします。',
    anim: 4,
  },
  {
    h: '火星の夕日',
    fig: svg(blueSun()),
    p: '吸収されずに残った青い光は、進む向きに近い狭い範囲へ散らばります。',
    anim: 4,
  },
];
