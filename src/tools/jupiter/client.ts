/**
 * 木星のページ: 日時と観測地から木星と衛星の状態を計算し、望遠の図・衛星の並び・時刻の帯・すべての衛星・
 * 軌道・衛星の動き・相互食を描く
 */
import { calToJd, jdToCal } from '@lib/astro/time';
import { dot, mul, sub, unit, type Vec3 } from '@lib/astro/vec';
import { SitePicker } from '@lib/geo/site';
import { pixelRatio, resizeCanvas } from '@lib/gfx/canvas';
import { epochNow } from '@lib/num/clock';
import { initToolPage } from '@lib/page/tool-page';
import { GRS_LAST, GRS_LAST_JD, grsL2, MAPS, type MapInfo, nearestMap } from '@lib/planet/bodies/jupiter/grs';
import { GM_JUP, INNER, innerPos, JUPITER_MODEL as M, MOONS, w1, w2 } from '@lib/planet/bodies/jupiter/model';
import { cmFromNodeOfDate, Ephem, type Geo, planetState } from '@lib/planet/ephem';
import { findMutual, findPhen, type Mutual, pairFlux, skyOffset, toEarth } from '@lib/planet/events';
import { lightCurve, orbitTop, season } from '@lib/planet/figs';
import { AllMoons } from '@lib/planet/page/all-moons';
import { TimeBand } from '@lib/planet/page/band';
import { clockPicker, PageClock } from '@lib/planet/page/clock';
import { dms, idle, type LocalTime, minus, p2, txt, wrap, wrap180 } from '@lib/planet/page/format';
import { bindKeys, opposition, showKeys } from '@lib/planet/page/keys';
import { initPlanetFullscreen, MainView, shadowLabels } from '@lib/planet/page/main-view';
import { moonLooks, moonState } from '@lib/planet/page/moon-state';
import { Nights, visibleAt } from '@lib/planet/page/night';
import { OrbitTop } from '@lib/planet/page/orbit-top';
import { bindSeason } from '@lib/planet/page/season';
import { MoonWiggle } from '@lib/planet/page/wiggle';
import { PlanetRenderer } from '@lib/planet/render';
import { altFast, SUN_SET, sunAlt } from '@lib/planet/sky';
import { edgeDir, type Orient, planetUniforms, screenOf } from '@lib/planet/view';
import { Choice } from '@lib/ui/choice';
import { secOfDay } from '@lib/ui/date-picker-core';
import { $, esc } from '@lib/ui/dom';
import { store } from '@lib/ui/store';
import { storedFinite } from '@lib/ui/stored';

const BASE = import.meta.env.BASE_URL;
const D = Math.PI / 180;
const E = new Ephem(M);
const NAMES = MOONS.map((m) => m.name);
const RADII = MOONS.map((m) => m.r);
const FLUX = MOONS.map((m) => 10 ** (-0.4 * m.v10));
/** 軌道の半径（赤道半径が単位。JPL の平均軌道要素の a） */
const ORBITS = [421800, 671100, 1070400, 1882700].map((a) => a / M.re);
/** OPAL の Minnaert の k（F631N・F502N・F395N） */
const MINN: Vec3 = [0.999, 0.95, 0.85];
const GAIN = 1.25;

const nowJd = () => epochNow() / 86400000 + 2440587.5;

/* ---------- 表示の設定 ---------- */
const or$ = new Choice<Orient>($('#p-or'), () => clock.later(true));
const nm$ = new Choice<'on' | 'off'>($('#p-nm'), () => clock.later());
const sh$ = new Choice<'on' | 'off'>($('#p-sh'), () => clock.later());
const map$ = new Choice<'near' | 'latest'>($('#p-map'), () => clock.later(true));
const tz$ = new Choice<'jst' | 'ut'>($('#p-tz'), () => {
  resetNight();
  clock.later(true);
});
const sp$ = new Choice($('#p-sp'));
const wr$ = new Choice<'1' | '3' | '8'>($('#p-wr'), () => {
  moves.reset();
  clock.later(true);
});
const mk$ = new Choice<'all' | 'occ' | 'ecl'>($('#p-mk'), () => {
  seaKey = '';
  clock.later(true);
});
initToolPage();

