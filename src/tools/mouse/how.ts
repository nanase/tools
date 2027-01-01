/**
 * しくみの工程。絵は viewBox 0 0 160 86 の SVG の中身で、線と塗りの class は style.css の .mus-how にある:
 * mus-h-l 線、mus-h-f 塗り、mus-h-box 画像の縁、mus-h-w 部品の線、mus-h-g レンズ、mus-h-d 補助線。
 * 色は包む g の mus-h-prev（前の画像）・mus-h-now（今の画像）・mus-h-key（求める量）で決める
 */

import { mulberry32 } from '@lib/num/rng';
import type { HowStep } from '@lib/ui/how';

type Tone = 'prev' | 'now' | 'key';
const svg = (s: string): string => `<svg class="mus-fg" viewBox="0 0 160 86" aria-hidden="true">${s}</svg>`;
const tone = (t: Tone, s: string): string => `<g class="mus-h-${t}">${s}</g>`;
const text = (x: number, y: number, s: string, c = ''): string => `<text class="${c}" x="${x}" y="${y}">${s}</text>`;
const path = (c: string, d: string): string => `<path class="${c}" d="${d}"/>`;
/** 1 周の a% から b% までの間に動かす */
const span = (a: number, b: number): string => `--how-e:linear(0,0 ${a}%,1 ${b}%,1)`;
const appear = (a: number, s: string): string => `<g class="mus-k-in" style="${span(a, a + 5)}">${s}</g>`;
const drawn = (d: string, a: number, b: number): string =>
  `<path class="mus-h-l mus-k-dr" pathLength="1" d="${d}" style="${span(a, b)}"/>`;

/* 1: 左から低い角度で当てた光が凸凹に当たり、散った光がレンズを通ってセンサに集まる */
function shoot(): string {
  const hit = [
    [78, 69],
    [88, 68],
    [98, 69],
  ] as const;
  return svg(
    path(
      'mus-h-w',
      'M4 73L16 70L26 74L36 69L47 73L58 70L68 74L78 69L83 73L88 68L93 73L98 69L108 74L118 70L130 73L142 69L156 73',
    ) +
      path('mus-h-g', 'M76 37Q88 30 100 37Q88 44 76 37Z') +
      path('mus-h-w', 'M74 13H102M78 13V8H98V13') +
      path('mus-h-g', 'M8 38L22 42L18 55L4 51Z') +
      text(18, 33, 'LED') +
      text(120, 14, 'センサ') +
      text(116, 40, 'レンズ') +
      tone(
        'key',
        hit.map(([x, y], i) => drawn(`M20 ${46 + i * 2}L${x} ${y}`, 2, 26)).join('') +
          hit
            .map(([x, y]) => {
              const up = 88 + (x - 88) * 0.7;
              return drawn(`M${x} ${y}L${up.toFixed(1)} 37L${88 - (x - 88) * 0.6} 14`, 28, 60);
            })
            .join(''),
      ),
  );
}

/* 2: 前の画像の上で今の画像をずらし、同じ模様が重なる位置を探す */
function overlay(): string {
  const n = 8,
    cell = 6,
    [dx, dy] = [3, -2],
    [x0, y0] = [52, 23],
    rand = mulberry32(7),
    world = Array.from({ length: 16 * 16 }, () => rand()),
    grid = (gx: number, gy: number): string => {
      let s = '';
      for (let y = 0; y < n; y++)
        for (let x = 0; x < n; x++) {
          const v = world[(y + gy + 4) * 16 + x + gx + 4];
          s += `<rect class="mus-h-f" x="${x0 + (x + gx) * cell}" y="${y0 + (y + gy) * cell}" width="5.4" height="5.4" opacity="${(0.12 + v * 0.8).toFixed(2)}"/>`;
        }
      return `${s}<rect class="mus-h-box" x="${x0 + gx * cell - 1}" y="${y0 + gy * cell - 1}" width="${n * cell + 1.4}" height="${n * cell + 1.4}"/>`;
    };
  const steps = '--how-e:linear(0,0 8%,.34 14%,.34 24%,.67 30%,.67 40%,1 46%,1)';
  return svg(
    tone('prev', grid(0, 0) + text(28, 48, '前の画像', 'mus-h-c')) +
      `<g class="mus-k-go" style="--mus-x:${-dx * cell * 2}px;--mus-y:${-dy * cell * 1.5}px;${steps}">${tone('now', `<g opacity=".72">${grid(dx, dy)}</g>`)}</g>` +
      tone('now', text(138, 20, '今の画像', 'mus-h-c')) +
      appear(50, text(80, 82, '差が最も小さい位置', 'mus-h-ink')),
  );
}

