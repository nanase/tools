/** 拡大の図: トラック → セクタの中身 → 磁化の向き。文字・ビット・信号の行は zoom-rows.ts。色は明暗の設定で変えない */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { clamp } from '@lib/num/clamp';
import { mod } from '@lib/num/mod';
import { fade, scaleOf } from './camera';
import {
  DATA_OFF,
  ID_OFF,
  type Part,
  RAW,
  radius,
  SEC_LEN,
  SEC_USED,
  SPT,
  sectorStart,
  TRACK_W,
  TRACKS,
  toNumber,
} from './disk-format';
import type { Track } from './track';
import { LAPS, Pen, type ZoomView } from './zoom-pen';
import { bitRow, drawRowNames, drawRows, HEAD, PART_COLOR } from './zoom-rows';

/** ファイルの外・これから読む・読み終えた・今読んでいる */
export type SectorState = 'none' | 'todo' | 'done' | 'now';
export const TODO = '#c9962a',
  DONE = '#3fbf62';
const RIGHT = '#e0563f',
  LEFT = '#3f7fd6';
const PART_NAME: Record<Part, string> = {
  gap: '隙間',
  sync: '同期',
  id: 'セクタのアドレス',
  crc: '誤り検出符号',
  data: 'データ',
};

export function drawZoom(cv: HTMLCanvasElement, v: ZoomView, t: Track, state: (sector: number) => SectorState): void {
  const g = fitContext(cv, v.size.w, v.size.h, pixelRatio(2));
  if (!g) return;
  const p = new Pen(g, v);
  drawTracks(p, state);
  drawSectors(p);
  drawEdges(p);
  p.shade(p.magnet < 1 ? p.parts * (1 - p.magnet * 0.7) : 0, () => drawParts(p, t));
  p.shade(p.magnet, () => drawMagnet(p, t));
  drawHair(p);
  drawPartNames(p);
  p.shade(p.rows, () => drawRows(p, t));
  drawHead(p);
  p.shade(p.rows, () => drawRowNames(p));
  drawRuler(p);
}

/** 磁気ディスクの面とトラック。ファイルのある所を、立体図と同じ色で塗る */
function drawTracks(p: Pen, state: (sector: number) => SectorState): void {
  const { g, v, from, to } = p,
    { track, side } = v,
    wide = (to - from) * 0.2;
  g.fillStyle = '#15181a';
  g.fillRect(0, 0, p.w, p.h);
  g.fillStyle = '#2b2522';
  if (p.mm < 900) p.fill(16, 42.9, from - wide, to + wide);
  else g.fillRect(0, 0, p.w, p.h);
  const margin = TRACK_W * p.mm + 200;
  g.lineWidth = Math.max(0.5, TRACK_W * p.mm);
  for (let c = 0; c < TRACKS; c++) {
    const r = radius(c, side),
      y = p.cy + (r - v.center) * p.mm;
    if (y < -margin || y > p.h + margin) continue;
    g.strokeStyle = '#5b4c43';
    p.ring(r);
    if (c === track && p.parts > 0.98) continue;
    for (let s = 1; s <= SPT; s++) {
      const st = state(toNumber({ track: c, side, sector: s }));
      if (st === 'none') continue;
      g.strokeStyle = st === 'done' ? DONE : TODO;
      for (const lap of LAPS) {
        const a = sectorStart(s) * 8 + lap,
          b = a + SEC_USED * 8;
        if (b > from && a < to) p.ring(r, Math.max(from, a), Math.min(to, b));
      }
    }
  }
}
/** セクタの境目の線と番号 */
function drawSectors(p: Pen): void {
  const { g, from, to, parts } = p;
  p.font(13);
  for (let s = 1; s <= SPT; s++)
    for (const lap of LAPS) {
      const b = sectorStart(s) * 8 + lap;
      if (parts < 1 && b > from && b < to) {
        g.strokeStyle = `rgb(235 232 224/${0.5 * (1 - parts)})`;
        g.lineWidth = 1;
        p.line(p.point(23.2, b), p.point(39.9, b));
      }
      const [x, y] = p.point(p.r + 46 / p.mm, b + SEC_LEN * 4);
      if (x > 20 && x < p.w - 20 && Math.abs(x - p.cx) > 30)
        p.shade(1 - parts * 2, () => p.tag(`セクタ ${s}`, x, y, '#d9d6cd'));
    }
}
/** ヘッドのあるトラックの両側の線 */
function drawEdges(p: Pen): void {
  const byte = scaleOf('byte', p.v.size);
  p.shade(1 - fade(p.v.z, byte - 1.4, byte - 0.9), () => {
    p.g.strokeStyle = '#f4f7fa';
    p.g.lineWidth = 1.5;
    p.ring(p.inner - 0.03);
    p.ring(p.outer + 0.03);
  });
}
/** セクタの中を、役目ごとの色で塗り分ける */
function drawParts(p: Pen, { parts }: Track): void {
  for (let i = Math.floor(p.from / 8); i <= p.to / 8; ) {
    const j = mod(i, RAW),
      part = parts[j];
    let n = 1;
    while (n < 600 && parts[(j + n) % RAW] === part) n++;
    p.g.fillStyle = PART_COLOR[part];
    p.fill(p.inner, p.outer, i * 8, (i + n) * 8);
    i += n;
  }
}

