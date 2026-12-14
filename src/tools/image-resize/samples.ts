/** 見本の画像。式と決まった種の乱数で描き、毎回同じ画素になる。文字だけキャンバスで描く */
import { type Img, mkImg, type Px } from './resample';

type Col = readonly [number, number, number];

function vnoise(seed: number): (x: number, y: number) => number {
  const h = (i: number, j: number): number => {
    let n = (i * 374761393 + j * 668265263 + seed * 1442695041) | 0;
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 2 ** 32;
  };
  const sm = (t: number): number => t * t * (3 - 2 * t);
  return (x, y) => {
    const i = Math.floor(x),
      j = Math.floor(y),
      fx = sm(x - i),
      fy = sm(y - j),
      a = h(i, j) + (h(i + 1, j) - h(i, j)) * fx,
      b = h(i, j + 1) + (h(i + 1, j + 1) - h(i, j + 1)) * fx;
    return a + (b - a) * fy;
  };
}
/** ss × ss の副画素を平均して描く */
function paint(w: number, h: number, f: (x: number, y: number) => Col, ss = 1): Img {
  const d: Px = new Uint8ClampedArray(w * h * 4),
    k = 255 / (ss * ss);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let r = 0,
        g = 0,
        b = 0;
      for (let j = 0; j < ss; j++)
        for (let i = 0; i < ss; i++) {
          const c = f(x + (i + 0.5) / ss, y + (j + 0.5) / ss);
          r += c[0];
          g += c[1];
          b += c[2];
        }
      const p = (y * w + x) * 4;
      d[p] = r * k;
      d[p + 1] = g * k;
      d[p + 2] = b * k;
      d[p + 3] = 255;
    }
  return mkImg(w, h, d);
}
const mix = (a: Col, b: Col, t: number): Col => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

