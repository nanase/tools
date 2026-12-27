/**
 * しくみの工程。絵は viewBox 0 0 160 86 の SVG の中身で、線と塗りの class は style.css の .ir-how にある:
 * ir-h-g 細い案内の線、ir-h-b 機器の面、ir-h-l 色付きの線、ir-h-f 色付きの塗り、ir-h-t 色付きの文字。
 * 色は包む g の ir-h-ir（赤外線）・ir-h-num（番号）・ir-h-out（読み取り）・ir-h-ink（そのほか）で決める。
 * 押すと動く部品には ir-k-* を付ける（動きは style.css の keyframes、決まりは styles/how.css）
 */
import type { HowStep } from '@lib/ui/how';
import { frameOf, HOME } from './code';

type Tone = 'ir' | 'num' | 'out' | 'ink';
const tone = (t: Tone, s: string): string => `<g class="ir-h-${t}">${s}</g>`;
const path = (c: string, d: string, more = ''): string => `<path class="${c}" d="${d}"${more}/>`;
const text = (x: number, y: number, s: string, c = ''): string =>
  `<text class="ir-h-t ${c}" x="${x}" y="${y}" text-anchor="middle">${s}</text>`;
const box = (c: string, x: number, y: number, w: number, h: number, r = 0): string =>
  `<rect class="${c}" x="${num(x)}" y="${y}" width="${num(w)}" height="${h}" rx="${r}"/>`;
const num = (v: number): string => String(Math.round(v * 10) / 10);
/** 1 周の a% から b% までの間に動かす */
const span = (a: number, b: number): string => `--how-e:linear(0,0 ${num(a)}%,1 ${num(b)}%,1)`;
/** 途中から現れる部品 */
const appear = (a: number, s: string): string => `<g class="ir-k-in" style="${span(a, a + 5)}">${s}</g>`;
/** 左から引いていく線 */
const drawn = (d: string, a: number, b: number, c = ''): string =>
  path(`ir-h-l ir-h-dr ir-k-dr ${c}`, d, ` pathLength="1" style="${span(a, b)}"`);

/* 1: リモコンの先から赤外線が出る。目には見えないが受光部には届く */
function unseen(): string {
  const arc = (r: number): string => {
    const [x, y] = [r * Math.cos(0.42), r * Math.sin(0.42)];
    return `M${num(44 + x)} ${num(30 - y)}A${r} ${r} 0 0 1 ${num(44 + x)} ${num(30 + y)}`;
  };
  return (
    box('ir-h-b', 8, 21, 34, 18, 4) +
    tone('ink', [15, 23, 31].map((x) => `<circle class="ir-h-f" cx="${x}" cy="30" r="2.4"/>`).join('')) +
    tone('ir', [14, 28, 42, 56].map((r, i) => appear(6 + i * 12, path('ir-h-l', arc(r)))).join('')) +
    box('ir-h-b', 112, 13, 40, 34, 4) +
    tone('ir', appear(54, `<circle class="ir-h-f" cx="132" cy="30" r="7"/>`)) +
    tone('ink', `<circle class="ir-h-h" cx="132" cy="30" r="10"/>${text(132, 60, '受光部')}`) +
    tone('ink', path('ir-h-l', 'M22 70Q36 56 50 70Q36 84 22 70Z')) +
    tone('ink', `<circle class="ir-h-f" cx="36" cy="70" r="4"/>${path('ir-h-l', 'M24 81L48 59')}`) +
    tone('ink', text(76, 73, '見えない'))
  );
}

/* 2: 光っている間の拡大。まとまりの中で細かく点滅する */
function blink(): string {
  const row = [
    [10, 30],
    [54, 10],
    [78, 10],
    [112, 10],
    [136, 10],
  ];
  const cells = Array.from({ length: 7 }, (_, i) => appear(18 + i * 6, box('ir-h-f', 21 + i * 18, 50, 7, 18))).join('');
  return (
    path('ir-h-g', 'M6 26H154') +
    tone('ir', row.map(([x, w]) => box('ir-h-f', x, 10, w, 16)).join('')) +
    path('ir-h-z', 'M54 28H64L150 46H12Z') +
    path('ir-h-g', 'M12 68H150') +
    tone('ir', cells) +
    tone('ink', text(80, 82, '1 秒に 38,000 回'))
  );
}

