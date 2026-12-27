import { describe, expect, it } from 'vitest';
import {
  GAMUTS,
  hex2rgb,
  hsl2rgb,
  hsv2rgb,
  lab2linrgb,
  lin,
  normHex,
  oklab2linrgb,
  polar,
  rgb2hex,
  rgb2hsl,
  rgb2hsv,
  rgb2lab,
  rgb2oklab,
  rgb2xy,
  rgb2xyz,
  type Vec3,
  W65,
  WN,
} from '../src/tools/color-space/color';
import { dominant, LOCUS, locusTable, NM0, NM1 } from '../src/tools/color-space/locus';
import {
  analyze,
  autoPick,
  axesOf,
  BINS,
  binOf,
  CLOUD,
  fitSize,
  GRAYC,
  histogram,
  samplePoints,
  selectMask,
  snapRange,
  snapXY,
  XYPTS,
} from '../src/tools/color-space/pixels';
import { heightOf, hueIn, keyOf, place, type SolidKey, SPACE_KEYS, unplace } from '../src/tools/color-space/solid';
import { coords, fix, TABLE_COLS } from '../src/tools/color-space/spaces';
import { selAfterRemove } from '../src/tools/color-space/state';

/** 確かめる 6 色（試作の ?verify と同じ） */
const HEX = ['#ff0000', '#00ff00', '#0000ff', '#ffffff', '#808080', '#ff8800'] as const;

/** 試作の ?verify の値（小数 4 桁に丸めたもの）。null の欄は白色点に近く決まらない値 */
const VERIFY: Record<
  (typeof HEX)[number],
  { xyz: Vec3; xy: [number, number] | null; dw: number | null; lab: Vec3; ok: Vec3; okh?: number; labh?: number }
> = {
  '#ff0000': {
    xyz: [0.4125, 0.2127, 0.0193],
    xy: [0.64, 0.33],
    dw: 611.2701,
    lab: [53.2408, 80.0925, 67.2032],
    labh: 39.999,
    ok: [0.628, 0.2249, 0.1258],
    okh: 29.2339,
  },
  '#00ff00': {
    xyz: [0.3576, 0.7152, 0.1192],
    xy: [0.3, 0.6],
    dw: 549.1339,
    lab: [87.7347, -86.1827, 83.1793],
    ok: [0.8664, -0.2339, 0.1795],
    okh: 142.4953,
  },
  '#0000ff': {
    xyz: [0.1804, 0.0722, 0.9503],
    xy: [0.15, 0.06],
    dw: 464.3253,
    lab: [32.297, 79.1875, -107.8602],
    labh: 306.2849,
    ok: [0.452, -0.0325, -0.3115],
    okh: 264.052,
  },
  '#ffffff': { xyz: [0.9505, 1, 1.0888], xy: [0.3127, 0.329], dw: null, lab: [100, 0, 0], ok: [1, 0, 0] },
  '#808080': { xyz: [0.2052, 0.2159, 0.235], xy: [0.3127, 0.329], dw: null, lab: [53.585, 0, 0], ok: [0.5999, 0, 0] },
  '#ff8800': {
    xyz: [0.5005, 0.3887, 0.0487],
    xy: [0.5336, 0.4145],
    dw: 589.2164,
    lab: [68.6602, 38.845, 74.9824],
    labh: 62.6134,
    ok: [0.7442, 0.1001, 0.151],
    okh: 56.4585,
  },
};

const near = (a: readonly number[], b: readonly number[], tol: number): void => {
  expect(a.length).toBe(b.length);
  a.forEach((v, i) => {
    expect(Math.abs(v - b[i]), `[${i}] ${v} と ${b[i]}`).toBeLessThanOrEqual(tol);
  });
};

/** 0〜255 の格子から取った色（端を含む） */
const GRID: Vec3[] = [];
for (const r of [0, 1, 37, 128, 200, 254, 255])
  for (const g of [0, 3, 90, 128, 255]) for (const b of [0, 64, 128, 211, 255]) GRID.push([r / 255, g / 255, b / 255]);

