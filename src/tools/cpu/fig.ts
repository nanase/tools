/**
 * 値の流れの図: ROM・命令・PC・入力・出力・レジスタ A と B・ALU・C（桁上げ）を 1 本のバスでつなぐ。
 * 机に並べた箱のモデルで、値は 4 個の積み木にして、盆に載せて溝の上を運ぶ（部品は parts.ts、位置は layout.ts）。
 * ROM は 16 行 × 8 ビットのスイッチで、行の右に命令のラベルを出す。広い画面（wide）は ROM を左に、
 * 狭い画面（narrow）はバスを縦にして ROM を図の下に幅いっぱいで置く。
 * 図はビルド時に両方を HTML に出し（figSvg）、見えている方をブラウザで動かす（bindFig）
 */
import { f1, type Pt } from '@lib/gfx/iso';
import { perfNow } from '@lib/num/clock';
import { setText } from '@lib/ui/dom';
import { type Kind, LAYOUTS, type Rect, STUBS, stubPts } from './layout';
import { chip, dec, type Port } from './model';
import {
  box,
  bulb,
  CAL,
  CREAM,
  CTL,
  cell,
  DX,
  DY,
  halo,
  house,
  IO,
  lane,
  line,
  type Mat,
  niche,
  num,
  R,
  range,
  shade,
  T,
  tray,
} from './parts';

export type { Kind };

const SRC_STUB: Partial<Record<Port, string>> = { n: 'n', in: 'in', alu: 'alu', A: 'Ao', B: 'Bo' };
const DST_STUB: Partial<Record<Port, string>> = { A: 'Ai', B: 'Bi', out: 'out', pc: 'pc' };
/** 値の読み出し元・書き込み先のブロック（数は命令のブロック） */
const BLK_OF: Record<Port, string> = { n: 'ir', alu: 'alu', in: 'in', A: 'A', B: 'B', out: 'out', pc: 'pc' };

/** ビット 8 個の x（種類 3・A か B 1・数 4 の間を空ける） */
const bitX = (x: number, pitch: number, gap: number): number[] =>
  range(8).map((j) => x + j * pitch + (j >= 3 ? gap : 0) + (j >= 4 ? gap : 0));
/** 8 ビットの上（下）に付ける組の名前 */
const groups = (xs: readonly number[], y: number): string =>
  T((xs[0] + xs[2]) / 2, y, '種類', 'cp-grp', 'middle') +
  T(xs[3], y, 'A・B', 'cp-grp', 'middle') +
  T((xs[4] + xs[7]) / 2, y, '数', 'cp-grp', 'middle');

/** 入力のスイッチ 1 つの、押せる入れ物 */
const inSw = (i: number, hit: Rect, s: string): string =>
  `<g class="cp-sw" data-inb="${i}" role="switch" tabindex="0" aria-checked="false" aria-label="入力のビット ${3 - i}"><rect class="cpu-hit" x="${f1(hit[0])}" y="${f1(hit[1])}" width="${f1(hit[2])}" height="${f1(hit[3])}" rx="4"/>${s}</g>`;
/** 命令の読み出しの線には、値の流れと違う色のクラスを付ける */
const isFetch = (k: string): string => (k === 'fetch' || k === 'ir' ? ' cp-fw' : '');
/** 矢じり。a は向き [°] */
const head = (x: number, y: number, a: number, k: string, s = 1): string =>
  `<path class="cp-ah${isFetch(k)}" data-k="${k}" transform="translate(${f1(x)} ${f1(y)}) rotate(${f1(a)}) scale(${s})" d="M8 0L-6 -9V9Z"/>`;

