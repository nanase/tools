/**
 * ブロックプログラムの絵（HTML と SVG の文字列）。ブロック・分かれ目のめぐる矢印・アイコン・課題の文の小さな絵。
 * 色は style.css の変数（--bp-*）で決め、ここには書かない。DOM には触れない
 */
import { boxName, D, DIR_NAMES, isBox, NOTE_NAMES, nameOf, num, swSeq, V } from './model';

const ICONS = {
  start:
    '<circle cx="12" cy="12" r="8.6" stroke-width="2.6"/><circle cx="12" cy="12" r="4.2" fill="currentColor" stroke="none"/>',
  play: '<path d="M6 4L20 12 6 20Z" fill="currentColor" stroke="none"/>',
  pause: '<path d="M8 5V19M16 5V19" stroke-width="4"/>',
  stop: '<rect x="5" y="5" width="14" height="14" rx="2" fill="currentColor" stroke="none"/>',
  step: '<path d="M4 5L15 12 4 19Z" fill="currentColor" stroke="none"/><path d="M19 5V19" stroke-width="3"/>',
  undo: '<path d="M9 5L3 11 9 17M3 11H14A6 6 0 0 1 20 17V19"/>',
  reset: '<path d="M4 12A8 8 0 1 0 7 5.8M4 3V8H9"/>',
  trash: '<path d="M4 7H20M9 7V4H15V7M6 7L7 20H17L18 7M10 11V16M14 11V16"/>',
  box: '<path d="M3 7L12 2 21 7V17L12 22 3 17ZM3 7L12 12 21 7M12 12V22M7.5 4.5L16.5 9.5"/>',
  open: '<path d="M3 9L12 4 21 9V17L12 22 3 17ZM3 9L12 14 21 9M12 14V22M3 9L1 5 10 0.5 12 4M21 9L23 5 14 0.5 12 4"/>',
  down: '<path d="M5 9L12 16 19 9"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  ear: '<path d="M4 14V11A8 8 0 0 1 20 11V14M4 13H7V20H5Q3 20 3 18V15Q3 13 4 13ZM20 13H17V20H19Q21 20 21 18V15Q21 13 20 13Z"/>',
  check: '<path d="M4 12L10 18 20 6"/>',
  flag: '<path d="M5 22V3" stroke-width="2.4"/><path d="M5.6 3.6H20V14H5.6Z" fill="none" stroke-width="1.6"/><path d="M5.6 3.6H10.4V8.8H5.6ZM15.2 3.6H20V8.8H15.2ZM10.4 8.8H15.2V14H10.4Z" fill="currentColor" stroke="none"/>',
  arrow: '<path d="M4 12H19M13 6L19 12 13 18" stroke-width="2.6"/>',
  close: '<path d="M6 6L18 18M18 6L6 18" stroke-width="2.2"/>',
} as const;
export type IconId = keyof typeof ICONS;

/** アイコン。rot は 90 度の回数 */
export function icon(id: IconId, rot = 0): string {
  return `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"${rot ? ` style="transform:rotate(${rot * 90}deg)"` : ''}>${ICONS[id]}</svg>`;
}

/** 四分休符 */
export const REST_ICON =
  '<svg aria-hidden="true" viewBox="0 0 16 30"><path fill="currentColor" d="M5.2 1.2 12.6 10.2C9.8 12.4 9 14.8 10.6 17.4L13.4 21.6C10.4 20.2 7.4 20.9 7.6 23.6 7.8 25.6 9.2 27.2 10.6 28.4 6.6 27.6 3.6 25 4 22.2 4.4 19.6 7 18.6 9.6 19.2L4.2 12.6C6.8 10.6 7.6 7.8 6.2 4.6Z"/></svg>';

const f1 = (v: number): number => Math.round(v * 10) / 10;

/* ---------- 分かれ目: めぐる矢印 ---------- */