describe('6 色の変換（試作の確かめ用の表示の値）', () => {
  for (const h of HEX) {
    const v = VERIFY[h],
      rgb = hex2rgb(h);
    it(h, () => {
      near(rgb2xyz(...rgb), v.xyz, 6e-5);
      const xy = rgb2xy(...rgb);
      if (v.xy) near(xy as [number, number], v.xy, 6e-5);
      const d = xy && dominant(xy[0], xy[1]);
      if (v.dw === null) expect(d).toBeNull();
      /* 試作の値は白色点の xy を公表の 4 桁 (0.3127, 0.3290) にして求めた。ページは行列の白から求めた xy を使うので、差は 0.002 nm ほど */ else
        expect(d?.nm).toBeCloseTo(v.dw, 2);
      near(rgb2lab(...rgb), v.lab, 6e-4);
      near(rgb2oklab(...rgb), v.ok, 6e-5);
      if (v.labh !== undefined) {
        const lab = rgb2lab(...rgb);
        expect(polar(lab[1], lab[2])[1]).toBeCloseTo(v.labh, 2);
      }
      if (v.okh !== undefined) {
        const ok = rgb2oklab(...rgb);
        expect(polar(ok[1], ok[2])[1]).toBeCloseTo(v.okh, 3);
      }
    });
  }

  it('橙の HSV と線形の値', () => {
    const o = hex2rgb('#ff8800');
    near(rgb2hsv(...o), [32, 1, 1], 0.01);
    near(o.map(lin), [1, 0.2462, 0], 6e-5);
    expect(lin(128 / 255)).toBeCloseTo(0.2159, 4);
  });

  it('白の xy は D65、XYZ は白色点（画素の白と主波長の基準の白は同じ）', () => {
    near(rgb2xy(1, 1, 1) as [number, number], W65, 1e-15);
    near(rgb2xyz(1, 1, 1), WN, 1e-15);
    /* 公表の値との差は丸めの範囲 */
    near(W65, [0.3127, 0.329], 5e-5);
    near(WN, [0.95047, 1, 1.08883], 2e-7);
    /* 灰色はどの明るさでも白色点そのもので、主波長は決まらない */
    for (const v of [1, 70, 128, 255])
      expect(dominant(...(rgb2xy(v / 255, v / 255, v / 255) as [number, number]))).toBeNull();
  });

  it('黒の xy は決まらない', () => {
    expect(rgb2xy(0, 0, 0)).toBeNull();
    expect(coords('xy', [0, 0, 0])).toEqual(['—']);
    expect(coords('dw', [0, 0, 0])).toEqual(['—']);
  });
});

