/** リレーで作る論理回路の図（展開接続図・入力の行・タイミングチャート・しくみの小さな図） */
import { CHART_LW, CHART_RV, chartCursor, chartGrid, chartWidth, timingChart } from '@lib/logic/timing-chart';
import { esc } from '@lib/ui/dom';
import { type Def, lbOf } from './circuits';
import { type Circuit, type Contacts, IN_COL, IN_ROW, type Pt, RELAY_BOX } from './net';
import { battery, blade, button, cable, coil, DEFS, lamp, relay, terminal, toggle } from './parts';

const rd = (v: number): number => Math.round(v * 10) / 10;

/** 配線 */
const wire = (d: string, attr = ''): string => `<path class="w"${attr} d="${d}"/>`;
const poly = (pts: readonly Pt[]): string => `M${pts.map((p) => p.join(' ')).join('L')}`;

/** 接点の名前。動作で開く側（b）は上線を付ける */
const cname = (t: string, x: number, y: number, cls: string, ov: boolean, anchor = 'middle'): string =>
  `<text x="${x}" y="${y}" class="${cls}${ov ? ' ov' : ''}" text-anchor="${anchor}">${esc(t)}</text>`;

/** 入力の行（スイッチ・押しボタン。リレーの入力はスイッチから右のリレーのコイルへの線も） */
function inputs(def: Def, cols: number): string {
  const [, , w, h] = RELAY_BOX;
  let s = '';
  def.ins.forEach((q, i) => {
    s += `<g transform="translate(${18 + (i % cols) * IN_COL} ${Math.floor(i / cols) * IN_ROW})">`;
    if (q.kind === 'push')
      s += `<g class="pkey" data-key="${q.id}" tabindex="0" role="button" aria-pressed="false" aria-label="${esc(q.lb)}（押している間だけ閉じる）">${button(q)}</g><text x="34" y="86" class="kn2" text-anchor="middle">${esc(q.lb)}</text>`;
    else {
      if (q.kind === 'rel') s += cable(q.id);
      s += `<g class="skey" data-key="${q.id}" tabindex="0" role="switch" aria-checked="false" aria-label="${esc(q.lb)}">${toggle(q)}</g>`;
      if (q.kind === 'rel')
        s += `${relay(140 - w, 4, q.id)}<text x="${140 - w / 2}" y="${h + 20}" class="mlb" text-anchor="middle">リレー ${esc(q.rn ?? q.lb)}</text>`;
    }
    s += '</g>';
  });
  return s;
}

/**
 * 回路の図。下から、入力の行・配線・粒の層（pts）・接点と負荷・接点の上の粒の層（pts2）・つながる点・電池。
 * 刃は太く、粒を下に通すと途切れて見えるので、接点を通る粒だけ刃の上に流す
 */
