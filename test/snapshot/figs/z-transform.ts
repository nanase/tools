/**
 * z-transform/fig.ts は図の部品をまとめたファイルで、ページの図の組み立て（Fig を使って章ごとに描く）は client.ts にあり、
 * どれも ID で要素を引く初期化関数なので外した。ここでは Fig（縮尺・余白・高さ）と下地・棒・矢印・円弧・極と零点の部品を、
 * client.ts の章と同じ設定（z 平面と標本の棒）で組んで固定する。音（Player）は偽の DOM にない AudioContext を使うので外した。
 */
import {
  AR,
  ARC,
  CI,
  cabs,
  carg,
  cdiv,
  cmul,
  cpol,
  dstr,
  Fig,
  HND,
  L,
  niceMax,
  num,
  PL,
  POLE,
  pstr,
  stem,
  stemBase,
  sub,
  sup,
  TX,
  ZERO,
  zBase,
} from '../../../src/tools/z-transform/fig';
import { FakeEl, roundNums, type Scenes, str } from '../support';

const host = (w: number): HTMLElement => Object.assign(new FakeEl('div'), { clientWidth: w }) as unknown as HTMLElement;
const dump = (f: Fig) => ({
  W: f.W,
  H: f.H,
  kx: f.kx,
  ky: f.ky,
  ox: f.ox,
  oy: f.oy,
  attrs: [...(f.svg as unknown as FakeEl).attrs.entries()],
  svg: str(roundNums(f.svg.innerHTML)),
});
const seq = (r: number, t: number, n: number) => r ** n * Math.cos(t * n);

export default (): Scenes => ({
  /* 極（×）・零点（○）・つかめる点・角の円弧・矢印を z 平面に */
  'z-plane': () => {
    const f = new Fig(host(360), { x: [-1.5, 1.5], y: [-1.5, 1.5], eq: true, h: (w) => Math.min(w, 340) });
    const r = 0.8,
      t = 0.9,
      x = r * Math.cos(t),
      y = r * Math.sin(t);
    let s = zBase(f, { fillIn: true, ucAt: -2.2 });
    s += AR(f.X(0), f.Y(0), f.X(x), f.Y(y), 'c1 th', 8) + ARC(f.X(0), f.Y(0), 30, 0, t, 'c2', true);
    s += POLE(f.X(x), f.Y(y), 'k-q') + POLE(f.X(x), f.Y(-y), 'k-q') + ZERO(f.X(-0.5), f.Y(0), 'k-z');
    s +=
      HND(f.X(x), f.Y(y), 'c1', 'k-r') +
      PL(
        [
          [10, 10],
          [60, 40],
          [90, 20],
        ],
        'ln c3',
      );
    s += TX(f.X(x) + 6, f.Y(y) - 8, pstr(r, t), 'lb', 'start') + CI(f.X(0), f.Y(0), 4, 'dot');
    f.hnd('p', x, y);
    f.set(s);
    return { ...dump(f), handles: f.handles, ix: [f.ix(f.X(0.25)), f.iy(f.Y(-0.5))] };
  },
  /* 減衰する余弦の標本（棒）。上限を超えた棒は矢じりで切る。いちばん新しい棒は大きく */
  stems: () => {
    const f = new Fig(host(420), { x: [-0.8, 12.3], y: [-1, 1], h: 220, m: [16, 14, 24, 46] });
    const ym = niceMax(1.4);
    let s = stemBase(f, { yt: [ym, -ym] });
    for (let n = 0; n <= 12; n++) s += stem(f, n, 1.12 ** n * seq(0.9, 0.9, n), 'c1', ym * 1.1, n === 12);
    f.set(s);
    return dump(f);
  },
  'stems-narrow-range': () => {
    const f = new Fig(host(260), { x: [0, 16], y: [-2, 2], ratio: 0.6, minH: 100, maxH: 200, m: [10, 10, 28, 40] });
    let s = stemBase(f, { yt: [2, 1, -1, -2], xl: 'k', xs: 4 });
    for (let n = 0; n <= 16; n++) s += stem(f, n, 2 * Math.cos(0.7 * n), 'c2', 2);
    f.set(s);
    /* 範囲を変えて描き直す（章の中で拡大するときと同じ） */
    f.range([0, 8], [-3, 3]);
    f.layout(300);
    f.set(zBase(f) + stemBase(f, { yt: [3, -3] }));
    return dump(f);
  },
  /* 複素数の計算と、数・角・上付き下付きの表記 */
  helpers: () => {
    const a = cpol(2, 0.7),
      b: [number, number] = [1, -3];
    return {
      cmul: cmul(a, b),
      cdiv: cdiv(a, b),
      abs: cabs(b),
      arg: carg(b),
      txt: [num(0.125), num(-3, 0), num(12.345, 1), dstr(2.2), dstr(-0.3), pstr(1.5, 3.1), sup('n-1'), sub('0123')],
      nice: [0.5, 1.2, 4, 7.5, 12, 130].map(niceMax),
      line: L(1.04, 2, 33.33, 4, 'ax'),
      arcs: [ARC(50, 50, 20, 0, 1.2, 'c1'), ARC(50, 50, 6, 0, 1.2, 'c1'), ARC(50, 50, 20, 1, -2, 'c2', false)],
      arrow: [AR(0, 0, 40, 30, 'ln c1'), AR(0, 0, 1, 1, 'c1')],
    };
  },
});