describe('別の組み立ての計算と比べる（試作の check2.py）', () => {
  /** 原色と白の xy から線形 sRGB → XYZ の行列を組み立てる（ITU-R BT.709 の原色、白は D65） */
  function primariesMatrix(): number[][] {
    const xyz = ([x, y]: readonly [number, number]): Vec3 => [x / y, 1, (1 - x - y) / y];
    const P = GAMUTS[0].prim.map(xyz),
      /* 白は公表の 4 桁の xy（check2.py と同じ。ページの W65 は行列の白から求めるので 5 桁目が違う） */
      Wt = xyz([0.3127, 0.329]);
    /* P の列を S 倍して白が出るよう、3 × 3 の連立方程式を解く */
    const A = [0, 1, 2].map((i) => [P[0][i], P[1][i], P[2][i]]);
    const det = (m: number[][]): number =>
      m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) -
      m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) +
      m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
    const D = det(A),
      S = [0, 1, 2].map((k) => det(A.map((row, i) => row.map((v, j) => (j === k ? Wt[i] : v)))) / D);
    return A.map((row) => row.map((v, j) => v * S[j]));
  }
  const M = primariesMatrix();
  const W: Vec3 = [0.95047, 1.0, 1.08883];
  const refXyz = (rgb: Vec3): Vec3 => {
    const l = rgb.map(lin);
    return [0, 1, 2].map((i) => M[i][0] * l[0] + M[i][1] * l[1] + M[i][2] * l[2]) as Vec3;
  };
  const refLab = (X: Vec3): Vec3 => {
    const f = (t: number): number => (t > 216 / 24389 ? t ** (1 / 3) : ((24389 / 27) * t + 16) / 116);
    const [fx, fy, fz] = [0, 1, 2].map((i) => f(X[i] / W[i]));
    return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
  };

  it('組み立てた行列は check2.py の行列と同じ', () => {
    near(
      M.flat(),
      [
        0.4123907992659595, 0.357584339383878, 0.1804807884018343, 0.21263900587151036, 0.715168678767756,
        0.07219231536073371, 0.01933081871559185, 0.11919477979462599, 0.9505321522496606,
      ],
      2e-5,
    );
  });

  it('XYZ・CIELAB の差は小さい（行列の桁の違いの分だけ）', () => {
    let wx = 0,
      wl = 0;
    for (const rgb of [...HEX.map(hex2rgb), ...GRID]) {
      const X = refXyz(rgb);
      wx = Math.max(wx, ...rgb2xyz(...rgb).map((v, i) => Math.abs(v - X[i])));
      wl = Math.max(wl, ...rgb2lab(...rgb).map((v, i) => Math.abs(v - refLab(X)[i]) / 100));
    }
    expect(wx).toBeLessThan(3e-4);
    expect(wl).toBeLessThan(1e-3);
  });
});

describe('行き来', () => {
  it('CIELAB と OKLab から線形 sRGB へ戻る', () => {
    for (const rgb of GRID) {
      const l = rgb.map(lin);
      near(lab2linrgb(...rgb2lab(...rgb)), l, 2e-6);
      near(oklab2linrgb(...rgb2oklab(...rgb)), l, 2e-6);
    }
  });

  it('HSV と HSL から sRGB へ戻る', () => {
    for (const rgb of GRID) {
      near(hsv2rgb(...rgb2hsv(...rgb)), rgb, 1e-12);
      near(hsl2rgb(...rgb2hsl(...rgb)), rgb, 1e-12);
    }
  });

  it('16 進の読み書き', () => {
    expect(rgb2hex(...hex2rgb('#7a4cc2'))).toBe('#7a4cc2');
    expect(normHex('ABC')).toBe('#aabbcc');
    expect(normHex(' #FF8800 ')).toBe('#ff8800');
    expect(normHex('#12345')).toBeNull();
    expect(normHex('zzzzzz')).toBeNull();
  });

  it('立体の座標から色へ戻る（断面の絵）', () => {
    const keys: SolidKey[] = ['rgb', 'hsv-cyl', 'hsv-cone', 'hsl-cyl', 'hsl-cone', 'lab', 'ok'];
    for (const k of keys)
      for (const rgb of GRID) {
        const mx = Math.max(...rgb),
          mn = Math.min(...rgb);
        /* 色相の決まらない灰色と、HSV・HSL の黒と白の 1 点は、座標から元の 1 色に戻らない */
        if (k !== 'rgb' && k !== 'lab' && k !== 'ok' && (mx - mn < 1e-9 || mx === 0 || mn === 1)) continue;
        const p = place(k, ...rgb),
          back = unplace(k, p[0], -p[2], p[1] + 0.5);
        expect(back, `${k} ${rgb2hex(...rgb)}`).not.toBeNull();
        near(back as Vec3, rgb, 1e-5);
      }
  });

  it('立体の外は null', () => {
    expect(unplace('rgb', 0.5, 0, 0.5)).toBeNull();
    expect(unplace(keyOf('hsv', 'cone'), 0.3, 0, 0.1)).toBeNull();
    expect(unplace('lab', 0.6, 0, 0.5)).toBeNull();
  });
});

