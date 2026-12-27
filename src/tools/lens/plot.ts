/**
 * 図の SVG（DOM に依存しない文字列）: レンズの断面と光線、スポットダイアグラムと収差の曲線
 */

import { hexToLinear } from '@lib/gfx/color';
import { LD, SPECTRAL } from '@lib/optics/glass';
import { niceStep } from '@lib/plot/axis';
import { distCurve, fieldCurve, type Spot, sphCurve } from './analysis';
import { aimChief, fieldU, HALF_DIAG, objRay, type State, traceFwd } from './optics';
import { type Beam, type InsetView, profile, type SecLight } from './section-light';

const n1 = (x: number) => x.toFixed(1);
export const num = (v: number) => {
  const s = Number(v.toPrecision(3)).toString();
  return s.replace(/^-/, '−');
};

/* ---------- レンズの断面と光線 ---------- */
/** 断面図の全体（上の top までがレンズ、その下にセンサの付近の拡大図） */
export const SEC = { w: 400, h: 300, top: 200 } as const;
/** 拡大図の位置と大きさ。wide は中心だけのときの幅 */
const INS = { y: 216, x: 10, w: 186, wide: 380, h: 64, gap: 8 } as const;

export interface SecIn {
  st: State;
  ideal: boolean;
  /** 可視光の連続スペクトルで描く（false は d 線だけ） */
  spec: boolean;
  /** ガラスの面での反射を描く */
  refl: boolean;
  /** 写真の隅へ向かう光も描く（false は中心へ向かう光だけ） */
  corner: boolean;
  /** 収差なしの薄いレンズの像距離・物体距離（0 は無限遠）・半径 */
  si: number;
  so: number;
  a: number;
}

/**
 * センサの付近の光線（子午面の直線）: センサの面での高さ y と傾き dy/dz、波長の番号（FIT の順）、
 * 瞳の中心を通る光線か
 */
interface Line {
  y: number;
  s: number;
  w: number;
  c: boolean;
}
/** 拡大図の 1 つ: 光線、輝線ごとのマーク（中心はピントの位置 z、隅はセンサの上の高さ y。w は SPECTRAL の番号、
   d 線だけなら -1）、縦の中心 */
interface Inset {
  lines: Line[];
  marks: { w: number; v: number }[];
  yc: number;
}

/** マークを付ける波長: [記号, 波長, 番号] */
const waves = (spec: boolean): [string, number, number][] =>
  spec ? SPECTRAL.map(([n, l], i) => [n, l, i]) : [['d', LD, -1]];
const wcls = (w: number) => (w < 0 ? '' : ` s-${SPECTRAL[w][0]}`);
/** 拡大図の範囲を決める光線の波長 [µm]（可視光の両端とその間） */
const FIT = Array.from({ length: 7 }, (_, i) => 0.4 + 0.05 * i);
const fitWaves = (spec: boolean): readonly number[] => (spec ? FIT : [LD]);
/** d 線だけのときの光束の色（軸上・隅）。図の地はテーマによらず黒なので、暗いテーマの CH1・CH2 の色 */
const BEAM = [hexToLinear('#f2c230'), hexToLinear('#52c4dd')] as const;
/** 拡大図の範囲を決める光線の数（瞳の端から端まで。奇数にして瞳の中心を通る光線を含める） */
const NR = 41;
const fanAt = (j: number) => (2 * j) / (NR - 1) - 1;