/** 分かれ目の出口の三角。ほかのブロックの出口（.bp-arr）と同じ大きさと位置 */
const SX: readonly (readonly [string, string, string])[] = [
  ['0 0 7 10', 'M0 0L7 5L0 10Z', 'M.8 1.4L5.6 5L.8 8.6Z'],
  ['0 0 10 7', 'M0 0H10L5 7Z', 'M1.4 .8H8.6L5 5.6Z'],
  ['0 0 7 10', 'M7 0L0 5L7 10Z', 'M6.2 1.4L1.4 5L6.2 8.6Z'],
  ['0 0 10 7', 'M0 7H10L5 0Z', 'M1.4 6.2H8.6L5 1.4Z'],
];
function swExit(d: number, st: 'rest' | 'next' | 'taken'): string {
  const [vb, solid, hollow] = SX[d];
  return `<svg class="bp-sx bp-sx${d} bp-x${st}" viewBox="${vb}" preserveAspectRatio="none" aria-hidden="true"><path d="${st === 'rest' ? hollow : solid}"/></svg>`;
}

/** 矢印（軸と頭）。cls は色の class（bp-l1 は濃い色、bp-l2 は地の色） */
function swArrow(cx: number, cy: number, d: number, len: number, w: number, cls: string): string {
  const [vx, vy] = V[d],
    px = -vy,
    py = vx;
  const head = w * 1.75,
    hw = w * 1.45;
  const tx = cx + (vx * len) / 2,
    ty = cy + (vy * len) / 2,
    bx = tx - vx * head,
    by = ty - vy * head,
    sx = cx - (vx * len) / 2,
    sy = cy - (vy * len) / 2;
  return (
    `<line class="${cls}" x1="${f1(sx)}" y1="${f1(sy)}" x2="${f1(bx + vx)}" y2="${f1(by + vy)}" stroke-width="${w}" stroke-linecap="round"/>` +
    `<polygon class="${cls}" points="${f1(tx)},${f1(ty)} ${f1(bx + px * hw)},${f1(by + py * hw)} ${f1(bx - px * hw)},${f1(by - py * hw)}" stroke-width="${f1(w * 0.4)}" stroke-linejoin="round"/>`
  );
}
/** 小さい形の矢印: 三角だけ */
function swTri(cx: number, cy: number, d: number, s: number, cls: string): string {
  const [vx, vy] = V[d],
    px = -vy,
    py = vx,
    h = s / 2;
  return `<polygon class="${cls} bp-nost" points="${f1(cx + vx * h)},${f1(cy + vy * h)} ${f1(cx - vx * h + px * h * 0.95)},${f1(cy - vy * h + py * h * 0.95)} ${f1(cx - vx * h - px * h * 0.95)},${f1(cy - vy * h - py * h * 0.95)}"/>`;
}

type SwForm = 'full' | 'sm' | 'row' | 'xs';
interface SwGeom {
  B?: number;
  cx?: number;
  cy?: number;
  S: number;
  g: number;
  ry: number;
  rr: number;
  row: boolean;
  aw?: number;
  rw?: number;
  tri?: boolean;
  x0?: number;
  x1?: number;
  nobig?: boolean;
  bar?: boolean;
}
/**
 * 大きさごとの形。full は 62 px 以上、sm は 38〜62 px（列のマスにも矢印）、row は 30〜38 px と吹き出しの中
 * （大きい矢印をやめ、矢印の列だけで幅を使う）、xs は課題の文の中（30 px 未満）。
 * 大きい矢印と列は内側へ詰め、出口の三角と重ならないようにする
 */
const SWV: Record<SwForm, SwGeom> = {
  full: { B: 38, cx: 50, cy: 34, S: 18, g: 3, ry: 68, rr: 3.5, row: true, aw: 6.5, rw: 2.6 },
  sm: { B: 36, cx: 50, cy: 37.5, S: 21, g: 2, ry: 69, rr: 4, row: true, aw: 6.5, rw: 3.4 },
  row: { S: 28, g: 3, ry: 50, rr: 4, row: true, tri: true, x0: 17, x1: 83, nobig: true },
  xs: { B: 60, cx: 50, cy: 33, S: 17, g: 4, ry: 75, rr: 3, row: false, aw: 11, bar: true },
};

let swUid = 0;

/**
 * 分かれ目の絵 1 つ。seq は矢印の並び、cur は次に使う矢印、prev は前に使った矢印、taken は今通った向き。
 * sel があるときは丸いメニューの中心で、大きい矢印は選んでいる矢印にし、黒いマスは出さない。
 * anim のとき（通った直後）は、各マスの矢印をその場に置いたまま、黒い地だけを前のマスから次のマスへ動かす
 */
