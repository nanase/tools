/**
 * しくみの工程。絵は viewBox 0 0 160 86 の SVG の中身で、線と塗りの class は style.css の .pol-how にある:
 * pol-h-l 線、pol-h-f 塗り、pol-h-b 物の面、pol-h-g 細い案内の線、pol-h-da 破線。
 * 色は包む g の pol-h-light（光）・pol-h-axis（透過軸）・pol-h-ink（物と文字）で決める。
 * 押すと動く部品には pol-k-* を付ける（動きは style.css の keyframes、決まりは styles/how.css）
 */
import type { HowStep } from '@lib/ui/how';
import { malus } from './optics';
import { D2R } from './vec';

type Tone = 'light' | 'axis' | 'ink' | 'red' | 'green' | 'blue';
type XY = readonly [number, number];
const n1 = (v: number): string => String(Math.round(v * 10) / 10);
const tone = (t: Tone, s: string): string => `<g class="pol-h-${t}">${s}</g>`;
const path = (c: string, d: string, more = ''): string => `<path class="${c}" d="${d}"${more}/>`;
const text = (x: number, y: number, s: string): string =>
  `<text class="pol-h-f" x="${x}" y="${y}" text-anchor="middle">${s}</text>`;
const dot = (x: number, y: number, r: number, c = 'pol-h-f'): string =>
  `<circle class="${c}" cx="${n1(x)}" cy="${n1(y)}" r="${r}"/>`;
/** 1 周の a% から b% までの間に動かす */
const span = (a: number, b: number): string => `--how-e:linear(0,0 ${a}%,1 ${b}%,1)`;
/** 途中から現れる部品 */
const appear = (a: number, s: string): string => `<g class="pol-k-in" style="${span(a, a + 8)}">${s}</g>`;
/** 端から引いていく線 */
const drawn = (d: string, a: number, b: number): string =>
  path('pol-h-l pol-h-dr pol-k-dr', d, ` pathLength="1" style="${span(a, b)}"`);

/** 中心 (x, y) から両側へ v だけ伸びる矢印 */
function both(x: number, y: number, [u, w]: XY, c = 'pol-h-l'): string {
  const a = Math.atan2(w, u);
  let d = `M${n1(x - u)} ${n1(y - w)}L${n1(x + u)} ${n1(y + w)}`;
  for (const k of [1, -1]) {
    const [px, py] = [x + u * k, y + w * k];
    const [p, q] = [0.6, -0.6].map((b) => {
      const g = a + b + (k > 0 ? Math.PI : 0);
      return `${n1(px + 4.5 * Math.cos(g))} ${n1(py + 4.5 * Math.sin(g))}`;
    });
    d += `M${p}L${n1(px)} ${n1(py)}L${q}`;
  }
  return path(c, d);
}
/** 角度 deg の矢印。上が 90° */
const arrow = (x: number, y: number, deg: number, r: number, c?: string): string =>
  both(x, y, [r * Math.cos(deg * D2R), -r * Math.sin(deg * D2R)], c);
/** いろいろな向きが混ざった振動 */
const star = (x: number, y: number, r: number): string =>
  [22, 67, 112, 157].map((a) => arrow(x, y, a, r, 'pol-h-l pol-h-thin')).join('');
/** 円い偏光板と、透過軸の向きの線 */
function plate(x: number, y: number, r: number, deg: number): string {
  const [c, s] = [Math.cos(deg * D2R), -Math.sin(deg * D2R)];
  let d = '';
  for (const k of [-0.6, -0.3, 0, 0.3, 0.6]) {
    const h = r * Math.sqrt(1 - k * k) - 1.5;
    const [ox, oy] = [x - s * k * r, y + c * k * r];
    d += `M${n1(ox - c * h)} ${n1(oy - s * h)}L${n1(ox + c * h)} ${n1(oy + s * h)}`;
  }
  return dot(x, y, r, 'pol-h-b') + tone('axis', path('pol-h-l pol-h-thin', d));
}

const mixed = (): string =>
  tone('ink', dot(24, 43, 10, 'pol-h-h')) +
  tone('light', dot(24, 43, 5)) +
  tone('light', drawn('M38 43H92', 2, 24)) +
  tone('light', [0, 45, 90, 135].map((a, i) => appear(24 + i * 9, arrow(122, 43, a, 26))).join(''));

const align = (): string =>
  path('pol-h-g', 'M8 38H152') +
  tone('light', star(26, 38, 17)) +
  plate(80, 38, 23, 90) +
  tone('light', appear(34, arrow(132, 38, 90, 17))) +
  tone('ink', text(26, 78, '100 %') + appear(44, text(132, 78, '50 %')));

function angles(): string {
  return [0, 45, 90]
    .map((a, i) => {
      const x = 28 + i * 52;
      const r = 17 * Math.cos(a * D2R);
      const after = r > 1 ? arrow(x, 32, 90 - a, r) : dot(x, 32, 2);
      return (
        plate(x, 32, 22, 90 - a) +
        tone('light', arrow(x, 32, 90, 17, 'pol-h-l pol-h-thin pol-h-da')) +
        tone('light', appear(8 + i * 18, after)) +
        tone('ink', text(x, 66, `${a}°`) + appear(12 + i * 18, text(x, 80, `${Math.round(malus(a) * 100)} %`)))
      );
    })
    .join('');
}

