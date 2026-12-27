/**
 * 周期性の図: 原子番号の順に、状態（温度の対数のバー）・分類（行）・数値の性質（点と線）を並べる。SVG の中身の文字列を作る
 */
import type { Elem } from './data';
import { REAL } from './elements';
import { fmtP, fmtT, fmtTick } from './format';
import { catOf, type Mode, modeText, modeVal, NA, type NumMode, numOf, ST_HEX, STAB } from './modes';
import { estData, estWord, isEst, ST_JA, type State, stateName, stateSegs } from './phase';

/** 図の座標（viewBox は VB） */
export const PX0 = 108,
  PX1 = 1106,
  PY0 = 16,
  PY1 = 224,
  VB = [1114, 290] as const,
  BWID = (PX1 - PX0) / 118;
const xOf = (z: number) => PX0 + (z - 0.5) * BWID;
/** 周期の終わりの原子番号 */
const ENDS = [2, 10, 18, 36, 54, 86, 118];

export interface PerState {
  mode: Mode;
  T: number;
  P: number;
  hi: string;
  hiName: string;
  hover: number | null;
  sel: number | null;
  /** 元素の今の状態 */
  stOf(e: Elem): State;
  hiMatch(e: Elem): boolean;
  /** 明るい配色の色を、今の配色の色に直す */
  tone(c: string): string;
}

/** 原子番号の行のポインターの位置 → 原子番号 */
export function zAtX(x: number): number | null {
  const z = Math.floor((x - PX0) / BWID) + 1;
  return z >= 1 && z <= 118 ? z : null;
}

/** 状態のバーのキャッシュ: 圧力と温度が変わるまで使い回す */
const SEG: { P: number | null; T: number | null; v: Map<number, [number, number, State][]> } = {
  P: null,
  T: null,
  v: new Map(),
};
function segsFor(e: Elem, P: number, T: number): [number, number, State][] {
  if (SEG.P !== P || SEG.T !== T) {
    SEG.P = P;
    SEG.T = T;
    SEG.v.clear();
  }
  let s = SEG.v.get(e.z);
  if (!s) {
    s = stateSegs(e, P, T);
    SEG.v.set(e.z, s);
  }
  return s;
}

/** 図の範囲の外にある値: 端に三角を置き、文で示す */
function outMark(x: number, y: number, dir: number, label: string): string {
  const s = dir < 0 ? -1 : 1;
  return (
    `<path d="M${(x - 5).toFixed(1)} ${(y - s * 6).toFixed(1)} L${(x + 5).toFixed(1)} ${(y - s * 6).toFixed(1)} L${x.toFixed(1)} ${y.toFixed(1)}Z" class="pt-ink"/>` +
    `<text x="${(x - 9).toFixed(1)}" y="${(y - s + (s < 0 ? 9 : -2)).toFixed(1)}" text-anchor="end" class="pt-now">${label}</text>`
  );
}
const tempLine = (y: number, lab: string) =>
  `<line class="pt-tl" x1="${PX0}" x2="${PX1}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}"/><text x="${PX1}" y="${(y - 5).toFixed(1)}" text-anchor="end" class="pt-now">${lab}</text>`;

function frameAxes(S: PerState): string {
  let h = '',
    prev = 0;
  ENDS.forEach((z, i) => {
    const x0 = PX0 + prev * BWID,
      x1 = PX0 + z * BWID,
      w = (x1 - x0).toFixed(1);
    if (i % 2 === 1) h += `<rect class="pt-pband" x="${x0.toFixed(1)}" y="${PY0}" width="${w}" height="${PY1 - PY0}"/>`;
    if (S.hi === `p${i + 1}`)
      h += `<rect class="pt-hband" x="${x0.toFixed(1)}" y="${PY0}" width="${w}" height="${PY1 - PY0}"/>`;
    h += `<text class="pt-pl" x="${((x0 + x1) / 2).toFixed(1)}" y="${PY1 + 32}" text-anchor="middle">${i === 0 ? '1' : `第 ${i + 1} 周期`}</text>`;
    if (z < 118) h += `<line class="pt-sep" x1="${x1.toFixed(1)}" x2="${x1.toFixed(1)}" y1="${PY0}" y2="${PY1 + 22}"/>`;
    prev = z;
  });
  for (const z of [1, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 118])
    h += `<text x="${xOf(z).toFixed(1)}" y="${PY1 + 14}" text-anchor="middle">${z}</text>`;
  h += `<text x="${(PX0 + PX1) / 2}" y="${PY1 + 50}" text-anchor="middle" class="pt-pl">原子番号</text>`;
  if (S.hover && S.hover <= 118)
    h += `<rect class="pt-hv" x="${(PX0 + (S.hover - 1) * BWID).toFixed(1)}" y="${PY0}" width="${BWID.toFixed(2)}" height="${PY1 - PY0}"/>`;
  return h;
}
function frameTop(S: PerState): string {
  let h = `<line x1="${PX0}" x2="${PX1}" y1="${PY1}" y2="${PY1}" class="pt-axis"/>`;
  if (S.sel && S.sel <= 118) {
    const x = xOf(S.sel);
    h += `<path d="M${(x - 4).toFixed(1)} ${PY0 - 12} L${(x + 4).toFixed(1)} ${PY0 - 12} L${x.toFixed(1)} ${PY0 - 5}Z" class="pt-acc"/>`;
  }
  return h;
}

