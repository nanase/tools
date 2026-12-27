/**
 * しくみの工程。絵は viewBox 0 0 160 86 の SVG の中身で、線と塗りの class は style.css の .tv-how にある:
 * tv-h-g 細い案内の線、tv-h-b 機器の面、tv-h-l 色付きの線、tv-h-f 色付きの塗り、tv-h-t 色付きの文字。
 * 色は包む g の tv-h-syn（同期）・tv-h-lum（明るさ）・tv-h-chr（色）・tv-h-ink（そのほか）で決める。
 * 押すと動く部品には tv-k-* を付ける（動きは style.css の keyframes、決まりは styles/how.css）
 */
import type { HowStep } from '@lib/ui/how';

type Tone = 'syn' | 'lum' | 'chr' | 'ink';
const tone = (t: Tone, s: string): string => `<g class="tv-h-${t}">${s}</g>`;
const path = (c: string, d: string, more = ''): string => `<path class="${c}" d="${d}"${more}/>`;
const text = (x: number, y: number, s: string, anchor = 'middle'): string =>
  `<text class="tv-h-t" x="${x}" y="${y}" text-anchor="${anchor}">${s}</text>`;
/** 1 周の a% から b% までの間に動かす */
const span = (a: number, b: number): string => `--how-e:linear(0,0 ${a}%,1 ${b}%,1)`;
/** 途中から現れる部品 */
const appear = (a: number, s: string): string => `<g class="tv-k-in" style="${span(a, a + 5)}">${s}</g>`;
/** 左から引いていく線 */
const drawn = (d: string, a: number, b: number, c = ''): string =>
  path(`tv-h-l tv-h-dr tv-k-dr ${c}`, d, ` pathLength="1" style="${span(a, b)}"`);
/** ブラウン管の画面。左上 (x, y)、幅 w */
const screen = (x: number, y: number, w: number): string => {
  const h = w * 0.75;
  return `<rect class="tv-h-b" x="${x - 3}" y="${y - 3}" width="${w + 6}" height="${h + 6}" rx="7"/>`;
};
const num = (v: number): string => String(Math.round(v * 10) / 10);

/* 1: 走査。光点が走査線を上から順に引く */
function scan(): string {
  const [x, w] = [36, 88];
  let s = screen(x, 9, w);
  for (let i = 0; i < 7; i++) {
    const y = 15 + i * 9;
    s += tone('ink', drawn(`M${x + 3} ${y}H${x + w - 3}`, 4 + i * 8, 11 + i * 8, 'tv-h-w3'));
    if (i < 6) s += path('tv-h-g', `M${x + w - 3} ${y}L${x + 3} ${y + 9}`);
  }
  return s;
}

/** 走査線 1 本の信号。x から幅 w、消去の高さ y */
const sync = (x: number, y: number): string => `M${x} ${y}V${y + 13}H${x + 9}V${y}`;
const LEVELS = [14, 10, 22, 26, 17, 30, 24, 8, 20, 12];
const luma = (x: number, w: number, y: number, k = 1): string =>
  `M${x} ${y}${LEVELS.map((v, i) => `V${num(y - v * k)}H${num(x + ((i + 1) * w) / LEVELS.length)}`).join('')}V${y}`;
/** 細かい波。高さ a、1 周期 p */
const wave = (x: number, w: number, y: number, a: number, p = 3): string => {
  let d = `M${x} ${y}`;
  for (let u = 0; u < w - 0.01; u += p / 2) d += `q${p / 4} ${(u / p) % 1 < 0.25 ? -a : a} ${p / 2} 0`;
  return d;
};

/* 2: 1 本の信号に、同期信号・カラーバースト・明るさと色が時間の順に並ぶ */
const line = (): string =>
  path('tv-h-g', 'M8 58H152') +
  tone('syn', drawn(sync(12, 58), 2, 14) + text(20, 82, '同期信号')) +
  tone('chr', drawn(wave(27, 12, 58, 11), 14, 24) + text(37, 25, 'カラーバースト')) +
  tone(
    'chr',
    LEVELS.map((v, i) => drawn(wave(46 + i * 10, 9, 58 - v, 8), 24 + i * 4, 29 + i * 4, 'tv-h-w1')).join(''),
  ) +
  tone('lum', drawn(luma(45, 100, 58), 24, 65) + text(100, 81, '明るさと色')) +
  '';

/* 3: 明るさと色に分ける */
const split = (): string =>
  path('tv-h-g', 'M8 24H60M100 24H152M100 66H152') +
  tone('chr', path('tv-h-l tv-h-w1', wave(12, 45, 24, 11))) +
  tone('lum', path('tv-h-l', 'M12 24H57')) +
  `<rect class="tv-h-b" x="67" y="14" width="24" height="62" rx="4"/>` +
  tone('ink', path('tv-h-l tv-h-w1', 'M59 24H65M93 24H98M93 66H98') + text(79, 48, '分離')) +
  tone('lum', drawn('M102 24H112V16H126V28H138V20H150', 12, 40) + text(126, 42, '明るさ')) +
  tone('chr', drawn(wave(102, 48, 66, 11), 35, 65) + text(126, 84, '色'));

