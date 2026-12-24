/**
 * しくみの枠の工程。絵は viewBox 0 0 150 84 の SVG で、線と塗りの class は style.css の .ac-how にある:
 * ac-h・ac-c 100 V 側と 5 V 側の線、ac-ln 灰色の線、ac-gd 破線、ac-hf・ac-cf 塗り、ac-tx 文字。
 * 押すと動く部品には ac-k-* を付ける（動きは style.css の keyframes、決まりは styles/how.css）
 */
import type { HowStep } from '@lib/ui/how';

type XY = readonly [x: number, y: number];
const f = (v: number): string => String(Math.round(v * 10) / 10);
const line = (ps: readonly XY[]): string => `M${ps.map(([x, y]) => `${f(x)} ${f(y)}`).join('L')}`;
const path = (cls: string, d: string, more = ''): string => `<path class="${cls}" d="${d}"${more}/>`;
const text = (x: number, y: number, s: string, cls = ''): string =>
  `<text class="ac-tx${cls && ` ${cls}`}" x="${f(x)}" y="${f(y)}">${s}</text>`;
const g = (cls: string, body: string): string => `<g class="${cls}">${body}</g>`;
const svg = (body: string): string => `<svg viewBox="0 0 150 84" aria-hidden="true">${body}</svg>`;
const draw = (cls: string, d: string): string => path(`${cls} ac-k-draw`, d, ' pathLength="1"');
/** y = q(x) を x0〜x1 で折れ線にする */
const plot = (q: (x: number) => number, x0: number, x1: number, n = 60): XY[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const x = x0 + ((x1 - x0) * i) / n;
    return [x, q(x)];
  });

/* 1: マイナス側の波を折り返す。半周期の幅は 32 */
const HALF = 32,
  X0 = 12,
  AXIS = 45;
const hump = (i: number, sign: number): string =>
  line(
    plot((x) => AXIS - sign * 33 * Math.sin(((x - X0) / HALF - i) * Math.PI), X0 + i * HALF, X0 + (i + 1) * HALF, 20),
  );
const rectify =
  path('ac-ln', `M6 ${AXIS}H146`) +
  path('ac-gd', hump(1, -1) + hump(3, -1)) +
  path('ac-h', hump(0, 1) + hump(2, 1)) +
  g('ac-k-flip', path('ac-h', hump(1, 1) + hump(3, 1)));

/* 2: 山でため、谷で放つ */
const wave = (x: number): number => 72 - 56 * Math.abs(Math.sin(((x - 6) / 46) * Math.PI));
const held = (() => {
  let y = wave(29);
  return plot((x) => x, 29, 144, 115).map(([x]): XY => {
    y = Math.min(y + 0.42, wave(x));
    return [x, y];
  });
})();
const smooth =
  path('ac-ln', 'M6 72H146') +
  g('ac-k-show', path('ac-hf', `${line([...held, ...plot(wave, 29, 144, 115).reverse()])}Z`)) +
  path('ac-gd', line(plot(wave, 6, 144, 90))) +
  draw('ac-h', line([...plot(wave, 6, 29, 12), ...held]));

/* 3・4: スイッチとトランス */
const coil = (cls: string, x: number, bend: number): string =>
  path(
    cls,
    `M${x} 18${Array.from({ length: 4 }, (_, i) => `C${x + bend} ${18 + i * 12} ${x + bend} ${30 + i * 12} ${x} ${30 + i * 12}`).join('')}`,
  );