/** 風景: 山・湖・家・柵・電線。細い線と細かい模様を入れる */
export function genScene(): Img {
  const nz = vnoise(3),
    cl = vnoise(9),
    gr = vnoise(21),
    hz = 300;
  const ridge = (x: number, f: number, a: number, base: number): number =>
    base - a * (nz(x / f, 0.5) * 0.7 + nz(x / (f / 3), 4.5) * 0.3);
  // 山の輪郭を半画素ごとに求め、湖にも同じ稜線を映す
  const peaks = Array.from({ length: 1536 }, (_, i) => {
    const x = i / 2;
    return {
      far: ridge(x, 240, 135, 271) - nz(x / 39, 6) * 16 - nz(x / 8, 7) * 4,
      near: ridge(x + 900, 150, 74, 310) - gr(x / 6, 1) * 10 - gr(x / 2, 0) * 6,
    };
  });
  return paint(
    768,
    512,
    (x, y) => {
      const bank = 305 + 0.00175 * (x - 685) ** 2 + gr(x / 36, 4) * 9;
      let c: Col;
      if (y < bank) {
        const water = y >= hz,
          wave = water ? nz(x / 25, y * 0.9) : 0,
          yy = water ? 2 * hz - y + (wave - 0.5) * (y - hz) * 0.23 : y,
          { far, near } = peaks[Math.floor(x * 2)];
        if (yy > near) {
          c = mix([0.1, 0.22, 0.24], [0.28, 0.41, 0.32], nz(x / 6, yy / 13));
        } else if (yy > far) {
          c = mix([0.32, 0.4, 0.56], [0.7, 0.65, 0.64], (yy - far) / 160 + nz((x + yy) / 20, yy / 42) * 0.18);
        } else {
          c = mix([0.18, 0.42, 0.74], [1, 0.76, 0.53], yy / 225);
          const cloud = cl(x / 120, yy / 23) * 0.7 + cl(x / 24, yy / 8) * 0.3;
          if (cloud > 0.52) c = mix(c, [1, 0.91, 0.83], Math.min(0.83, (cloud - 0.52) * 3));
          const sd = Math.hypot(x - 199, yy - 148);
          c = sd < 23 ? [1, 1, 0.86] : mix(c, [1, 0.78, 0.45], Math.exp((23 - sd) / 59) * 0.85);
        }
        if (water) {
          c = mix(c, [0.12, 0.3, 0.46], 0.25 + wave * 0.34);
          if (wave > 0.67) c = mix(c, [0.98, 0.86, 0.7], (wave - 0.67) * 2);
        }
      } else {
        const grass = gr(x / 3, y / 2) * 0.5 + gr(x / 17, y / 9) * 0.5;
        c = mix([0.18, 0.29, 0.12], [0.66, 0.71, 0.28], grass);
        if (y < bank + 4) c = [0.24, 0.21, 0.16];
        // 家から門へ広がる小道と、右に落ちる家の影
        if (y > 358 && Math.abs(x - 672 + (y - 358) * 0.31) < 16 + (y - 358) * 0.2)
          c = mix([0.61, 0.46, 0.32], [0.92, 0.8, 0.58], grass);
        if (y > 358 && y < 379 && x > 552 + (y - 358) * 4 && x < 708 + (y - 358) * 4)
          c = mix(c, [0.08, 0.12, 0.19], 0.48);
      }
      /* 家: 軒下と窓枠、板張りの細い線 */
      if (x > 537 && x < 723) {
        const roof = 207 + Math.abs(x - 630) * 0.6;
        if (x > 679 && x < 696 && y > 214 && y < 255) c = y < 219 ? [0.23, 0.15, 0.14] : [0.56, 0.29, 0.21];
        if (y > roof && y < 269) c = y > 263 ? [0.34, 0.11, 0.09] : y % 5 < 1 ? [0.64, 0.16, 0.12] : [0.84, 0.26, 0.16];
        if (x > 552 && x < 708 && y >= 269 && y < 360) {
          c = y % 5 < 1 ? [0.77, 0.55, 0.28] : [1, 0.83, 0.51];
          if (y < 280 || y > 354) c = [0.57, 0.35, 0.2];
          const dx = Math.abs(x - 605),
            dy = Math.abs(y - 308);
          if (dx < 30 && dy < 24) c = dx > 26 || dy > 20 || dx < 1 || dy < 1 ? [1, 0.97, 0.87] : [0.16, 0.28, 0.38];
          if (x > 654 && x < 690 && y > 291)
            c = Math.hypot(x - 661, y - 327) < 2 ? [1, 0.82, 0.36] : [0.32, 0.19, 0.12];
        }
      }
      /* 柵: 門を空け、奥へ行くほど杭と横木を細くする */
      if (x >= 520 && (x < 626 || x > 682)) {
        const scale = 1 + (x - 520) / 322,
          v = (y - 329) / scale,
          phase = (x - 520) / (8 * scale),
          dx = Math.abs(phase - Math.round(phase));
        if (v > 21 && v < 45) {
          if ((v > 25 && v < 28) || (v > 35 && v < 38)) c = [0.8, 0.72, 0.56];
          if (dx < 0.23 && v > 21 + dx * 8) c = [0.99, 0.95, 0.81];
        }
      }
      /* 電柱と、たるんだ 1 画素の電線 */
      const wire = 94 + x * 0.064 - 0.00023 * (x - 369) ** 2;
      if (Math.abs(x - 742) < 5 && y > 103 && y < 366) c = [0.28, 0.2, 0.17];
      if (Math.abs(x - 742) < 14 && y > 121 && y < 126) c = [0.19, 0.15, 0.14];
      if (Math.min(Math.abs(y - wire), Math.abs(y - wire - 11)) < 0.55) c = [0.08, 0.09, 0.1];
      return c;
    },
    2,
  );
}