/** ROM: 16 行 × 8 ビットの棚。行ごとに番地・ビット・命令の名前とラベルを並べる */
function romSvg(r: Rect, v: boolean): string {
  const [x, y, w] = r,
    xs = bitX(x + (v ? 46 : 48), v ? 22 : 22.5, 7),
    top = y + DY + 32,
    rh = 30,
    tx = xs[7] + 19;
  let s =
    house(r, CTL) +
    T(x + 10, y + DY + 22, 'ROM', 'cp-bt') +
    groups(xs, y + DY + 22) +
    '<g class="cp-romg" role="grid" aria-label="ROM のビット">';
  for (const i of range(16)) {
    const ry = top + i * rh,
      my = ry + rh / 2;
    s += `<g role="row" data-rowg="${i}"><rect class="cp-row" data-row="${i}" x="${x + 4}" y="${f1(ry + 0.5)}" width="${w - DX - 8}" height="${rh - 1}" rx="3"/>`;
    s += `<circle class="cp-edm" data-em="${i}" cx="${x + 10}" cy="${f1(my)}" r="3.5"/>${T(x + (v ? 32 : 33), my + 4.5, i, 'cp-ra', 'end')}`;
    for (const j of range(8))
      s += `<g class="cp-rbx" data-r="${i}" data-j="${j}" role="gridcell" tabindex="${i || j ? -1 : 0}" aria-pressed="false" aria-label="${i} 行目のビット ${7 - j}"><rect class="cpu-hit" x="${f1(xs[j] - 10.5)}" y="${f1(my - 13)}" width="21" height="26" rx="3"/>${niche(xs[j], my, 20, 24, CTL)}${cell(xs[j], my, 20, 24, 'cpu-t-rom')}</g>`;
    s += `<text class="cp-rcn" data-rc="${i}" x="${f1(tx)}" y="${f1(my + 4.5)}" font-size="13"></text><text class="cp-rcc" data-rcc="${i}" x="${f1(v ? tx : x + w - DX - 10)}" y="${f1(my + 4.5)}" text-anchor="${v ? 'start' : 'end'}" font-size="13"></text></g>`;
  }
  return `${s}</g>`;
}

/** 表示だけのビットの棚 */
const shelf = (xs: readonly number[], y: number, w: number, h: number, m: Mat, b: string, cls: string): string =>
  xs.map((c, i) => `${niche(c, y, w, h, m)}<g data-b="${b}" data-i="${i}">${cell(c, y, w, h, cls)}</g>`).join('');

/** 箱 1 つ（題・中身）。v は縦の図、id は電球のにじみの塗り */
function blkSvg(key: string, r: Rect, v: boolean, id: string): string {
  const [x, y, , h] = r,
    /* 正面の幅・中央・上 */
    w = r[2] - DX,
    mx = x + w / 2,
    f = y + DY,
    title = (t: string): string => T(x + 10, f + 22, t, 'cp-bt'),
    xs4 = (pitch: number): number[] => range(4).map((i) => mx + lane(i, 4, pitch));
  let s = '';
  if (key === 'rom') s = romSvg(r, v);
  else if (key === 'A' || key === 'B' || key === 'pc') {
    const m = key === 'pc' ? CTL : CAL;
    s =
      house(r, m) +
      title(key === 'pc' ? 'PC' : v ? `レジスタ ${key}` : key) +
      num(x + w - 40, f + 8, key) +
      shelf(xs4(26), v ? f + 62 : f + 74, 23, v ? 34 : 40, m, key, 'cpu-t-reg');
  } else if (key === 'in') {
    const [cw, ch] = v ? [28, 50] : [34, 72],
      cy = v ? f + 70 : f + 106,
      xs = xs4(v ? 32 : 39);
    s =
      house(r, IO) +
      title('入力') +
      num(x + w - 42, f + 8, 'in') +
      /* 押せる棚には明るい縁を付ける。フォーカスの線が隣の縁に隠れないよう、縁と棚を先に全部描く */
      xs
        .map((c) => R(c - cw / 2 - 2.5, cy - ch / 2 - 2.5, cw + 5, ch + 5, '#a5c9ae', 2) + niche(c, cy, cw, ch, IO))
        .join('') +
      xs
        .map((c, i) => inSw(i, [c - cw / 2 - 2, cy - ch / 2 - 2, cw + 4, ch + 4], cell(c, cy, cw, ch, 'cpu-t-in')))
        .join('');
  } else if (key === 'out') {
    s =
      house(r, IO) +
      title('出力') +
      num(x + w - 42, f + 8, 'out') +
      xs4(v ? 34 : 46)
        .map((c, i) => bulb(c, v ? f + 58 : f + 106, v ? 13 : 18, id, ` data-b="out" data-i="${i}"`))
        .join('');
  } else if (key === 'alu') {
    const cx = v ? x + 88 : mx,
      cy = v ? f + 40 : f + 60;
    s =
      house(r, CAL) +
      title('ALU') +
      `<g transform="translate(${cx} ${cy})">${box(-7, -20, 14, 42, 4, 4, CREAM)}${box(-22, -6, 44, 14, 4, 4, CREAM)}${R(-7, -20, 14, 42, CREAM[0])}</g>` +
      T(v ? x + 30 : cx, v ? f + 62 : y + h - 10, 'A+B', 'cp-sub', 'middle');
  } else if (key === 'c') {
    const lamp = (cx: number, cy: number, rr: number): string => bulb(cx, cy, rr, id, ' data-b="c" data-i="0"');
    s =
      house(r, CAL) +
      (v
        ? T(x + 38, f + 26, 'C 桁上げ', 'cp-bt cpu-bts') + lamp(x + 22, f + 20, 10) + num(x + w - 30, f + 11, 'c', 26)
        : T(mx, f + 21, '桁上げ', 'cp-bt cpu-bts', 'middle') +
          T(x + 10, f + 94, 'C', 'cp-bt') +
          lamp(mx, f + 50, 13) +
          num(x + w - 32, f + 79, 'c', 28));
  } else if (key === 'ir') {
    const xs = v ? bitX(x + 14, 15.4, 4) : bitX(x + 20, 23, 6),
      [cx, cy, cw] = v ? [x + 8, f + 32, w - 16] : [x + 52, f + 10, w - 62];
    /* 名前とラベルは 2 段に分ける（「条件ジャンプ」とラベルを 1 段に並べると重なる） */
    s =
      house(r, CTL) +
      title('命令') +
      box(cx, cy + 3, cw - 3, 50, 3, 3, CREAM) +
      T(cx + 9, cy + 21, '', 'cp-irn', 'start', ' data-v="opn"') +
      T(cx + 9, cy + 43, '', 'cp-irc', 'start', ' data-v="opc"') +
      groups(xs, v ? f + 108 : f + 98) +
      shelf(xs, f + 134, v ? 14 : 21, v ? 20 : 30, CTL, 'ir', 'cpu-t-ir');
  }
  return `<g class="cp-blk" data-blk="${key}">${s}</g>`;
}