const tzh = () => (tz$.value === 'ut' ? 0 : 9);
const tzName = () => (tz$.value === 'ut' ? 'UT' : 'JST');
const WD = ['日', '月', '火', '水', '木', '金', '土'];
const local = (jd: number) => jdToCal(jd + tzh() / 24);
const hm = (jd: number) => {
  const c = local(jd);
  const m = Math.round(c.hour * 60) % 1440;
  return `${Math.floor(m / 60)}:${p2(m % 60)}`;
};
const md = (jd: number) => {
  const c = local(jd);
  return `${c.month}/${c.day}`;
};
const dateStr = (jd: number) => {
  const c = local(jd);
  return `${c.year}-${p2(c.month)}-${p2(c.day)}（${WD[((Math.floor(jd + 1.5 + tzh() / 24) % 7) + 7) % 7]}）`;
};
/** 表示の時刻帯の、その日の 0 時の JD */
const dayStart = (jd: number) => Math.floor(jd + 0.5 + tzh() / 24) - 0.5 - tzh() / 24;
/** jd を含む夜の始まり（表示の時刻帯の正午） */
const nightStart = (jd: number) => {
  const d = dayStart(jd);
  return jd - d < 0.5 ? d - 0.5 : d + 0.5;
};
const time: LocalTime = { tzh, local, hm, md, dateStr, dayStart };

/* ---------- 観測地 ---------- */
const picker = new SitePicker(
  BASE,
  () => {
    txt('#hd-jup', `${picker.place.name}から見た木星`);
    resetNight();
    clock.later(true);
  },
  (o) => `高度 ${minus(planetState(M, clock.jd, o).alt.toFixed(0))}°`,
);
const obs = () => picker.obs;
/** 観測地と時刻帯（変わったら夜ごとの計算をやり直す） */
const siteKey = () => `${picker.place.lat}|${picker.place.lon}|${tz$.value}`;

/* ---------- 状態 ---------- */
const clock = new PageClock({ now: nowJd, speed: () => Number(sp$.value), draw: frame });
let st = planetState(M, clock.jd, obs());

/* ---------- 大赤斑 ---------- */
/** System II の自転の速さ [°/日] */
const RATE_II = 870.27;
let grsOff = storedFinite('grsOff') ?? 0;
const grsAt = (t: number) => wrap(grsL2(t) + grsOff);

/** 中央子午線 I・II・III [°]（観測地から見た円盤の中心） */
function cmOf(g: Geo, toObs: Vec3): [number, number, number, number] {
  const d = g.jdTT - g.lt - 2451545;
  const b = [dot(toObs, g.x), dot(toObs, g.y)];
  const iii = wrap(-Math.atan2(b[1], b[0]) / D);
  return [cmFromNodeOfDate(g, w1(d), toObs), cmFromNodeOfDate(g, w2(d), toObs), iii, d];
}
const cmNow = () => cmOf(st.geo, unit(sub([0, 0, 0], st.P)));

/** 時刻 t の System II の中央子午線と大赤斑の経度の差 [°]（−180〜180、南中で 0 を − から + へ） */
function grsDelta(t: number): number {
  const g = E.at(t);
  const [, ii] = cmOf(g, toEarth(g));
  return wrap180(ii - grsAt(t));
}
/** [t0, t1] の大赤斑の南中 */
function grsTransits(t0: number, t1: number): number[] {
  const out: number[] = [];
  const step = 1 / 48;
  let a = t0,
    fa = grsDelta(a);
  while (a < t1) {
    const b = Math.min(t1, a + step),
      fb = grsDelta(b);
    if (fa < 0 && fb >= 0 && fb - fa < 90) {
      let lo = a,
        hi = b;
      for (let k = 0; k < 22; k++) {
        const m = (lo + hi) / 2;
        if (grsDelta(m) < 0) lo = m;
        else hi = m;
      }
      out.push((lo + hi) / 2);
    }
    a = b;
    fa = fb;
  }
  return out;
}

/** 南中 t の前後で、大赤斑が中央子午線から 90° 離れる時刻（見え始めと見え終わり） */
function grsPass(t: number): { a: number; t: number; b: number } {
  const edge = (sign: number) => {
    const e = t + (sign * 90) / RATE_II;
    return e - (grsDelta(e) - sign * 90) / RATE_II;
  };
  return { a: edge(-1), t, b: edge(1) };
}