/** 文字: 大きさを変えた日本語と英数字、罫線、斜線、丸 */
export function genText(): Img {
  const cv = document.createElement('canvas');
  cv.width = 768;
  cv.height = 512;
  const c = cv.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
  c.fillStyle = '#fff';
  c.fillRect(0, 0, 768, 512);
  c.fillStyle = '#111';
  c.textBaseline = 'top';
  const F = 'system-ui,"Segoe UI","Hiragino Sans","Noto Sans JP","Yu Gothic UI",Meiryo,sans-serif';
  let y = 14;
  for (const [sz, t] of [
    [52, '画像の拡大縮小'],
    [32, '小さな文字はどこまで読めるか'],
    [22, '縮小すると線が消え、拡大するとぼける'],
    [16, 'The quick brown fox jumps over the lazy dog. 0123456789'],
    [14, '最近傍・バイリニア・バイキュービック・Lanczos を比べます'],
    [12, '細い線が多い漢字ほど差が出ます。鬱・麟・鑑・襲・議・識・驚'],
    [10, 'The five boxing wizards jump quickly. ABCDEFGHIJKLMNOPQRSTUVWXYZ'],
  ] as const) {
    c.font = `${sz}px ${F}`;
    c.fillText(t, 18, y);
    y += sz * 1.42;
  }
  /* 右上: 同じ字を大きさを変えて並べる。左に大きさの数字 */
  let ly = 18;
  for (const sz of [40, 30, 22, 16, 12, 10, 8, 7]) {
    c.fillStyle = '#777';
    c.font = `10px ${F}`;
    c.fillText(`${sz}px`, 500, ly + (sz - 10) / 2);
    c.fillStyle = '#111';
    c.font = `${sz}px ${F}`;
    c.fillText('鬱麟 Ag', 540, ly);
    ly += Math.max(sz * 1.4, 15);
  }
  /* 表: 見出しの行は薄い灰色 */
  const T = 262;
  c.fillStyle = '#e8e8e8';
  c.fillRect(18, T, 444, 22);
  c.fillStyle = '#111';
  c.strokeStyle = '#111';
  c.lineWidth = 1;
  c.beginPath();
  for (let i = 0; i < 6; i++) {
    c.moveTo(18, T + 0.5 + i * 22);
    c.lineTo(462, T + 0.5 + i * 22);
  }
  for (let i = 0; i < 5; i++) {
    c.moveTo(18.5 + i * 111, T);
    c.lineTo(18.5 + i * 111, T + 111);
  }
  c.stroke();
  c.font = `13px ${F}`;
  const rows = [
    ['手法', '画素', '弱点', '速さ'],
    ['最近傍', '1', 'ジャギー', '速い'],
    ['バイリニア', '4', 'ぼけ', '速い'],
    ['Catmull-Rom', '16', 'リンギング', '中'],
    ['Lanczos3', '36', 'リンギング', '遅い'],
  ];
  rows.forEach((r, j) => {
    r.forEach((t, i) => {
      c.fillText(t, 26 + i * 111, T + 4 + j * 22);
    });
  });
  /* 表の下: 本文と注の小さな字 */
  let py = T + 126;
  for (const [sz, t] of [
    [11, '縮小では、細い線が隣の画素と混ざって薄い灰色になります。'],
    [11, '拡大では、画素と画素のあいだを手法ごとの重みで埋めます。'],
    [11, '一度縮小した画像は、拡大しても細部が戻りません。'],
    [9, '注: 縮小の前に細かい模様をぼかしておくと、モアレが出にくくなります。'],
    [9, 'Note: small type is the first thing to become unreadable after a reduction.'],
  ] as const) {
    c.font = `${sz}px ${F}`;
    c.fillText(t, 18, py);
    py += sz * 1.6;
  }
  /* 右下: 斜めの線の束と同心円を離して置く */
  c.lineWidth = 1.2;
  c.beginPath();
  for (let i = 0; i < 12; i++) {
    c.moveTo(500 + i * 6, 262);
    c.lineTo(520 + i * 11, 496);
  }
  c.stroke();
  for (let i = 0; i < 5; i++) {
    c.beginPath();
    c.arc(694, 400, 8 + i * 12, 0, 6.283);
    c.stroke();
  }
  return mkImg(768, 512, c.getImageData(0, 0, 768, 512).data);
}

