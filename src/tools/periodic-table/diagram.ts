/**
 * 詳細の状態図: 状態の判定（phaseOf）で 2 px ごとに塗り、蒸気圧・融解曲線・λ 線と三重点・臨界点を重ねる。
 * 欄の状態と同じ関数で塗るので、図と欄が食い違わない
 */
import type { Elem } from './data';
import { sup } from './format';
import { LAMP, LAMT, lpv, phaseOf, type State, tMelt } from './phase';

/**
 * 図の色。図の中の塗りはどの配色でも明るい色なので、図の中の線と文字（ink〜scLine）は明るい配色の値にする。
 * 図の外枠と目盛り（axis・axisInk）だけ配色に従う
 */
export interface Palette {
  /** 図の外枠 */
  axis: string;
  /** 目盛りの文字 */
  axisInk: string;
  ink: string;
  ink2: string;
  ink3: string;
  line2: string;
  surface: string;
  accent: string;
  /** 文字の地（線の上でも読めるように敷く） */
  halo: string;
  /** 相の名前の文字 */
  label: string;
  /** 1 atm の破線 */
  atm: string;
  /** 超臨界流体との境の目安の点線 */
  scLine: string;
  st: Readonly<Record<State, string>>;
  font: string;
}

export interface Diagram {
  cv: HTMLCanvasElement;
  /** 凡例（HTML）。現在の条件の項目は .pt-curL */
  legend: string;
  /** 現在の条件の点を描き直す。図の範囲の外なら端に矢印を描き、true を返す */
  draw(T: number, P: number): boolean;
}

/** #rrggbb・rgb(r,g,b) → [r, g, b] */
function rgbOf(c: string): number[] {
  if (c.startsWith('#')) return [1, 3, 5].map((i) => Number.parseInt(c.slice(i, i + 2), 16));
  return (c.match(/[\d.]+/g) ?? ['0', '0', '0']).slice(0, 3).map(Number);
}

/** 図の範囲 */
export interface Range {
  tmax: number;
  lmin: number;
  lmax: number;
}

function niceCeil(v: number): number {
  const ex = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * ex >= v) return m * ex;
  return 10 * ex;
}
function niceStep(v: number): number {
  const ex = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * ex >= v) return m * ex;
  return 10 * ex;
}

/** ヒ素の臨界温度の目安（図の右端と蒸気圧の曲線の終わり） */
const AS_TC = 1673;

/** 図の範囲: ヘリウムは 0〜6.5 K・10⁻⁴〜10³ atm。ほかは転移の温度の 1.2 倍と三重点の 2 桁下まで */
export function diagramRange(e: Pick<Elem, 'z' | 'ph'>): Range | null {
  const ph = e.ph;
  if (ph.kind === 'none') return null;
  if (ph.kind === 'he') return { tmax: 6.5, lmin: -4, lmax: 3 };
  const m = Math.max(ph.tc ?? 0, ph.tb ?? 0, ph.tt ?? 0, ph.tm ?? 0, ph.sub ?? 0, ph.tcx ?? 0, e.z === 33 ? AS_TC : 0);
  let lmax = 3;
  if (ph.pc && ph.pc > 400) lmax = Math.ceil(Math.log10(ph.pc * 2));
  const lp = ph.pt ? Math.log10(ph.pt) : -3;
  return { tmax: niceCeil(m * 1.2), lmin: Math.max(-12, Math.min(-3, Math.floor(lp) - 2)), lmax };
}

/** 状態図の名前（相の名前） */
function phaseLabels(e: Pick<Elem, 'ph'>): Readonly<Record<State, string>> {
  const ph = e.ph;
  return {
    sol: ph.s8 ? '斜方' : '固体',
    liq: ph.kind === 'he' ? '液体 He I' : '液体',
    sf: '超流動 He II',
    gas: '気体',
    sc: '超臨界流体',
    unk: '不明',
  };
}