/* ---------- 模様の地図 ---------- */
let renderer: PlanetRenderer | null = null;
let mapOn: MapInfo | null = null;
let mapWant = '';
const mapBusy = $('#v-busy');
function wantMap(): MapInfo {
  return map$.value === 'latest' ? MAPS[MAPS.length - 1] : nearestMap(clock.jd);
}
function loadMap(m: MapInfo): void {
  if (!renderer || mapWant === m.file) return;
  mapWant = m.file;
  mapBusy.hidden = false;
  renderer
    .load(`${BASE}jupiter/${m.file}.webp`)
    .then(() => {
      if (mapWant === m.file) mapOn = m;
      clock.later(true);
    })
    .catch(() => {
      mapWant = '';
      const v = $('#v-msg');
      v.hidden = false;
      v.textContent = '模様の地図を読み込めませんでした';
    })
    .finally(() => {
      /* 読み終える前に別の地図へ変わったら、そちらを待つ */
      if (mapWant === m.file || !mapWant) mapBusy.hidden = true;
    });
}

/* ---------- 望遠の図 ---------- */
const main = new MainView(
  (W, H) => 0.4 * Math.min(H, W / 1.6),
  () => clock.later(),
);

/** 地図を回す角 [rad]: 大赤斑が予報の System II の経度に来るようにする */
function mapShift(): number {
  if (!mapOn) return 0;
  const [, ii, iii] = cmNow();
  const l3 = grsAt(clock.jd) + (iii - ii);
  return wrap180(l3 - mapOn.grsL3) * D;
}

function drawMain(): void {
  if (!renderer) return;
  renderer.fit();
  const L = main.layout();
  const dpr = main.canvas.width / Math.max(1, L.W);
  const mode = or$.value;
  const g = st.geo;
  const looks = moonLooks(M, MOONS, g);
  const u = planetUniforms(M, st, mode, looks, {
    shift: mapShift(),
    minn: MINN,
    gain: GAIN,
    shadows: sh$.value === 'on',
  });
  main.paint(renderer, L, dpr, u);
  /* 名前と影 */
  const h: string[] = [];
  const rs = st.diam / 2;
  const edgeL: number[] = [];
  const edgeR: number[] = [];
  if (nm$.value === 'on') {
    MOONS.forEach((m, k) => {
      const [sx, sy, sz] = screenOf(M, st, mode, g.moons[k]);
      const px = L.cx + sx * L.rad,
        py = L.cy - sy * L.rad;
      const ms = moonState(M, g, k);
      const inBody = Math.hypot(sx, sy * (M.re / M.rp)) < 1;
      const note = ms.tr ? '木星の前' : ms.oc ? '木星の裏' : ms.ec ? '木星の影の中' : '';
      if (px >= 0 && px <= L.W && py >= 0 && py <= L.H) {
        const r = (m.r / M.re) * L.rad;
        const up = inBody && sz < 0;
        h.push(
          `<span class="pn-sl${up ? ' pn-up' : ''}" style="left:${px.toFixed(1)}px;top:${(up ? py - r - 4 : py + r + 4).toFixed(1)}px">${esc(m.name)}${note ? `<small>${note}</small>` : ''}</span>`,
        );
      } else if (Math.abs(py - L.cy) < L.H) {
        const sep = Math.hypot(...skyOffset(g, g.moons[k], M.re)) * rs;
        const { left, arrow } = edgeDir(px, py, L.W);
        /* 同じ側の札は重ならないよう、空いている上か下へずらす */
        const used = left ? edgeL : edgeR;
        const lo = 44,
          hi = L.H - 72;
        const base = Math.max(lo, Math.min(hi, py - 10));
        const top =
          Array.from({ length: L.H }, (_, i) => base + (i % 2 ? 2 : -2) * ((i + 1) >> 1)).find(
            (y) => y >= lo && y <= hi && !used.some((u) => Math.abs(u - y) < 34),
          ) ?? base;
        used.push(top);
        h.push(
          `<span class="pn-edge ${left ? 'pn-l' : 'pn-r'}" style="top:${top.toFixed(0)}px">${left ? `${arrow} ` : ''}${esc(m.name)}${left ? '' : ` ${arrow}`}<br>${dms(sep)}</span>`,
        );
      }
    });
    if (sh$.value === 'on') h.push(...shadowLabels(M, st, mode, L, MOONS));
  }
  h.push(...innerMarks(or$.value, L.cx, L.cy, L.rad, L.W, L.H, nm$.value === 'on' && L.W >= 640));
  $('#labs').innerHTML = h.join('');
  const fov = (L.W / L.rad) * rs;
  txt('#v-lab', `視野 ${(fov / 60).toFixed(1)}′`);
  txt('#v-lab2', bottomNote());
}