export function sectionSvg(p: SecIn): { svg: string; label: string; light: SecLight } {
  const { st } = p,
    s = st.sys.s;
  const zEnd = st.zs,
    zLen = zEnd;
  const ymax = Math.max(...s.map((x) => x.sd), HALF_DIAG) * 1.08;
  const z0 = -0.28 * zLen,
    z1 = zEnd + 0.03 * zLen;
  const k = Math.min((SEC.w - 16) / (z1 - z0), (SEC.top - 16) / (2 * ymax));
  const ox = (SEC.w - (z1 - z0) * k) / 2 - z0 * k,
    oy = SEC.top / 2;
  const X = (z: number) => n1(ox + z * k),
    Y = (y: number) => n1(oy - y * k);
  let g = `<path class="mp-div" d="M0 ${SEC.top}H${SEC.w}"/><path class="ls-ax" d="M4 ${oy}H${SEC.w - 4}"/>`;
  if (!p.ideal) {
    /* レンズ（ガラスの区間ごと） */
    const pf = profile(st);
    for (let i = 0; i < s.length - 1; i++) {
      const a = s[i],
        b = s[i + 1];
      if (a.stop || a.m.nd === 1) continue;
      const e = Math.max(a.sd, b.stop ? 0 : b.sd);
      const pts: string[] = [];
      for (let j = 0; j <= 40; j++) {
        const y = -e + (2 * e * j) / 40;
        pts.push(`${X(pf.z(i, y))} ${Y(y)}`);
      }
      for (let j = 40; j >= 0; j--) {
        const y = -e + (2 * e * j) / 40;
        pts.push(`${X(pf.z(i + 1, y))} ${Y(y)}`);
      }
      g += `<path class="ls-g ${a.m.vd < 50 ? 'fl' : 'cr'}" d="M${pts.join('L')}Z"/>`;
    }
    /* 絞り: 今の開きと、開放の開き（破線） */
    const zs = s[st.sys.si].z,
      r = st.rs,
      R = pf.edge[st.sys.si];
    g += `<path class="ls-stop" d="M${X(zs)} ${Y(r)}V${Y(R)}M${X(zs)} ${Y(-r)}V${Y(-R)}"/>`;
  } else {
    const zl = st.zs - p.si;
    g += `<path class="ls-ideal" d="M${X(zl)} ${Y(p.a * 1.15)}V${Y(-p.a * 1.15)}"/>`;
    g += `<path class="ls-ideal-h" d="M${X(zl)} ${Y(p.a * 1.15)}l-4 6h8zM${X(zl)} ${Y(-p.a * 1.15)}l-4 -6h8z"/>`;
  }
  /* センサ（対角の長さ） */
  g += `<path class="ls-sen" d="M${X(st.zs)} ${Y(HALF_DIAG)}V${Y(-HALF_DIAG)}"/>`;
  /* 光: 軸上の光束（ピントの面の中心から）と、選んでいれば隅（対角の端）へ向かう光束。光線は SVG ではなく光として
     canvas に描く（section-light.ts） */
  const spec = p.spec && !p.ideal,
    fields = p.corner ? [0, HALF_DIAG] : [0],
    beams: Beam[] = fields.map((h, b) => {
      const u = fieldU(st, h);
      return { u, yc: h && !p.ideal ? aimChief(st, u, LD) : 0, h, rgb: BEAM[b] };
    });
  const insets: InsetView[] = [];
  /* センサの付近の拡大図（中心・隅） */
  const cap: string[] = [];
  fields.forEach((h, i) => {
    const r = insetSvg(p, insetOf(p, h, spec), i, i ? '隅の像の付近' : '中心の像の付近');
    g += r.svg;
    cap.push(r.label);
    insets.push(r.view);
  });
  const nl = s.filter((x, i) => !x.stop && x.m.nd !== 1 && i < s.length - 1).length;
  const how = p.ideal ? '' : spec ? `可視光（400〜700 nm）の光として` : 'd 線で';
  const label = `${p.ideal ? '収差なしの薄いレンズ' : `${st.sys.rx.name}（レンズは ${nl} 枚）`}と光線の断面図。${p.corner ? '軸上の光束と、像の隅へ向かう光束' : '軸上の光束'}を${how}描く。下はセンサの付近の拡大図: ${cap.join('。')}`;
  const light: SecLight = {
    w: SEC.w,
    h: SEC.h,
    top: SEC.top,
    ox,
    oy,
    k,
    st,
    ideal: p.ideal ? { si: p.si, so: p.so, a: p.a } : null,
    spec,
    refl: p.refl,
    hs: HALF_DIAG,
    beams,
    insets,
  };
  return { svg: g, label, light };
}