export function circuitSvg(def: Def, G: Circuit): string {
  /* 1.08 倍を下限に、小さい回路は大きく見せる。幅 600・高さ 740 を超えない範囲で 1.5 倍まで（リレーを縦に積む回路は画面に収まらなくなる） */
  const mw = Math.round(G.W * Math.max(1.08, Math.min(1.5, 600 / G.W, 740 / G.H)));
  let s = `<svg viewBox="0 0 ${G.W} ${G.H}" class="ry-ckt" role="group" aria-label="${esc(def.name)}の回路" style="max-width:${mw}px"><defs>${DEFS}</defs>`;
  s += inputs(def, G.cols);
  for (const d of G.D) {
    if (d.k === 'w') s += wire(poly(d.pts), ` data-w="${d.e}"`);
    else if (d.k === 'txt') s += `<text x="${d.x}" y="${d.y}" class="mlb" text-anchor="middle">${esc(d.t)}</text>`;
    else if (d.k === 'c')
      s += `<g data-ew="${d.e}">${wire(`M${d.x} ${d.y}H${d.x + 8}M${d.x + 48} ${d.y}H${d.x + 56}`)}</g>`;
    else if (d.k === 'load') {
      const { x, y, ld } = d,
        [l, q] = ld.kind === 'lamp' ? [16, 40] : [13, 43];
      s += `<g data-ew="${d.e}">${wire(`M${x} ${y}H${x + l}M${x + q} ${y}H${x + 56}`)}`;
      if (ld.kind === 'coilC')
        s += `<g class="capg">${wire(`M${x + 2} ${y}V${y + 50}H${x + 25}M${x + 31} ${y + 50}H${x + 54}V${y}`)}<path d="M${x + 25} ${y + 40}V${y + 60}M${x + 31} ${y + 40}V${y + 60}" class="bp"/><text x="${x + 28}" y="${y + 76}" class="nm" text-anchor="middle">C</text></g>`;
      s += '</g>';
    }
  }
  s += '<g class="pts"></g>';
  for (const d of G.D) {
    if (d.k === 'c') {
      const { x, y, r, t } = d;
      s += `<g class="cnt" data-e="${d.e}">${terminal(x + 8, y, true)}${terminal(x + 48, y, false)}<g class="blade" transform="translate(${x + 8} ${y})">${blade(41)}</g>${cname(lbOf(def, r), x + 28, y - 21, 'cref', t === 'b')}</g>`;
    } else if (d.k === 'cc') {
      const { com, st, cr } = d,
        nm = lbOf(def, d.r);
      /* 端子の名前は共通の端子と反対の側に。復帰でつながる側（b）は上線 */
      const sd = com[0] < st[0] ? 1 : -1,
        an = sd > 0 ? 'start' : 'end';
      s += `<g class="ccn" data-cc="${d.eb}">${terminal(...com, true)}${terminal(...st, false)}${terminal(...cr, false)}<g class="blade" transform="translate(${com[0]} ${com[1]})">${blade(44)}</g>${cname(nm, st[0] + 4 * sd, st[1] - 5, 'cref2', true, an)}${cname(nm, cr[0] + 4 * sd, cr[1] - 5, 'cref2', false, an)}</g>`;
    } else if (d.k === 'load') {
      const { x, y, ld } = d;
      if (ld.kind === 'lamp')
        s += `<g class="ldg" data-ld="${d.e}">${lamp(x + 28, y)}<text x="${x + 28}" y="${y - 21}" class="lref" text-anchor="middle">${esc(ld.lb)}</text></g>`;
      else {
        /* 線の上にコイルの記号、その真上にリレーの絵 */
        s += `<g class="ldg" data-ld="${d.e}">`;
        if (ld.kind === 'coilC')
          s += `<circle cx="${x + 2}" cy="${y}" r="3.5" class="jn"/><circle cx="${x + 54}" cy="${y}" r="3.5" class="jn"/>`;
        s += `${coil(x, y, esc(ld.id))}${relay(x + RELAY_BOX[0], y + RELAY_BOX[1], ld.id)}</g>`;
      }
    }
  }
  s += '<g class="pts2"></g>';
  for (const [x, y] of G.J) s += `<circle cx="${x}" cy="${y}" r="3.5" class="jn"/>`;
  for (const [x, y] of G.O) s += `<circle cx="${x}" cy="${y}" r="4" class="op"/>`;
  G.L.forEach(([i, j], k) => {
    const [a, b] = linkEnds(G.D[i], G.D[j], REST);
    s += `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" class="lk" data-lk="${k}"/>`;
  });
  return `${s}<g class="bat">${battery(...G.bat)}</g></svg>`;
}

/** 切り替えの接点の刃を、軸から先へ向ける。左向きの刃は上下を返し、厚みの暗い面を下に保つ */
export function aimBlade(g: Element, com: Pt, tip: Pt): void {
  const dx = tip[0] - com[0],
    dy = tip[1] - com[1];
  g.setAttribute(
    'transform',
    `translate(${com[0]} ${com[1]}) rotate(${rd((Math.atan2(dy, dx) * 180) / Math.PI)})${dx < 0 ? ' scale(1 -1)' : ''}`,
  );
  const len = rd(Math.hypot(dx, dy)).toFixed(1);
  for (const l of g.children) l.setAttribute('x2', len);
}

