/**
 * しくみの工程。絵は viewBox 0 0 150 84 の SVG で、線と塗りの class は style.css の .fi-how にある。
 * 押すと動く部品には fi-k-* を付ける（動きは style.css の keyframes、決まりは styles/how.css）
 */
import { mulberry32 } from '@lib/num/rng';
import type { HowStep } from '@lib/ui/how';

type Pt = readonly [number, number];
const f = (v: number): string => String(Math.round(v * 10) / 10);
const svg = (body: string): string => `<svg viewBox="0 0 150 84" aria-hidden="true">${body}</svg>`;
const g = (cls: string, body: string): string => `<g class="${cls}">${body}</g>`;
const path = (cls: string, d: string, more = ''): string => `<path class="${cls}" d="${d}"${more}/>`;
/** 引いていく線。長さを 1 とみなす */
const drawn = (cls: string, d: string): string => path(`${cls} fi-k-draw`, d, ' pathLength="1"');
const dot = (cls: string, x: number, y: number, r: number): string =>
  `<circle class="${cls}" cx="${f(x)}" cy="${f(y)}" r="${f(r)}"/>`;
const text = (x: number, y: number, s: string, cls = ''): string =>
  `<text class="fi-h-tx${cls && ` ${cls}`}" x="${f(x)}" y="${f(y)}">${s}</text>`;
const loop = (p: readonly Pt[]): string => `M${p.map(([x, y]) => `${f(x)} ${f(y)}`).join('L')}Z`;

/** 六角の結晶と、その上の面 */
function crystal(x: number, y: number, r: number, turn = 0.2): string {
  const at = (q: number): Pt[] =>
    Array.from({ length: 6 }, (_, i) => [
      x + q * Math.cos(turn + (i * Math.PI) / 3),
      y + q * Math.sin(turn + (i * Math.PI) / 3),
    ]);
  return path('fi-h-cr', loop(at(r))) + path('fi-h-top', loop(at(r * 0.55)));
}
/** でこぼこした黒い銀の塊 */
function silver(x: number, y: number, r: number, seed = 1): string {
  return path(
    'fi-h-ag',
    loop(
      Array.from({ length: 36 }, (_, i): Pt => {
        const a = (i * Math.PI) / 18,
          q = r * (0.86 + 0.1 * Math.sin(5 * a + seed * 3) + 0.08 * Math.sin(8 * a + seed * 11));
        return [x + q * Math.cos(a), y + q * Math.sin(a)];
      }),
    ),
  );
}
const speck = (x: number, y: number, r = 2.6): string => dot('fi-h-sp', x, y, r);
const arrow = (x0: number, x1: number, y: number): string =>
  path('fi-h-ar', `M${x0} ${y}H${x1}M${x1 - 5} ${y - 4}L${x1} ${y}L${x1 - 5} ${y + 4}`);

/** 小さな結晶が並ぶ層。同じ並びを、現像と定着の図でも使う */
const LAYER: readonly { x: number; y: number; r: number; lit: boolean }[] = (() => {
  const r = mulberry32(8),
    lit = [1, 2, 5, 8, 9, 11];
  return Array.from({ length: 14 }, (_, i) => ({
    x: 15 + (i % 7) * 20 + (i > 6 ? 5 : 0) + (r() - 0.5) * 5,
    y: 38 + Math.floor(i / 7) * 17 + (r() - 0.5) * 4,
    r: 6.2 + r() * 2.2,
    lit: lit.includes(i),
  }));
})();
const film = path('fi-h-gel', 'M4 26H146V66H4Z') + path('fi-h-base', 'M4 66H146V74H4Z');

/* 1: 感光する結晶の層 */
const layer =
  film +
  LAYER.map((c, i) => crystal(c.x, c.y, c.r, i)).join('') +
  g('fi-k-down', path('fi-h-ray', 'M38 4L42 22M58 4L62 22M108 4L112 22')) +
  text(83, 15, '光', 'fi-h-lt') +
  text(75, 82.5, '透明なフィルム', 'fi-h-sm');

/* 2: 光が当たった結晶と、銀の原子の小さな集まり */
const latent =
  crystal(75, 46, 32, 0.15) +
  g('fi-k-down', path('fi-h-ray', 'M30 6L56 27M46 4L66 19')) +
  g(
    'fi-k-pop',
    [
      [88, 36],
      [93, 34],
      [90, 41],
      [95, 39],
    ]
      .map(([x, y]) => speck(x, y, 3))
      .join(''),
  ) +
  path('fi-h-gd', 'M98 35L114 25') +
  text(128, 19, '銀の原子', 'fi-h-st') +
  text(75, 60, '結晶', 'fi-h-in') +
  text(22, 22, '光', 'fi-h-lt');