describe('スペクトルの軌跡と主波長', () => {
  it('1 nm ごとの軌跡は 5 nm ごとの表の点を通る', () => {
    expect(LOCUS.length).toBe(NM1 - NM0 + 1);
    let n = 0;
    for (const [x, y, nm] of LOCUS) {
      const t = locusTable(nm);
      if (t) {
        near([x, y], t, 1e-12);
        n++;
      }
    }
    expect(n).toBe((NM1 - NM0) / 5 + 1);
  });

  it('マゼンタは補色主波長', () => {
    const xy = rgb2xy(1, 0, 1) as [number, number],
      d = dominant(...xy);
    expect(d?.comp).toBe(true);
    expect(coords('dw', [1, 0, 1])[0]).toMatch(/^補色主波長 5\d\d nm$/);
  });

  it('スペクトルの点の主波長はその波長', () => {
    for (const nm of [470, 520, 580, 620]) {
      const [x, y] = locusTable(nm) as readonly [number, number];
      expect(dominant(x, y)?.nm).toBeCloseTo(nm, 6);
    }
  });
});

describe('座標の書き方', () => {
  it('角度は数字に付け、% は空白を入れる', () => {
    expect(coords('hsv', hex2rgb('#ff8800'))).toEqual(['32°', '100 %', '100 %']);
    expect(coords('hsl', hex2rgb('#808080'))).toEqual(['—', '0 %', '50 %']);
    expect(coords('hsv', [0, 0, 0])).toEqual(['—', '0 %', '0 %']);
    expect(coords('hsv', [1, 1, 1])).toEqual(['—', '0 %', '100 %']);
    expect(coords('rgb', hex2rgb('#ff8800'))).toEqual(['255', '136', '0']);
  });

  it('負の符号は −、−0 は 0', () => {
    expect(fix(-0.00001, 3)).toBe('0.000');
    expect(fix(-1.25, 1)).toBe('−1.3');
    expect(coords('lab', hex2rgb('#0000ff'))[2]).toBe('−107.9');
  });

  it('灰色の OKLCH の色相は —', () => {
    expect(coords('ok', hex2rgb('#808080'))).toEqual(['0.600', '0.000', '—']);
  });
});

