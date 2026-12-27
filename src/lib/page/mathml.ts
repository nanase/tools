/**
 * MathML の要素を文字列で組み立てる部品。
 * 動作原理と式（ビルド時）も、ブラウザで書き換える式も、ここから読む。
 *
 * 添字の関数は、名前で引数の渡し方を分ける。
 * - 先頭が `sub` なら、底は MathML のまま渡す。先頭が `sym` なら、底は文字で渡し、mi で包む
 * - 終わりは添字の包み方。なしは MathML のまま、`Row` は mrow、`Mi` は mi、
 *   `Mn` は mn、`Up` は直立の mi、`Text` は mtext で包む
 */

/* ---------- 葉 ---------- */
export const mi = (x: string, up?: boolean): string => `<mi${up ? ' mathvariant="normal"' : ''}>${x}</mi>`;
/** 数。先頭の - は − に直す */
export const mn = (x: string | number): string => `<mn>${String(x).replace(/^-/, '−')}</mn>`;
export const mo = (x: string): string => `<mo>${x}</mo>`;
/** 指数表記の数（3.80 × 10⁻⁴）。仮数は小数 d 桁、仮数と指数の負は − にする。0 は指数を求められないので 0 と出す */
export const mexp = (v: number, d = 2): string => {
  if (v === 0) return mn(0);
  let e = Math.floor(Math.log10(Math.abs(v)));
  /* 丸めで仮数が 10 に上がったら、指数へ繰り上げる */
  if (Math.abs(Number((v / 10 ** e).toFixed(d))) >= 10) e++;
  return `<mrow>${mn((v / 10 ** e).toFixed(d))}<mo>×</mo><msup><mn>10</mn>${mn(e)}</msup></mrow>`;
};
export const one = mn(1),
  two = mn(2);
/** 太字の mi */
export const bold = (x: string): string => `<mi mathvariant="bold">${x}</mi>`;
/** 英字を数学用の太字（Unicode の数学用英数字）にした mi */
export const mathBold = (s: string): string =>
  `<mi>${String.fromCodePoint(s.charCodeAt(0) + (s < 'a' ? 0x1d400 - 65 : 0x1d41a - 97))}</mi>`;

/* ---------- 記号 ---------- */
export const EQ = mo('='),
  MI = mo('−'),
  PL = mo('+'),
  DOT = '<mo>&#x22C5;</mo>',
  APPROX = '<mo>&#x2248;</mo>',
  SLASH = '<mo lspace="0" rspace="0">/</mo>',
  /** 関数適用（見えない記号） */
  FN = '<mo>&#x2061;</mo>',
  /** 式をコンマで区切る */
  CM = '<mo>,</mo><mspace width="1em"/>';

/* ---------- 並べる・括る ---------- */
export const row = (...a: string[]): string => `<mrow>${a.join('')}</mrow>`;
/** 丸括弧。mrow で包み、括弧は式の高さに伸びる */
export const par = (x: string): string => `<mrow><mo>(</mo>${x}<mo>)</mo></mrow>`;
/** 丸括弧。mrow で包まず、括弧は伸びない */
export const parFixed = (x: string): string => `<mo stretchy="false">(</mo>${x}<mo stretchy="false">)</mo>`;
/** 角括弧。mrow で包み、括弧は式の高さに伸びる */
export const brk = (x: string): string => `<mrow><mo>[</mo>${x}<mo>]</mo></mrow>`;
/** 角括弧。mrow で包まず、括弧は伸びない */
export const brkFixed = (x: string): string => `<mo stretchy="false">[</mo>${x}<mo stretchy="false">]</mo>`;
/** 絶対値の縦線。mrow で包まず、縦線は伸びない */
export const absFixed = (x: string): string => `<mo stretchy="false">|</mo>${x}<mo stretchy="false">|</mo>`;
/** 床関数。mrow で包まない */
export const floorFlat = (x: string): string => `<mo>⌊</mo>${x}<mo>⌋</mo>`;
/** f(x)。f は文字、括弧は伸びない */
export const fnPar = (f: string, x: string): string => `<mi>${f}</mi>${parFixed(x)}`;
/** 関数名の後ろに細い空きを入れて x を続ける（Chrome は U+2061 で空きを入れない）。f は文字 */
export const fnSpace = (f: string, x: string): string => `<mi>${f}</mi><mo>\u2061</mo><mspace width="0.17em"/>${x}`;
/** f[x]。f は文字、括弧は伸びない */
export const fnBrk = (f: string, x: string): string => `<mi>${f}</mi>${brkFixed(x)}`;

/* ---------- 分数・根・和 ---------- */
export const frac = (a: string, b: string): string => `<mfrac>${a}${b}</mfrac>`;
/** 分数。分子と分母をそれぞれ mrow で包む */
export const fracRow = (a: string, b: string): string => `<mfrac><mrow>${a}</mrow><mrow>${b}</mrow></mfrac>`;
export const sqrt = (x: string): string => `<msqrt>${x}</msqrt>`;
/** 下に添字を付けた ∑。添字は文字 */
export const sumI = (i: string): string => `<munder><mo>∑</mo><mi>${i}</mi></munder>`;
/** 上に ^ を付けた文字 */
export const hat = (x: string): string => `<mover><mi>${x}</mi><mo>^</mo></mover>`;

/* ---------- 上付き ---------- */
export const sup = (b: string, x: string): string => `<msup>${b}${x}</msup>`;
export const supRow = (b: string, x: string): string => `<msup>${b}<mrow>${x}</mrow></msup>`;
/** 2 乗。底は MathML のまま */
export const square = (x: string): string => `<msup>${x}<mn>2</mn></msup>`;
/** 2 乗。底を mrow で包む */
export const squareRow = (x: string): string => `<msup><mrow>${x}</mrow><mn>2</mn></msup>`;

/* ---------- 下付き（底が MathML） ---------- */
export const sub = (b: string, x: string): string => `<msub>${b}${x}</msub>`;
export const subRow = (b: string, x: string): string => `<msub>${b}<mrow>${x}</mrow></msub>`;
export const subMi = (b: string, x: string): string => `<msub>${b}<mi>${x}</mi></msub>`;
export const subMn = (b: string, x: string): string => `<msub>${b}<mn>${x}</mn></msub>`;
export const subUp = (b: string, x: string): string => `<msub>${b}<mi mathvariant="normal">${x}</mi></msub>`;

/* ---------- 下付き（底が文字） ---------- */
export const symRow = (b: string, x: string): string => `<msub><mi>${b}</mi><mrow>${x}</mrow></msub>`;
export const symMi = (b: string, x: string): string => `<msub><mi>${b}</mi><mi>${x}</mi></msub>`;
export const symMn = (b: string, x: string | number): string => `<msub><mi>${b}</mi><mn>${x}</mn></msub>`;
export const symUp = (b: string, x: string): string => `<msub><mi>${b}</mi><mi mathvariant="normal">${x}</mi></msub>`;
export const symText = (b: string, x: string): string => `<msub><mi>${b}</mi><mtext>${x}</mtext></msub>`;

/* ---------- 数式の外枠 ---------- */
/** 別行立ての式。attrs は math 要素に足す属性（' hidden' など） */
export const blk = (x: string, attrs = ''): string => `<math display="block"${attrs}>${x}</math>`;
export const inl = (x: string): string => `<math>${x}</math>`;