/** 奥行きの向き。水面に平行な振動をこの向きに描く */
const DEEP: XY = [9, -6];
const mirror = (): string =>
  path('pol-h-b', 'M8 72L34 52H152L126 72Z') +
  path('pol-h-g pol-h-da', 'M80 62V14') +
  tone('light', drawn('M22 18L80 62', 2, 24) + star(42, 33, 11)) +
  tone('light', drawn('M80 62L138 18', 28, 50)) +
  tone('light', appear(40, both(103, 44.5, DEEP) + both(123, 29.5, DEEP))) +
  tone('ink', text(69, 34, '53°'));

const scatter = (): string =>
  tone('ink', dot(38, 13, 9, 'pol-h-h')) +
  tone('light', dot(38, 13, 5) + drawn('M38 25V60', 2, 22) + star(38, 38, 9)) +
  tone('axis', dot(38, 64, 4)) +
  tone('light', drawn('M45 64H128', 26, 50)) +
  tone('light', appear(36, both(72, 64, DEEP)) + appear(44, both(100, 64, DEEP))) +
  tone('ink', path('pol-h-l', 'M132 64Q142 52 152 64Q142 76 132 64Z') + dot(142, 64, 3.5) + text(142, 44, '目'));

function twist(): string {
  const N = 6;
  const rods = Array.from({ length: N }, (_, i) => {
    const a = (i / (N - 1)) * 90;
    const [u, w] = [7.5 * Math.cos(a * D2R), 7.5 * Math.sin(a * D2R)];
    const x = 37.5 + i * 17;
    return appear(8 + i * 6, path('pol-h-l pol-h-rod', `M${n1(x - u)} ${n1(43 + w)}L${n1(x + u)} ${n1(43 - w)}`));
  });
  return (
    path('pol-h-g', 'M8 43H152') +
    path('pol-h-b pol-h-clear', 'M25 24H135V62H25Z') +
    tone('axis', rods.join('')) +
    tone('light', arrow(12, 43, 0, 9) + appear(54, arrow(146, 43, 90, 17)))
  );
}

/** 横と縦の振動が g [度] ずれた光の跡 */
function trail(x: number, y: number, r: number, g: number): string {
  const p = Array.from({ length: 33 }, (_, i) => {
    const w = (i / 32) * 360 * D2R;
    return `${n1(x + r * Math.cos(w))} ${n1(y - r * Math.cos(w - g * D2R))}`;
  });
  return path('pol-h-l', `M${p.join('L')}Z`);
}
const tape = (): string =>
  path('pol-h-g', 'M8 43H100') +
  tone('light', arrow(24, 43, 45, 16)) +
  path('pol-h-b pol-h-clear', 'M56 12H72V74H56Z') +
  (
    [
      ['red', 16, 40],
      ['green', 43, 100],
      ['blue', 70, 160],
    ] as const
  )
    .map(([c, y, g], i) =>
      tone(c, drawn(`M74 43L112 ${y}`, 6 + i * 12, 20 + i * 12) + appear(18 + i * 12, trail(132, y, 10, g))),
    )
    .join('');

function spiral(): string {
  const N = 7;
  const turn = Array.from({ length: N }, (_, i) => {
    const a = i * 45 * D2R;
    const x = 14 + i * 13;
    const [u, w] = [x + 7 * Math.cos(a), 43 - 22 * Math.sin(a)];
    return appear(4 + i * 6, path('pol-h-l', `M${x} 43L${n1(u)} ${n1(w)}`) + dot(u, w, 2.4));
  });
  return (
    path('pol-h-g', 'M6 43H100') +
    tone('light', turn.join('')) +
    tone('light', dot(130, 43, 21, 'pol-h-l') + appear(50, path('pol-h-l', 'M130 43L144.8 28.2') + dot(144.8, 28.2, 3)))
  );
}

const fig = (s: string): string => `<svg viewBox="0 0 160 86" aria-hidden="true">${s}</svg>`;
export const STEPS: readonly HowStep[] = [
  {
    h: '偏光していない光',
    fig: fig(mixed()),
    anim: 4,
    p: '太陽や電球の光には、いろいろな向きの振動が混ざっています。',
  },
  {
    h: '直線偏光',
    fig: fig(align()),
    anim: 4,
    p: '偏光板を通ると振動の向きが 1 つにそろい、明るさは半分になります。',
  },
  {
    h: 'マリュスの法則',
    fig: fig(angles()),
    anim: 4.5,
    p: '振動の向きがそろった光は、透過軸の向きの成分だけが次の偏光板を通ります。',
  },
  {
    h: 'ブリュースター角',
    fig: fig(mirror()),
    anim: 4.5,
    p: '水面に 53° で当たった光は、水面に平行な振動だけが反射します。',
  },
  {
    h: '青空の偏光',
    fig: fig(scatter()),
    anim: 4.5,
    p: '太陽の光が空気の分子で直角の向きに散乱すると、振動の向きがほぼそろいます。',
  },
  {
    h: '液晶の旋光',
    sub: 'TN 方式',
    fig: fig(twist()),
    anim: 4.5,
    p: '電圧のない液晶では、ねじれて並ぶ分子に沿って振動の向きが 90° 回ります。',
  },
  {
    h: '複屈折',
    fig: fig(tape()),
    anim: 4.5,
    p: 'テープの中では振動の向きで光の速さが違い、出てくる光の振動のしかたが色ごとに変わります。',
  },
  {
    h: '円偏光',
    fig: fig(spiral()),
    anim: 4.5,
    p: '横と縦の振動が 1/4 周期ずれると、向きが回り続ける光になります。',
  },
];