/* 3: 光る長さは同じで、次に光るまでの間隔が 0 と 1 で違う */
function gap(): string {
  const row = (y: number, u: number, v: string, a: number): string =>
    path('ir-h-g', `M34 ${y}H150`) +
    tone('ir', box('ir-h-f', 40, y - 16, 20, 16) + appear(a + 18, box('ir-h-f', 40 + 20 * u, y - 16, 20, 16))) +
    tone('num', drawn(`M41 ${y + 6}H${39 + 20 * u}`, a, a + 18)) +
    tone('num', text(18, y - 2, v, 'ir-h-big'));
  return row(28, 2, '0', 4) + row(68, 4, '1', 34);
}

/* 4: 1 回分の点滅と、その中の番号の並び */
function order(): string {
  const f = frameOf('nec', HOME, 7);
  const X = (t: number): number => 5 + (t / f.end) * 150;
  const block = (i: number, a: number, b: number, name: string, v: string, t: Tone): string => {
    const [x, w] = [X(a), X(b) - X(a) - 1.5];
    const inside = f.on.filter(([p]) => p >= a && p < b).map(([p, q]) => box('ir-h-f', X(p), 10, X(q) - X(p), 18));
    return (
      appear(4 + i * 12, tone('ir', inside.join(''))) +
      appear(
        8 + i * 12,
        tone(t, box('ir-h-c', x, 36, w, 22, 2) + text(x + w / 2, 72, name) + text(x + w / 2, 51.5, v, 'ir-h-big')),
      )
    );
  };
  return (
    path('ir-h-g', 'M5 28H155') +
    block(0, 0, f.lead, '合図', '', 'ink') +
    f.groups
      .map(({ kind, v, from, n }, i) => {
        const [a, b] = [f.cell[from][0], f.cell[from + n - 1][1]];
        if (kind === 'dev') return block(i + 1, a, b, '機器', String(v), 'out');
        if (kind === 'btn') return block(i + 1, a, b, 'ボタン', String(v), 'num');
        return block(i + 1, a, b, '反転', '', 'ink');
      })
      .join('')
  );
}

/** 雑音の混じった波 */
function rough(x: number, w: number, y: number): string {
  let d = `M${x} ${y}`;
  for (let i = 1; i <= w / 1.5; i++) {
    const burst = i % 16 < 8 ? 6 * (i % 2 ? 1 : -1) : 0;
    d += `L${num(x + i * 1.5)} ${num(y - 14 * Math.sin(i / 9) + burst + 3 * Math.sin(i * i * 2.7))}`;
  }
  return d;
}
/** 38 kHz のまとまりだけが残った波 */
function clean(x: number, w: number, y: number): string {
  let d = `M${x} ${y}`;
  for (let i = 1; i <= w / 1.5; i++) {
    const k = i % 16 < 8 ? Math.sin(((i % 16) / 8) * Math.PI) ** 0.5 : 0;
    d += `L${num(x + i * 1.5)} ${num(y + 13 * k * (i % 2 ? 1 : -1))}`;
  }
  return d;
}
/* 5: 帯域通過フィルタ */
const filter = (): string =>
  path('ir-h-g', 'M4 38H52M106 38H156') +
  tone('ink', drawn(rough(4, 48, 38), 2, 28, 'ir-h-w1')) +
  box('ir-h-b', 57, 18, 44, 40, 4) +
  tone('ir', text(79, 35, '38 kHz') + text(79, 48, 'だけ通す')) +
  tone('ir', drawn(clean(107, 48, 38), 34, 62, 'ir-h-w1')) +
  tone('ink', text(28, 74, '届いた光')) +
  tone('ir', text(131, 74, '点滅'));