/* 3: 1 枚ごとのずれをつないで、カーソルの道すじにする */
function add(): string {
  const ps = [
    [12, 62],
    [29, 50],
    [48, 46],
    [65, 32],
    [85, 30],
    [103, 18],
  ] as const;
  const seg = ps.slice(1).map((p, i) => {
    const a = 4 + i * 11;
    return (
      drawn(`M${ps[i].join(' ')}L${p.join(' ')}`, a, a + 8) +
      appear(a + 7, `<circle class="mus-h-f" cx="${p[0]}" cy="${p[1]}" r="2.6"/>`)
    );
  });
  return svg(
    path('mus-h-d', 'M12 62H103V18') +
      tone('prev', `<circle class="mus-h-f" cx="12" cy="62" r="2.6"/>${seg.join('')}`) +
      appear(60, `<path class="mus-h-ink" d="M103 18v17l3.9-3.4 2.7 6 2.7-1.2-2.6-5.8 5.3-.2z"/>`) +
      text(58, 76, '横の移動量') +
      text(129, 54, '縦の移動量'),
  );
}

/* 4: すき間のある円板と、1/4 周期ずれた 2 つの信号 */
function quad(): string {
  const wave = (y: number, x: number): string => {
    const step = 9;
    let d = `M66 ${y}H${x}`;
    for (let i = 0; i < 4; i++)
      d += `V${y - 14}H${x + step * (2 * i + 1)}V${y}H${Math.min(150, x + step * (2 * i + 2))}`;
    return d;
  };
  let slits = '';
  for (let i = 0; i < 12; i++) slits += `<path class="mus-h-w" d="M26 31V26.5" transform="rotate(${i * 30} 26 44)"/>`;
  return svg(
    `<circle class="mus-h-g" cx="26" cy="44" r="20"/><circle class="mus-h-ink" cx="26" cy="44" r="2"/><g>${slits}</g>` +
      path('mus-h-w', 'M12 10A36 36 0 0 1 38 9M38 9l-5-3.4M38 9l-5 3.2') +
      text(56, 32, 'A相') +
      text(56, 63, 'B相') +
      path('mus-h-d', 'M76 14V72M80.5 14V72') +
      tone('key', drawn(wave(36, 76), 4, 58)) +
      tone('prev', drawn(wave(67, 80.5), 4, 58)) +
      appear(60, text(108, 82, 'A相が先に変わる向き')),
  );
}

export const STEPS: readonly HowStep[] = [
  {
    h: '斜めから照らして撮影',
    fig: shoot(),
    anim: 4,
    p: '低い角度の光で表面の細かい凹凸に陰影を付け、その像をイメージセンサで撮ります。',
  },
  {
    h: '画像をずらして重ねる',
    fig: overlay(),
    anim: 5,
    p: '今の画像を少しずつずらして前の画像と比べ、明るさの差が最も小さい位置を探します。',
  },
  {
    h: 'ずれを足し合わせる',
    fig: add(),
    anim: 4.5,
    p: '画像ごとに求めたずれを足し合わせてマウスの移動量を求め、感度に応じてカーソルを動かします。',
  },
  {
    h: 'ボール式の回転の向き',
    fig: quad(),
    anim: 4.5,
    p: '信号が 1 つでは回転の向きがわからないので、1/4 周期ずれた 2 つの信号のどちらが先に変わるかで見分けます。',
  },
];
