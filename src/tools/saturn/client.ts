/**
 * 土星のページ: 日時と観測地から土星と環と衛星の状態を計算し、望遠の図・衛星の並び・タイムライン・すべての衛星・
 * 軌道・衛星の動き・タイタンの影の季節・環の傾きを描く
 */
import { calToJd } from '@lib/astro/time';
import { dot, mul, unit, type Vec3 } from '@lib/astro/vec';
import { SitePicker } from '@lib/geo/site';
import { pixelRatio, resizeCanvas } from '@lib/gfx/canvas';
import { watchGLLoss } from '@lib/gfx/context-loss';
import { perfNow } from '@lib/num/clock';
import { initToolPage } from '@lib/page/tool-page';
import { GM_SAT, INNER, innerPos, SATURN_MODEL as M, MOONS, RE, RP, ringTilt } from '@lib/planet/bodies/saturn/model';
import { loadRingTable } from '@lib/planet/bodies/saturn/ring-table';
import { R0, R1, RING_N, ringSurge, ringTau } from '@lib/planet/bodies/saturn/rings';
import { Ephem, type Geo, planetState, toBody } from '@lib/planet/ephem';
import { skyOffset } from '@lib/planet/events';
import { season } from '@lib/planet/figs';
import { type MoonTable, tablePos } from '@lib/planet/moons';
import { AllMoons } from '@lib/planet/page/all-moons';
import { TimeBand } from '@lib/planet/page/band';
import { clockPicker, nowJd, PageClock } from '@lib/planet/page/clock';
import { dms, idle, minus, p2, txt } from '@lib/planet/page/format';
import { bindKeys, opposition, showKeys } from '@lib/planet/page/keys';
import { labelUp, labelWidth, labelX } from '@lib/planet/page/label';
import { localTime } from '@lib/planet/page/local-time';
import { initPlanetFullscreen, MainView, shadowLabels } from '@lib/planet/page/main-view';
import { moonLooks, moonState } from '@lib/planet/page/moon-state';
import { Nights, visibleAt } from '@lib/planet/page/night';
import { OrbitTop } from '@lib/planet/page/orbit-top';
import { bindSeason } from '@lib/planet/page/season';
import { MoonWiggle } from '@lib/planet/page/wiggle';
import { PlanetRenderer } from '@lib/planet/render';
import { altFast, SUN_SET, sunAlt } from '@lib/planet/sky';
import { basis, edgeDir, type Orient, planetUniforms, screenOf } from '@lib/planet/view';
import { widthQuery } from '@lib/ui/breakpoints';
import { Choice } from '@lib/ui/choice';
import { secOfDay } from '@lib/ui/date-picker-core';
import { $, esc } from '@lib/ui/dom';
import { reserveHeight } from '@lib/ui/keep-height';
import { orbitSat, TILT, tiltChart, tiltYear } from './figs';
import { PHOEBE } from './phoebe';
import { type Crossing, crossings, findPasses, type MoonPass, type TiltPoint, tiltAt, widest } from './season';

const BASE = import.meta.env.BASE_URL;
const E = new Ephem(M);
const NAMES = MOONS.map((m) => m.name);
/** 軌道の半径（赤道半径が単位。JPL の平均軌道要素の a）。ミマス〜イアペトゥスとフェーベ */
const ORBITS = [186000, 238400, 295000, 377700, 527200, 1221900, 1481500, 3561700, 12929400].map((a) => a / RE);
/** Minnaert の k（OPAL は 0.80・0.65・0.40。青は 395 nm の値なので、色を黄土色へ寄せた絵に合わせて弱める） */
const MINN: Vec3 = [0.8, 0.72, 0.62];
const GAIN = 1.2;
/** 環の明るさの倍率（環の表の色に掛ける） */
const RING_GAIN = 1.25;

