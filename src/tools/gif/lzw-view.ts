/** LZW の項目: いまの 1 手、画素の格子、辞書の木 */

import { dictAt, type LzwTrace } from '@lib/imgfmt/gif/lzw';
import { $ } from '@lib/ui/dom';
import { reserveHeight } from '@lib/ui/keep-height';
import { type Cell, drawTiles } from './board';
import { buildTree, type FrameView, stopLabel } from './model';
import { tileTree } from './tree-art';

/** 辞書の木に描く項目の数 */
const TREE_CAP = 200;
/** 格子の 1 目 [CSS px、図の中の単位] */
const CELL = 26;
/** 全体を格子にする大きさの上限 */
const WHOLE = 24;

export type Dir = 'e' | 'd';

const cnt = (v: number): string => v.toLocaleString('en');
const rgb3 = (v: FrameView, i: number): readonly [number, number, number] | null =>
  i === v.f.transparent ? null : [v.pal[i * 3] ?? 0, v.pal[i * 3 + 1] ?? 0, v.pal[i * 3 + 2] ?? 0];
const rgbOf = (v: FrameView, i: number): string =>
  `rgb(${v.pal[i * 3] ?? 0},${v.pal[i * 3 + 1] ?? 0},${v.pal[i * 3 + 2] ?? 0})`;

/** 画素の色の列。長い列は末尾を見せる（足した画素が末尾に来るため） */
function swatches(v: FrameView, from: number, len: number, max: number, nxLast = false): string {
  const n = Math.min(len, max),
    t = v.f.transparent;
  let s = '<span class="gf-swr">';
  for (let k = 0; k < n; k++) {
    const c = v.order[len > max ? from + len - max + k : from + k],
      cl = `${c === t ? 't' : ''}${nxLast && k === n - 1 ? ' nx' : ''}`.trim();
    s += `<i${cl ? ` class="${cl}"` : ''}${c === t ? '' : ` style="background:${rgbOf(v, c)}"`}></i>`;
  }
  return `${s}${len > max ? `<small>+${cnt(len - max)}</small>` : ''}</span>`;
}

/** step の直前までで最後に画素を出した符号 */
function prevData(t: LzwTrace, step: number): number {
  let j = step - 1;
  while (j >= 0 && t.len[j] === 0) j--;
  return j;
}

function box(label: string, body: string, cls = ''): string {
  return `<div${cls ? ` class="${cls}"` : ''}><small>${label}</small>${body}</div>`;
}

/* いまの 1 手の箱は、画素の列の長さで折り返しの段数が変わる。いちばん長い列と大きい符号の段数を取っておく */
let nowHeld = false;
function holdNow(): void {
  /* 隠れている間は測れないので、見えてから測る */
  if (nowHeld || !$('#now').getClientRects().length) return;
  nowHeld = true;
  const sw = (n: number) => `<span class="gf-swr">${'<i></i>'.repeat(n)}<small>+9,999</small></span>`,
    big = '<span class="big">4095</span>';
  reserveHeight(
    $('#now'),
    [
      box('今の列 + 次の画素', sw(12)) + box('出力する符号 · 12 ビット', big) + box('辞書への追加', big, 'new'),
      box('入力の符号 · 12 ビット', big) +
        box('出力する画素', sw(12)) +
        box('辞書への追加 · KwKwK', `<span class="gf-ad">${big}${sw(8)}</span>`, 'new'),
    ],
    { html: true },
  );
}

function drawNow(v: FrameView, t: LzwTrace, i: number, dir: Dir): void {
  holdNow();
  const c = t.code[i],
    clear = 1 << v.m,
    a = t.added[i],
    w = t.width[i],
    big = (s: string | number): string => `<span class="big">${s}</span>`;
  let h = '';
  if (c === clear) h = box(`符号 · ${w} ビット`, big(c)) + box('辞書の作り直し', big('Clear'));
  else if (c === clear + 1) h = box(`符号 · ${w} ビット`, big(c)) + box('終わり', big('EOI'));
  else if (dir === 'e') {
    h =
      box('今の列 + 次の画素', swatches(v, t.start[i], t.len[i] + (a >= 0 ? 1 : 0), 12, a >= 0)) +
      box(`出力する符号 · ${w} ビット`, big(c)) +
      (a >= 0 ? box('辞書への追加', big(a), 'new') : '');
  } else {
    const p = prevData(t, i);
    h =
      box(`入力の符号 · ${w} ビット`, big(c)) +
      box('出力する画素', swatches(v, t.start[i], t.len[i], 12)) +
      (a >= 0 && p >= 0
        ? box(
            c === a ? '辞書への追加 · KwKwK' : '辞書への追加',
            `<span class="gf-ad">${big(a)}${swatches(v, t.start[p], t.len[p] + 1, 8, true)}</span>`,
            'new',
          )
        : '');
  }
  $('#now').innerHTML = h;
}