const flyback = (on: boolean): string => {
  const left = 'M14 34V10H51V18M51 66V71H41M25 71H14V42',
    right = 'M85 18V10H95M103 10H137V28M137 56V71H85V66',
    /* 出力コンデンサは、スイッチがオンの間も機器へ電流を流す */
    cout = 'M113 37V10H137V28M137 56V71H113V45';
  return (
    `<rect class="ac-core ${on ? 'ac-k-fill' : 'ac-k-empty'}" x="60" y="12" width="16" height="57" rx="1"/>` +
    path('ac-ln', 'M60 12V69M76 12V69') +
    path(on ? 'ac-h' : 'ac-off', left) +
    coil(on ? 'ac-h' : 'ac-off', 51, 8) +
    path(on ? 'ac-off' : 'ac-c', right) +
    coil(on ? 'ac-off' : 'ac-c', 85, -8) +
    path('ac-c', on ? cout : 'M113 37V10M113 71V45') +
    path('ac-ln ac-bold', 'M6 34H22M6 42H22M106 37H120M106 45H120') +
    path('ac-ln ac-bold', on ? 'M41 71H25' : 'M41 71L27 61') +
    path(on ? 'ac-offf' : 'ac-cf', 'M95 4V16L103 10Z') +
    path(`${on ? 'ac-off' : 'ac-c'} ac-bold`, 'M104 4V16') +
    '<rect class="ac-box" x="126" y="28" width="22" height="28" rx="2.5"/>' +
    text(137, 45, '機器', 'ac-sm') +
    text(32, 55, 'スイッチ', 'ac-sm') +
    text(68, 82.5, 'トランス', 'ac-sm') +
    (on
      ? path('ac-fl ac-hs ac-k-flow', 'M14 34V10H51V18M51 66V71H14V42') + path('ac-fl ac-cs ac-thin ac-k-flow', cout)
      : path('ac-fl ac-cs ac-k-flow', right.replace('M103 10', 'M95 10'))) +
    '<circle class="ac-dot" cx="41" cy="71" r="2.6"/><circle class="ac-dot" cx="25" cy="71" r="2.6"/>'
  );
};

/* 5: 途切れ途切れの電流をならす */
const PULSE = 33;
const pulses = [0, 1, 2, 3].map((i) => `M${f(12 + i * PULSE)} 34V12L${f(12 + i * PULSE + 20)} 34Z`).join('');
const output =
  path('ac-ln', 'M6 34H146M6 76H146') +
  g('ac-k-wipe', path('ac-cf', pulses)) +
  text(75, 50, '出力コンデンサ', 'ac-sm') +
  path('ac-ln', 'M36 43V52M32.500 48.500L36 52L39.500 48.500M114 43V52M110.500 48.500L114 52L117.500 48.500') +
  path('ac-cl', 'M6 62H146V76H6Z') +
  draw('ac-c', 'M6 62H146') +
  text(138, 24, '電流', 'ac-sm') +
  text(75, 72.5, '5 V の電圧', 'ac-sm');

/* 6: 出力から制御 IC へ戻る輪 */
const block = (x: number, y: number, w: number, s: string, cls = ''): string =>
  `<rect class="ac-box${cls && ` ${cls}`}" x="${x}" y="${y}" width="${w}" height="21" rx="3"/>${text(x + w / 2, y + 14, s, 'ac-sm')}`;
const arrow = (d: string, tip: string, cls: string): string => path(cls, d) + path(cls, tip);
const feedback =
  block(3, 13, 42, 'スイッチ', 'ac-bh') +
  block(55, 13, 40, 'トランス') +
  block(105, 13, 42, '出力', 'ac-bc') +
  block(3, 53, 42, '制御 IC', 'ac-bh') +
  block(61, 53, 54, 'フォトカプラ') +
  arrow('M45 23.500H54', 'M51 20.500L54 23.500L51 26.500', 'ac-ln') +
  arrow('M95 23.500H104', 'M101 20.500L104 23.500L101 26.500', 'ac-ln') +
  g(
    'ac-k-first',
    arrow('M131 34V63.500H116', 'M119.500 60L116 63.500L119.500 67', 'ac-g') + text(112, 46, '電圧 ↑', 'ac-sm'),
  ) +
  g('ac-k-second', arrow('M61 63.500H46', 'M49.500 60L46 63.500L49.500 67', 'ac-g') + text(53, 82, '光 ↑', 'ac-sm')) +
  g(
    'ac-k-third',
    arrow('M24 53V35', 'M20.500 38.500L24 35L27.500 38.500', 'ac-g') + text(53, 46, 'オン時間 ↓', 'ac-sm'),
  );

