/**
 * 「標本化定理のしくみ」の段: 小さな図（SVG の文字列。ビルド時に描く）と見出し・説明の文。
 * 文はマクスウェルの悪魔のページにならい、です・ます調で段から段へつなげる。
 * fs の半分の線は引かず、2 倍は f と複製 fs − f が重なる所として見せる。
 * 押すと動く部品には smp-k-* を付ける（動きは style.css の keyframes、決まりは styles/how.css）。
 * 部品ごとの出る時は style の --how-e で決め、横に動かす量は --smp-dx で渡す
 */
export interface Step {
  t: string;
  p: string;
  svg: string;
  /** 押すと動く図の 1 周の秒数 */
  anim?: number;
}

const W = 150,
  H = 66,
  Y0 = 33;
const sinc = (d: number): number => (d === 0 ? 1 : Math.sin(Math.PI * d) / (Math.PI * d));
const path = (f: (x: number) => number, x0 = 6, x1 = 144): string => {
  let d = '';
  for (let x = x0; x <= x1 + 1e-9; x += 1.5) d += `${d ? 'L' : 'M'}${x.toFixed(1)} ${(Y0 - f(x)).toFixed(1)}`;
  return d;
};
/** 再生の a% から b% の間に動く（その外は始まりか止まった絵の姿） */
const ease = (a: number, b: number) => `--how-e:linear(0,0 ${a.toFixed(1)}%,1 ${b.toFixed(1)}%,1)`;
const st = (...s: string[]) => ` style="${s.join(';')}"`;
const dot = (x: number, y: number, k = '') =>
  `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2.6" class="smp-fd${k ? ' smp-k-in' : ''}"${k}/>`;
/** サンプルの縦線と点。go を渡すと、左から順に 1 本ずつ軸から伸びて測る（65% で全部そろう） */
const stems = (f: (x: number) => number, xs: number[], go = false): string =>
  xs
    .map((x, i) => {
      const k = go ? st(ease((i * 65) / xs.length, ((i + 1) * 65) / xs.length)) : '';
      return `<path class="smp-l0${go ? ' smp-k-draw" pathLength="1' : ''}"${k} d="M${x.toFixed(1)} ${Y0}V${(Y0 - f(x)).toFixed(1)}"/>${dot(x, Y0 - f(x), k)}`;
    })
    .join('');