/** 磁化の向き。反転から反転までを 1 色で塗り、大きければ矢印を描く */
function drawMagnet(p: Pen, { flips }: Track): void {
  const { g } = p,
    half = (TRACK_W / 2) * p.mm - 14,
    lo = Math.max(p.small ? 92 : 100, p.cy - half),
    hi = Math.min(p.top - 66, p.cy + half),
    n = hi - lo > 90 ? 3 : hi - lo > 34 ? 2 : 1;
  p.eachSpan(flips, (a, b, i) => {
    const right = i % 2 === 0;
    g.fillStyle = right ? RIGHT : LEFT;
    p.fill(p.inner, p.outer, a, b);
    if (p.bitPx <= 24) return;
    const [x] = p.point(p.r, (a + b) / 2),
      d = right ? 1 : -1,
      l = Math.min((b - a) * p.bitPx * 0.3, 26);
    g.strokeStyle = 'rgb(255 255 255/.92)';
    g.lineWidth = 2.4;
    for (let k = 0; k < n; k++) {
      const y = n === 1 ? (lo + hi) / 2 : lo + ((hi - lo) * k) / (n - 1),
        tip = x + d * l,
        back = tip - d * 7;
      p.line([x - d * l, y], [tip, y]);
      p.line([back, y - 6], [tip, y], [back, y + 6]);
    }
  });
}

/** 大きさを比べる髪の毛 */
function drawHair(p: Pen): void {
  const { g, v } = p,
    byte = scaleOf('byte', v.size),
    w = 0.08 * p.mm,
    x = p.w * 0.09 - w / 2;
  p.shade(fade(v.z, Math.log(140), Math.log(260)) * (1 - fade(v.z, byte - 1.2, byte - 0.6)), () => {
    const c = g.createLinearGradient(x, 0, x + w, 0);
    c.addColorStop(0, '#16100c');
    c.addColorStop(0.4, '#7a5b44');
    c.addColorStop(1, '#120d0a');
    g.fillStyle = c;
    g.fillRect(x, 0, w, p.h);
    p.font(12.5);
    if (w < p.w * 0.3) p.tag('日本人の髪の毛（約 0.08 mm）', x + w + 8, 72, '#e2cdbb', true);
  });
}
/** 名前を付ける所: 役目・セクタの中の位置 [バイト]・重ならないようにずらす段 */
type Mark = readonly [Part, at: number, row: number];
const FAR: readonly Mark[] = [
    ['id', ID_OFF + 6, 0],
    ['sync', 51, 1],
    ['data', DATA_OFF + 256, 0],
    ['crc', DATA_OFF + 513, 1],
    ['gap', DATA_OFF + 568, 0],
  ],
  NEAR: readonly Mark[] = [
    ['sync', 7, 0],
    ['id', ID_OFF + 6, 1],
    ['crc', ID_OFF + 9, 2],
    ['gap', 33, 0],
    ['sync', 51, 0],
    ['data', DATA_OFF + 12, 0],
    ['crc', DATA_OFF + 513, 1],
    ['gap', DATA_OFF + 568, 0],
  ];