/** 内側の 4 個の丸と名前。木星の裏のものは出さない。名前は互いに重なるなら出さない */
function innerMarks(mode: Orient, cx: number, cy: number, rad: number, W: number, H: number, names: boolean): string[] {
  const g = st.geo;
  const out: string[] = [];
  const used: [number, number][] = [];
  /* 大きなものから名前を置く */
  for (const k of [2, 3, 0, 1]) {
    const [nm] = INNER[k];
    const v = mul(g.M, innerPos(k, g.jdTT - g.lt));
    const [sx, sy, sz] = screenOf(M, st, mode, v);
    if (sz > 0 && Math.hypot(sx, sy * (M.re / M.rp)) < 1) continue;
    const px = cx + sx * rad,
      py = cy - sy * rad;
    if (px < 0 || px > W || py < 0 || py > H) continue;
    out.push(`<span class="pn-sd pn-sm" style="left:${px.toFixed(1)}px;top:${py.toFixed(1)}px"></span>`);
    /* 窓の端の札と重なる所には名前を出さない */
    if (!names || px < 130 || px > W - 130 || used.some(([a, b]) => Math.abs(a - px) < 56 && Math.abs(b - py) < 14))
      continue;
    used.push([px, py]);
    out.push(
      `<span class="pn-sl pn-si" style="left:${px.toFixed(1)}px;top:${(py + 4).toFixed(1)}px">${esc(nm)}</span>`,
    );
  }
  return out;
}

/** 窓の下の注記: 地平線の下、大赤斑の向き、模様の地図の年 */
function bottomNote(): string {
  const parts: string[] = [];
  if (st.alt < 0) parts.push(`地平線の下 ${minus(st.alt.toFixed(1))}°`);
  const [, ii] = cmNow();
  const dl = wrap180(grsAt(clock.jd) - ii);
  parts.push(Math.abs(dl) < 90 ? `大赤斑 ${dl > 0 ? '西' : '東'} ${Math.abs(dl).toFixed(0)}°` : '大赤斑 裏側');
  if (mapOn) parts.push(`模様 ${mapOn.label}`);
  return parts.join(' · ');
}