/* 3: 潜像のある結晶だけが銀に変わる */
const develop =
  film +
  LAYER.map((c, i) =>
    c.lit
      ? g('fi-k-grow', silver(c.x, c.y, c.r, i)) + g('fi-k-gone', crystal(c.x, c.y, c.r, i) + speck(c.x + 2, c.y - 2))
      : crystal(c.x, c.y, c.r, i),
  ).join('') +
  text(75, 17, '光が当たった結晶だけが銀に', 'fi-h-st');

/* 4: 時間を延ばしたときの濃さの曲線 */
const CURVES = ['M18 67C54 67 66 56 134 47', 'M18 66C46 66 62 48 134 26', 'M18 64C38 64 56 32 134 7'];
const time =
  path('fi-h-ax', 'M14 6V72H146') +
  CURVES.map((d, i) => drawn(i === 1 ? 'fi-h-ln fi-h-on' : 'fi-h-ln', d)).join('') +
  text(112, 64, '時間が短い') +
  text(74, 17, '時間が長い') +
  text(27, 14, '濃さ', 'fi-h-sm') +
  text(122, 82, '光の量 →', 'fi-h-sm');

/* 5: 残った結晶が溶ける */
const fix =
  film +
  LAYER.map((c, i) =>
    c.lit
      ? silver(c.x, c.y, c.r, i)
      : g('fi-k-gone', crystal(c.x, c.y, c.r, i)) + path('fi-h-hole', loop(ring(c.x, c.y, c.r))),
  ).join('') +
  text(75, 17, '残った結晶が溶けて透明に', 'fi-h-st');
function ring(x: number, y: number, r: number): Pt[] {
  return Array.from({ length: 16 }, (_, i) => [
    x + r * Math.cos((i * Math.PI) / 8),
    y + r * Math.sin((i * Math.PI) / 8),
  ]);
}

/** 家と太陽の景色。数は明るさで、neg なら明暗を逆にする */
const SCENE: readonly (readonly [number, string])[] = [
  [0.82, 'M0 0H60V40H0Z'],
  [0.34, 'M0 28L12 13L22 24L32 15L50 30H0Z'],
  [0.5, 'M0 30H60V40H0Z'],
  [1, 'M30 21H52V36H30Z'],
  [0.1, 'M26 22L41 11L56 22Z'],
  [0.1, 'M37 26H45V36H37Z'],
];
function scene(x: number, y: number, neg: boolean): string {
  const tone = (l: number): string => {
    const v = Math.round(255 * (neg ? 1 - 0.9 * l : 0.08 + 0.9 * l));
    return `rgb(${v},${v},${v})`;
  };
  return `<g transform="translate(${x} ${y})">${SCENE.map(([l, d]) => `<path fill="${tone(l)}" d="${d}"/>`).join('')}<circle fill="${tone(1.02)}" cx="51" cy="7" r="4.5"/>${path('fi-h-fr', 'M0 0H60V40H0Z')}</g>`;
}
/* 6: 景色とネガ */
const negative =
  scene(6, 20, false) +
  arrow(70, 80, 40) +
  g('fi-k-show', scene(84, 20, true)) +
  text(36, 14, '景色') +
  text(114, 14, 'ネガ') +
  text(75, 76, '明るい所ほど黒い', 'fi-h-st');
/* 7: ネガと印画紙 */
const print =
  path('fi-h-ray', 'M75 2V9M58 4L62 10M92 4L88 10') +
  scene(6, 24, true) +
  arrow(70, 80, 44) +
  g('fi-k-show', scene(84, 24, false)) +
  text(36, 19, 'ネガ') +
  text(114, 19, 'プリント') +
  text(75, 78, '明暗がもう一度逆に', 'fi-h-st');

const step = (h: string, fig: string, p: string): HowStep => ({ h, fig: svg(fig), p, anim: 4 });
export const STEPS: readonly HowStep[] = [
  step('光に反応する結晶', layer, 'フィルムに塗った薄いゼラチンの層に、臭化銀などの小さな結晶が詰まっています。'),
  step('潜像', latent, '光が当たった結晶の表面に銀の原子が数個集まり、目に見えない像ができます。'),
  step('現像', develop, '銀の集まりができた結晶だけを、現像液が丸ごと黒い銀に変えます。'),
  step('時間と温度', time, '現像を長くするか液を温かくすると銀に変わる結晶が増え、明暗の差が大きくなります。'),
  step('定着', fix, '銀にならなかった結晶を定着液で溶かし、光に当てても変わらないようにします。'),
  step('ネガ', negative, '光が多く当たった所ほど銀が多く残るので、明暗が逆の像になります。'),
  step('プリント', print, 'ネガを通した光を印画紙に当てて現像すると、明暗がもう一度逆になります。'),
];