/** 役目の名前。外周の側（下）に書く */
function drawPartNames(p: Pen): void {
  const { g, v } = p,
    byte = scaleOf('byte', v.size);
  if (p.parts * (1 - fade(v.z, byte - 1.2, byte - 0.6)) <= 0.4) return;
  const near = v.z > scaleOf('sector', v.size) + 1.2,
    /* 離れて見るときは、ヘッドの四角より下に書く */
    under = near ? 30 : 48,
    byteAt = v.bit / 8,
    reach = Math.max(0, p.w / 2 - 70) / (8 * p.bitPx),
    /* データの名前の幅の半分。両隣の名前に重ねない */
    half = Math.min(250, (near ? 26 : 66) / (8 * p.bitPx));
  p.font(12.5);
  g.lineWidth = 1.2;
  for (let s = 1; s <= SPT; s++)
    for (const lap of LAPS)
      for (const [part, at, row] of near ? NEAR : FAR) {
        const from = sectorStart(s) + lap / 8,
          /* データは長いので、名前を見えている側へ寄せる */
          b =
            part === 'data'
              ? clamp(
                  clamp(from + at, byteAt - reach, byteAt + reach),
                  from + DATA_OFF + half,
                  from + DATA_OFF + 512 - half,
                )
              : from + at,
          [x, y] = p.point(p.outer, b * 8);
        if (x < 14 || x > p.w - 14 || b * 8 < p.from || b * 8 > p.to) continue;
        /* 狭い図では、離れて見るときのアドレスの名前がデータの名前と重なるので下げる */
        const down = !near && p.small && part === 'id' ? 2 : row,
          ty = Math.min(p.h - v.bar - 16, y + under + down * 25);
        g.strokeStyle = PART_COLOR[part];
        p.line([x, y], [x, ty - 10]);
        const name = part === 'data' && !near ? 'データ 512 バイト' : PART_NAME[part];
        p.tag(name, x, ty, part === 'gap' ? '#b4bcc1' : PART_COLOR[part]);
      }
}

/** ヘッド。大きく拡大したら、読んでいる位置の縦の線にする */
function drawHead(p: Pen): void {
  const { g, v } = p,
    sector = scaleOf('sector', v.size),
    slim = fade(v.z, sector + 0.2, sector + 0.7),
    y = p.cy + (p.r - v.center) * p.mm,
    w = Math.max(9, Math.min(46, 0.5 * p.mm)),
    half = (TRACK_W / 2) * p.mm;
  p.font(12.5);
  p.shade(1 - slim, () => {
    g.strokeStyle = HEAD;
    g.lineWidth = 2.5;
    g.beginPath();
    g.roundRect(p.cx - w / 2, y - w * 0.7, w, w * 1.4, 3);
    g.stroke();
    /* 読む所は、四角の中のトラックの幅だけ */
    p.line([p.cx, y - half], [p.cx, y + half]);
  });
  const rows = p.rows > 0,
    top = rows ? (p.small ? 68 : 34) : p.cy - half - 34,
    end = rows ? p.h - v.bar - 6 : p.cy + half + 8,
    /* ビットの数字には重ねない */
    skip = rows ? bitRow(p) : null;
  p.shade(slim, () => {
    for (const [col, lw] of [
      ['#15181a', 4],
      [HEAD, 2],
    ] as const) {
      g.strokeStyle = col;
      g.lineWidth = lw;
      p.line([p.cx, top], [p.cx, skip?.[0] ?? end]);
      if (skip) p.line([p.cx, skip[1]], [p.cx, end]);
    }
  });
  /* 名前は 1 つだけ書き、四角の上から線の上へ続けて動かす */
  const box = y - w * 0.7 - 16;
  if (p.small && rows) p.tag('ヘッド', p.cx - 8, top - 10, HEAD, true);
  else p.tag('ヘッド', p.cx, box + (Math.max(24, top - 10) - box) * slim, HEAD);
}
/** 右上のものさし。きりのよい長さにする */
function drawRuler(p: Pen): void {
  const { g } = p,
    max = Math.min(180, p.w * (p.small ? 0.2 : 0.3)) / p.mm,
    ten = 10 ** Math.floor(Math.log10(max)),
    mm = ten * ([5, 2].find((m) => ten * m <= max) ?? 1),
    w = mm * p.mm,
    y = p.small ? 44 : 76,
    x = p.w - w - (p.small ? 32 : 36);
  p.font(12.5);
  g.fillStyle = 'rgb(8 9 10/.94)';
  g.beginPath();
  g.roundRect(x - 12, y, w + 24, 36, 5);
  g.fill();
  g.strokeStyle = '#f2f2ee';
  g.lineWidth = 2;
  p.line([x, y + 22], [x, y + 29], [x + w, y + 29], [x + w, y + 22]);
  g.fillStyle = '#f2f2ee';
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.fillText(mm >= 1 ? `${mm} mm` : `${Number((mm * 1000).toPrecision(2))} µm`, x, y + 13);
}