/** 拡大図の光線（センサの面での直線）と、波長ごとのマーク */
function insetOf(p: SecIn, h: number, spec: boolean): Inset {
  const { st } = p;
  const lines: Line[] = [],
    marks: Inset['marks'] = [];
  if (p.ideal) {
    for (let j = 0; j < NR; j++) lines.push({ y: h, s: (h - fanAt(j) * p.a) / p.si, w: 0, c: fanAt(j) === 0 });
    return { lines, marks, yc: h };
  }
  const u = fieldU(st, h),
    yc0 = h ? aimChief(st, u, LD) : 0;
  const ray = (py: number, l: number): Omit<Line, 'w' | 'c'> | null => {
    const r = objRay(st, u, 0, py * st.rep, yc0);
    return traceFwd(st, r, l) < 0 && r.dz > 0 ? { y: r.y, s: r.dy / r.dz } : null;
  };
  let yc = h;
  fitWaves(spec).forEach((l, w) => {
    for (let j = 0; j < NR; j++) {
      const ln = ray(fanAt(j), l);
      if (ln) lines.push({ ...ln, w, c: fanAt(j) === 0 });
    }
  });
  for (const [, l, w] of waves(spec)) {
    if (h) {
      /* 隅: 波長ごとの主光線がセンサに当たる高さ（倍率色収差） */
      const c = ray(0, l);
      if (c) {
        marks.push({ w, v: c.y });
        if (l === LD) yc = c.y;
      }
    } else {
      /* 中心: 瞳の中心の近くの光線が光軸を横切る位置（波長ごとの近軸のピント） */
      const c = ray(0.05, l);
      if (c && c.s !== 0) marks.push({ w, v: st.zs - c.y / c.s });
    }
  }
  return { lines, marks, yc };
}

function insetSvg(p: SecIn, t: Inset, i: number, title: string): { svg: string; label: string; view: InsetView } {
  const { st } = p;
  const w = p.corner ? INS.w : INS.wide,
    x0 = INS.x + i * (w + INS.gap),
    y0 = INS.y,
    f = st.sys.f;
  /* 横（z）の範囲: 光線が光軸（隅は同じ波長の主光線）と交わる位置と、波長ごとのピントが収まる幅 */
  let mz = 0;
  for (const l of t.lines) {
    const ref = i ? t.lines.find((m) => m.c && m.w === l.w) : { y: 0, s: 0 };
    if (ref && l.s !== ref.s) mz = Math.max(mz, Math.min(Math.abs((l.y - ref.y) / (l.s - ref.s)), 0.2 * f));
  }
  if (!i) for (const m of t.marks) mz = Math.max(mz, Math.abs(m.v - st.zs));
  const Lz = niceStep(Math.max(mz * 1.25, 4e-4 * f, 1e-3));
  /* 縦（y）の範囲: 窓の両端での光線の広がり */
  let my = 0;
  for (const l of t.lines) for (const dz of [-Lz, Lz]) my = Math.max(my, Math.abs(l.y + l.s * dz - t.yc));
  if (i) for (const m of t.marks) my = Math.max(my, Math.abs(m.v - t.yc) * 1.3);
  const Ly = niceStep(Math.max(my * 1.05, 1e-4));
  const X = (z: number) => x0 + ((z - st.zs + Lz) / (2 * Lz)) * w,
    Y = (y: number) => y0 + INS.h / 2 - ((y - t.yc) / Ly) * (INS.h / 2);
  const cx = x0 + w / 2;
  let g = `<text class="ab-t" x="${x0}" y="${y0 - 3.5}">${title}</text>`;
  g += `<rect class="gb" x="${x0}" y="${y0}" width="${w}" height="${INS.h}"/>`;
  g += `<clipPath id="ls-clip${i}"><rect x="${x0}" y="${y0}" width="${w}" height="${INS.h}"/></clipPath><g clip-path="url(#ls-clip${i})">`;
  if (!i) g += `<path class="ls-ax" d="M${x0} ${n1(Y(0))}H${x0 + w}"/>`;
  g += `<path class="ls-sen-i" d="M${n1(cx)} ${y0}V${y0 + INS.h}"/>`;
  /* 光の明るさは、窓の左端での光束の高さと、レンズを通り抜ける光線の割合で決める */
  const mid = Math.floor(fitWaves(p.spec && !p.ideal).length / 2),
    left = t.lines.filter((l) => l.w === mid).map((l) => Y(l.y - l.s * Lz)),
    span = left.length > 1 ? Math.max(...left) - Math.min(...left) : 0,
    amp = (Math.max(1, span) * NR) / Math.max(1, left.length);
  /* 波長ごとのマーク（中心は光軸の上のピントの位置、隅はセンサの上の高さ）と、重ならない所に波長 [nm]（間隔はスマホの大きい字で決める） */
  const at = (v: number) => (i ? Y(v) : X(v));
  const ms = [...t.marks].sort((a, b) => at(a.v) - at(b.v));
  /* マークがほぼ 1 か所に重なるときは、どの波長か読めないので波長を書かない */
  const gap = i ? 13 : 26,
    apart = ms.length > 1 && at(ms[ms.length - 1].v) - at(ms[0].v) >= gap;
  let lab = '',
    last = -1e9;
  for (const m of ms) {
    const q = at(m.v);
    g += i
      ? `<path class="ls-tk${wcls(m.w)}" d="M${n1(cx - 5)} ${n1(q)}H${n1(cx + 5)}"/>`
      : `<path class="ls-tk${wcls(m.w)}" d="M${n1(q)} ${n1(Y(0) - 5)}V${n1(Y(0) + 5)}"/>`;
    const lo = i ? y0 + 6 : x0 + 8,
      hi = i ? y0 + INS.h - 1 : x0 + w - 8;
    if (apart && q - last >= gap && q > lo && q < hi) {
      const nm = Math.round(SPECTRAL[m.w][1] * 1000);
      lab += i
        ? `<text class="ab-t2 ls-lab" x="${n1(cx + 8)}" y="${n1(q + 3)}">${nm}</text>`
        : `<text class="ab-t2 ls-lab" x="${n1(q)}" y="${n1(Y(0) + 14)}" text-anchor="middle">${nm}</text>`;
      last = q;
    }
  }
  g += `${lab}</g>`;
  g += `<text class="ab-t2" x="${x0 + w}" y="${y0 + INS.h + 12}" text-anchor="end">横 ±${num(Lz)} mm・縦 ±${num(Ly * 1000)} µm</text>`;
  let label = `${title}（横 ±${num(Lz)} mm、縦 ±${num(Ly * 1000)} µm）`;
  const mv = t.marks.filter((m) => m.w >= 0).map((m) => m.v);
  if (mv.length > 1) {
    const d = Math.max(...mv) - Math.min(...mv);
    label += i ? `、波長による高さの差 ${num(d * 1000)} µm` : `、波長によるピントの差 ${num(d)} mm`;
  }
  return { svg: g, label, view: { x: x0, y: y0, w, h: INS.h, yc: t.yc, Lz, Ly, amp } };
}