function swArt(
  v: SwForm,
  seq: number[],
  cur: number,
  prev: number,
  taken: number,
  sel: number | null,
  anim: boolean,
): string {
  const G = SWV[v],
    N = seq.length,
    menu = sel != null;
  const S = G.x0 != null && G.x1 != null ? Math.min(G.S, (G.x1 - G.x0 - (N - 1) * G.g) / N) : G.S;
  const rowW = N * S + (N - 1) * G.g,
    rx = (j: number): number => f1(50 - rowW / 2 + j * (S + G.g));
  const h = G.bar ? S * 0.62 : S;
  const sw = v === 'full' ? 1.5 : 2.2;
  const box = (j: number, on: boolean, cls = '', st = ''): string =>
    `<rect class="${on ? 'bp-s1' : 'bp-bx0'}${cls ? ` ${cls}` : ''}"${st ? ` style="${st}"` : ''} x="${rx(j)}" y="${f1(G.ry - h / 2)}" width="${f1(S)}" height="${f1(h)}" rx="${G.rr}" stroke-width="${sw}"/>`;
  const arrow = (j: number, cls: string): string =>
    !G.row
      ? ''
      : G.tri
        ? swTri(rx(j) + S / 2, G.ry, seq[j], S * 0.64, cls)
        : swArrow(f1(rx(j) + S / 2), G.ry, seq[j], S * 0.66, G.rw ?? 3, cls);
  let s = '';
  if (anim) {
    /* 白いマスと濃い矢印を並べ、その上を黒い地が動く。黒い地の上だけ矢印を白く描く */
    const wrap = cur < prev;
    const cls = `bp-swm${wrap ? ' bp-wrap' : ''}`;
    const st = `--dx:${f1(rx(prev) - rx(cur))}px;--dr:${f1(50 + rowW / 2 + 2 - rx(cur))}px;--dl:${f1(50 - rowW / 2 - S - 2 - rx(cur))}px`;
    const id = `bp-swc${++swUid}`;
    seq.forEach((_, j) => {
      s += box(j, false) + arrow(j, 'bp-l1');
    });
    s += box(cur, true, cls, st);
    if (G.row) {
      s += `<clipPath id="${id}">${box(cur, true, cls, st)}</clipPath><g clip-path="url(#${id})">`;
      seq.forEach((_, j) => {
        s += arrow(j, 'bp-l2');
      });
      s += '</g>';
    }
  } else {
    seq.forEach((_, j) => {
      const on = j === cur && !menu;
      s += box(j, on) + arrow(j, on ? 'bp-l2' : 'bp-l1');
    });
  }
  if (sel != null)
    s += `<rect class="bp-ring" x="${f1(rx(sel) - 3)}" y="${f1(G.ry - h / 2 - 3)}" width="${f1(S + 6)}" height="${f1(h + 6)}" rx="${G.rr + 1.5}" stroke-width="3"/>`;
  /* 上の大きいマス: 次に使う矢印（メニューの中では選んでいる矢印） */
  if (!G.nobig && G.B != null && G.cx != null && G.cy != null && G.aw != null) {
    const { B, cx, cy, aw } = G;
    const big = (d: number, cls = '', st = ''): string =>
      `<g${cls ? ` class="${cls}"` : ''}${st ? ` style="${st}"` : ''}><rect class="bp-f1" x="${cx - B / 2}" y="${cy - B / 2}" width="${B}" height="${B}" rx="${v === 'full' ? 6 : 7}"/>${swArrow(cx, cy, d, B * 0.62, aw, 'bp-l2')}</g>`;
    if (anim) {
      s += big(seq[prev], 'bp-swfly', `--dx:${V[taken][0] * 30}px;--dy:${V[taken][1] * 30}px`);
      s += big(seq[cur], 'bp-swpop', `transform-origin:${cx}px ${cy}px`);
    } else s += big(seq[sel ?? cur]);
  }
  return `<svg class="bp-art bp-v-${v}" viewBox="0 0 100 100" aria-hidden="true">${s}</svg>`;
}

/**
 * 通るときの動きの条件。client.ts が書き換える。ok は新しい歩に進んだ直後の描画か、limit は次の歩までの待ち [ms]、
 * speed は速さの 1 拍 [ms]、reduced は動きを減らす設定
 */
export const swCtx = { ok: false, limit: Number.POSITIVE_INFINITY, speed: 525, reduced: false };