/* ---------- 衛星の並び ---------- */
const sview = $('#sview');
const scv = $<HTMLCanvasElement>('#sc');
const icon = document.createElement('canvas');
/** 並びの片側の広さ（赤道半径）。夜ごとに衛星の離れの最大から決める */
let stripR = 20;
function drawStrip(): void {
  const W = sview.clientWidth,
    H = sview.clientHeight;
  const dpr = pixelRatio(2);
  resizeCanvas(scv, W, H, dpr);
  const c = scv.getContext('2d');
  if (!c) return;
  c.fillStyle = '#000';
  c.fillRect(0, 0, scv.width, scv.height);
  /* 細い帯に収めるため、向きの選択に依らず赤道を横にする */
  const mode: Orient = 'planet';
  const g = st.geo;
  /* 近くに衛星が集まる夜も、木星とその上の名前が帯に収まる広さにする */
  const R = Math.max(stripR, W / 2 / Math.max(10, H / 2 - 26));
  const k = W / 2 / R;
  const rad = k;
  if (renderer) {
    const n = Math.max(8, Math.round(rad * 2.4 * dpr));
    if (icon.width !== n) icon.width = icon.height = n;
    const u = planetUniforms(M, st, mode, moonLooks(M, MOONS, g), {
      shift: mapShift(),
      minn: MINN,
      gain: GAIN,
      shadows: sh$.value === 'on',
    });
    u.moons = [];
    renderer.icon(u, icon, rad * dpr);
    c.drawImage(icon, scv.width / 2 - n / 2, scv.height / 2 - n / 2);
  }
  const rs = st.diam / 2;
  const h: string[] = [];
  /* 高さが足りないので、名前が横に重なる衛星は名前を上に出す */
  const below: number[] = [];
  MOONS.forEach((m, i) => {
    const [sx, sy] = screenOf(M, st, mode, g.moons[i]);
    const px = W / 2 + sx * k,
      py = H / 2 - sy * k;
    const ms = moonState(M, g, i);
    const inBody = Math.hypot(sx, sy) < 1.05;
    if (!inBody)
      h.push(
        `<span class="pn-sd${ms.oc ? ' pn-hid' : ms.ec ? ' pn-dim' : ''}" style="left:${px.toFixed(1)}px;top:${py.toFixed(1)}px"></span>`,
      );
    if (nm$.value === 'on') {
      const sep = Math.hypot(...skyOffset(g, g.moons[i], M.re)) * rs;
      const lx = Math.max(26, Math.min(W - 26, px)).toFixed(1);
      const up = !inBody && below.some((x) => Math.abs(x - px) < 50);
      if (!inBody && !up) below.push(px);
      h.push(
        inBody
          ? `<span class="pn-sl pn-up" style="left:${lx}px;top:${(H / 2 - rad - 6).toFixed(1)}px">${esc(m.name)}</span>`
          : `<span class="pn-sl${up ? ' pn-up' : ''}" style="left:${lx}px;top:${(up ? py - 8 : py + 8).toFixed(1)}px">${esc(m.name)}<small>${(sep / 60).toFixed(1)}′</small></span>`,
      );
    }
  });
  h.push(...innerMarks(mode, W / 2, H / 2, k, W, H, false));
  $('#slabs').innerHTML = h.join('');
  const fov = 2 * R * rs;
  txt('#s-lab', `視野 ${Math.round(fov / 60)}′ · 東が左`);
  const minPx = (60 / rs) * k;
  $('#s-scale').style.display = minPx < W * 0.3 ? '' : 'none';
  ($('#s-scale i') as HTMLElement).style.width = `${minPx.toFixed(1)}px`;
}

/* ---------- 数値 ---------- */
function drawNumbers(): void {
  const c = local(clock.jd);
  const s = secOfDay(c.hour);
  txt('#clk', `${p2(Math.floor(s / 3600))}:${p2(Math.floor((s % 3600) / 60))}:${p2(s % 60)}`);
  txt('#clkz', tzName());
  txt('#o-date', dateStr(clock.jd));
  txt('#o-diam', `${st.diam.toFixed(1)}″`);
  txt('#o-mag', minus(st.mag.toFixed(2)));
  const [i, ii, iii] = cmNow();
  txt('#o-cm', `${i.toFixed(1)} · ${ii.toFixed(1)} · ${iii.toFixed(1)}°`);
  txt('#o-altaz', `${minus(st.alt.toFixed(1))}° · ${st.az.toFixed(1)}°`);
  datePicker.sync();
}
const datePicker = clockPicker(clock, local, tzh);

/* ---------- 夜 ---------- */
const nights = new Nights({
  jd: () => clock.jd,
  nightStart,
  key: () => `${siteKey()}|${grsOff}`,
  onNew: (n0) => {
    stripR = stripRange(n0);
  },
});
function resetNight(): void {
  nights.reset();
  band.reset();
  moves.reset();
  seaKey = '';
  keyKey = '';
  top.reset();
  mutCache.clear();
}

/** 衛星の並びの片側の広さ: その夜の 12 時間の衛星の離れの最大の 1.15 倍（赤道半径） */
function stripRange(n0: number): number {
  let mx = 6;
  for (let t = n0 + 0.2; t <= n0 + 0.8; t += 1 / 24) {
    const g = E.at(t);
    for (const m of g.moons) mx = Math.max(mx, Math.abs(skyOffset(g, m, M.re)[0]));
  }
  return mx * 1.15;
}

/* ---------- 時刻の帯 ---------- */
const band = new TimeBand({
  E,
  clock,
  time,
  obs,
  names: NAMES,
  key: () => `${siteKey()}|${grsOff}`,
  grs: (t0, t1) => grsTransits(t0 - 0.11, t1 + 0.11).map(grsPass),
});