/* ---------- 収差の図 ---------- */
export const ABR = { w: 400, h: 152 } as const;
const BOX = 118,
  GAP = 13;
const bx = (i: number) => 4 + i * (BOX + GAP);

/** 点像 3 つ（中心・0.7・隅）。中心は d 線の重心。img はセル i・半幅 half [µm] の光の画像の URL を返す */
export function spotSvg(
  sp: Spot[],
  Nw: number,
  img: (i: number, half: number) => string,
): { svg: string; label: string; scale: number; airy: boolean } {
  let m = 1e-3;
  for (const s of sp) for (const L of s.pts) for (let i = 0; i < L.length; i++) m = Math.max(m, Math.abs(L[i]));
  const half = niceStep(m * 1000 * 1.05);
  /* エアリー円盤の半径。小さすぎる円は芯を隠すので描かない */
  const ar = (1.22 * LD * Nw * BOX) / 2 / half,
    airy = ar > 2;
  let g = '';
  const names = ['中心', '0.7', '隅'];
  sp.forEach((s, i) => {
    const x0 = bx(i),
      y0 = 4,
      c = BOX / 2;
    g += `<rect class="gb" x="${x0}" y="${y0}" width="${BOX}" height="${BOX}"/>`;
    g += `<path class="gl" d="M${x0 + c} ${y0}V${y0 + BOX}M${x0} ${y0 + c}H${x0 + BOX}"/>`;
    /* 光は十字の線の上に足す。明るい芯を線で隠さない */
    g += `<image class="mp-spot" href="${img(i, half)}" x="${x0}" y="${y0}" width="${BOX}" height="${BOX}"/>`;
    if (airy) g += `<circle class="sp-airy" cx="${x0 + c}" cy="${y0 + c}" r="${n1(Math.min(ar, c))}"/>`;
    const rms = s.rms * 1000;
    g += `<text class="ab-t" x="${x0 + c}" y="${y0 + BOX + 12}" text-anchor="middle">${names[i]} ${num(s.h)} mm</text>`;
    g += `<text class="ab-t2" x="${x0 + c}" y="${y0 + BOX + 24}" text-anchor="middle">${s.pass > 0 ? `RMS ${num(rms)} µm` : '届く光なし'}</text>`;
  });
  return {
    svg: g,
    scale: half,
    airy,
    label: `スポットダイアグラム。中心・中心から隅までの 0.7 倍の位置・隅の点像の広がり。表示範囲 ±${half} µm。RMS 半径 ${sp.map((s) => `${num(s.rms * 1000)} µm`).join('・')}`,
  };
}