const HATCH_KEY = '<span class="pt-chip pt-hatch"></span>';

/** 図の中身・凡例・見出しの文（ホバー中は元素の値） */
export function drawPer(S: PerState): { svg: string; key: string; head: string } {
  const m = S.mode,
    on = (e: Elem) => !S.hi || S.hiMatch(e),
    grpHi = !!S.hi && S.hi[0] !== 'p',
    fd = (e: Elem) => (on(e) ? '' : ' pt-faded');
  let h = frameAxes(S),
    key = '';
  const C = catOf(m),
    sp = numOf(m);
  if (m === 'state') {
    /* 現在の圧力で、温度を 1〜10000 K の対数で縦にとり、元素ごとの状態を塗る */
    const Y = (lt: number) => PY1 - (lt / 4) * (PY1 - PY0);
    for (let lt = 0; lt <= 4; lt++) {
      const y = Y(lt);
      h += `<line class="pt-grid" x1="${PX0}" x2="${PX1}" y1="${y}" y2="${y}"/><text x="${PX0 - 6}" y="${y + 3.5}" text-anchor="end">${[1, 10, 100, 1000, '1万'][lt]}</text>`;
    }
    h += `<text x="${PX0 - 6}" y="9" text-anchor="end">K</text>`;
    for (const e of REAL) {
      const x = PX0 + (e.z - 1) * BWID + 0.6,
        w = BWID - 1.2;
      let g = `<g class="${fd(e)}">`;
      for (const [t0, t1, st] of segsFor(e, S.P, S.T)) {
        const y0 = Y(Math.log10(t0)),
          y1 = Y(Math.log10(t1));
        g += `<rect x="${x.toFixed(1)}" y="${y1.toFixed(2)}" width="${w.toFixed(2)}" height="${Math.max(0, y0 - y1).toFixed(2)}" fill="${S.tone(ST_HEX[st])}"/>`;
      }
      if (estData(e))
        g += `<rect x="${x.toFixed(1)}" y="${PY0}" width="${w.toFixed(2)}" height="${PY1 - PY0}" fill="url(#pt-hz)" opacity=".5"/>`;
      h += `${g}</g>`;
    }
    const lab = `現在の温度 ${fmtT(S.T)} K`;
    if (S.T < 1) h += outMark(PX1 - 4, PY1, 1, `${lab}（範囲外）`);
    else if (S.T > 1e4) h += outMark(PX1 - 4, PY0, -1, `${lab}（範囲外）`);
    else h += tempLine(Y(Math.log10(S.T)), lab);
    key = `${(['sol', 'liq', 'sf', 'gas', 'sc', 'unk'] as const)
      .map(
        (s) =>
          `<span class="pt-it"><span class="pt-chip" style="background:${S.tone(ST_HEX[s])}"></span>${ST_JA[s]}</span>`,
      )
      .join('')}<span class="pt-it">${HATCH_KEY}推定・予測</span>`;
  } else if (C) {
    const items = C.items.filter(([c]) => REAL.some((e) => C.get(e) === c)),
      rows: (readonly [string | null, string, string])[] = [...items, [null, '不明', NA]],
      rh = (PY1 - PY0) / rows.length,
      sz = Math.min(rh - 3, 13);
    rows.forEach(([, n], i) => {
      const yc = PY0 + (i + 0.5) * rh;
      h += `<line class="pt-grid" x1="${PX0}" x2="${PX1}" y1="${yc.toFixed(1)}" y2="${yc.toFixed(1)}" opacity=".6"/><text class="pt-rl" x="${PX0 - 8}" y="${(yc + 4).toFixed(1)}" text-anchor="end">${n}</text>`;
    });
    for (const e of REAL) {
      const v = C.get(e),
        i = v == null ? rows.length - 1 : rows.findIndex((r) => r[0] === v),
        yc = PY0 + (i + 0.5) * rh,
        x = PX0 + (e.z - 1) * BWID + 0.8,
        w = BWID - 1.6;
      h +=
        `<g class="${fd(e)}"><rect x="${x.toFixed(1)}" y="${(yc - sz / 2).toFixed(1)}" width="${w.toFixed(2)}" height="${sz}" rx="1.5" fill="${S.tone(rows[i][2])}" class="pt-cbox"/>` +
        (C.est?.(e)
          ? `<rect x="${x.toFixed(1)}" y="${(yc - sz / 2).toFixed(1)}" width="${w.toFixed(2)}" height="${sz}" fill="url(#pt-hz)"/>`
          : '') +
        '</g>';
    }
    key = `<span class="pt-it">${HATCH_KEY}予測</span>`;
  } else if (sp) {
    const r = numPart(S, sp, grpHi, fd);
    h += r.svg;
    key = r.key;
  }
  if (S.hi === 'p8' || S.hi === 'bg') key += '<span class="pt-it">未発見の元素は図に含まない</span>';
  h += frameTop(S);
  const hz = [S.hover, S.sel].find((z) => z && z <= 118);
  let head: string;
  if (hz) {
    const e = REAL[hz - 1],
      st = S.stOf(e);
    head = `No. ${String(hz).padStart(3, '0')} <b>${e.ja} ${e.s}</b> ${
      m === 'state' ? stateName(e, st, S.T, S.P) + (isEst(e, st) ? `（${estWord(e.z)}）` : '') : modeText(e, m, st)
    }`;
  } else {
    const title =
      m === 'state'
        ? `現在の圧力 ${fmtP(S.P)} での状態（縦は温度の対数）`
        : C
          ? C.name
          : `${sp?.name}（${sp?.unit}${sp?.sc === 'log' ? '・対数' : ''}）`;
    head = title + (S.hi ? `・${S.hiName}` : '');
  }
  return { svg: h, key, head };
}