/* 矢印の marker は図ごとに別の id にする。同じ id が 2 つあると参照は最初の図へ向き、その図を隠すとほかの図の矢印が消える */
let figs = 0;
const svg = (s: string): string => {
  const ah = `smp-ah${figs++}`;
  return `<svg class="smp-mini" viewBox="0 0 ${W} ${H}" aria-hidden="true"><defs><marker id="${ah}" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L8 4L0 8z" class="smp-ah"/></marker></defs>${s.replaceAll('url(#smp-ah)', `url(#${ah})`)}</svg>`;
};
const t = (x: number, y: number, s: string, c = '', k = '') =>
  `<text x="${x}" y="${y}" class="smp-mt${c ? ` ${c}` : ''}"${k}>${s}</text>`;
const axis = '<path class="smp-l0" d="M6 58H144"/>';
/** 寸法線（両端に短い縦線）。向きのない長さなので矢じりは付けない */
const dim = (xa: number, xb: number, y: number, cls: string, k = '') =>
  `<path class="${cls} smp-thin"${k} d="M${xa} ${y}H${xb}M${xa} ${y - 4}V${y + 4}M${xb} ${y - 4}V${y + 4}"/>`;

const slow = (x: number) => 20 * Math.sin((x - 6) / 14);
/* 「同じ点を通る別の波」: サンプルの間隔 TS、複製 fs − f の周期 TA。f の周期は 1/f = 1/(1/TS − 1/TA) にし、どのサンプルでも 2 つの波を同じ値にする */
const TS = 11.6,
  TA = 109.6,
  TF = 1 / (1 / TS - 1 / TA);
const fast = (x: number) => 20 * Math.sin(((x - 6) * 2 * Math.PI) / TF);
const alias = (x: number) => 20 * Math.sin(-((x - 6) * 2 * Math.PI) / TA);
const PULSES = [
  [35, 12],
  [55, 20],
  [75, 8],
  [95, -10],
  [115, -16],
] as const;
/* 「2 倍の理由」は fs = 2f（複製が f に重なる）から、「折り返し」は fs = 2f から fs を下げて、止まった絵に着く。
   周波数の軸の 0 は左端 x=6 で、「折り返し」は f = 64・fs = 98（始まりは fs = 2f = 128） */
const L = st('--smp-dx:-46px');
const R = st('--smp-dx:30px');
const sum = (x: number) => PULSES.reduce((v, [c, a]) => v + a * sinc((x - c) / 20), 0);

export const HOW: readonly Step[] = [
  {
    t: '標本化',
    p: '音の波を決まった間隔で測って数の列にし、1 秒に測る回数をサンプリング周波数 fs と呼びます。',
    svg: svg(
      `<path class="smp-l2" d="${path(slow)}"/>${stems(
        slow,
        Array.from({ length: 12 }, (_, k) => 9 + k * 12),
        true,
      )}`,
    ),
    anim: 4.5,
  },
  {
    t: '復元',
    p: 'サンプルごとに sinc という山形の波を置いて足し合わせると、点と点の間がなめらかにつながった波になります。',
    svg: svg(
      `${PULSES.map(([c, a], i) => `<path class="smp-lt smp-k-hump"${st(ease(i * 8, i * 8 + 10))} d="${path((x) => a * sinc((x - c) / 20))}"/>`).join('')}<path class="smp-l1 smp-k-sweep"${st(ease(42, 65))} d="${path(sum)}"/>${PULSES.map(([c, a]) => dot(c, Y0 - a)).join('')}`,
    ),
    anim: 4.5,
  },
  {
    t: '同じ点を通る別の波',
    p: 'サンプルの点を通る波は 1 つではなく、周波数 f の波のほかに fs − f の波も同じ点を通ります。',
    svg: svg(
      `<path class="smp-l2 smp-thin smp-k-sweep"${st(ease(0, 30))} d="${path(fast)}"/><path class="smp-lw smp-k-sweep"${st(ease(33, 65))} d="${path(alias)}"/>${stems(
        alias,
        Array.from({ length: 12 }, (_, k) => 6 + k * TS),
      )}${t(38, 63, 'fs−f', 'smp-tw')}${t(112, 63, 'f', 'smp-to')}`,
    ),
    anim: 4.5,
  },
  {
    t: '複製が並ぶ',
    p: '標本化した列のスペクトルには f と区別できない fs − f、fs + f … の複製が並びます。',
    svg: svg(
      `${axis}<path class="smp-l2" d="M36 58V22"/><path class="smp-lgr smp-k-spread"${st(ease(0, 45), 'transform-origin:100px 0')} d="M70 58V22M130 58V22"/><path class="smp-l0 smp-dsh" d="M100 14V60"/>${t(36, 16, 'f')}${t(70, 16, 'fs−f', 'smp-k-in', st(ease(45, 65)))}${t(100, 10, 'fs')}${t(130, 16, 'fs+f', 'smp-k-in', st(ease(45, 65)))}`,
    ),
    anim: 4,
  },
  {
    t: 'いちばん低い成分を復元',
    p: '復元ではいちばん低い成分を元の波とみなすので、f がいちばん低ければ元どおりになります。',
    svg: svg(
      `${axis}<path class="smp-l1 smp-k-tint"${st(ease(30, 65))} d="M36 58V22"/><path class="smp-lgr" d="M70 58V22M130 58V22"/><path class="smp-l0 smp-dsh" d="M100 14V60"/><path class="smp-l0 smp-k-mvin"${st(ease(0, 30), '--smp-dx:3px')} d="M55 6H42" marker-end="url(#smp-ah)"/>${t(36, 16, 'f')}${t(70, 16, 'fs−f')}${t(100, 10, 'fs')}${t(130, 16, 'fs+f')}`,
    ),
    anim: 4,
  },
  {
    t: '2 倍の理由',
    p: 'fs = 2f で複製 fs − f が f と重なるので、復元できるのは fs が 2f より大きいときだけです。',
    svg: svg(
      `${axis}<path class="smp-l2" d="M40 58V22"/><path class="smp-lgr smp-k-mv"${L} d="M86 58V22"/><path class="smp-l0 smp-dsh smp-k-mv"${L} d="M120 14V60"/>${dim(6, 40, 48, 'smp-l2')}${dim(86, 120, 34, 'smp-l0 smp-k-mv', L)}${t(23, 44, 'f')}${t(103, 30, 'f', 'smp-k-mv', L)}${t(120, 10, 'fs', 'smp-k-mv', L)}`,
    ),
    anim: 4,
  },
  {
    t: '折り返し',
    p: 'fs が 2f より小さいと複製 fs − f のほうが低くなり、元と違う周波数の波が復元されます。',
    svg: svg(
      `${axis}<path class="smp-l2" d="M70 58V22"/><path class="smp-lw smp-k-mv"${R} d="M40 58V22"/><path class="smp-l0 smp-dsh smp-k-mv"${R} d="M104 14V60"/><path class="smp-l0 smp-k-mvin"${R} d="M102 18Q73 6 44 18" marker-end="url(#smp-ah)"/>${t(76, 30, 'f')}${t(23, 40, 'fs−f', 'smp-k-mv', R)}${t(110, 10, 'fs', 'smp-k-mv', R)}`,
    ),
    anim: 4,
  },
  {
    t: '入力のローパスフィルタ',
    p: '矩形波は倍音が限りなく続くので、標本化の前にローパスフィルタで fs の半分より上を除きます。',
    svg: svg(
      `${axis}<path class="smp-l2" d="M24 58V24"/><path class="smp-l2 smp-dsh smp-k-dash"${st(ease(40, 65))} d="M60 58V30M96 58V40"/><path class="smp-l0 smp-k-draw" pathLength="1"${st(ease(0, 40))} d="M6 20H40Q46 20 48 58"/>`,
    ),
    anim: 4,
  },
];
