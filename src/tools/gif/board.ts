/**
 * 画素を釉薬のタイルで並べた盤の図。LZW の格子と、パレット・インターレースの図が使う
 */

export interface Cell {
  /** 盤の上の位置 [マス] */
  x: number;
  y: number;
  /** 色。透過の画素は null */
  rgb: readonly [number, number, number] | null;
  /** 置き終えた画素か。まだなら下絵だけを描く */
  put: boolean;
  /** いまの列の画素 */
  cur?: boolean;
  /** 次の画素（復号では列の先頭）。破線のマークを付ける */
  acc?: boolean;
  /** マスに書く色の番号 */
  num?: number;
}

export interface BoardSize {
  /** 1 マスの幅 [図の中の px] */
  cell: number;
  cols: number;
  rows: number;
  /** 盤の縁の太さ [図の中の px] */
  rim: number;
  /** 行の左の縁に付けるラベルの色（インターレースのパス） */
  tabs?: (y: number) => string;
  /** まだ置いていない画素の下絵の濃さ（0〜1） */
  wash?: number;
}

const D = 2;
type C2 = CanvasRenderingContext2D;
const css = (r: readonly number[], a = 1): string => `rgb(${r[0]} ${r[1]} ${r[2]} / ${a})`;
const lumOf = (r: readonly number[] | null): number => (r ? (r[0] * 0.3 + r[1] * 0.6 + r[2] * 0.1) / 255 : 0.9);
const inkOn = (r: readonly number[] | null): string => (lumOf(r) > 0.55 ? 'rgb(0 0 0 / .8)' : 'rgb(255 255 255 / .94)');

/** まだ置いていない透過の画素。マスの中ほどに小さな市松模様を描く */
function blank(c: C2, x: number, y: number, w: number, h: number, col: string): void {
  c.fillStyle = col;
  c.fillRect(x + w * 0.32, y + h * 0.32, w * 0.18, h * 0.18);
  c.fillRect(x + w * 0.5, y + h * 0.5, w * 0.18, h * 0.18);
}

function begin(cv: HTMLCanvasElement, w: number, h: number): C2 {
  const W = Math.round(w * D),
    H = Math.round(h * D);
  if (cv.width !== W || cv.height !== H) {
    cv.width = W;
    cv.height = H;
  }
  const c = cv.getContext('2d') as C2;
  c.setTransform(D, 0, 0, D, 0, 0);
  c.clearRect(0, 0, w, h);
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  return c;
}