/** 図より広いパネルの端まで机を見せるために、左右の外へ描き足す幅 */
const DESK_OUT = 200;
/** 図の SVG（ビルド時に出す。値は空のまま） */
export function figSvg(kind: Kind): string {
  const L = LAYOUTS[kind],
    [x0, y0, vw, vh] = L.vb,
    b = L.bus,
    h = b.d === 'h',
    /* 隠れた図の defs は使えないので、塗りの id を横と縦の図で分ける */
    id = `cpu-halo-${kind}`,
    busD = h ? `M${b.a} ${b.at}H${b.b}` : `M${b.at} ${b.a}V${b.b}`,
    stubs = STUBS.map(([k, src]) => ({ k, src, p: stubPts(L, k, src) })),
    wires = Object.entries(L.wire).map(([k, p]) => ({ k, p })),
    all = [...stubs, ...wires],
    thin = all.map(({ p }) => line(p)).join('');
  let s = `<defs>${halo(id)}</defs><rect class="cpu-desk-side" x="${-DESK_OUT}" y="8" width="${vw + 2 * DESK_OUT}" height="${vh - 8}"/><rect class="cpu-desk" x="${-DESK_OUT}" width="${vw + 2 * DESK_OUT}" height="${vh - 8}"/>`;
  s += Object.values(L.blk).map(shade).join('');
  /* 溝: 手前の縁の明るい線の上に、暗い底を重ねる */
  s += `<path class="cpu-lip" transform="translate(0 2)" d="${thin}"/><path class="cpu-lip cpu-gb" transform="translate(0 2.4)" d="${busD}"/><path class="cpu-groove" d="${thin}"/><path class="cpu-groove cpu-gb" d="${busD}"/>`;
  s += '<path class="cp-wr cp-busl" d=""/>';
  s += all.map(({ k, p }) => `<path class="cp-wr${isFetch(k)}" data-k="${k}" d="${line(p)}"/>`).join('');
  /* バスへの線の矢じり: 読み出し元はバスの手前、書き込み先は箱の手前に置く */
  for (const { k, src, p } of stubs) {
    const [o, q] = p,
      dx = Math.sign(q[0] - o[0]),
      dy = Math.sign(q[1] - o[1]);
    s += head(
      q[0] - dx * (src ? (h ? 0 : 17) : 10),
      q[1] - dy * (src ? (h ? 19 : 0) : 11),
      (Math.atan2(dy, dx) * 180) / Math.PI,
      k,
      h ? 1 : 0.8,
    );
  }
  for (const { k, p } of wires) {
    const q = p[p.length - 1],
      o = p[p.length - 2],
      a = Math.atan2(q[1] - o[1], q[0] - o[0]);
    s += head(q[0] - Math.cos(a) * 9, q[1] - Math.sin(a) * 9, (a * 180) / Math.PI, k, 0.75);
  }
  s += h ? T(b.b, b.at - 16, 'バス', 'cp-busn', 'end') : T(b.at, b.b + 24, 'バス', 'cp-busn', 'middle');
  for (const [k, r] of Object.entries(L.blk)) s += blkSvg(k, r, !h, id);
  /* PC の +1（横の図だけ） */
  if (h) s += T(L.blk.pc[0] + 58, L.blk.pc[1] + DY + 22, '+1', 'cp-inc', 'middle');
  s += `<g class="cp-tag" visibility="hidden"><g transform="translate(0 -8)">${tray('0')}</g></g>`;
  return `<svg class="cp-dp cp-${kind}" data-kind="${kind}" viewBox="${x0} ${y0} ${vw} ${vh}" role="group" aria-label="CPU の値の流れ">${s}</svg>`;
}