const signed = (v: number, d = 1) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(d)}`;

/* ---------- 表示の設定 ---------- */
const or$ = new Choice<Orient>($('#p-or'), () => clock.later(true));
const nm$ = new Choice<'on' | 'off'>($('#p-nm'), () => clock.later());
const sh$ = new Choice<'on' | 'off'>($('#p-sh'), () => clock.later());
const tz$ = new Choice<'jst' | 'ut'>($('#p-tz'), () => {
  resetNight();
  clock.later(true);
});
const sp$ = new Choice($('#p-sp'));
const wr$ = new Choice<'1' | '3' | '8'>($('#p-wr'), () => {
  moves.reset();
  clock.later(true);
});
const ts$ = new Choice<'2025' | '2038'>($('#p-ts'), () => {
  seaKey = '';
  clock.later(true);
});
const tr$ = new Choice<'near' | 'all'>($('#p-tr'), () => {
  tiltKey = '';
  clock.later(true);
});
initToolPage();

const tzh = () => (tz$.value === 'ut' ? 0 : 9);
const tzName = () => (tz$.value === 'ut' ? 'UT' : 'JST');
const time = localTime(tzh);
const { local, hm, md, ymd, dateStr, dayStart, nightStart } = time;

/* ---------- 観測地 ---------- */
const picker = new SitePicker(
  BASE,
  () => {
    txt('#hd-sat', `${picker.place.name}から見た土星`);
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

/* ---------- 環の表 ---------- */
let ringTab: Uint8Array | null = null;
/** 環の外縁までの半径（赤道半径） */
const RING_OUT = 136770 / RE;

/** 点 v（土星中心 [km]）から観測者へ向かう光が環を抜ける割合 */
function ringVeil(v: Vec3): number {
  if (!ringTab) return 1;
  const g = st.geo;
  const p = toBody(g, v);
  const f = toBody(g, unit(st.P));
  if (Math.abs(f[2]) < 1e-5) return 1;
  const t = -p[2] / f[2];
  if (t >= 0) return 1;
  const tau = ringTau(ringTab, Math.hypot(p[0] + t * f[0], p[1] + t * f[1]));
  return Math.exp(-tau / Math.abs(f[2]));
}

const ringU = (radPx: number) => ({
  r0: R0 / RE,
  r1: R1 / RE,
  gain: RING_GAIN,
  surge: ringSurge(st.phase),
  muMin: 1.1 / (RING_OUT * Math.max(1, radPx)),
});

/* ---------- 望遠の図 ---------- */
let renderer: PlanetRenderer | null = null;
/** 環の外縁まで窓に入る大きさ（視野は 1.5′ が目安） */
const main = new MainView(
  (W, H) => Math.min(W / 9.7, H * 0.42),
  () => clock.later(),
);

function drawMain(): void {
  if (!renderer) return;
  renderer.fit();
  const L = main.layout();
  const dpr = main.canvas.width / Math.max(1, L.W);
  const mode = or$.value;
  const g = st.geo;
  const u = planetUniforms(M, st, mode, moonLooks(M, MOONS, g), {
    shift: 0,
    minn: MINN,
    gain: GAIN,
    shadows: sh$.value === 'on',
  });
  u.ring = ringU(L.rad * dpr);
  main.paint(renderer, L, dpr, u);
  /* 丸と名前と影 */
  const h: string[] = [];
  const rs = st.diam / 2;
  const edgeL: number[] = [];
  const edgeR: number[] = [];
  /* 名前を置いた所（内側の小さな衛星の名前を重ねない） */
  const used: [number, number][] = [];
  /* 図の中の衛星を先に置き、端のラベルはその名前を避ける */
  const inWindow = (k: number) => {
    const [sx, sy] = screenOf(M, st, mode, g.moons[k]);
    const px = L.cx + sx * L.rad,
      py = L.cy - sy * L.rad;
    return px >= 0 && px <= L.W && py >= 0 && py <= L.H;
  };
  const moonOrder = MOONS.map((_, k) => k).sort((a, b) => Number(inWindow(b)) - Number(inWindow(a)));
  moonOrder.forEach((k) => {
    const m = MOONS[k];
    const [sx, sy, sz] = screenOf(M, st, mode, g.moons[k]);
    const px = L.cx + sx * L.rad,
      py = L.cy - sy * L.rad;
    const ms = moonState(M, g, k);
    const r = (m.r / RE) * L.rad;
    const inside = px >= 0 && px <= L.W && py >= 0 && py <= L.H;
    const veil = ringVeil(g.moons[k]);
    /* 小さな衛星は円盤が 1 画素に満たないので、丸を重ねる */
    if (inside && r < 2.2 && !ms.oc && veil > 0.05)
      h.push(
        `<span class="pn-sd${ms.ec ? ' pn-dim' : ''}" style="left:${px.toFixed(1)}px;top:${py.toFixed(1)}px;opacity:${veil.toFixed(2)}"></span>`,
      );
    if (nm$.value !== 'on') return;
    const inBody = Math.hypot(sx, sy * (RE / RP)) < 1;
    const note = ms.tr ? '土星の前' : ms.oc ? '土星の裏' : ms.ec ? '土星の影の中' : veil < 0.5 ? '環の裏' : '';
    if (inside) {
      const up = labelUp(inBody && sz < 0, py, Math.max(r, 2), !!note, L.H);
      const lx = labelX(px, labelWidth(m.name, note), L.W);
      const ly = up ? py - r - 4 : py + Math.max(r, 2) + 4;
      used.push([lx, ly]);
      h.push(
        `<span class="pn-sl${up ? ' pn-up' : ''}" style="left:${lx.toFixed(1)}px;top:${ly.toFixed(1)}px">${esc(m.name)}${note ? `<small>${note}</small>` : ''}</span>`,
      );
    } else if (Math.abs(py - L.cy) < L.H) {
      const sep = Math.hypot(...skyOffset(g, g.moons[k], RE)) * rs;
      const { left, arrow } = edgeDir(px, py, L.W);
      /* 同じ側のラベルは重ならないよう、空いている上か下へずらす */
      const list = left ? edgeL : edgeR;
      const lo = 44,
        hi = L.H - 72;
      const base = Math.max(lo, Math.min(hi, py - 10));
      const top =
        Array.from({ length: L.H }, (_, i) => base + (i % 2 ? 2 : -2) * ((i + 1) >> 1)).find(
          (y) =>
            y >= lo &&
            y <= hi &&
            !list.some((v) => Math.abs(v - y) < 36) &&
            !used.some(([a, b]) => (left ? a < 110 : a > L.W - 110) && Math.abs(b - y - 14) < 28),
        ) ?? base;
      list.push(top);
      h.push(
        `<span class="pn-edge ${left ? 'pn-l' : 'pn-r'}" style="top:${top.toFixed(0)}px">${left ? `${arrow} ` : ''}${esc(m.name)}${left ? '' : ` ${arrow}`}<br>${dms(sep)}</span>`,
      );
    }
  });
  if (nm$.value === 'on' && sh$.value === 'on') h.push(...shadowLabels(M, st, mode, L, MOONS));
  h.push(...innerMarks(mode, L.cx, L.cy, L.rad, L.W, L.H, nm$.value === 'on' && L.W >= 640 && main.pz.z >= 1, used));
  $('#labs').innerHTML = h.join('');
  const fov = (L.W / L.rad) * rs;
  txt('#v-lab', `視野 ${(fov / 60).toFixed(1)}′`);
  txt('#v-lab2', bottomNote());
}

/** 環のすぐ外の 15 個の丸と名前。土星の裏のものは出さない。名前は互いに重なるなら出さない */
function innerMarks(
  mode: Orient,
  cx: number,
  cy: number,
  rad: number,
  W: number,
  H: number,
  names: boolean,
  used: [number, number][],
): string[] {
  const g = st.geo;
  const out: string[] = [];
  /* 大きなものから名前を置く */
  const order = INNER.map((_, k) => k).sort((a, b) => INNER[b][1] - INNER[a][1]);
  for (const k of order) {
    const [nm] = INNER[k];
    const v = mul(g.M, innerPos(k, g.jdTT - g.lt));
    const [sx, sy, sz] = screenOf(M, st, mode, v);
    if (sz > 0 && Math.hypot(sx, sy * (RE / RP)) < 1) continue;
    const px = cx + sx * rad,
      py = cy - sy * rad;
    if (px < 0 || px > W || py < 0 || py > H) continue;
    const veil = ringVeil(v);
    out.push(
      `<span class="pn-sd pn-sm" style="left:${px.toFixed(1)}px;top:${py.toFixed(1)}px;opacity:${veil.toFixed(2)}"></span>`,
    );
    /* 環の縁に沿う衛星は拡大するまで名前を出さない。土星の上と、図の端のラベルと重なる所にも出さない */
    const hug = INNER[k][2] < 145000 && main.pz.z < 2.5;
    if (
      !names ||
      hug ||
      Math.hypot(sx, sy * (RE / RP)) < 1.1 ||
      px < 130 ||
      px > W - 130 ||
      used.some(([a, b]) => Math.abs(a - px) < 64 && Math.abs(b - py) < 16)
    )
      continue;
    used.push([px, py]);
    out.push(
      `<span class="pn-sl pn-si" style="left:${px.toFixed(1)}px;top:${(py + 4).toFixed(1)}px">${esc(nm)}</span>`,
    );
  }
  return out;
}

/** 窓の下の注記: 地平線の下、見えている環の面 */
function bottomNote(): string {
  const parts: string[] = [];
  if (st.alt < 0) parts.push(`地平線の下 ${minus(st.alt.toFixed(1))}°`);
  const { b, bs } = ringTilt(st.geo);
  const side = b >= 0 ? '北面' : '南面';
  parts.push(b * bs < 0 ? `環の${side} · 日の当たらない面` : `環の${side}`);
  return parts.join(' · ');
}

const narrow = widthQuery('--max-640');

/* ---------- 衛星の並び ---------- */
const sview = $('#sview');
const scv = $<HTMLCanvasElement>('#sc');
const icon = document.createElement('canvas');
/** 並びの片側の広さ（赤道半径）。夜ごとに衛星の離れの最大から決める */
let stripR = 30;
/** その夜のレアまでの衛星の上下の離れの最大（赤道半径）。外の衛星は図の端で止める */
let stripY = 3;
function drawStrip(): void {
  const W = sview.clientWidth,
    H = sview.clientHeight;
  const dpr = pixelRatio(2);
  resizeCanvas(scv, W, H, dpr);
  const c = scv.getContext('2d');
  if (!c) return;
  c.fillStyle = '#000';
  c.fillRect(0, 0, scv.width, scv.height);
  /* 細長い図に収めるため、向きの選択に依らず赤道を横にする */
  const mode: Orient = 'planet';
  const g = st.geo;
  /* 近くに衛星が集まる夜も、土星とその上の名前が図に収まる広さにする */
  const R = Math.max(stripR, W / 2 / Math.max(10, H / 2 - 26), (stripY * W) / 2 / Math.max(10, H / 2 - 14));
  const k = W / 2 / R;
  const rad = k;
  if (renderer) {
    const n = Math.max(8, Math.round(rad * 2 * (RING_OUT + 0.2) * dpr));
    if (icon.width !== n) icon.width = icon.height = n;
    const u = planetUniforms(M, st, mode, moonLooks(M, MOONS, g), {
      shift: 0,
      minn: MINN,
      gain: GAIN,
      shadows: sh$.value === 'on',
    });
    u.moons = [];
    u.ring = ringU(rad * dpr);
    renderer.icon(u, icon, rad * dpr);
    c.drawImage(icon, scv.width / 2 - n / 2, scv.height / 2 - n / 2);
  }
  const rs = st.diam / 2;
  const h: string[] = [];
  /* 高さが足りないので、名前が横に重なる衛星は名前を上に出す。上も重なるなら出さない */
  const below: [number, number][] = [];
  const above: [number, number][] = [];
  /* 名前と離れの値に要る高さ [px]。狭い画面では離れの値を出さない（planet.css の --max-640） */
  const room = narrow.matches ? 24 : 37;
  const hits = (list: [number, number][], x: number, w: number) =>
    list.some(([a, b]) => Math.abs(a - x) < (b + w) / 2 + 4);
  MOONS.forEach((m, i) => {
    const [sx, sy] = screenOf(M, st, mode, g.moons[i]);
    const px = W / 2 + sx * k;
    const pyTrue = H / 2 - sy * k;
    const py = Math.max(5, Math.min(H - 5, pyTrue));
    const clip = pyTrue < 5 ? ' pn-clipu' : pyTrue > H - 5 ? ' pn-clipd' : '';
    const ms = moonState(M, g, i);
    const inBody = Math.hypot(sx, sy) < 1.05;
    const inRing = Math.hypot(sx, sy) < RING_OUT && ringVeil(g.moons[i]) < 0.5;
    if (!inBody)
      h.push(
        `<span class="pn-sd${clip}${ms.oc || inRing ? ' pn-hid' : ms.ec ? ' pn-dim' : ''}" style="left:${px.toFixed(1)}px;top:${py.toFixed(1)}px"></span>`,
      );
    if (nm$.value === 'on') {
      const sep = Math.hypot(...skyOffset(g, g.moons[i], RE)) * rs;
      const w = m.name.length * 11.5;
      const x = labelX(px, w, W);
      const lx = x.toFixed(1);
      const up = py > H - room || (!inBody && hits(below, x, w) && py > room);
      if (!inBody && hits(up ? above : below, x, w)) return;
      if (!inBody) (up ? above : below).push([x, w]);
      h.push(
        inBody
          ? `<span class="pn-sl pn-up" style="left:${lx}px;top:${(H / 2 - rad - 6).toFixed(1)}px">${esc(m.name)}</span>`
          : `<span class="pn-sl${up ? ' pn-up' : ''}" style="left:${lx}px;top:${(up ? py - 8 : py + 8).toFixed(1)}px">${esc(m.name)}<small>${(sep / 60).toFixed(1)}′</small></span>`,
      );
    }
  });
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
  txt('#o-diam', `${st.diam.toFixed(1)}″ · ${(st.diam * RING_OUT).toFixed(1)}″`);
  txt('#o-mag', minus(st.mag.toFixed(2)));
  const { b, bs } = ringTilt(st.geo);
  txt('#o-tilt', `${signed(b)}° · ${signed(bs)}°`);
  txt('#o-altaz', `${minus(st.alt.toFixed(1))}° · ${st.az.toFixed(1)}°`);
  datePicker.sync();
}
const datePicker = clockPicker(clock, local, tzh);

/* ---------- 夜 ---------- */
const nights = new Nights({ jd: () => clock.jd, nightStart, key: siteKey, onNew: stripRange });
function resetNight(): void {
  nights.reset();
  band.reset();
  moves.reset();
  seaKey = '';
  keyKey = '';
  top.reset();
}

/** 衛星の並びの広さ: その夜の 12 時間の衛星の離れの最大の 1.15 倍（赤道半径） */
function stripRange(n0: number): void {
  let mx = 6,
    my = 2;
  for (let t = n0 + 0.2; t <= n0 + 0.8; t += 1 / 24) {
    const g = E.at(t);
    g.moons.forEach((m, k) => {
      const [x, y] = toPlanetXY(g, m);
      mx = Math.max(mx, Math.abs(x));
      if (k < 5) my = Math.max(my, Math.abs(y));
    });
  }
  stripR = mx * 1.15;
  stripY = my * 1.1;
}
/** 土星の北を上にした画面の位置（赤道半径） */
function toPlanetXY(g: Geo, v: Vec3): [number, number] {
  const b = basis({ ...st, geo: g, P: g.P }, 'planet');
  return [dot(v, b.r) / RE, dot(v, b.u) / RE];
}

/* ---------- タイムライン ---------- */
const band = new TimeBand({ E, clock, time, obs, names: NAMES, key: siteKey });

/* ---------- 環の傾きの列 ---------- */
const TILT_J0 = calToJd(1900, 1, 1);
const TILT_J1 = calToJd(2101, 1, 1);
let tiltPts: TiltPoint[] = [];
let tiltCross: Crossing[] = [];
let tiltWide: TiltPoint[] = [];
let tiltReady = false;
let tiltStarted = false;
/** 1900〜2100 年の傾きを 15 日おきに、描画を止めないよう少しずつ求める */
async function loadTilt(): Promise<void> {
  if (tiltStarted) return;
  tiltStarted = true;
  const pts: TiltPoint[] = [];
  let t = TILT_J0;
  while (t <= TILT_J1) {
    const stop1 = perfNow() + 8;
    while (t <= TILT_J1 && perfNow() < stop1) {
      pts.push(tiltAt(t));
      t += 15;
    }
    await idle();
  }
  tiltPts = pts;
  tiltCross = crossings(pts);
  await idle();
  tiltWide = widest(pts, tiltCross);
  tiltReady = true;
  keyKey = '';
  tiltKey = '';
  clock.later(true);
}

/* ---------- 主な日時 ---------- */
let keyKey = '';
let nextOpp: number | undefined;
let nextTitan: number | null | undefined;
let keyJob = 0;
function drawKeys(): void {
  const n = nights.get();
  const key = `${n.key}|${tiltReady}`;
  /* 再生中は探さず、止めたときに探す */
  if (keyKey !== key && !clock.playing) {
    keyKey = key;
    nextTitan = undefined;
    void searchKeys(++keyJob);
  }
  const ch: string[] = [];
  const chip = (t: number | null | undefined, label: string) => {
    if (t === null) return;
    ch.push(
      t === undefined
        ? `<button type="button" class="chip" disabled>${label} <small>…</small></button>`
        : `<button type="button" class="chip" data-j="${t}">${label} <small>${local(t).year}/${md(t)}</small></button>`,
    );
  };
  chip(nextOpp, '衝');
  chip(tiltReady ? (tiltWide.find((p) => p[0] > clock.jd)?.[0] ?? null) : undefined, '環の開きが最大');
  chip(
    tiltReady ? (tiltCross.find((c) => c.who === 'earth' && c.t > clock.jd)?.t ?? null) : undefined,
    '次に環が真横になる日',
  );
  chip(nextTitan, 'タイタンの影');
  showKeys(ch.join(''));
}
/** 次の衝と、次のタイタンの影を探す */
async function searchKeys(job: number): Promise<void> {
  const from = clock.jd;
  if (!nextOpp || nextOpp < from || nextOpp - from > 400) nextOpp = opposition(E, from);
  clock.later();
  void loadTilt();
  if (!tiltReady) return;
  /* タイタンの影は環が真横に近い年だけなので、太陽が次に環の面を横切る時の前後を探す。見えるかどうかは問わない */
  const edge = tiltCross.find((c) => c.who === 'sun' && c.t > from - 500);
  if (!edge) {
    nextTitan = null;
    clock.later();
    return;
  }
  let found: number | null = null;
  for (let a = Math.max(from, edge.t - 700); a < edge.t + 700 && found === null; a += 30) {
    if (job !== keyJob) return;
    for (const p of findPasses(E, 5, a, a + 30)) {
      if (p.kind === 'SH' && p.t0 > from) {
        found = (p.t0 + p.t1) / 2;
        break;
      }
    }
    await idle();
  }
  if (job !== keyJob) return;
  nextTitan = found;
  clock.later();
}
/* 主な日時のボタンは、日付の桁や探している間の「…」で幅が変わり折り返しが変わる。4 つとも最も長い日付で並んだ高さを取っておく */
reserveHeight(
  $('#keys'),
  [
    ['衝', '環の開きが最大', '次に環が真横になる日', 'タイタンの影']
      .map((l) => `<button type="button" class="chip">${l} <small>2099/12/31</small></button>`)
      .join(''),
  ],
  { html: true },
);
bindKeys(clock);

/* ---------- すべての衛星 ---------- */
const all = new AllMoons({
  M,
  moons: MOONS,
  inner: INNER,
  innerPos,
  table: `${BASE}saturn/moons.json`,
  gm: GM_SAT,
  colors: ['#ee8458', '#e8b52e', '#6cc37d', '#b394e0', '#5fb3e0'],
  body: '#d8c79c',
  /* 既定は土星から 2700 万 km までが窓の高さに入る大きさ */
  reach: 27e6,
  state: () => st,
  orient: () => or$.value,
  names: () => nm$.value === 'on',
});

/* ---------- 北から見た軌道 ---------- */
/** 表の範囲で切らないフェーベの位置 */
const phoebeTable: MoonTable = {
  t0: PHOEBE.t0,
  dt: PHOEBE.dt,
  n: PHOEBE.n,
  groups: [],
  moons: [{ n: '', g: 0, d: 0, s: PHOEBE.s.map((v, i) => (i % 6 < 3 ? v * 10 : v / 10)) }],
};
const top = new OrbitTop(
  () => clock.jd,
  (g, p2d, sun) => {
    const ph = tablePos(phoebeTable, 0, g.jdTT - g.lt, GM_SAT);
    const vs: Vec3[] = [...g.moons, ph ? mul(g.M, ph) : [ORBITS[8] * RE, 0, 0]];
    /* 外の 4 個と、土星の影の範囲にいる衛星に名前を付ける */
    const names = vs.map((_, k) => {
      if (k === 8) return 'フェーベ';
      if (k >= 5) return NAMES[k];
      return moonState(M, g, k).ec ? NAMES[k] : '';
    });
    return orbitSat({
      moons: vs.map((m) => {
        const [x, y] = p2d(m);
        return [x / RE, y / RE];
      }),
      names,
      orbits: ORBITS,
      dashed: [7, 8],
      sun,
      ring: [R0 / RE, RING_OUT],
    });
  },
);
$('#tkey').innerHTML = [
  ...NAMES.map((nm, k) => `<span class="pn-k${k + 1}"><i class="pn-idot2"></i>${esc(nm)}</span>`),
  '<span class="pn-kx"><i class="pn-idot2"></i>フェーベ</span>',
].join('');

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
  xMax: 30,
  ring: RING_OUT,
  legend: '<span><i class="pn-ibody"></i>土星と環</span>',
});

/* ---------- タイタンの影の季節 ---------- */
/** 見える間の始まりと終わり（見えなければ null） */
function visibleSpan(p: MoonPass, o = obs()): [number, number] | null {
  let a: number | null = null,
    b: number | null = null;
  for (let t = p.t0; t <= p.t1; t += 1 / 96) {
    if (visibleAt(E, t, o)) {
      if (a === null) a = t;
      b = t;
    }
  }
  return a === null || b === null ? null : [a, b];
}
const SEASONS = {
  '2025': { d0: calToJd(2024, 6, 1), d1: calToJd(2026, 2, 15) },
  '2038': { d0: calToJd(2038, 6, 1), d1: calToJd(2039, 9, 15) },
};
/** 図の縦の範囲（表示の時刻帯の 0 時からの時間。正午から次の正午まで） */
const SEA_H0 = 12;
const SEA_H1 = 36;
const passCache = new Map<string, Promise<MoonPass[]>>();
function seasonPasses(id: '2025' | '2038'): Promise<MoonPass[]> {
  let p = passCache.get(id);
  if (!p) {
    const { d0, d1 } = SEASONS[id];
    p = (async () => {
      const out: MoonPass[] = [];
      for (let a = d0; a < d1; a += 30) {
        await idle();
        out.push(...findPasses(E, 5, a, Math.min(d1, a + 30)));
      }
      /* 月の境をまたいだ通過をつなぐ */
      const joined: MoonPass[] = [];
      for (const x of out.sort((u, v) => u.t0 - v.t0)) {
        const y = joined.find((z) => z.kind === x.kind && Math.abs(z.t1 - x.t0) < 1e-6);
        if (y) y.t1 = x.t1;
        else joined.push({ ...x });
      }
      return joined;
    })();
    passCache.set(id, p);
  }
  return p;
}
let seaKey = '';
/** tm は見える間の中央（見えなければ通過の中央）、vis は見える時間 [時] */
let seaEv: (MoonPass & { tm: number; vis: number })[] = [];
let seaSel = -1;
let seaVis: { d: number; a: number; b: number }[] = [];
function drawSeason(): void {
  const id = ts$.value;
  const key = `${id}|${picker.place.lat}|${picker.place.lon}|${tz$.value}`;
  if (key === seaKey) return;
  seaKey = key;
  const o = obs();
  const { d0, d1 } = SEASONS[id];
  void seasonPasses(id).then((all) => {
    if (seaKey !== key) return;
    seaEv = all.map((p) => {
      const v = visibleSpan(p, o);
      return { ...p, tm: v ? (v[0] + v[1]) / 2 : (p.t0 + p.t1) / 2, vis: v ? (v[1] - v[0]) * 24 : 0 };
    });
    const isShadow = (e: { kind: string }) => e.kind === 'SH';
    const firstVisible = seaEv.findIndex((e) => isShadow(e) && e.vis > 0);
    seaSel = firstVisible >= 0 ? firstVisible : seaEv.findIndex(isShadow);
    /* 見える時間（3 日おき） */
    seaVis = [];
    for (let d = d0; d <= d1; d += 3) {
      const a0 = dayStart(d) + SEA_H0 / 24;
      let a = SEA_H1,
        b = SEA_H0;
      for (let t = a0; t <= a0 + 1; t += 1 / 48) {
        if (sunAlt(t, o) < SUN_SET && altFast(E, t, o) > 5) {
          const hr = SEA_H0 + (t - a0) * 24;
          a = Math.min(a, hr);
          b = Math.max(b, hr);
        }
      }
      seaVis.push({ d: dayStart(d), a, b: a > b ? SEA_H0 : b });
    }
    renderSeason();
    renderTitan();
  });
}
function renderSeason(): void {
  const { d0, d1 } = SEASONS[ts$.value];
  const ticks: { d: number; label: string }[] = [];
  const c0 = local(d0);
  const months = Math.ceil((d1 - d0) / 30.4);
  const stepM = months > 16 ? 4 : 2;
  for (let k = 0; k <= months; k += stepM) {
    const m0 = c0.month - 1 + k;
    const y = c0.year + Math.floor(m0 / 12);
    const mo = ((m0 % 12) + 12) % 12;
    const d = calToJd(y, mo + 1, 1) - tzh() / 24;
    if (d <= d1) ticks.push({ d, label: mo === 0 || k === 0 ? `${y}/${mo + 1}` : `${mo + 1}月` });
  }
  $('#sea').innerHTML = season({
    d0,
    d1,
    h0: SEA_H0,
    h1: SEA_H1,
    tz: tzh(),
    events: seaEv.map((e) => ({
      t: e.tm,
      kind: e.kind === 'SH' ? ('occ' as const) : ('ecl' as const),
      a: 5,
      depth: e.vis > 0 ? 0.25 : 0,
    })),
    vis: seaVis,
    ticks,
    today: nightStart(clock.jd) - 0.5,
    sel: seaSel,
  });
}
function renderTitan(): void {
  const e = seaEv[seaSel];
  const count = (kind: string) => {
    const v = seaEv.filter((x) => x.kind === kind);
    return `<b>${v.filter((x) => x.vis > 0).length}</b> / ${v.length} 回`;
  };
  $('#tit-c').innerHTML = `${esc(picker.place.name)}で見える<br>影 ${count('SH')} · 通過 ${count('TR')}`;
  if (!e) {
    txt('#tit-h', '');
    txt('#tit-p', '');
    return;
  }
  txt('#tit-h', `${e.kind === 'SH' ? 'タイタンの影' : 'タイタンの通過'} ${ymd(e.t0)}`);
  txt('#tit-p', `${hm(e.t0)}〜${hm(e.t1)} · ${e.vis > 0 ? `見える ${e.vis.toFixed(1)} 時間` : '見えない'}`);
}
bindSeason((i) => {
  seaSel = i;
  const m = seaEv[seaSel];
  if (m) clock.setJd(m.tm);
  renderSeason();
  renderTitan();
});

/* ---------- 環の傾き ---------- */
let tiltKey = '';
let tiltWin = { y0: 1900, y1: 2101 };
const yearOf = (t: number) => 2000 + (t - 2451544.5) / 365.25;
const tilt = $<SVGSVGElement>('#tilt');
let tiltVisible = false;
new IntersectionObserver(
  (es) => {
    tiltVisible = es[es.length - 1].isIntersecting;
    if (tiltVisible) {
      void loadTilt();
      clock.later(true);
    }
  },
  { rootMargin: '300px' },
).observe(tilt);
function drawTilt(): void {
  if (!tiltReady || !tiltVisible) return;
  const key = `${tr$.value}|${tz$.value}`;
  if (key !== tiltKey) {
    tiltKey = key;
    tiltWin = tr$.value === 'near' ? { y0: 2020, y1: 2045 } : { y0: 1900, y1: 2101 };
    tilt.innerHTML = tiltChart({
      ...tiltWin,
      pts: tiltPts.map((p) => [yearOf(p[0]), p[1], p[2]]),
      every: tr$.value === 'near' ? 5 : 50,
      marks: tiltCross.filter((c) => c.who === 'earth').map((c) => yearOf(c.t)),
    });
    renderCross();
  }
  const y = yearOf(clock.jd);
  const inside = y >= tiltWin.y0 && y <= tiltWin.y1;
  const x = ((y - tiltWin.y0) / (tiltWin.y1 - tiltWin.y0)) * TILT.w;
  document.getElementById('tnow')?.setAttribute('d', inside ? `M${x.toFixed(1)} 0V${TILT.h}` : '');
  const tt = document.getElementById('tnowt');
  if (tt) {
    tt.setAttribute('x', Math.max(30, Math.min(TILT.w - 30, x)).toFixed(1));
    tt.textContent = inside ? `${signed(ringTilt(st.geo).b)}°` : '';
  }
}
/** 今の前後の環の面の通過の一覧（前の季節と次の季節） */
function renderCross(): void {
  const i = tiltCross.findIndex((c) => c.t > clock.jd);
  const list = tiltCross.slice(Math.max(0, i - 2), i + 5);
  $('#tilt-list').innerHTML = `<h3>環の面の通過</h3>${list
    .map(
      (c) =>
        `<button type="button" class="pn-crow" data-j="${c.t}"><b>${ymd(c.t)}</b><span class="${c.who === 'earth' ? 'pn-kte' : 'pn-kts'}">${c.who === 'earth' ? '地球' : '太陽'}</span></button>`,
    )
    .join('')}`;
}
$('#tilt-list').addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLElement>('.pn-crow');
  if (b?.dataset.j) clock.setJd(Number(b.dataset.j));
});
tilt.addEventListener('click', (e) => {
  const pt = tilt.createSVGPoint();
  pt.x = e.clientX;
  pt.y = e.clientY;
  const m = tilt.getScreenCTM();
  if (!m) return;
  const q = pt.matrixTransform(m.inverse());
  if (q.x < 0 || q.x > TILT.w) return;
  clock.setJd(2451544.5 + (tiltYear(tiltWin, q.x) - 2000) * 365.25);
});

/* ---------- 描く ---------- */
function frame(): void {
  st = planetState(M, clock.jd, obs());
  nights.get();
  drawMain();
  drawStrip();
  drawNumbers();
  band.draw();
  drawKeys();
  all.draw();
  top.draw(st.geo);
  moves.draw();
  drawTilt();
  if (clock.full || !clock.playing) drawSeason();
}
new ResizeObserver(() => clock.later()).observe(main.view);

/* ---------- 始める ---------- */
txt('#hd-sat', `${picker.place.name}から見た土星`);
const busy = $('#v-busy');
/** 読み終えていないもの（模様と環の表） */
let loading = 2;
const loaded = () => {
  busy.hidden = --loading === 0;
};
/** 文脈を失ったら、描くのをやめて読み込み直しを頼む（戻ったあとの作り直しはしない）。惑星の画像を使うタイムラインも止まり、数値と図は動く */
const glLoss = watchGLLoss(
  main.canvas,
  { msg: $('#v-msg'), view: main.view, busy },
  {
    /* 失うと空になる WebGL のキャンバスを直接見せるので、止まった絵は残らない */
    kept: () => false,
    stop: () => {
      renderer = null;
      /* 名前と影のラベルは映像の上に重ねているので、映像がないなら消す */
      $('#labs').replaceChildren();
    },
  },
);
try {
  renderer = new PlanetRenderer(main.canvas, { rings: true });
  const r = renderer;
  r.load(`${BASE}saturn/s2025a.webp`)
    .then(() => clock.later(true))
    .catch(() => {
      /* 失ったあとに届いた別の失敗で、読み込み直しの頼みを書き換えない */
      if (glLoss.lost) return;
      const v = $('#v-msg');
      v.hidden = false;
      v.textContent = '模様を読み込めませんでした。';
    })
    .finally(loaded);
  loadRingTable(BASE)
    .then((tab) => {
      ringTab = tab;
      r.loadRings(ringTab, RING_N);
      clock.later(true);
    })
    .catch(() => {
      /* 失ったあとに届いた別の失敗で、読み込み直しの頼みを書き換えない */
      if (glLoss.lost) return;
      const v = $('#v-msg');
      v.hidden = false;
      v.textContent = '環のデータを読み込めませんでした。';
    })
    .finally(loaded);
} catch (e) {
  renderer = null;
  glLoss.fail(e, 'このブラウザでは WebGL2 を使えないため、土星の映像を表示できません。');
}
initPlanetFullscreen();
clock.later(true);