function drawGrid(v: FrameView, t: LzwTrace, i: number, dir: Dir): void {
  const { f, rows } = v,
    W = f.w,
    H = f.h,
    s = t.start[i],
    l = t.len[i],
    cv = $<HTMLCanvasElement>('#cv-grid'),
    whole = W <= WHOLE && H <= WHOLE,
    cols = whole ? W : Math.min(W, 24),
    rn = whole ? H : Math.min(H, 18),
    last = Math.max(0, Math.min(s, v.order.length - 1)),
    cx = last % W,
    cy = rows[Math.floor(last / W)] ?? 0,
    x0 = Math.max(0, Math.min(W - cols, cx - (cols >> 1))),
    y0 = Math.max(0, Math.min(H - rn, cy - (rn >> 1)));
  /* 画像の行 → 符号の順の行 */
  const at = new Int32Array(H),
    cells: Cell[] = [],
    add = t.added[i] >= 0 && l > 0;
  rows.forEach((y, k) => {
    at[y] = k;
  });
  for (let y = 0; y < rn; y++)
    for (let x = 0; x < cols; x++) {
      const p = at[y0 + y] * W + x0 + x,
        put = p < s + l;
      /* 復号はまだ出していない画素を描かない */
      if (dir === 'd' && !put) continue;
      cells.push({
        x,
        y,
        rgb: rgb3(v, v.order[p]),
        put,
        cur: p >= s && put,
        acc: add && p === (dir === 'e' ? s + l : s),
        num: p >= s && p < s + l + (dir === 'e' ? 1 : 0) ? v.order[p] : undefined,
      });
    }
  drawTiles(cv, { cell: CELL, cols, rows: rn, rim: 9 }, cells);
}

function drawTree(v: FrameView, t: LzwTrace, i: number, dir: Dir): void {
  const clear = 1 << v.m,
    ents = dictAt(t, v.order, v.m, i, dir),
    T = buildTree(ents, clear, v.colors, TREE_CAP),
    on = new Set<number>(),
    nw = t.added[i];
  /* いまの列（符号化は符号の列、復号も同じ）の道すじ */
  for (let k = T.at.get(t.code[i]) ?? -1; k >= 0; k = T.nodes[k].parent) on.add(k);
  const b = $('#treew'),
    svg = $<HTMLElement>('#tree'),
    g = tileTree({ T, rgb: (c) => rgb3(v, c), on, nw, boxW: b.clientWidth, boxH: b.clientHeight });
  svg.setAttribute('viewBox', `0 0 ${g.w} ${g.h}`);
  svg.setAttribute('width', String(g.w));
  svg.setAttribute('height', String(g.h));
  svg.innerHTML = g.svg;
  /* 足した節を図の中ほどへ送る */
  const k = T.at.get(nw >= 0 ? nw : t.code[i]);
  if (k !== undefined) {
    const [x, y] = g.at(k);
    b.scrollLeft = x - b.clientWidth / 2;
    b.scrollTop = y - b.clientHeight / 2;
  }
}

/** 項目全体を描く */
export function drawLzw(v: FrameView, i: number, dir: Dir): void {
  const t = dir === 'e' ? v.enc : v.tr,
    clear = 1 << v.m;
  let nx = clear + 2;
  for (let k = i; k >= 0; k--) {
    if (t.code[k] === clear) break;
    if (t.added[k] >= 0) {
      nx = t.added[k] + 1;
      break;
    }
  }
  $('#st-n').textContent = cnt(i);
  $('#st-max').textContent = cnt(t.n - 1);
  $('#st-w').textContent = `${t.width[i]} ビット`;
  /* 次の符号長に上がる大きさまで */
  $('#st-d').textContent = `${nx} / ${Math.min(4096, 1 << t.width[i])}`;
  $('#st-stop').textContent = stopLabel(v.dec.stop);
  drawNow(v, t, i, dir);
  drawGrid(v, t, i, dir);
  drawTree(v, t, i, dir);
}