/** 釉薬タイルの盤 */
export function drawTiles(cv: HTMLCanvasElement, s: BoardSize, cells: readonly Cell[]): void {
  const { cell: q, cols, rows, rim } = s,
    W = cols * q + rim * 2,
    H = rows * q + rim * 2,
    c = begin(cv, W, H),
    st = getComputedStyle(cv),
    v = (n: string): string => st.getPropertyValue(n),
    X = (k: Cell): number => rim + k.x * q,
    Y = (k: Cell): number => rim + k.y * q,
    g = Math.max(0.5, q * 0.035),
    r = q * 0.13,
    fine = q >= 14;
  /* 目地 */
  c.fillStyle = v('--gf-mortar');
  c.fillRect(0, 0, W, H);
  c.strokeStyle = v('--gf-joint');
  c.lineWidth = Math.max(0.5, q * 0.04);
  c.beginPath();
  for (let i = 0; i <= cols; i++) {
    c.moveTo(rim + i * q, rim);
    c.lineTo(rim + i * q, H - rim);
  }
  for (let j = 0; j <= rows; j++) {
    c.moveTo(rim, rim + j * q);
    c.lineTo(W - rim, rim + j * q);
  }
  c.stroke();
  speck(c, W, H, v('--gf-joint'));
  /* 下絵: まだ置いていない画素 */
  for (const k of cells) {
    if (k.put) continue;
    if (!k.rgb) {
      blank(c, X(k), Y(k), q, q, v('--gf-joint'));
      continue;
    }
    c.fillStyle = css(k.rgb, s.wash ?? 0.34);
    c.fillRect(X(k) + g * 2, Y(k) + g * 2, q - g * 4, q - g * 4);
  }
  const plate = (k: Cell, o: number): void => {
    c.roundRect(X(k) + g - o, Y(k) + g - o, q - g * 2 + o * 2, q - g * 2 + o * 2, r);
  };
  /* 影は置いたタイルをまとめて 1 回で落とす */
  const shade = (ks: readonly Cell[], blur: number, dy: number, o: number): void => {
    if (!ks.length) return;
    c.save();
    c.shadowColor = v('--gf-shade');
    c.shadowBlur = blur * D;
    c.shadowOffsetX = dy * 0.6 * D;
    c.shadowOffsetY = dy * D;
    c.fillStyle = '#000';
    c.beginPath();
    for (const k of ks) plate(k, o);
    c.fill();
    c.restore();
  };
  /** タイルの面。何千枚にもなるので、同じ色をまとめて塗り、切り抜きは使わない（o は盤から浮かせて広げる分） */
  const faces = (ks: readonly Cell[], o: number): void => {
    const w = q - g * 2 + o * 2,
      b = Math.max(0.8, q * 0.085),
      /* 縁の光と影が丸い角からはみ出さないように落とす長さ */
      e = r * 0.45,
      n = w / 4,
      each = (some: readonly Cell[], col: string, path: (x: number, y: number) => void): void => {
        if (!some.length) return;
        c.fillStyle = col;
        c.beginPath();
        for (const k of some) path(X(k) + g - o, Y(k) + g - o);
        c.fill();
      },
      by = new Map<string, Cell[]>();
    for (const k of ks) {
      const col = k.rgb ? css(k.rgb) : '';
      let a = by.get(col);
      if (!a) {
        a = [];
        by.set(col, a);
      }
      a.push(k);
    }
    for (const [col, some] of by) each(some, col || v('--gf-glass'), (x, y) => c.roundRect(x, y, w, w, r));
    /* 透過の画素は市松の白磁 */
    each(by.get('') ?? [], v('--gf-glass2'), (x, y) => {
      for (let j = 0; j < 4; j++)
        for (let i = j % 2; i < 4; i += 2)
          c.roundRect(x + i * n, y + j * n, n, n, [i + j ? 0 : r, 0, i + j === 6 ? r : 0, 0]);
    });
    for (const glass of [false, true]) {
      const some = ks.filter((k) => !k.rgb === glass);
      /* 角を落とした縁: 上と左が明るく、下と右が暗い */
      each(some, `rgb(255 255 255 / ${glass ? 0.55 : 0.34})`, (x, y) => {
        c.moveTo(x + e, y);
        c.lineTo(x + w - e, y);
        c.lineTo(x + w - b, y + b);
        c.lineTo(x + b, y + b);
        c.lineTo(x + b, y + w - b);
        c.lineTo(x, y + w - e);
        c.lineTo(x, y + e);
      });
      each(some, `rgb(0 0 0 / ${glass ? 0.16 : 0.26})`, (x, y) => {
        c.moveTo(x + w - e, y + w);
        c.lineTo(x + e, y + w);
        c.lineTo(x + b, y + w - b);
        c.lineTo(x + w - b, y + w - b);
        c.lineTo(x + w - b, y + b);
        c.lineTo(x + w, y + e);
        c.lineTo(x + w, y + w - e);
      });
      /* 釉薬の照り */
      if (fine)
        each(some, `rgb(255 255 255 / ${glass ? 0.35 : 0.2})`, (x, y) => {
          c.moveTo(x + b, y + b);
          c.lineTo(x + w * 0.62, y + b);
          c.quadraticCurveTo(x + w * 0.3, y + w * 0.3, x + b, y + w * 0.62);
        });
    }
  };
  if (s.tabs)
    for (let j = 0; j < rows; j++) {
      c.fillStyle = s.tabs(j);
      c.fillRect(0, rim + j * q + g, rim * 0.72, q - g * 2);
      c.fillStyle = 'rgb(255 255 255 / .35)';
      c.fillRect(0, rim + j * q + g, rim * 0.72, q * 0.09);
      c.fillStyle = 'rgb(0 0 0 / .25)';
      c.fillRect(0, rim + (j + 1) * q - g - q * 0.09, rim * 0.72, q * 0.09);
    }
  const put = cells.filter((k) => k.put && !k.cur);
  shade(put, q * 0.09, q * 0.07, 0);
  faces(put, 0);
  /* いまの列は盤から浮かせる */
  const up = q * 0.05,
    cur = cells.filter((k) => k.cur);
  shade(cur, q * 0.3, q * 0.2, up);
  for (const k of cur) {
    faces([k], up);
    c.strokeStyle = v('--ink');
    c.lineWidth = q * 0.12;
    c.beginPath();
    plate(k, up + q * 0.03);
    c.stroke();
  }
  marks(c, cells, q, v('--accent'), v('--ink'), (k) => [X(k), Y(k)]);
}

/** 目地のざらつき。毎回同じ所に打つ */
function speck(c: C2, w: number, h: number, col: string): void {
  c.fillStyle = col;
  let r = 12345;
  const rnd = (): number => {
    r = (Math.imul(r, 1103515245) + 12345) & 0x7fffffff;
    return r / 0x7fffffff;
  };
  for (let i = (w * h) / 90; i > 0; i--) c.fillRect(rnd() * w, rnd() * h, 0.6 + rnd(), 0.6 + rnd());
}

/** 番号と、次の画素の破線 */
function marks(
  c: C2,
  cells: readonly Cell[],
  q: number,
  acc: string,
  ink: string,
  at: (k: Cell) => [number, number],
): void {
  c.font = `700 ${q * 0.46}px "Fira Mono",monospace`;
  for (const k of cells) {
    if (!k.acc && k.num === undefined) continue;
    const [x, y] = at(k);
    if (k.num !== undefined) {
      c.fillStyle = k.rgb && k.put ? inkOn(k.rgb) : ink;
      c.fillText(String(k.num), x + q / 2, y + q / 2 + q * 0.03);
    }
    if (k.acc) {
      c.strokeStyle = acc;
      c.lineWidth = q * 0.12;
      c.setLineDash([q * 0.2, q * 0.13]);
      c.strokeRect(x + q * 0.12, y + q * 0.1, q * 0.78, q * 0.8);
      c.setLineDash([]);
    }
  }
}