export interface TileOpts {
  /** 今通って出た向き（-1 は通っていない） */
  used?: number;
  /** この盤で通った回数（分かれ目） */
  passes?: number;
  /** 足す class */
  cls?: string;
  /** 足す style */
  style?: string;
  /** 中を実行している箱（開いた箱のアイコンにする） */
  open?: boolean;
  /** 丸いメニューの中心で選んでいる矢印 */
  sel?: number | null;
}

/** 分かれ目のブロック。通った直後は、次の矢印へ移る動きを付ける */
export function swTile(x: string, o: TileOpts = {}): string {
  const used = o.used ?? -1,
    passes = o.passes ?? 0,
    sel = o.sel ?? null;
  const seq = swSeq(x),
    N = seq.length;
  const live = used >= 0;
  const cur = passes % N,
    prev = (passes - 1 + N) % N;
  let t = Math.round(Math.min(360, Math.max(140, swCtx.speed * 0.6)));
  if (swCtx.limit - 20 < t) t = Math.round(swCtx.limit - 20);
  const anim = live && passes > 0 && !swCtx.reduced && sel == null && swCtx.ok && t >= 90;
  const nextD = seq[sel ?? cur];
  const st = (d: number): 'rest' | 'next' | 'taken' => (live && d === used ? 'taken' : d === nextD ? 'next' : 'rest');
  let h = '';
  for (const v of ['full', 'sm', 'row', 'xs'] as const) h += swArt(v, seq, cur, prev, used, sel, anim);
  for (const d of [...new Set(seq)]) h += swExit(d, st(d));
  return `<span class="bp-tile bp-cY bp-sw${anim ? ' bp-anim' : ''}${o.cls ? ` ${o.cls}` : ''}" style="--swt:${t}ms${o.style ? `;${o.style}` : ''}"><span class="bp-swbox">${h}</span></span>`;
}

/** ブロック 1 つ */
export function tile(x: string, o: TileOpts = {}): string {
  const c = x[0];
  if (c === 'Y') return swTile(x, o);
  const box = isBox(c);
  const glyph =
    c === 'S'
      ? icon('start')
      : c === 'E'
        ? icon('flag')
        : box
          ? icon(o.open ? 'open' : 'box') + boxName(num(c))
          : c === '0'
            ? REST_ICON
            : NOTE_NAMES[Number(c)];
  const n = D.indexOf(x[1]);
  const cls = `bp-tile ${box ? 'bp-cbox bp-box' : `bp-c${c}`}${o.cls ? ` ${o.cls}` : ''}`;
  return `<span class="${cls}"${o.style ? ` style="${o.style}"` : ''}><span class="bp-glyph">${glyph}</span>${x[1] ? `<i class="bp-arr bp-a${n}${n === o.used ? ' bp-used' : ''}"></i>` : ''}</span>`;
}

/** 課題の文。{c} をブロック c の小さな絵にする */
export const hintHTML = (s: string): string =>
  s.replace(
    /\{(\w)\}/g,
    (_, c: string) =>
      `<span class="bp-inl" role="img" aria-label="${nameOf(c)}">${tile(c === 'E' ? 'E' : c === 'Y' ? 'Y>v' : c)}</span>`,
  );

/** 丸いメニューの矢印の行: 矢印を順に並べたボタン。押すとその矢印を選ぶ。端に「−」「＋」と消去 */
export function swRowHTML(x: string, sel: number, bs: number, ps: number): string {
  const q = swSeq(x),
    N = q.length;
  let h = `<button type="button" class="bp-pr bp-pm" data-act="pminus" aria-label="矢印を減らす"${N <= 2 ? ' disabled' : ''} style="--s:${ps}px">−</button>`;
  q.forEach((d, j) => {
    h += `<button type="button" class="bp-pr bp-pa${j === sel ? ' on' : ''}" data-act="pselect" data-i="${j}" aria-label="${j + 1} つ目、${DIR_NAMES[d]}" aria-pressed="${j === sel}" style="--s:${bs}px">${icon('arrow', d)}<span class="bp-pn">${j + 1}</span></button>`;
  });
  h += `<button type="button" class="bp-pr bp-pp" data-act="pplus" aria-label="矢印を足す"${N >= 4 ? ' disabled' : ''} style="--s:${ps}px">+</button>`;
  h += `<button type="button" class="bp-pr bp-pdel" data-act="pdel" aria-label="消去" style="--s:${ps}px">${icon('trash')}</button>`;
  return h;
}