/* ---------- 主な日時 ---------- */
let keyKey = '';
let nextTwo: number | null | undefined;
let nextMut: number | null | undefined;
let nextOpp: number | undefined;
let keyJob = 0;
function drawKeys(): void {
  const n = nights.get();
  const key = `${n.key}`;
  /* 再生中は探さず、止めたときに探す */
  if (keyKey !== key && !clock.playing) {
    keyKey = key;
    nextTwo = undefined;
    nextMut = undefined;
    const job = ++keyJob;
    void searchKeys(n.n0, job);
  }
  const ch: string[] = [];
  const chip = (t: number | null | undefined, label: string, long = false) => {
    if (t === null) return;
    ch.push(
      t === undefined
        ? `<button type="button" class="chip" disabled>${label} <small>…</small></button>`
        : `<button type="button" class="chip" data-j="${t}">${label} <small>${long ? `${local(t).year}/` : ''}${md(t)} ${hm(t)}</small></button>`,
    );
  };
  chip(nextTwo, '影 2 つ');
  chip(nextMut, '相互食');
  if (nextOpp)
    ch.push(
      `<button type="button" class="chip" data-j="${nextOpp}">衝 <small>${local(nextOpp).year}/${md(nextOpp)}</small></button>`,
    );
  showKeys(ch.join(''));
}
/** 次の「影が 2 つ」（見える時間）と次の相互食（見える時間）、次の衝を、少しずつ探す。n0 はその夜の始まり */
async function searchKeys(n0: number, job: number): Promise<void> {
  const from = clock.jd;
  const o = obs();
  if (!nextOpp || nextOpp < from || nextOpp - from > 410) nextOpp = opposition(E, from);
  /* 影が 2 つ: 夜ごとに影の区間を探し、重なりの始まりが見える時間にあるもの */
  let found: number | null = null;
  for (let k = 0; k < 120 && found === null; k++) {
    if (job !== keyJob) return;
    const a = n0 + k,
      b = a + 1;
    const ph = findPhen(E, a, b, 6 / 1440).filter((p) => p.kind === 'SH');
    for (const x of ph)
      for (const y of ph) {
        if (x === y || y.t0 < x.t0 || y.t0 > x.t1 || y.t0 <= from) continue;
        const s = y.t0;
        const e2 = Math.min(x.t1, y.t1);
        for (let t = s; t <= e2; t += 1 / 288)
          if (t > from && visibleAt(E, t, o) && (found === null || t < found)) {
            found = t;
            break;
          }
      }
    if (k % 4 === 3) await idle();
  }
  if (job !== keyJob) return;
  nextTwo = found;
  clock.later();
  /* 相互食: 月ごとに探す（相互食の季節の図と同じ結果を使う） */
  let mf: number | null = null;
  for (let k = 0; k < 4 && mf === null; k++) {
    const ev = await mutualMonth(monthStart(from, k));
    if (job !== keyJob) return;
    const v = ev.find((x) => x.tm > from && visibleAt(E, x.tm, o));
    if (v) mf = v.tm;
  }
  nextMut = mf;
  clock.later();
}
bindKeys(clock);

/* ---------- すべての衛星 ---------- */
const all = new AllMoons({
  M,
  moons: MOONS,
  inner: INNER,
  innerPos,
  table: `${BASE}jupiter/moons.json`,
  gm: GM_JUP,
  colors: ['#ee8458', '#e8b52e', '#6cc37d', '#a9b6c0', '#5fb3e0', '#b394e0', '#e07aa8'],
  body: '#c9a77c',
  /* 既定は木星から 3300 万 km までが窓の高さに入る大きさ */
  reach: 33e6,
  state: () => st,
  orient: () => or$.value,
  names: () => nm$.value === 'on',
});

/* ---------- 北から見た軌道 ---------- */
const top = new OrbitTop(
  () => clock.jd,
  (g, p2d, sun) =>
    orbitTop({
      moons: g.moons.map((m) => {
        const [x, y] = p2d(m);
        return [x / M.re, y / M.re];
      }),
      names: NAMES,
      orbits: ORBITS,
      sun,
    }),
);