describe('絵の画素', () => {
  /** w × h の画像。左半分は色相の縞、右半分は灰色の段。右下の 1 列は透明 */
  function picture(w: number, h: number): Uint8ClampedArray {
    const d = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const o = (y * w + x) * 4;
        const c = x < w / 2 ? hsv2rgb((x / (w / 2)) * 360, 0.8, 0.9) : ([1, 1, 1].map(() => y / (h - 1)) as Vec3);
        d[o] = Math.round(c[0] * 255);
        d[o + 1] = Math.round(c[1] * 255);
        d[o + 2] = Math.round(c[2] * 255);
        d[o + 3] = x === w - 1 ? 0 : 255;
      }
    return d;
  }

  it('縮める大きさ', () => {
    expect(fitSize(800, 500)).toEqual([320, 200]);
    expect(fitSize(4000, 100)).toEqual([400, 10]);
    expect(fitSize(100, 50)).toEqual([100, 50]);
  });

  it('半分未満の不透明度の画素は数えない', () => {
    const P = analyze(picture(40, 30), 40, 30);
    expect(P.cnt).toBe(40 * 30 - 30);
    expect(P.vis[39]).toBe(0);
  });

  it('点の間引きは毎回同じで、立体の点は色度図の点に含まれる', () => {
    const P = analyze(picture(400, 160), 400, 160),
      a = samplePoints(P),
      b = samplePoints(P);
    expect(a).toEqual(b);
    expect(a.xy.length).toBe(Math.min(XYPTS, P.cnt));
    expect(a.cloud).toEqual(a.xy.slice(0, CLOUD));
    expect(new Set(a.xy).size).toBe(a.xy.length);
    expect(a.xy.every((i) => P.vis[i] === 1)).toBe(true);
  });

  it('縞の絵でも色が欠けない（規則的な間引きをしない）', () => {
    const w = 400,
      h = 160,
      d = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      const c = i % 4 === 0 ? [255, 0, 0] : [0, 0, 255];
      d.set([...c, 255], i * 4);
    }
    const P = analyze(d, w, h),
      { cloud } = samplePoints(P);
    expect(cloud.some((i) => P.rgb[i * 3] === 1)).toBe(true);
  });

  it('初めの色は 4 色まで、絵の画素から取る', () => {
    const P = analyze(picture(120, 60), 120, 60),
      cols = autoPick(P);
    expect(cols.length).toBeGreaterThan(0);
    expect(cols.length).toBeLessThanOrEqual(4);
    for (const c of cols) {
      const [x, y] = c.px as [number, number],
        i = y * P.w + x;
      near(c.rgb, [P.rgb[i * 3], P.rgb[i * 3 + 1], P.rgb[i * 3 + 2]], 0);
    }
  });

  it('範囲の選択と分布', () => {
    const P = analyze(picture(120, 60), 120, 60),
      ax = axesOf(P, 'hsv');
    /* 灰色の段（右半分）は彩度が無いので、色相の分布に入らない */
    const hue = histogram(P, 'hue', ax.hue, ax.hgt, null),
      sum = (a: Float32Array): number => a.reduce((s, v) => s + v, 0);
    expect(sum(hue.all) + hue.gray).toBe(P.cnt);
    expect(hue.gray).toBe(60 * 59);
    const lt = histogram(P, 'lt', ax.hue, ax.hgt, null);
    expect(sum(lt.all)).toBe(P.cnt);
    /* 絵の範囲: 左上の 10 × 5 画素 */
    const pic = selectMask(P, { k: 'pic', x0: 9, x1: 0, y0: 0, y1: 4 }, ax.hue, ax.hgt);
    expect(pic.count).toBe(50);
    /* 色相 0〜60° は左半分の先頭の 1/6 */
    const hs = selectMask(P, { k: 'hue', sp: 'hsv', a: 0, b: 60 }, ax.hue, ax.hgt);
    expect(hs.count).toBe(10 * 60);
    const sel = histogram(P, 'hue', ax.hue, ax.hgt, hs.mask);
    expect(sum(sel.sel)).toBe(hs.count);
    /* 近い色: 灰色の段の 1 行（同じ灰色）を含む */
    const g = rgb2oklab(...([0.5, 0.5, 0.5].map((v) => Math.round(v * 59) / 59) as Vec3));
    const nr = selectMask(P, { k: 'near', n: 0, L: g[0], A: g[1], B: g[2] }, ax.hue, ax.hgt);
    expect(nr.count).toBeGreaterThanOrEqual(59);
    /* 色度図: 灰色は D65 のまわり */
    const xy = selectMask(P, { k: 'xy', x0: 0.3, x1: 0.33, y0: 0.31, y1: 0.35 }, ax.hue, ax.hgt);
    expect(xy.count).toBeGreaterThanOrEqual(59 * 59);
  });
});