/** ドット絵: 64 × 48 の自作の絵 */
export function genPixel(): Img {
  const P: Record<string, Col> = {
    '.': [0x5c, 0x94, 0xfc],
    w: [0xf8, 0xf8, 0xf8],
    g: [0x30, 0xa0, 0x30],
    G: [0x20, 0x70, 0x28],
    b: [0x88, 0x50, 0x20],
    k: [0x18, 0x18, 0x20],
    r: [0xd8, 0x30, 0x28],
    y: [0xf8, 0xc8, 0x30],
    s: [0xf8, 0xc8, 0x98],
    u: [0x20, 0x50, 0xc8],
    o: [0xd0, 0x70, 0x20],
    n: [0x90, 0x98, 0xa8],
  };
  const W = 64,
    H = 48,
    a = Array.from({ length: H }, () => Array<string>(W).fill('.')),
    rect = (x: number, y: number, w: number, h: number, c: string): void => {
      for (let j = y; j < y + h; j++)
        for (let i = x; i < x + w; i++) if (j >= 0 && j < H && i >= 0 && i < W) a[j][i] = c;
    },
    spr = (x: number, y: number, rows: readonly string[]): void => {
      rows.forEach((r, j) => {
        [...r].forEach((c, i) => {
          if (c !== ' ') rect(x + i, y + j, 1, 1, c);
        });
      });
    };
  /* 地面 */
  rect(0, 38, W, 10, 'b');
  rect(0, 38, W, 2, 'g');
  for (let i = 0; i < W; i += 4) rect(i, 40, 2, 1, 'G');
  for (let i = 2; i < W; i += 7) rect(i, 43, 1, 1, 'k');
  /* 雲 */
  spr(6, 5, ['   wwww    ', '  wwwwwww  ', ' wwwwwwwwww', 'wwwwwwwwwww', ' wwwwwwwww ']);
  spr(44, 9, ['  www   ', ' wwwwww ', 'wwwwwwww', ' wwwwww ']);
  /* 山の稜線を左右で色分けする */
  for (let j = 0; j < 13; j++) {
    rect(44 - j, 25 + j, j + 1, 1, 'g');
    rect(45, 25 + j, j + 2, 1, 'G');
  }
  /* 家 */
  spr(6, 20, [
    '          bb    ',
    '       kk bn    ',
    '      kyykbb    ',
    '     kyrrykb    ',
    '    kyrrrryk    ',
    '   kyrrrrrryk   ',
    '  kyrrrrrrrryk  ',
    ' kyrrrrrrrrrryk ',
    'kkkkkkkkkkkkkkkk',
    '  boooooooooob  ',
    '  byyyyyyyyyyb  ',
    '  byyyybbbbbyb  ',
    '  bybbbbwuwbyb  ',
    '  bybkbbuuwbyb  ',
    '  bybkbbbbbbyb  ',
    '  bybybyyyyyyb  ',
    '  bybkbyyyyyyb  ',
    '  bbbkbbbbbbbb  ',
  ]);
  /* 足元の影と人物 */
  rect(26, 38, 10, 1, 'G');
  spr(27, 28, [
    '  rrrr  ',
    ' rrrrrr ',
    'rrrrrrry',
    ' bssks  ',
    ' bssss  ',
    '  uuur  ',
    ' suuuus ',
    '  uyuu  ',
    '  k  k  ',
    '  kk kk ',
  ]);
  /* コイン */
  for (const x of [30, 38, 46]) spr(x, 16, [' yy ', 'ywoy', 'yyoy', 'yyoy', ' oo ']);
  /* 坂と旗 */
  for (let j = 0; j < 10; j++) {
    rect(52 + j, 37 - j, 12 - j, 1, 'n');
    rect(52 + j, 37 - j, 2, 1, 'w');
  }
  rect(61, 18, 1, 10, 'k');
  spr(55, 18, ['  rrrr', ' rrrrr', 'rrrrrr', '  rrrr']);
  const d: Px = new Uint8ClampedArray(W * H * 4);
  a.forEach((r, y) => {
    r.forEach((c, x) => {
      const col = P[c];
      d.set([col[0], col[1], col[2], 255], (y * W + x) * 4);
    });
  });
  return mkImg(W, H, d);
}