/* ---------- 衛星の動き ---------- */
const moves = new MoonWiggle({
  M,
  E,
  clock,
  time,
  nights,
  obs,
  names: NAMES,
  days: () => Number(wr$.value),
  key: () => `${tz$.value}|${picker.place.lat}|${picker.place.lon}`,
  xMax: 28,
  legend: '<span><i class="pn-ibody"></i>木星</span><span><i class="pn-imk"></i>相互食</span>',
  events: (t0, t1) => mutualRange(t0, t1),
});

/* ---------- 大赤斑の経度 ---------- */
function drawGrs(): void {
  const inp = $<HTMLInputElement>('#grs-l');
  if (document.activeElement !== inp) inp.value = `${grsAt(clock.jd).toFixed(1)}°`;
  $('#grs-rst').hidden = grsOff === 0;
  txt(
    '#grs-note',
    grsOff
      ? `補正 ${grsOff > 0 ? '+' : '−'}${Math.abs(grsOff).toFixed(1)}°`
      : clock.jd > GRS_LAST_JD
        ? `${GRS_LAST.slice(0, 7)} から外挿`
        : '',
  );
}
function setGrsOff(v: number): void {
  grsOff = Math.round(v * 10) / 10;
  store('grsOff', grsOff);
  resetNight();
  clock.later(true);
}
$('#grs-l').addEventListener('change', (e) => {
  const v = Number.parseFloat((e.target as HTMLInputElement).value.replace(/[°\s]/g, '').replace('−', '-'));
  if (Number.isFinite(v)) setGrsOff(wrap180(v - grsL2(clock.jd)));
});
$('#grs-rst').addEventListener('click', () => setGrsOff(0));