/* 4: 波のずれが色合い、大きさが濃さ */
function hue(): string {
  const ring = Array.from({ length: 24 }, (_, i) => {
    const a = (i / 24) * 2 * Math.PI;
    const p = (r: number, b: number): string => `${num(118 + r * Math.cos(b))} ${num(43 - r * Math.sin(b))}`;
    return `<path style="stroke:hsl(${(i * 15 + 290) % 360} 70% 52%)" class="tv-h-ring" d="M${p(30, a - 0.14)}L${p(30, a + 0.14)}"/>`;
  }).join('');
  return (
    path('tv-h-g', 'M8 25H76M8 61H76M17 8V78') +
    tone('ink', path('tv-h-l', wave(8, 66, 25, 16, 18)) + text(56, 45, '基準')) +
    `<g class="tv-k-sl" style="--tv-x:-13px;${span(8, 60)}">${tone('chr', path('tv-h-l', wave(22, 52, 61, 16, 18)))}</g>` +
    tone('chr', text(56, 82, '色信号')) +
    ring +
    `<g class="tv-k-rot" style="--tv-a:140deg;${span(8, 60)}">${tone('ink', path('tv-h-l', 'M118 43L134 27M126.500 27.500L134 27L133.500 34.500'))}</g>`
  );
}

/* 5: 飛び越し走査。2 回に分けて 1 本おきに引く */
function interlace(): string {
  let s = screen(12, 14, 56) + screen(92, 14, 56);
  for (let i = 0; i < 4; i++) {
    const y = 19 + i * 10;
    s += tone(
      'lum',
      drawn(`M15 ${y}H65`, 2 + i * 6, 8 + i * 6, 'tv-h-w3') + path('tv-h-l tv-h-w3 tv-h-dim', `M95 ${y}H145`),
    );
    s += tone('syn', drawn(`M95 ${y + 5}H145`, 34 + i * 6, 40 + i * 6, 'tv-h-w3'));
  }
  return s + tone('lum', text(40, 74, '1 回目')) + tone('syn', text(120, 74, '2 回目'));
}

/* 6: 雑音。電波が弱いほど、同じ大きさの雑音が目立つ */
function noise(): string {
  const jag = (x: number, y: number, a: number): string => {
    let d = `M${x} ${y}`;
    for (let i = 1; i <= 26; i++)
      d += `L${num(x + i * 2.3)} ${num(y + a * Math.sin(i * i * 2.7) + (i > 8 && i < 18 ? -12 : 0))}`;
    return d;
  };
  let dots = '';
  for (let i = 0; i < 60; i++) {
    const a = 4 + (i % 12) * 5;
    dots += appear(
      a,
      `<rect class="tv-h-f" x="${97 + ((i * 37) % 50)}" y="${17 + ((i * 23) % 36)}" width="${2 + (i % 3)}" height="1.6"/>`,
    );
  }
  return (
    tone('lum', path('tv-h-l tv-h-w1', jag(10, 30, 1))) +
    tone('ink', text(40, 44, '強い電波')) +
    tone('lum', drawn(jag(10, 66, 7), 4, 60, 'tv-h-w1')) +
    tone('ink', text(40, 84, '弱い電波')) +
    screen(94, 14, 56) +
    tone('ink', dots + text(122, 74, '砂嵐'))
  );
}

/* 7: 反射波。遅れて届き、右にずれた薄い像になる */
const ghost = (): string =>
  `<path class="tv-h-b" d="M14 74L20 24L26 74M16 57H24M18 40H22"/>` +
  `<path class="tv-h-b" d="M44 6H62V30H44ZM49 12H53M49 19H53M56 12H59M56 19H59"/>` +
  tone('lum', drawn('M24 40L84 52', 4, 30)) +
  tone('syn', drawn('M24 36L50 32L84 48', 14, 52)) +
  screen(94, 26, 56) +
  tone('lum', appear(30, path('tv-h-l tv-h-w3', 'M112 34V60M106 46H118'))) +
  tone('syn', `<g class="tv-h-dim">${appear(52, path('tv-h-l tv-h-w3', 'M128 34V60M122 46H134'))}</g>`) +
  tone('syn', text(56, 82, '反射波'));

const fig = (s: string): string => `<svg viewBox="0 0 160 86" aria-hidden="true">${s}</svg>`;
export const STEPS: readonly HowStep[] = [
  {
    h: '走査線による描画',
    fig: fig(scan()),
    anim: 4.5,
    p: '電子ビームの光点が左から右へ走査線を引き、これを上から下へ繰り返して映像を描きます。',
  },
  {
    h: '走査線 1\u00a0本の信号',
    fig: fig(line()),
    anim: 4.5,
    p: '走査線 1 本の信号には、同期信号・色の基準になる波（カラーバースト）・映像がこの順に並びます。',
  },
  {
    h: '明るさと色の分離',
    fig: fig(split()),
    anim: 4,
    p: '信号のゆっくりした変化を明るさ、細かい波を色として取り出します。',
  },
  {
    h: '色合いの読み取り',
    fig: fig(hue()),
    anim: 4,
    p: 'カラーバーストに対する波のずれが色合い、波の大きさが色の濃さを表します。',
  },
  {
    h: '飛び越し走査',
    fig: fig(interlace()),
    anim: 4.5,
    p: '1 枚の映像を 2 回に分けて 1 本おきに描くため、速く動く物の縁が互い違いにずれます。',
  },
  {
    h: '弱い電波と雑音',
    fig: fig(noise()),
    anim: 4,
    p: '電波が弱いと受像機の内部の雑音が目立ち、電波がないと砂嵐だけが映ります。',
  },
  {
    h: 'ゴースト',
    fig: fig(ghost()),
    anim: 4,
    p: '建物で反射した電波は遅れて届くため、右にずれた薄い像が重なります。',
  },
];