/** 試験図: 円いゾーンプレート・ジーメンススター・細い縞・色の違う斜めの縁 */
export function genChart(): Img {
  const EDGE: readonly Col[] = [
    [0.86, 0.13, 0.1],
    [0.12, 0.3, 0.86],
    [0.96, 0.8, 0.14],
    [0.08, 0.58, 0.26],
  ];
  return paint(
    768,
    512,
    (x, y) => {
      const left = x < 384,
        top = y < 256,
        u = left ? x : x - 384,
        v = top ? y : y - 256,
        a = u - 192,
        b = v - 128;
      if (top && left) {
        /* 縞の細かさは中心からの距離に比例し、半径 128 で 1 画素おきになる。
           それより外は元の画像のうちから偽の輪が出るので、縁で薄めて灰色にする */
        const r = Math.hypot(a, b),
          k = Math.min(1, Math.max(0, (126 - r) / 8)),
          g = 0.5 + 0.48 * k * Math.cos((Math.PI * (a * a + b * b)) / 256);
        return [g, g, g];
      }
      if (top) {
        if (Math.hypot(a, b) > 122) return [0.86, 0.86, 0.86];
        const g = Math.sin(24 * Math.atan2(b, a)) > 0 ? 0.06 : 0.94;
        return [g, g, g];
      }
      if (left) {
        const g = Math.floor(u / (1 + Math.floor(v / 64))) % 2 ? 0.94 : 0.06;
        return [g, g, g];
      }
      return EDGE[Math.floor((u + v * 0.6) / 48) % 4];
    },
    3,
  );
}

/** 市松: 遠近のある床と窓の並ぶ建物 */
export function genFloor(): Img {
  // 夕空を背に、遠い棟は小さな窓、近い棟は大きな窓にする
  const lights = vnoise(16);
  const skyline = (x: number, y: number, near: boolean): Col | undefined => {
    const pitch = near ? 9 : 5,
      height = near ? 11 : 7,
      width = pitch * (near ? 10 : 9),
      u = x + (near ? 25 : 4),
      i = Math.floor(u / width),
      dx = u % width,
      roof = 199 - height * (near ? [12, 8, 10, 6, 4, 8, 7, 13, 9][i] : 10 + Math.floor(lights(i, 0) * 14)),
      dy = y - roof;
    if (dx >= width - pitch || dy < -height) return;
    const wall: Col = near ? [0.46, 0.48, 0.55] : [0.54, 0.52, 0.59];
    if (dy < 0) return dx > 2 * pitch && dx < 5 * pitch ? wall : undefined;
    if (dy < 2 || dx < 1 || dx % pitch < (near ? 3 : 2) || dy % height < (near ? 4 : 2)) return wall;
    const lit = lights(Math.floor(u / pitch), Math.floor(dy / height) + 12);
    if (lit > 0.72) return [1, 0.86, 0.57];
    return near ? [0.12, 0.2, 0.32] : [0.32, 0.39, 0.52];
  };
  return paint(768, 512, (x, y) => {
    if (y < 193)
      return skyline(x, y, true) ?? skyline(x, y, false) ?? mix([0.24, 0.42, 0.68], [1, 0.72, 0.51], y / 160);
    if (y < 200) return y < 195 ? [0.85, 0.8, 0.74] : [0.14, 0.16, 0.22];
    // 斜線のある床だけ 4 × 4 の副画素で白いタイルの割合を求める
    let white = 0;
    for (let j = 0; j < 4; j++) {
      const z = 316 / (y + (j - 1.5) / 4 - 196);
      for (let i = 0; i < 4; i++)
        white += (Math.floor(((x + (i - 1.5) / 4 - 384) / 384) * z * 3) + Math.floor(z * 3)) & 1;
    }
    return mix([0.1, 0.11, 0.14], [0.93, 0.92, 0.88], white / 16);
  });
}

/** 見本の画像の一覧。月面は client.ts が読み込む */
export const SAMPLES = [
  { id: 'scene', n: '風景' },
  { id: 'moon', n: '月面' },
  { id: 'text', n: '文字' },
  { id: 'pixel', n: 'ドット絵' },
  { id: 'chart', n: '試験図' },
  { id: 'floor', n: '市松' },
] as const;