/* 6: 強さが基準を超えた区間を取り出し、間隔を 0 と 1 にする */
function read(): string {
  const at = [10, 38, 94, 122];
  const humps = `M4 40${at.map((x) => `H${x - 3}C${x} 40 ${x} 12 ${x + 6} 12C${x + 12} 12 ${x + 12} 40 ${x + 17} 40`).join('')}H156`;
  return (
    tone('num', drawn(humps, 2, 40)) +
    tone('ink', path('ir-h-l ir-h-w1 ir-h-da', 'M4 27H156')) +
    tone('ink', text(75, 23, '基準')) +
    tone('out', at.map((x, i) => appear(12 + i * 9, box('ir-h-f', x, 52, 12, 7))).join('')) +
    tone(
      'out',
      [
        [24, '0'],
        [66, '1'],
        [108, '0'],
      ]
        .map(([x, v], i) => appear(40 + i * 7, text(Number(x) + 6, 78, String(v), 'ir-h-big')))
        .join(''),
    )
  );
}

/* 7: 番号とその反転を重ねる。1 つだけ同じなので捨てる */
function check(): string {
  const a = [1, 0, 1, 0, 0, 0];
  const b = [0, 1, 0, 0, 1, 1];
  const X = (i: number): number => 52 + i * 18;
  const row = (v: readonly number[], y: number, t: Tone): string =>
    tone(
      t,
      v.map((n, i) => box('ir-h-c', X(i) - 8, y - 13, 16, 17, 2) + text(X(i), y, String(n), 'ir-h-big')).join(''),
    );
  const mark = (i: number): string =>
    a[i] === b[i]
      ? `<g class="ir-h-ng">${path('ir-h-l ir-h-w3', `M${X(i) - 4} 72L${X(i) + 4} 80M${X(i) + 4} 72L${X(i) - 4} 80`)}</g>`
      : tone('out', path('ir-h-l', `M${X(i) - 4} 76L${X(i) - 1} 80L${X(i) + 5} 72`));
  return (
    tone('num', text(22, 24, '番号')) +
    tone('ink', text(22, 54, '反転')) +
    row(a, 25, 'num') +
    row(b, 55, 'ink') +
    a.map((_, i) => appear(6 + i * 9, mark(i))).join('')
  );
}

const fig = (s: string): string => `<svg viewBox="0 0 160 86" aria-hidden="true">${s}</svg>`;
export const STEPS: readonly HowStep[] = [
  {
    h: '目に見えない光',
    fig: fig(unseen()),
    anim: 4,
    p: 'リモコンの先から出る赤外線は人の目に見えませんが、機器の受光部には届きます。',
  },
  {
    h: '細かい点滅',
    fig: fig(blink()),
    anim: 4,
    p: '光っている間も 1 秒に 38,000 回の速さで点滅し、ほかの光と見分けられるようにします。',
  },
  {
    h: '間隔で表す 0 と 1',
    fig: fig(gap()),
    anim: 4.5,
    p: '光る長さはどれも同じで、次に光るまでの間隔が短ければ 0、長ければ 1 です。',
  },
  {
    h: '番号の並び',
    fig: fig(order()),
    anim: 4.5,
    p: '始まりの合図に続けて、機器の番号とボタンの番号を送ります。',
  },
  {
    h: '38 kHz の取り出し',
    fig: fig(filter()),
    anim: 4,
    p: '受光部は 38 kHz の点滅だけを通し、日光や照明の光の影響を減らします。',
  },
  {
    h: '番号の読み取り',
    fig: fig(read()),
    anim: 4.5,
    p: '点滅の強さが基準を超えた部分を光ありとみなし、間隔を測って 0 と 1 に戻します。',
  },
  {
    h: '間違いの発見',
    fig: fig(check()),
    anim: 4,
    p: '番号と一緒に 0 と 1 を逆にした値も送ります。逆になっていなければ番号を無視します。',
  },
];