/** 動いていないリレーの接点 */
const REST: Contacts = () => ({ a: false, b: true, x: 0 });

/** 同じリレーの接点をつなぐ点線の両端。上は刃の中ほど。下の接点の上に名前があれば、名前に重ねずその上で止める */
export function linkEnds(a: Circuit['D'][number], b: Circuit['D'][number], cs: Contacts): [Pt, Pt] {
  const p = bladeMid(a, cs);
  return [p, b.k === 'c' ? [p[0], b.y - 38] : bladeMid(b, cs)];
}

/** 刃の中ほど */
function bladeMid(d: Circuit['D'][number], cs: Contacts): Pt {
  if (d.k === 'c') {
    const r = cs(d.r),
      an = (bladeAngle(d.t, d.t === 'a' ? r.a : r.b, r.x) * Math.PI) / 180;
    return [rd(d.x + 8 + 20.5 * Math.cos(an)), rd(d.y + 20.5 * Math.sin(an))];
  }
  if (d.k === 'cc') {
    const r = cs(d.r),
      [tx, ty] = ccTip(d, r.a, r.b, r.x);
    return [rd((d.com[0] + tx) / 2), rd((d.com[1] + ty) / 2)];
  }
  return [0, 0];
}

/**
 * 電流の粒の通り道: 辺の添字と、u から v への折れ線。負荷は部品の中を通さず、左右の線だけ。
 * コンデンサ付きのコイルは、コンデンサの枝（cap、充電の向き）と、放電でも電流が通るコイルの左右の線（coil）を足す
 */
export interface FlowRun {
  e: number;
  pts: readonly Pt[];
  cap?: string;
  coil?: string;
}
export function flowRuns(G: Circuit): FlowRun[] {
  const out: FlowRun[] = [];
  const seg = (e: number, x0: number, x1: number, y: number) =>
    out.push({
      e,
      pts: [
        [x0, y],
        [x1, y],
      ],
    });
  for (const d of G.D) {
    if (d.k === 'w') out.push({ e: d.e, pts: d.pts });
    else if (d.k === 'c') seg(d.e, d.x, d.x + 56, d.y);
    else if (d.k === 'cc') {
      out.push({ e: d.eb, pts: [d.com, d.st] });
      out.push({ e: d.ea, pts: [d.com, d.cr] });
    } else if (d.k === 'load') {
      const { x, y, ld } = d;
      if (ld.kind === 'coilC') {
        /* コンデンサの枝が分かれる点（x + 2 と x + 54）の内側だけ。放電の電流はこの内側を回る */
        out.push({
          e: d.e,
          coil: ld.id,
          pts: [
            [x + 2, y],
            [x + 13, y],
          ],
        });
        out.push({
          e: d.e,
          coil: ld.id,
          pts: [
            [x + 43, y],
            [x + 54, y],
          ],
        });
        out.push({
          e: -1,
          cap: ld.id,
          pts: [
            [x + 2, y],
            [x + 2, y + 50],
            [x + 25, y + 50],
          ],
        });
        out.push({
          e: -1,
          cap: ld.id,
          pts: [
            [x + 31, y + 50],
            [x + 54, y + 50],
            [x + 54, y],
          ],
        });
        continue;
      }
      const [l, r] = ld.kind === 'lamp' ? [16, 40] : [13, 43];
      seg(d.e, x, x + l, y);
      seg(d.e, x + r, x + 56, y);
    }
  }
  return out;
}