/* ---------- 相互食の季節 ---------- */
const mutCache = new Map<string, Promise<Mutual[]>>();
/** jd の月から k か月後の、表示の時刻帯の 1 日 0 時 */
function monthStart(t: number, k: number): number {
  const c = local(t);
  const m0 = c.month - 1 + k;
  const y = c.year + Math.floor(m0 / 12);
  return calToJd(y, (((m0 % 12) + 12) % 12) + 1, 1) - tzh() / 24;
}
/** 月ごとの相互食（地心。見えるかどうかは使う側で判定する） */
function mutualMonth(m0: number): Promise<Mutual[]> {
  const key = m0.toFixed(4);
  let p = mutCache.get(key);
  if (!p) {
    const m1 = monthStart(m0 + 1, 1);
    /* 1 週ずつ探し、間で描画を止めない */
    p = (async () => {
      const out: Mutual[] = [];
      for (let a = m0; a < m1; a += 7) {
        await idle();
        out.push(...findMutual(E, RADII, FLUX, a, Math.min(m1, a + 7)));
      }
      return out;
    })();
    mutCache.set(key, p);
  }
  return p;
}
async function mutualRange(t0: number, t1: number): Promise<Mutual[]> {
  const out: Mutual[] = [];
  for (let m = monthStart(t0, 0); m < t1; m = monthStart(m + 1, 1))
    out.push(...(await mutualMonth(m)).filter((x) => x.tm >= t0 && x.tm <= t1));
  return out;
}
let seaKey = '';
let seaShift = 0;
let seaEv: Mutual[] = [];
let seaSel = -1;
let seaWin = { d0: 0, d1: 1 };
function drawSeason(): void {
  const d0 = monthStart(clock.jd, -1 + seaShift);
  const d1 = monthStart(clock.jd, 1 + seaShift);
  const key = `${d0}|${mk$.value}|${picker.place.lat}|${picker.place.lon}|${tz$.value}`;
  if (key === seaKey) return;
  seaKey = key;
  seaWin = { d0, d1 };
  txt('#mut-range', `${local(d0 + 0.01).year}/${md(d0 + 0.01)}〜${md(d1 - 0.5)}`);
  const o = obs();
  void mutualRange(d0, d1).then((all) => {
    if (seaKey !== key) return;
    seaEv = all.filter((m) => (mk$.value === 'all' || m.kind === mk$.value) && visibleAt(E, m.tm, o));
    const next = seaEv.findIndex((m) => m.tm > clock.jd - 0.02);
    seaSel = next >= 0 ? next : seaEv.length - 1;
    renderSeason();
    renderMutual();
  });
}
let seaVis: { d: number; a: number; b: number }[] = [];
let seaVisKey = '';
function renderSeason(): void {
  const { d0, d1 } = seaWin;
  const o = obs();
  const vk = `${d0}|${o.lat}|${o.lon}|${tz$.value}`;
  if (vk !== seaVisKey) {
    seaVisKey = vk;
    seaVis = [];
    for (let d = d0; d <= d1; d += 1) {
      const a0 = d + (18 - 0) / 24,
        step = 1 / 48;
      let a = 30,
        b = 18;
      for (let t = a0; t <= a0 + 0.5; t += step) {
        if (sunAlt(t, o) < SUN_SET && altFast(E, t, o) > 5) {
          const hr = 18 + (t - a0) * 24;
          a = Math.min(a, hr);
          b = Math.max(b, hr);
        }
      }
      seaVis.push({ d, a, b: a > b ? 18 : b });
    }
  }
  const ticks: { d: number; label: string }[] = [];
  for (let d = d0; d <= d1 + 0.5; d += 1) {
    const day = local(d + 0.01).day;
    if (day === 1 || day === 15) ticks.push({ d, label: md(d + 0.01) });
  }
  $('#sea').innerHTML = season({
    d0,
    d1,
    h0: 18,
    h1: 30,
    tz: tzh(),
    events: seaEv.map((m) => ({ t: m.tm, kind: m.kind, a: m.a, depth: m.depth })),
    vis: seaVis,
    ticks,
    today: nightStart(clock.jd) - 0.5,
    sel: seaSel,
  });
}
function renderMutual(): void {
  const m = seaEv[seaSel];
  if (!m) {
    txt('#mut-h', 'この期間に見える相互食はありません');
    $('#mut-p').textContent = '';
    $('#mut-curve').innerHTML = '';
    return;
  }
  const what = `${NAMES[m.a]}による${NAMES[m.b]}の${m.kind === 'occ' ? '掩蔽' : '食'}`;
  txt('#mut-h', what);
  $('#mut-p').innerHTML = `${md(m.t0)} ${hm(m.t0)}〜${hm(m.t1)} · 減光 <b>${Math.round(m.depth * 100)} %</b>（概算）`;
  const dur = m.t1 - m.t0;
  const a = m.t0 - dur / 2,
    b = m.t1 + dur / 2;
  const pts: [number, number][] = [];
  for (let k = 0; k <= 80; k++) {
    const t = a + ((b - a) * k) / 80;
    const i = Math.min(m.a, m.b),
      j = Math.max(m.a, m.b);
    pts.push([t, pairFlux(E.at(t), RADII, FLUX, m.kind, i, j)]);
  }
  $('#mut-curve').innerHTML = lightCurve(pts, { t0: hm(m.t0), t1: hm(m.t1), lo: '' });
}
bindSeason((i) => {
  seaSel = i;
  const m = seaEv[seaSel];
  if (m) clock.setJd(m.tm);
  renderSeason();
  renderMutual();
});
$('#mut-prev').addEventListener('click', () => {
  seaShift--;
  clock.later(true);
});
$('#mut-next').addEventListener('click', () => {
  seaShift++;
  clock.later(true);
});

/* ---------- 描く ---------- */
let lastNight = 0;
function frame(): void {
  st = planetState(M, clock.jd, obs());
  const want = wantMap();
  if (renderer && want.file !== mapWant) loadMap(want);
  const n = nights.get();
  if (n.n0 !== lastNight) {
    lastNight = n.n0;
    seaShift = 0;
  }
  drawMain();
  drawStrip();
  drawNumbers();
  band.draw();
  drawKeys();
  all.draw();
  top.draw(st.geo);
  moves.draw();
  if (clock.full || !clock.playing) {
    drawGrs();
    drawSeason();
  }
}
new ResizeObserver(() => clock.later()).observe(main.view);

/* ---------- 始める ---------- */
txt('#hd-jup', `${picker.place.name}から見た木星`);
try {
  renderer = new PlanetRenderer(main.canvas);
  /* 最新の地図を先に読み、日付に近い年の地図は後から読む */
  loadMap(MAPS[MAPS.length - 1]);
} catch {
  renderer = null;
  mapBusy.hidden = true;
  const m = $('#v-msg');
  m.hidden = false;
  m.textContent = 'このブラウザでは WebGL2 が使えないため表示できません';
}
initPlanetFullscreen();
clock.later(true);