export function buildDiagram(e: Elem, C: Palette, dpr: number): Diagram | null {
  const ph = e.ph,
    R = diagramRange(e);
  if (!R) return null;
  const { tmax, lmin, lmax } = R;
  const DPR = Math.max(1, Math.min(3, dpr));
  const CW = 264,
    CH = 204,
    ML = 40,
    MR = 16,
    MT = 8,
    MB = 22,
    PW = CW - ML - MR,
    PH = CH - MT - MB;
  const cv = document.createElement('canvas');
  cv.className = 'pt-fig';
  cv.width = CW * DPR;
  cv.height = CH * DPR;
  cv.setAttribute('role', 'img');
  const X = (T: number) => ML + (T / tmax) * PW,
    Y = (lp: number) => MT + ((lmax - lp) / (lmax - lmin)) * PH;
  const off = document.createElement('canvas');
  off.width = CW * DPR;
  off.height = CH * DPR;
  const o = off.getContext('2d') as CanvasRenderingContext2D;
  o.scale(DPR, DPR);
  /* 塗り（2 px ごと） */
  const GS = 2,
    nx = Math.ceil(PW / GS),
    ny = Math.ceil(PH / GS),
    grid: State[] = new Array(nx * ny);
  /*
   * 超臨界流体は液体とも気体とも区別できず、はっきりした境がない。臨界等温線（液体の側）と臨界等圧線（気体の側）
   * からの距離で、隣の相の色から超臨界流体の色へなめらかに移す
   */
  const hasSc = ph.tc != null && ph.pc != null,
    xc = hasSc ? X(ph.tc ?? 0) : 0,
    yc = hasSc ? Y(Math.log10(ph.pc ?? 1)) : 0,
    rgbSc = rgbOf(C.st.sc),
    rgbL = rgbOf(C.st.liq),
    rgbG = rgbOf(C.st.gas),
    /* 色が変わる部分の幅: 領域が狭くても角では超臨界流体の色になるよう、領域の短いほうの辺の 3/4（8〜44 px） */
    SOFT = Math.max(8, Math.min(44, 0.75 * Math.min(ML + PW - xc, yc - MT)));
  const scColor = (x: number, y: number): string => {
    const dl = Math.max(0, x - xc),
      dg = Math.max(0, yc - y),
      t = dl + dg > 0 ? dl / (dl + dg) : 0.5,
      u = Math.min(1, Math.min(dl, dg) / SOFT),
      f = u * u * (3 - 2 * u);
    return `rgb(${rgbSc.map((c, k) => Math.round((rgbL[k] + (rgbG[k] - rgbL[k]) * t) * (1 - f) + c * f)).join(',')})`;
  };
  for (let j = 0; j < ny; j++) {
    const P = 10 ** (lmax - (((j + 0.5) * GS) / PH) * (lmax - lmin));
    for (let i = 0; i < nx; i++) {
      const T = (((i + 0.5) * GS) / PW) * tmax,
        s = phaseOf(e, T, P);
      grid[j * nx + i] = s;
      o.fillStyle = s === 'sc' && hasSc ? scColor(ML + (i + 0.5) * GS, MT + (j + 0.5) * GS) : C.st[s];
      o.fillRect(ML + i * GS, MT + j * GS, GS, GS);
    }
  }
  /* 相の名前の位置: 境と端から最も遠いところ */
  const dist = new Float32Array(nx * ny).fill(1e9),
    q: number[] = [];
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i,
        s = grid[k];
      const edge =
        i === 0 ||
        j === 0 ||
        i === nx - 1 ||
        j === ny - 1 ||
        grid[k - 1] !== s ||
        grid[k + 1] !== s ||
        grid[k - nx] !== s ||
        grid[k + nx] !== s;
      if (edge) {
        dist[k] = 0;
        q.push(k);
      }
    }
  for (let h = 0; h < q.length; h++) {
    const k = q[h],
      i = k % nx,
      j = (k - i) / nx;
    for (const [di, dj] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const a = i + di,
        b = j + dj;
      if (a < 0 || b < 0 || a >= nx || b >= ny) continue;
      const kk = b * nx + a;
      if (grid[kk] === grid[k] && dist[kk] > dist[k] + 1) {
        dist[kk] = dist[k] + 1;
        q.push(kk);
      }
    }
  }
  const best: Partial<Record<State, { d: number; k: number }>> = {};
  for (let k = 0; k < nx * ny; k++) {
    const s = grid[k],
      b = best[s];
    if (!b || dist[k] > b.d) best[s] = { d: dist[k], k };
  }
  const LBL = phaseLabels(e);
  o.font = `600 11px ${C.font}`;
  o.textAlign = 'center';
  o.textBaseline = 'middle';
  o.fillStyle = C.label;
  for (const [s, b] of Object.entries(best) as [State, { d: number; k: number }][]) {
    if (b.d < 4) continue;
    const i = b.k % nx,
      j = (b.k - i) / nx,
      w = o.measureText(LBL[s]).width;
    o.fillText(
      LBL[s],
      Math.min(ML + PW - w / 2 - 3, Math.max(ML + w / 2 + 3, ML + (i + 0.5) * GS)),
      MT + (j + 0.5) * GS,
    );
  }
  /* 線 */
  o.save();
  o.beginPath();
  o.rect(ML, MT, PW, PH);
  o.clip();
  o.strokeStyle = C.atm;
  o.lineWidth = 1;
  o.setLineDash([2, 3]);
  o.beginPath();
  o.moveTo(ML, Y(0));
  o.lineTo(ML + PW, Y(0));
  o.stroke();
  o.setLineDash([]);
  o.strokeStyle = C.ink2;
  o.lineWidth = 1.4;
  const poly = (pts: [number, number][], dash: boolean): void => {
    if (pts.length < 2) return;
    o.setLineDash(dash ? [4, 3] : []);
    o.beginPath();
    pts.forEach(([x, y], i) => {
      if (i) o.lineTo(x, y);
      else o.moveTo(x, y);
    });
    o.stroke();
    o.setLineDash([]);
  };
  if (ph.knots && (ph.kind === 'he' || ph.kind === 'std')) {
    /* 蒸気圧（昇華圧）の曲線。資料の点の外と推定の曲線は破線 */
    const tEnd = ph.tc ?? (e.z === 33 ? AS_TC : (ph.tcx ?? tmax)),
      seg: [[number, number][], boolean][] = [];
    let cur: [number, number][] = [],
      curDash: boolean | null = null;
    for (let i = 1; i <= 400; i++) {
      const T = (tEnd * i) / 400,
        lp = lpv(ph, T);
      if (lp < lmin - 1) continue;
      const dash = T < (ph.kfrom ?? 0) - 1e-9 || T > (ph.kto ?? Infinity) + 1e-9 || !!ph.curve_est;
      if (curDash !== null && dash !== curDash) {
        seg.push([cur, curDash]);
        cur = [cur[cur.length - 1]];
      }
      curDash = dash;
      cur.push([X(T), Y(lp)]);
    }
    if (cur.length) seg.push([cur, !!curDash]);
    for (const [p, d] of seg) poly(p, d);
  }
  if (ph.kind === 'he') {
    /* 融解曲線（温度の順の表。0.78 K の極小を含む）と λ 線 */
    poly(
      (ph.melt ?? []).map(([P, T]) => [X(T), Y(Math.log10(P))]),
      false,
    );
    o.strokeStyle = C.ink3;
    o.lineWidth = 1.2;
    poly(
      (ph.lam ?? []).map(([P, T]) => [X(T), Y(Math.log10(P))]),
      false,
    );
    o.fillStyle = C.ink2;
    o.font = `10px ${C.font}`;
    o.textAlign = 'right';
    o.textBaseline = 'middle';
    o.fillText('λ線', X(1.93) - 3, Y(Math.log10(12)));
  } else if (ph.kind === 'std') {
    const p0 = Math.max(Math.log10(ph.pt ?? 1e-3), lmin),
      pts: [number, number][] = [];
    for (let i = 0; i <= 120; i++) {
      const lp = p0 + ((lmax - p0) * i) / 120;
      pts.push([X(tMelt(ph, 10 ** lp) ?? 0), Y(lp)]);
    }
    poly(pts, !ph.melt || !!ph.meltLin || e.z === 16);
    if (ph.s8) {
      /* 硫黄: 斜方と単斜の境（目安） */
      o.strokeStyle = C.ink3;
      o.lineWidth = 1;
      const a = ph.s8.tr,
        b = ph.s8.top,
        pa = 10 ** lpv(ph, a),
        pts2: [number, number][] = [];
      for (let i = 0; i <= 40; i++) {
        const T = a + ((b[0] - a) * i) / 40,
          P = pa + ((b[1] - pa) * i) / 40;
        pts2.push([X(T), Y(Math.log10(P))]);
      }
      poly(pts2, true);
    }
  } else if (ph.kind === 'melt') {
    poly(
      [
        [X(ph.tm ?? 0), Y(lmin)],
        [X(ph.tm ?? 0), Y(lmax)],
      ],
      true,
    );
  }
  if (hasSc) {
    /* 超臨界流体との境の目安: 臨界点から上へ臨界等温線、右へ臨界等圧線。固体の領域に入る所で止める */
    const tc = ph.tc ?? 0,
      lpc = Math.log10(ph.pc ?? 1),
      up: [number, number][] = [],
      right: [number, number][] = [];
    for (let i = 0; i <= 120; i++) {
      const lp = lpc + ((lmax - lpc) * i) / 120;
      if (phaseOf(e, tc * 1.0005, 10 ** lp) === 'sol') break;
      up.push([xc, Y(lp)]);
    }
    for (let i = 0; i <= 120; i++) {
      const T = tc + ((tmax - tc) * i) / 120;
      if (phaseOf(e, T, (ph.pc ?? 1) * 1.0005) === 'sol') break;
      right.push([X(T), yc]);
    }
    o.strokeStyle = C.scLine;
    o.lineWidth = 1;
    for (const pts of [up, right]) {
      if (pts.length < 2) continue;
      o.setLineDash([1.5, 3]);
      o.beginPath();
      o.moveTo(pts[0][0], pts[0][1]);
      o.lineTo(pts[pts.length - 1][0], pts[pts.length - 1][1]);
      o.stroke();
    }
    o.setLineDash([]);
  }
  o.restore();
  /* 図の中の文字: 線の上でも読めるよう、薄い地を敷く */
  const label = (t: string, x: number, y: number, align: CanvasTextAlign): void => {
    o.font = `10px ${C.font}`;
    o.textBaseline = 'middle';
    o.textAlign = align;
    const w = o.measureText(t).width,
      l = align === 'left' ? x : align === 'right' ? x - w : x - w / 2;
    o.fillStyle = C.halo;
    o.fillRect(l - 2, y - 6.5, w + 4, 13);
    o.fillStyle = C.ink;
    o.fillText(t, x, y);
  };
  const dot = (T: number, P: number, lab: string, open: boolean, est: boolean, above = false): void => {
    const x = X(T),
      y = Y(Math.log10(P));
    if (x < ML - 1 || x > ML + PW + 1 || y < MT - 1 || y > MT + PH + 1) return;
    o.beginPath();
    o.arc(x, y, 3.2, 0, Math.PI * 2);
    o.fillStyle = open ? C.surface : C.ink;
    o.fill();
    o.strokeStyle = C.ink;
    o.lineWidth = 1.3;
    o.setLineDash(est ? [2, 2] : []);
    o.stroke();
    o.setLineDash([]);
    o.font = `10px ${C.font}`;
    const w = o.measureText(lab).width;
    if (above && x + 6 + w < ML + PW - 2 && y + 16 < MT + PH) {
      /* 臨界点: 右下（気体の側）に空きがあればそこへ */
      label(lab, x + 6, y + 10, 'left');
      return;
    }
    const right = x < ML + PW - 60,
      up = above ? y > MT + 10 : y > MT + PH - 10;
    label(lab, x + (right ? 6 : -6), y + (up ? -9 : 9), right ? 'left' : 'right');
  };
  if (ph.kind === 'std' && ph.tt) dot(ph.tt, ph.pt ?? 1, ph.tpcalc ? '三重点（計算）' : '三重点', false, !!ph.tpcalc);
  if (ph.tc != null && ph.pc != null) dot(ph.tc, ph.pc, ph.tce ? '臨界点（推定）' : '臨界点', true, !!ph.tce, true);
  if (ph.kind === 'he') dot(LAMT, LAMP, 'λ点', false, false);
  if (ph.s8 && ph.tt) {
    /* 硫黄: 斜方と単斜の境と融解曲線のあいだの細い単斜の領域を、引き出し線で示す */
    const T = (ph.s8.tr + ph.tt) / 2 + 3,
      x = X(T),
      y = Y(1),
      lx = x + 34,
      ly = Y(1) - 26;
    o.strokeStyle = C.ink;
    o.lineWidth = 1;
    o.beginPath();
    o.moveTo(x, y);
    o.lineTo(lx - 2, ly + 4);
    o.stroke();
    o.beginPath();
    o.arc(x, y, 1.8, 0, Math.PI * 2);
    o.fillStyle = C.ink;
    o.fill();
    label('単斜', lx, ly, 'left');
  }
  /* 軸（図の外の目盛りの文字は配色に従う） */
  o.strokeStyle = C.axis;
  o.lineWidth = 1;
  o.strokeRect(ML + 0.5, MT + 0.5, PW - 1, PH - 1);
  o.fillStyle = C.axisInk;
  o.font = `10px ${C.font}`;
  o.textBaseline = 'middle';
  o.textAlign = 'center';
  const step = niceStep(tmax / 5);
  for (let T = 0; T <= tmax + 1e-9; T += step) {
    const x = X(T);
    o.fillRect(x, MT + PH, 1, 3);
    o.fillText(String(+T.toFixed(2)), x, MT + PH + 11);
  }
  o.textAlign = 'left';
  o.fillText('温度 K', 1, MT + PH + 11);
  const dstep = lmax - lmin > 9 ? 3 : lmax - lmin > 7 ? 2 : 1;
  o.textAlign = 'right';
  for (let lp = Math.ceil(lmin); lp <= lmax; lp++) {
    if ((lp - lmax) % dstep !== 0 && lp !== 0) continue;
    const y = Y(lp);
    o.fillRect(ML - 3, y, 3, 1);
    o.fillText(lp === 0 ? '1 atm' : `10${sup(lp)}`, ML - 5, y);
  }
  cv.setAttribute(
    'aria-label',
    `${e.ja}の状態図。横軸は温度 0〜${tmax} K、縦軸は圧力 10${sup(lmin)}〜10${sup(lmax)} atm の対数`,
  );
  const ctx = cv.getContext('2d') as CanvasRenderingContext2D;
  /* 凡例 */
  const present = new Set(grid);
  const legend =
    (['sol', 'liq', 'sf', 'gas', 'sc'] as const)
      .filter((s) => present.has(s))
      .map((s) =>
        s === 'sc' && hasSc
          ? `<span><i class="pt-scg" style="background:linear-gradient(90deg,${scColor(xc + 1, yc - 1)},${C.st.sc})"></i>${LBL[s]}</span>`
          : `<span><i style="background:${C.st[s]}"></i>${LBL[s]}</span>`,
      )
      .join('') +
    '<span><i class="pt-ln"></i>資料に基づく補間</span><span><i class="pt-ln pt-d"></i>近似・外挿</span><span><i class="pt-cd"></i><b class="pt-curL">現在の条件</b></span>' +
    (e.z === 15 ? '<span class="pt-fn">図は白リン</span>' : '') +
    (ph.vert ? '<span class="pt-fn">融解曲線は垂直と近似</span>' : '') +
    (ph.meltLin ? '<span class="pt-fn">融解曲線は 1 atm の傾きから外挿</span>' : '') +
    (hasSc && present.has('sc')
      ? '<span class="pt-fn">超臨界流体と液体・気体のあいだに明確な境はない（点線は臨界温度・臨界圧力）</span>'
      : '');
  return {
    cv,
    legend,
    draw(T, P) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, cv.width, cv.height);
      ctx.drawImage(off, 0, 0);
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      const lp = Math.log10(P);
      let x = X(T),
        y = Y(lp);
      const out = x > ML + PW || y < MT || y > MT + PH;
      x = Math.min(ML + PW, Math.max(ML, x));
      y = Math.min(MT + PH, Math.max(MT, y));
      ctx.fillStyle = C.accent;
      ctx.strokeStyle = C.accent;
      if (!out) {
        ctx.beginPath();
        ctx.arc(x, y, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(x, y, 7.5, 0, Math.PI * 2);
        ctx.lineWidth = 1.5;
        ctx.stroke();
      } else {
        /* 図の外: 端に矢印 */
        const dx = X(T) > ML + PW ? 1 : 0,
          dy = Y(lp) < MT ? -1 : Y(lp) > MT + PH ? 1 : 0,
          n = Math.hypot(dx, dy) || 1,
          ux = dx / n,
          uy = dy / n;
        ctx.beginPath();
        ctx.moveTo(x + ux, y + uy);
        ctx.lineTo(x - ux * 9 - uy * 5, y - uy * 9 + ux * 5);
        ctx.lineTo(x - ux * 9 + uy * 5, y - uy * 9 - ux * 5);
        ctx.closePath();
        ctx.fill();
      }
      return out;
    },
  };
}
