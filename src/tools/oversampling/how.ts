/**
 * 「しくみ」の段: 小さな図（SVG の文字列。ビルド時に描く）と見出し・説明の文。
 * 文は標本化定理のページにならい、です・ます調で段から段へつなげる。
 * 表せない周波数は本体の図と同じく灰色の地で見せ、fs / 2 の線は引かない。
 * 押すと動く部品には os-k-* を付ける（動きは style.css の keyframes、決まりは styles/how.css）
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
const f1 = (v: number) => v.toFixed(1);
/* 矢印の marker は図ごとに別の id にする。同じ id が 2 つあると参照は最初の図へ向き、その図を隠すとほかの図の矢印が消える */
let figs = 0;
const svg = (s: string): string => {
  const ah = `os-ah${figs++}`;
  return `<svg class="os-mini" viewBox="0 0 ${W} ${H}" aria-hidden="true"><defs><marker id="${ah}" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L8 4L0 8z" class="os-ah"/></marker></defs>${s.replaceAll('url(#os-ah)', `url(#${ah})`)}</svg>`;
};
const t = (x: number, y: number, s: string, k = '') =>
  `<text x="${x}" y="${y}" class="os-mt${k ? ` ${k}` : ''}">${s}</text>`;
const axis = '<path class="os-l0" d="M6 58H144"/>';
/** 表せない周波数（灰色の地） */
const out = (x: number, k = '') =>
  `<rect class="os-out${k ? ` ${k}` : ''}" x="${x}" y="8" width="${144 - x}" height="50"/>`;
/** スペクトルの縦線 [x, 高さ] */
const bars = (cls: string, list: readonly (readonly [number, number])[]) =>
  `<path class="${cls}" d="${list.map(([x, h]) => `M${f1(x)} 58V${f1(58 - h)}`).join('')}"/>`;
/** 奇数倍音（1/k）の位置と高さ。x0 が基本、dx が倍音の間隔 */
const odd = (x0: number, dx: number, n: number, h0 = 36) =>
  Array.from({ length: n }, (_, i) => [x0 + i * dx, h0 / (2 * i + 1) ** 0.7] as const);
const dot = (x: number, y: number, r = 2.4, k = '') =>
  `<circle cx="${f1(x)}" cy="${f1(y)}" r="${r}" class="os-fd${k ? ` ${k}` : ''}"/>`;
/** 部品を g で包んで動かす */
const g = (k: string, body: string) => `<g class="${k}">${body}</g>`;
/** 折り返しの工程: fs / 2 の位置（x。style.css の os-k-fold の軸と同じ）と、そこより上の倍音（灰色の地の中）を fs / 2 で鏡に映した位置 */
const NYQ = 98;
const FOLD = odd(14, 18, 8)
  .slice(5)
  .map(([x, h]) => [2 * NYQ - x, h] as const);
const sq = (x: number) => ((((x - 10) / 44) % 1) + 1) % 1 < 0.5;
const sqY = (x: number) => (sq(x) ? Y0 - 18 : Y0 + 18);
/** 矩形波を x0〜x1 で描く */
const sqPath = (x0: number, x1: number): string => {
  let d = `M${x0} ${sqY(x0)}`;
  for (let x = x0; x <= x1; x += 0.5) d += `L${f1(x)} ${sqY(x)}`;
  return d;
};
const sine = (x: number) => Math.sin(((x - 6) / 138) * 2 * Math.PI * 1.5);
const clip = (x: number) => Math.max(-1, Math.min(1, 3 * sine(x)));
/** 間引きの工程の波形 */
const soft = (x: number) => Math.tanh(3 * Math.sin(((x - 6) / 138) * 2 * Math.PI));
const curve = (f: (x: number) => number, a = 20, y0 = Y0): string => {
  let d = '';
  for (let x = 6; x <= 144; x += 1) d += `${d ? 'L' : 'M'}${x} ${f1(y0 - a * f(x))}`;
  return d;
};

export const HOW: readonly Step[] = [
  {
    t: '単純に作った矩形波',
    p: '値を +1 と −1 で切り替えるだけで作れますが、角が鋭いので倍音が限りなく続きます。',
    svg: svg(
      g(
        'os-k-sweep',
        `<path class="os-si" d="${sqPath(6, 144)}"/>${Array.from({ length: 13 }, (_, k) => 9 + k * 11)
          .map((x) => dot(x, sqY(x)))
          .join('')}`,
      ),
    ),
    anim: 4,
  },
  {
    t: '折り返し',
    p: 'サンプリング周波数 fs で表せない高い倍音は、低い周波数へ折り返して雑音になります。',
    svg: svg(
      `${out(NYQ)}${axis}${bars('os-sg', odd(14, 18, 5))}${bars('os-sa os-k-fold', FOLD)}<path class="os-l0" d="M118 14Q98 2 78 14" marker-end="url(#os-ah)"/>${t(121, 38, '表せない')}`,
    ),
    anim: 4,
  },
  {
    t: 'サンプリング周波数を N 倍に',
    p: '表せる周波数が N 倍に広がり、折り返すのは高くて小さな倍音だけになります。',
    svg: svg(`${out(134, 'os-k-wide')}${axis}${bars('os-sg', odd(14, 12, 10))}${bars('os-sa os-k-late', [[104, 3]])}`),
    anim: 4,
  },
  {
    t: 'ローパスフィルタ',
    p: '倍音の多くはまだ折り返していないので、出力で表せない成分をきれいに取り除けます。',
    svg: svg(
      `${axis}${bars('os-sg', odd(14, 12, 4))}${bars(
        'os-sg os-faint os-k-cut',
        odd(14, 12, 10).slice(4),
      )}<path class="os-sk os-k-filt" d="M6 12H52Q58 12 62 58"/>`,
    ),
    anim: 4,
  },
  {
    t: '間引き',
    p: 'N 個に 1 個を残して元の fs に戻しても、高い成分がないのでほとんど折り返しません。',
    svg: svg(
      `<path class="os-sr" d="${curve(soft)}"/>${Array.from({ length: 24 }, (_, k) => 6 + k * 6)
        .map((x, k) => (k % 2 === 0 ? dot(x, Y0 - 20 * soft(x), 3) : dot(x, Y0 - 20 * soft(x), 2, 'os-fx os-k-drop')))
        .join('')}`,
    ),
    anim: 4,
  },
  {
    t: '残る折り返し',
    p: '矩形波を作る段階の折り返しは残りますが、倍率を 2 倍にするごとに約 6 dB 減ります。',
    svg: svg(
      `${axis}${bars('os-sa', [[50, 28]])}${bars('os-sa os-k-fall', [[100, 14]])}<path class="os-l0 os-dsh" d="M38 30H112"/>${t(50, 22, '1 倍')}${t(100, 22, '2 倍')}${t(123, 41, '約 6 dB', 'os-ms os-k-db')}`,
    ),
    anim: 4,
  },
  {
    t: '歪みで生まれる倍音',
    p: '増幅して ±1 でクリップした正弦波にも倍音が生まれるので、歪みも倍率を上げて処理します。',
    svg: svg(
      `<path class="os-si" d="M26 9H38"/>${t(52, 13, '入力')}<path class="os-sr" d="M84 9H96"/>${t(110, 13, '出力')}<path class="os-si" d="${curve(sine, 18, 39)}"/><path class="os-sr os-k-sweep" d="${curve(clip, 18, 39)}"/>`,
    ),
    anim: 4,
  },
];