/** 図に出す値 */
export interface FigVals {
  pc: number;
  A: number;
  B: number;
  C: number;
  out: number;
  inp: number;
  /** 命令のブロックに出す命令 */
  ir: number;
  rom: readonly number[];
  /** 今の行（青で塗る） */
  row: number;
  /** 書き換えた行と、書き換えた時刻（perfNow） */
  edited: ReadonlyMap<number, number>;
  /** 押して選んだ行（狭い図だけ白い線で囲む。下の大きなスイッチで書く行） */
  sel: number;
}
/** 光る部分: 命令の読み出し・値の読み出し元と書き込み先・ラベルの進み（0〜1、null は出さない）・運ぶ値・ALU・PC の +1 */
export interface Lit {
  fetch?: boolean;
  src?: Port | null;
  dst?: Port | null;
  tag?: number | null;
  val?: number;
  alu?: boolean;
  inc?: boolean;
}

export interface Fig {
  svg: SVGSVGElement;
  update(v: FigVals, lit: Lit): void;
}

/** 書き換えた直後の黄の線を出す時間 [ms] */
const FLASH_MS = 1400;

/** ビルド時に出した図を動かせるようにする */
export function bindFig(svg: SVGSVGElement): Fig {
  const kind = svg.dataset.kind as Kind;
  const L = LAYOUTS[kind];
  const q = <E extends Element>(s: string) => [...svg.querySelectorAll<E>(s)];
  const el = {
    bits: q<SVGElement>('[data-b]'),
    vals: q<SVGTextElement>('[data-v]'),
    blks: Object.fromEntries(q<SVGGElement>('[data-blk]').map((g) => [g.dataset.blk ?? '', g])),
    wires: q<SVGElement>('[data-k]'),
    rows: q<SVGRectElement>('.cp-row'),
    rbx: q<SVGGElement>('.cp-rbx'),
    rcn: q<SVGTextElement>('[data-rc]'),
    rcc: q<SVGTextElement>('[data-rcc]'),
    edm: q<SVGCircleElement>('.cp-edm'),
    sw: q<SVGGElement>('.cp-sw'),
    tag: svg.querySelector('.cp-tag') as SVGGElement,
    tbs: q<SVGGElement>('.cpu-tb'),
    tgd: svg.querySelector('.cp-tgd') as SVGTextElement,
    busl: svg.querySelector('.cp-busl') as SVGPathElement,
  };
  /** 値のラベルの経路（ブロック → バス → ブロック） */
  function path(src: Port, dst: Port): Pt[] {
    const a = stubPts(L, SRC_STUB[src] ?? '', true),
      z = stubPts(L, DST_STUB[dst] ?? '', false);
    return [a[0], a[1], z[0], z[1]];
  }
  function along(p: Pt[], f: number): Pt {
    const seg: number[] = [];
    let tot = 0;
    for (let i = 1; i < p.length; i++) {
      const l = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
      seg.push(l);
      tot += l;
    }
    let d = f * tot;
    for (let i = 0; i < seg.length; i++) {
      if (d <= seg[i] || i === seg.length - 1) {
        const t = seg[i] ? Math.min(1, d / seg[i]) : 0;
        return [p[i][0] + (p[i + 1][0] - p[i][0]) * t, p[i][1] + (p[i + 1][1] - p[i][1]) * t];
      }
      d -= seg[i];
    }
    return p[p.length - 1];
  }
  function update(v: FigVals, lit: Lit): void {
    const val: Record<string, number> = { A: v.A, B: v.B, pc: v.pc, out: v.out, in: v.inp, c: v.C };
    for (const r of el.bits) {
      const k = r.dataset.b ?? '',
        i = Number(r.dataset.i);
      const on = k === 'ir' ? (v.ir >> (7 - i)) & 1 : k === 'c' ? v.C : (val[k] >> (3 - i)) & 1;
      r.classList.toggle('on', !!on);
    }
    const d = dec(v.ir);
    for (const t of el.vals) {
      const k = t.dataset.v ?? '';
      setText(t, k === 'opn' ? d.nm : k === 'opc' ? chip(d) : String(val[k]));
    }
    el.sw.forEach((g, i) => {
      const on = (v.inp >> (3 - i)) & 1;
      g.classList.toggle('on', !!on);
      g.setAttribute('aria-checked', String(!!on));
    });
    const now = perfNow();
    el.rows.forEach((r, i) => {
      r.classList.toggle('cur', i === v.row);
      r.classList.toggle('sel', kind === 'narrow' && i === v.sel);
      r.classList.toggle('flash', now - (v.edited.get(i) ?? -1e9) < FLASH_MS);
    });
    el.edm.forEach((c, i) => {
      c.classList.toggle('on', v.edited.has(i));
    });
    el.rbx.forEach((g, k) => {
      const on = (v.rom[k >> 3] >> (7 - (k & 7))) & 1;
      g.classList.toggle('on', !!on);
      g.setAttribute('aria-pressed', String(!!on));
    });
    el.rcn.forEach((t, i) => {
      const di = dec(v.rom[i]);
      /* 狭い図はラベルだけ（停止はラベルがないので名前） */
      setText(t, kind === 'narrow' && di.k !== 'hlt' ? '' : di.nm);
      setText(el.rcc[i], chip(di));
    });
    /* 光る所 */
    const on = new Set<string>();
    if (lit.fetch) on.add('fetch').add('ir');
    if (lit.alu) on.add('Aalu').add('Balu').add('aluc');
    if (lit.src) on.add(SRC_STUB[lit.src] ?? '');
    if (lit.dst && lit.tag != null && lit.tag > 0.5) on.add(DST_STUB[lit.dst] ?? '');
    for (const w of el.wires) w.classList.toggle('on', on.has(w.dataset.k ?? ''));
    for (const [k, g] of Object.entries(el.blks)) {
      g.classList.toggle(
        'src',
        !!lit.src && (k === BLK_OF[lit.src] || (lit.src === 'alu' && (k === 'A' || k === 'B'))),
      );
      g.classList.toggle('dst', !!lit.dst && k === BLK_OF[lit.dst] && lit.tag != null && lit.tag >= 1);
    }
    el.blks.ir?.classList.toggle('fet', !!lit.fetch);
    el.blks.rom?.classList.toggle('fet', !!lit.fetch);
    svg.querySelector('.cp-inc')?.classList.toggle('on', !!lit.inc);
    /* バスの光る区間とラベル */
    if (lit.src && lit.dst && lit.tag != null) {
      const p = path(lit.src, lit.dst),
        k = L.bus.d === 'h' ? 0 : 1,
        b0 = p[1][k],
        b1 = p[2][k];
      const f = Math.min(1, lit.tag),
        e = b0 + (b1 - b0) * Math.min(1, Math.max(0, (f - 0.15) / 0.7));
      el.busl.setAttribute('d', L.bus.d === 'h' ? `M${b0} ${L.bus.at}H${f1(e)}` : `M${L.bus.at} ${b0}V${f1(e)}`);
      el.busl.classList.add('on');
      const [tx, ty] = along(p, f);
      el.tag.setAttribute('transform', `translate(${f1(tx)} ${f1(ty)})`);
      el.tag.setAttribute('visibility', f < 1 ? 'visible' : 'hidden');
      el.tbs.forEach((t, i) => {
        t.classList.toggle('on', !!(((lit.val ?? 0) >> (3 - i)) & 1));
      });
      setText(el.tgd, String(lit.val ?? 0));
    } else {
      el.busl.classList.remove('on');
      el.tag.setAttribute('visibility', 'hidden');
    }
  }
  return { svg, update };
}