/** 収差の曲線 3 つ: 球面収差（縦、3 波長）、非点収差（子午・球欠）、歪曲 */
export function curveSvg(st: State): { svg: string; label: string; ranges: [number, number, number] } {
  const sph = sphCurve(st),
    fc = fieldCurve(st),
    ds = distCurve(st);
  let g = '';
  /* 横の範囲（切りのよい値）。0 を中央に置く */
  const mx = (v: number[]) => v.reduce((a, b) => Math.max(a, Math.abs(b)), 0);
  const r1 = niceStep(Math.max(mx(sph.flat().map((p) => p[1])) * 1.1, 0.01));
  const r2 = niceStep(Math.max(mx(fc.flatMap((p) => [p.t, p.s])) * 1.1, 0.01));
  const r3 = niceStep(Math.max(mx(ds.map((p) => p[1])) * 1.1, 0.1));
  const frame = (i: number, title: string, xr: number, unit: string, note = '') => {
    const x0 = bx(i);
    let t = `<rect class="gb" x="${x0}" y="4" width="${BOX}" height="${BOX}"/>`;
    for (let j = 1; j < 4; j++) t += `<path class="gl" d="M${x0 + (BOX * j) / 4} 4V${4 + BOX}"/>`;
    for (let j = 1; j < 4; j++) t += `<path class="gl" d="M${x0} ${4 + (BOX * j) / 4}H${x0 + BOX}"/>`;
    t += `<path class="gl0" d="M${x0 + BOX / 2} 4V${4 + BOX}"/>`;
    t += `<text class="ab-t" x="${x0 + BOX / 2}" y="${4 + BOX + 12}" text-anchor="middle">${title}</text>`;
    t += `<text class="ab-t2" x="${x0 + BOX / 2}" y="${4 + BOX + 24}" text-anchor="middle">±${num(xr)} ${unit}${note}</text>`;
    return t;
  };
  const path = (i: number, xr: number, pts: [number, number][], ymax: number) => {
    const x0 = bx(i);
    return pts
      .map(
        ([v, y], j) =>
          `${j ? 'L' : 'M'}${n1(x0 + BOX / 2 + (Math.max(-xr, Math.min(xr, v)) / xr) * (BOX / 2))} ${n1(4 + BOX - (y / ymax) * BOX)}`,
      )
      .join('');
  };
  g += frame(0, '球面収差', r1, 'mm');
  ['sp-f', 'sp-d', 'sp-c'].forEach((cls, w) => {
    const pts = sph[w].map(([p, dz]) => [dz, p] as [number, number]);
    if (sph[w].length) pts.unshift([sph[w][0][1], 0]);
    g += `<path class="cv ${cls}" d="${path(0, r1, pts, 1)}"/>`;
  });
  g += frame(1, '非点収差', r2, 'mm', '・T 実線・S 破線');
  g += `<path class="cv sp-d" d="${path(
    1,
    r2,
    fc.map((p) => [p.t, p.h]),
    HALF_DIAG,
  )}"/>`;
  g += `<path class="cv sp-d dash" d="${path(
    1,
    r2,
    fc.map((p) => [p.s, p.h]),
    HALF_DIAG,
  )}"/>`;
  g += frame(2, '歪曲', r3, '%');
  g += `<path class="cv sp-d" d="${path(2, r3, [[0, 0], ...ds.map(([h, d]) => [d, h] as [number, number])], HALF_DIAG)}"/>`;
  const last = ds.at(-1);
  return {
    svg: g,
    ranges: [r1, r2, r3],
    label: `収差の曲線。球面収差（横 ±${num(r1)} mm、F・d・C 線）、非点収差（横 ±${num(r2)} mm、縦は像の高さ）、歪曲（横 ±${num(r3)} %${last ? `、隅で ${num(last[1])} %` : ''}）`,
  };
}