describe('境界と経路（レビューの指摘の再発を防ぐ）', () => {
  /** 8 ビットの RGB の画素を並べた絵 */
  const strip = (cols: readonly (readonly number[])[]): Uint8ClampedArray => {
    const d = new Uint8ClampedArray(cols.length * 4);
    cols.forEach((c, i) => {
      d.set([c[0], c[1], c[2], 255], i * 4);
    });
    return d;
  };

  it('同じ 8 ビットの色は、画像から取っても 16 進で入力しても同じ値になる', () => {
    const cols: number[][] = [[255, 97, 15]];
    for (let k = 0; k < 400; k++) cols.push([(k * 37) % 256, (k * 101 + 7) % 256, (k * 53 + 11) % 256]);
    const P = analyze(strip(cols), cols.length, 1);
    for (const sp of SPACE_KEYS) {
      const ax = axesOf(P, sp);
      cols.forEach((c, i) => {
        const hex = `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`,
          a = hex2rgb(hex),
          b: Vec3 = [P.rgb[i * 3], P.rgb[i * 3 + 1], P.rgb[i * 3 + 2]];
        expect(b).toEqual(a);
        for (const [k] of TABLE_COLS) expect(coords(k, b)).toEqual(coords(k, a));
        expect(ax.hgt[i]).toBe(heightOf(sp, ...a));
        if (P.okC[i] >= GRAYC) expect(ax.hue[i]).toBe(hueIn(sp, ...a));
      });
    }
  });

  it('#FF610F の色相は画像から取っても入力しても同じ', () => {
    const P = analyze(strip([[255, 97, 15]]), 1, 1),
      a = hex2rgb('#ff610f');
    expect(coords('hsv', [P.rgb[0], P.rgb[1], P.rgb[2]])).toEqual(coords('hsv', a));
    expect(coords('hsl', [P.rgb[0], P.rgb[1], P.rgb[2]])).toEqual(coords('hsl', a));
  });

  it('色相がちょうど 30° の 2 色は、同じ棒（30〜35°）に入る', () => {
    const P = analyze(
        strip([
          [190, 127, 64],
          [254, 127, 0],
        ]),
        2,
        1,
      ),
      ax = axesOf(P, 'hsv'),
      h = histogram(P, 'hue', ax.hue, ax.hgt, null);
    expect(h.all[6]).toBe(2);
    expect(h.all[5]).toBe(0);
  });

  it('5° の境界ちょうどの色相は、計算の丸めによらず上の棒に入る（HSV・HSL）', () => {
    let n = 0;
    for (const lo of [0, 17, 64])
      for (let d = 1; lo + d <= 255; d++)
        for (let g = lo; g <= lo + d; g++) {
          /* 赤が最大・青が最小の色の色相は 60 (g − lo) / d。12 (g − lo) が d で割り切れれば 5° の倍数 */
          if ((12 * (g - lo)) % d) continue;
          const want = Math.min(BINS.hue - 1, (12 * (g - lo)) / d),
            rgb: Vec3 = [(lo + d) / 255, g / 255, lo / 255];
          for (const sp of ['hsv', 'hsl'] as const) expect(binOf('hue', hueIn(sp, ...rgb))).toBe(want);
          n++;
        }
    expect(n).toBeGreaterThan(1000);
  });

  it('(R+G+B)/3 が 1/50 の境界ちょうどの色は、上の棒に入る', () => {
    for (let r = 0; r < 256; r += 5)
      for (let g = 0; g < 256; g += 3) {
        const s = r + g;
        for (let b = 0; b < 256; b++) {
          if (((s + b) * 50) % 765) continue;
          const want = Math.min(BINS.lt - 1, ((s + b) * 50) / 765);
          expect(binOf('lt', heightOf('rgb', r / 255, g / 255, b / 255))).toBe(want);
        }
      }
  });

  it('分布で選んだ範囲は棒の境界にそろい、選んだ画素の数は範囲の棒の和と同じ', () => {
    expect(snapRange('hue', 0.45, 12)).toEqual([0, 15]);
    expect(snapRange('hue', 12, 0.45)).toEqual([0, 15]);
    expect(snapRange('hue', 30, 30)).toEqual([30, 35]);
    expect(snapRange('lt', 0.011, 0.5)).toEqual([0, 0.5]);
    const cols: number[][] = [];
    for (let k = 0; k < 3000; k++) cols.push([(k * 37) % 256, (k * 101 + 7) % 256, (k * 53 + 11) % 256]);
    cols.push([255, 0, 0]);
    const P = analyze(strip(cols), cols.length, 1);
    for (const sp of SPACE_KEYS) {
      const ax = axesOf(P, sp);
      for (const kind of ['hue', 'lt'] as const)
        for (const [a0, b0] of [
          [0.4, 12.2],
          [33, 97],
          [0.001, 0.37],
          [0.5, 0.98],
        ]) {
          const [a, b] = snapRange(kind, a0, b0);
          const m = selectMask(P, { k: kind, sp, a, b }, ax.hue, ax.hgt),
            h = histogram(P, kind, ax.hue, ax.hgt, m.mask);
          const ka = binOf(kind, a),
            kb = Math.round((b / (kind === 'hue' ? 360 : 1)) * BINS[kind]);
          let inRange = 0;
          for (let k = ka; k < kb; k++) inRange += h.all[k];
          expect(m.count).toBe(inRange);
          expect(h.sel.reduce((s, v) => s + v, 0)).toBe(m.count);
        }
    }
    /* 純赤（0°）は、左端の近くから始めた範囲にいつも入る */
    const ax = axesOf(P, 'hsv'),
      [a, b] = snapRange('hue', 0.45, 12),
      m = selectMask(P, { k: 'hue', sp: 'hsv', a, b }, ax.hue, ax.hgt);
    expect(m.mask[cols.length - 1]).toBe(1);
  });

  it('色度図の範囲は表示と同じ 3 桁に丸め、表示した値で判定する', () => {
    expect(snapXY(0.31249)).toBe(0.312);
    expect(snapXY(0.3125001)).toBe(0.313);
    const cols: number[][] = [];
    for (let k = 0; k < 2000; k++) cols.push([(k * 37) % 256, (k * 101 + 7) % 256, (k * 53 + 11) % 256]);
    const P = analyze(strip(cols), cols.length, 1),
      ax = axesOf(P, 'rgb'),
      R = { x0: snapXY(0.2513), x1: snapXY(0.4027), y0: snapXY(0.2491), y1: snapXY(0.4106) },
      m = selectMask(P, { k: 'xy', ...R }, ax.hue, ax.hgt);
    let n = 0;
    for (let i = 0; i < P.n; i++) {
      const x = Number(P.X[i].toFixed(6)),
        y = Number(P.Y[i].toFixed(6));
      if (x >= R.x0 && x <= R.x1 && y >= R.y0 && y <= R.y1) n++;
    }
    expect(m.count).toBe(n);
  });

  it('前の行を消すと、選んでいる行の番号を詰める', () => {
    expect(selAfterRemove(2, 0, 5)).toBe(1);
    expect(selAfterRemove(2, 2, 5)).toBe(2);
    expect(selAfterRemove(2, 4, 5)).toBe(2);
    expect(selAfterRemove(5, 5, 5)).toBe(4);
    expect(selAfterRemove(0, 0, 0)).toBe(0);
  });

  it('主波長の点は、D65 から色の向きに引いた線と軌跡の交点', () => {
    for (const rgb of [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
      [1, 0, 1],
      [0.48, 0.3, 0.76],
    ] as Vec3[]) {
      const [x, y] = rgb2xy(...rgb) as [number, number],
        d = dominant(x, y);
      expect(d).not.toBeNull();
      if (!d) continue;
      /* 白色点・色・交点は 1 本の線の上（補色主波長は白色点の反対側） */
      const cross = (x - W65[0]) * (d.y - W65[1]) - (y - W65[1]) * (d.x - W65[0]),
        dot = (x - W65[0]) * (d.x - W65[0]) + (y - W65[1]) * (d.y - W65[1]);
      expect(Math.abs(cross)).toBeLessThan(1e-9);
      expect(dot > 0).toBe(!d.comp);
      /* 交点は軌跡の 1 nm ごとの線分の上 */
      const i = Math.floor(d.nm) - NM0,
        [ax, ay] = LOCUS[i],
        [bx, by] = LOCUS[Math.min(LOCUS.length - 1, i + 1)],
        u = d.nm - Math.floor(d.nm);
      near([d.x, d.y], [ax + (bx - ax) * u, ay + (by - ay) * u], 1e-9);
    }
  });
});