function numPart(S: PerState, sp: NumMode, grpHi: boolean, fd: (e: Elem) => string): { svg: string; key: string } {
  const m = S.mode;
  const tr = sp.sc === 'log' ? Math.log10 : (x: number) => x,
    lo = tr(sp.lo),
    hi = tr(sp.hi),
    top = sp.stab ? 18 : 0;
  const Y = (v: number): number => {
    if (sp.year && v < 0) return PY1 - 7;
    const t = Math.min(1, Math.max(0, sp.tf ? sp.tf(v) : (tr(v) - lo) / (hi - lo)));
    return PY1 - t * (PY1 - PY0 - 8 - top) - (sp.year ? 16 : 0) * (1 - t);
  };
  let h = '';
  sp.tk.forEach((v, i) => {
    const y = Y(v);
    h += `<line class="pt-grid" x1="${PX0}" x2="${PX1}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}"/><text x="${PX0 - 6}" y="${(y + 3.5).toFixed(1)}" text-anchor="end">${sp.tkl?.[i] ?? fmtTick(v)}</text>`;
  });
  if (sp.stab)
    h += `<text x="${PX0 - 6}" y="${PY0 + 8}" text-anchor="end" class="pt-rl">安定</text><line class="pt-sep" x1="${PX0}" x2="${PX1}" y1="${PY0 + 14}" y2="${PY0 + 14}"/>`;
  if (sp.year)
    h += `<text x="${PX0 - 6}" y="${PY1 - 4}" text-anchor="end" class="pt-rl">古代</text><line class="pt-sep" x1="${PX0}" x2="${PX1}" y1="${PY1 - 12}" y2="${PY1 - 12}"/>`;
  if (sp.lo < 0 && sp.hi > 0) {
    const y = Y(0);
    h += `<line x1="${PX0}" x2="${PX1}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" class="pt-axis"/>`;
  }
  if (!sp.tkl) h += `<text x="${PX0 - 6}" y="9" text-anchor="end">${sp.unit}</text>`;
  /* 周期の中で隣どうしを線で結ぶ */
  if (!sp.year) {
    let d = '',
      pen = false;
    for (const e of REAL) {
      const v = sp.get(e);
      if (v == null || ENDS.includes(e.z - 1)) pen = false;
      if (v == null) continue;
      d += `${pen ? 'L' : 'M'}${xOf(e.z).toFixed(1)} ${Y(v).toFixed(1)}`;
      pen = true;
    }
    h += `<path class="pt-ln${S.hi ? ' pt-faded' : ''}" d="${d}"/>`;
  }
  const mem = grpHi ? REAL.filter((e) => S.hiMatch(e) && sp.get(e) != null) : [];
  if (mem.length > 1 && mem.length <= 20)
    h += `<path class="pt-hl" d="${mem.map((e, i) => `${i ? 'L' : 'M'}${xOf(e.z).toFixed(1)} ${Y(sp.get(e) as number).toFixed(1)}`).join('')}"/>`;
  let nSub = 0;
  for (const e of REAL) {
    const v = sp.get(e),
      x = xOf(e.z);
    if (v == null) {
      if (sp.stab?.(e)) {
        h += `<rect class="${fd(e)}" x="${(x - 2.6).toFixed(1)}" y="${PY0 + 2}" width="5.2" height="8" rx="1" fill="${S.tone(STAB)}"/>`;
        continue;
      }
      if (sp.sub?.(e) && e.sb != null) {
        /* 1 atm で昇華する元素は昇華点に三角 */
        nSub++;
        const y = Y(e.sb);
        h += `<path class="pt-dot pt-e pt-solid${fd(e)}" d="M${x.toFixed(1)} ${(y - 3.6).toFixed(1)} L${(x + 3.4).toFixed(1)} ${(y + 2.6).toFixed(1)} L${(x - 3.4).toFixed(1)} ${(y + 2.6).toFixed(1)}Z"/>`;
        continue;
      }
      if (sp.none?.(e)) continue;
      h += `<line class="pt-na${fd(e)}" x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${PY1 - 5}" y2="${PY1}"/>`;
      continue;
    }
    const est = !!sp.est?.(e),
      r = modeVal(e, m, S.stOf(e));
    h += `<circle class="pt-dot${est ? ' pt-e' : ''}${fd(e)}" cx="${x.toFixed(1)}" cy="${Y(v).toFixed(1)}" r="3.1"${est ? '' : ` fill="${S.tone(r.bg)}"`}/>`;
  }
  if (mem.length && mem.length <= 20) {
    /* 元素記号: 上、だめなら下に置き、どちらも重なるときは省く（ホバーで読める） */
    const boxes: [number, number, number, number][] = [];
    const hit = (b: [number, number, number, number]) =>
      boxes.some((c) => b[0] < c[1] && b[1] > c[0] && b[2] < c[3] && b[3] > c[2]);
    for (const e of mem) {
      const x = xOf(e.z),
        y = Y(sp.get(e) as number),
        w = e.s.length * 7.6 + 3;
      for (const yy of [y - 7, y + 15]) {
        const bx: [number, number, number, number] = [x - w / 2, x + w / 2, yy - 10, yy + 2];
        if (hit(bx) || yy < PY0 - 4 || yy > PY1 - 2) continue;
        boxes.push(bx);
        h += `<text class="pt-hs" x="${x.toFixed(1)}" y="${yy.toFixed(1)}" text-anchor="middle">${e.s}</text>`;
        break;
      }
    }
  }
  if (m === 'm' || m === 'bp') {
    const lab = `現在の温度 ${fmtT(S.T)} K`;
    if (S.T > sp.hi) h += outMark(PX1 - 4, PY0, -1, `${lab}（範囲外）`);
    else h += tempLine(Y(S.T), lab);
  }
  const key =
    (nSub
      ? '<span class="pt-it"><svg width="10" height="10" aria-hidden="true"><path d="M5 1L9.2 9H.8Z" class="pt-tri"/></svg>1 atm で昇華（昇華点）</span>'
      : '') +
    '<span class="pt-it"><i class="pt-e"></i>推定・予測</span><span class="pt-it"><i class="pt-n"></i>不明</span>';
  return { svg: h, key };
}