/** 凡例: その回路にある接点の種類と、点線・つながらない端・電流 */
export function legendHtml(def: Def, G: Circuit): string {
  const name = (t: 'a' | 'b'): string | null => {
    const d = G.D.find((x) => (x.k === 'c' && x.t === t) || x.k === 'cc');
    return d && (d.k === 'c' || d.k === 'cc') ? lbOf(def, d.r) : null;
  };
  const a = name('a'),
    b = name('b');
  let s = '';
  if (a) s += `<span class="stag"><b>${esc(a)}</b>動作で閉じる接点</span>`;
  if (b) s += `<span class="stag"><b class="ov">${esc(b)}</b>動作で開く接点</span>`;
  if (G.L.length) s += '<span class="stag"><i class="sw ry-lk"></i>一緒に動く接点</span>';
  if (G.O.length) s += '<span class="stag"><i class="ry-op"></i>どこにもつながらない端</span>';
  return `${s}<span class="stag"><i class="sw ry-sw"></i>電流</span>`;
}

/** 刃の先（c 接点）。u は 0 で復帰の端子、1 で動作の端子。どちらにも触れない間は少し手前で止める */
export function ccTip(d: { com: Pt; st: Pt; cr: Pt }, a: boolean, b: boolean, x: number): Pt {
  const u = a ? 1 : b ? 0 : Math.min(0.85, Math.max(0.15, x));
  const tx = d.st[0] + (d.cr[0] - d.st[0]) * u,
    ty = d.st[1] + (d.cr[1] - d.st[1]) * u;
  const sh = a || b ? 1 : 0.8;
  return [rd(d.com[0] + (tx - d.com[0]) * sh), rd(d.com[1] + (ty - d.com[1]) * sh)];
}
/** a・b 接点の刃の角度。閉じていれば 0、開いていれば跳ね上がる */
export function bladeAngle(t: 'a' | 'b', closed: boolean, x: number): number {
  if (closed) return 0;
  const ang = t === 'a' ? -18 * (1 - x) : -18 * x;
  return rd(Math.min(ang, -5));
}

/** タイミングチャートの行: 名前・値の列・色の種類 */
export interface ChartRow {
  lb: string;
  k: 'in' | 'rel' | 'out';
  /** [時刻 ms, 値] の変化の並び（古い順） */
  ev: readonly (readonly [number, number])[];
}
/** 直近 win ms のタイミングチャート。now が右端 */
export function chartSvg(rows: readonly ChartRow[], now: number, win: number, w: number): string {
  const W = chartWidth(w),
    xe = W - CHART_RV - 6,
    X = (t: number) => rd(CHART_LW + ((t - (now - win)) / win) * (xe - CHART_LW));
  return timingChart({
    rows,
    W,
    rh: 24,
    xe,
    head: (b) => {
      let s = '';
      for (let k = 0; k <= win / 1000; k += 2) {
        const sec = k - win / 1000;
        s += chartGrid(b, X(now - win + k * 1000), sec ? `−${-sec}` : '今');
      }
      return `${s}<text class="ca" x="${CHART_LW - 7}" y="${b.H - 4}" text-anchor="end">秒</text>`;
    },
    tail: chartCursor,
    label: (r) => esc(r.lb),
    wave: (r, { yh, yl }) => {
      /* 窓の左端より前の最後の値から始める */
      let v = 0,
        i = 0;
      while (i < r.ev.length && r.ev[i][0] <= now - win) v = r.ev[i++][1];
      let d = `M${CHART_LW} ${v ? yh : yl}`;
      for (; i < r.ev.length; i++) {
        const [t, nv] = r.ev[i];
        if (nv === v) continue;
        d += `H${X(t)}V${nv ? yh : yl}`;
        v = nv;
      }
      return `<path class="cw ${r.k}" d="${d}H${xe}"/>`;
    },
    /* 値は最後の記録の値（0 の記録しかなければ 0） */
    value: (r) => String(r.ev.length ? r.ev[r.ev.length - 1][1] : 0),
  });
}