/* 7: 磁気と光だけが越える */
const isolate =
  '<rect class="ac-ph" x="4" y="6" width="58" height="62" rx="3"/><rect class="ac-pc" x="88" y="6" width="58" height="62" rx="3"/>' +
  path('ac-gd', 'M75 4V70') +
  path('ac-h', `M14 17H46${[0, 1, 2].map((i) => `C54 ${17 + i * 7} 54 ${24 + i * 7} 46 ${24 + i * 7}`).join('')}H14`) +
  path(
    'ac-c',
    `M136 17H104${[0, 1, 2].map((i) => `C96 ${17 + i * 7} 96 ${24 + i * 7} 104 ${24 + i * 7}`).join('')}H136`,
  ) +
  g('ac-k-right', arrow('M58 27.500H92', 'M88 23.500L92 27.500L88 31.500', 'ac-m')) +
  path('ac-c', 'M136 56H112M101 56V63H136M100.500 50V62') +
  path('ac-cf', 'M112 49.500V62.500L101 56Z') +
  path('ac-h', 'M14 50H36L46 54M14 62H36L46 58M47 50V62') +
  g('ac-k-left', arrow('M96 56H54', 'M58 52L54 56L58 60', 'ac-g')) +
  text(75, 14, 'トランスの磁気', 'ac-sm ac-halo') +
  text(75, 47, 'フォトカプラの光', 'ac-sm ac-halo') +
  text(33, 80, '100 V 側', 'ac-th') +
  text(117, 80, '5 V 側', 'ac-tc');

/* 8: 周波数とトランスの大きさ。幅の比は実物の目安（57 mm と 20 mm） */
const trafo = (x: number, y: number, w: number): string => {
  const t = w * 0.16,
    h = w * 0.92;
  return (
    `<rect class="ac-iron" x="${f(x - w / 2)}" y="${f(y - h)}" width="${f(w)}" height="${f(h)}" rx="${f(w * 0.05)}"/>` +
    `<rect class="ac-wind" x="${f(x - w / 2 + t)}" y="${f(y - h + t)}" width="${f(w - 2 * t)}" height="${f(h - 2 * t)}"/>`
  );
};
const size =
  path('ac-ln', 'M8 68H142') +
  trafo(44, 67, 62) +
  g('ac-k-shrink', trafo(112, 67, 22)) +
  text(44, 42, 'トランス', 'ac-sm') +
  text(44, 80, '昔 50 Hz') +
  text(112, 80, '今 65 kHz');

export const STEPS: readonly HowStep[] = [
  {
    h: '整流',
    fig: svg(rectify),
    p: '4 本のダイオードがマイナス側の波を折り返し、電流の向きを一方にそろえます。',
    anim: 4,
  },
  {
    h: '平滑',
    fig: svg(smooth),
    p: '平滑コンデンサが波の山で電気をためて谷で放ち、電圧の落ち込みを埋めます。',
    anim: 4,
  },
  {
    h: 'スイッチがオン',
    fig: svg(flyback(true)),
    p: '100 V 側のコイルに電流が流れ、トランスに磁気のエネルギーがたまります。',
    anim: 4,
  },
  {
    h: 'スイッチがオフ',
    fig: svg(flyback(false)),
    p: '100 V 側の電流を止めると、たまったエネルギーが 5 V 側のコイルから電流になって出ます。',
    anim: 4,
  },
  {
    h: '出力の平滑',
    fig: svg(output),
    p: '出力コンデンサが途切れ途切れの電流をならし、平らな 5 V の直流にします。',
    anim: 4,
  },
  {
    h: '電圧の自動調整',
    fig: svg(feedback),
    p: '出力が 5 V より上がるとフォトカプラの光が強まり、制御 IC がスイッチのオン時間を縮めます。',
    anim: 4,
  },
  {
    h: '絶縁',
    fig: svg(isolate),
    p: '電力は磁気、信号は光で渡し、100 V 側と 5 V 側を電線でつながずに感電を防ぎます。',
    anim: 4,
  },
  {
    h: '小さいトランス',
    fig: svg(size),
    p: '1 秒に 6 万 5 千回の入り切りで 1 回に運ぶエネルギーを減らし、50 Hz のときよりトランスを小さくします。',
    anim: 4,
  },
];
