/**
 * 日食のページのエントリポイント: 日食（NASA のベッセル要素）と観測地 → 地方食 → 空・太陽・地図・地球・時刻の図・一覧・サロス系列
 */

import { observerXYZ } from '@lib/astro/earth';
import { deltaTSigma } from '@lib/astro/time';
import { type LandMask, landMask, type Rings } from '@lib/geo/land';
import {
  alongGreatCircle,
  cutLine,
  cutRing,
  D2R,
  equalEarth,
  equirect,
  type LatLon,
  orthographic,
  type Projection,
} from '@lib/geo/projection';
import {
  claimSite,
  coordText,
  decideSite,
  locateHere,
  okPlaceWithHeight,
  type Place,
  placeNear,
  placeOfParams,
  placeOfRow,
  preloadPlaces,
  type Row,
  stepHit,
  suggestPlaces,
  TOKYO,
} from '@lib/geo/site';
import { perfNow } from '@lib/num/clock';
import { minus } from '@lib/num/format';
import { initToolPage } from '@lib/page/tool-page';
import { Choice } from '@lib/ui/choice';
import { $, $$, esc, setText as txt } from '@lib/ui/dom';
import { RM } from '@lib/ui/motion';
import { ParamGroup } from '@lib/ui/param';
import { intMinus } from '@lib/ui/param-def';
import { store, stored } from '@lib/ui/store';
import { storedString } from '@lib/ui/stored';
import { calAt, dayGap } from './calendar';
import * as data from './data';
import { drawGlobe, viewDir } from './draw-globe';
import { drawMap, MAP_STYLE } from './draw-map';
import { drawSky, makeCorona, SunPainter } from './draw-sky';
import { eclipseIcon, typicalDisks } from './icon';
import {
  disksOf,
  type Geom,
  geomAt,
  HORIZON,
  type Local,
  localCircumstances,
  overlapFraction,
  type Seen,
  type Site,
} from './local';
import { type Key, PARAMS } from './params';
import { centralPoint, limitPoint, trace } from './path';
import { fluxLUT, snapAt } from './shade';
import { activityOf, sunAxisPA } from './solar';
import { eventsOf, fluxOf, type Sample, timelineSvg, timeX } from './timeline';

const R2D = 180 / Math.PI;
const p2 = (n: number) => String(n).padStart(2, '0');

initToolPage();

/* ---------- 観測地 ---------- */
const savedSite = stored('site');
let site: Place = okPlaceWithHeight(savedSite) ? savedSite : TOKYO;
const siteRad = (): Site => ({ lat: site.lat * D2R, lon: site.lon * D2R, h: site.h });

/* ---------- 選択肢 ---------- */
const tz$ = new Choice<'jst' | 'ut'>($('#p-tz'), () => {
  dirty.curve = dirty.out = dirty.list = true;
  // 日付と年も変わる
  void runFind();
  drawSarosPaths();
  later();
});
const zm$ = new Choice($('#p-zm'), () => {
  dirty.sky = true;
  later();
});
const sp$ = new Choice($('#p-sp'));
const view$ = new Choice<'l1' | 'geo' | 'moon'>($('#p-view'), () => {
  gOff = [0, 0];
  dirty.globe = true;
  later();
});
const sm$ = new Choice<'all' | 'one'>($('#p-sm'), () => drawSarosPaths());
const fk$ = new Choice<'y' | 's'>($('#p-fk'), () => {
  // 年とサロス番号は値の意味が違うので、選んでいる日食の値を入れ直す
  fillFind();
  void runFind();
});
/** 一覧の種類: 見える日食・検索・サロス */
const lm$ = new Choice<Mode>($('#p-lm'), (m) => {
  showMode(m);
  if (m === 'saros') setMain('saros');
  else if (mainView === 'saros') setMain('sun');
  if (m === 'find' && !fq.value) {
    fillFind();
    void runFind();
  }
});

/* 緯度・経度・標高: 行で変えたら「指定した地点」にする。値は観測地として保存するので、行では保存しない */
const G = new ParamGroup<Key>(
  PARAMS.map((d) => ({ ...d, v: d.k === 'lat' ? TOKYO.lat : d.k === 'lon' ? TOKYO.lon : 0 })),
  (v, k) => {
    if (!k) return;
    decideSite();
    setSite(placeOfParams(v), false);
  },
  null,
  { save: false },
);

/* ---------- 状態 ---------- */
let ecl: data.Eclipse | null = null;
let L: Local | null = null;
/** 表示の時刻: 要素の t（t0 からの TD の時間） */
let t = 0;
let span: [number, number] = [-3, 3];
let paths: { central: LatLon[][]; limits: [LatLon[][], LatLon[][]] } | null = null;
let corona = makeCorona(1, 0, 0.5);
const painter = new SunPainter();
let rings110: Rings | null = null;
let rings50: Rings | null = null;
let mask: LandMask | null = null;

const dirty = { sky: true, curve: true, reg: true, globe: true, out: true, list: true };
let raf = 0;
let lastMap = 0;
function later(): void {
  if (!raf) raf = requestAnimationFrame(update);
}

/* ---------- 時刻の表記 ---------- */
const tzh = () => (tz$.value === 'ut' ? 0 : 9);
const tzName = () => (tz$.value === 'ut' ? '世界時' : '日本時間');
/** t を、選んだ表記の暦（UT1 = TD − ΔT） */
const calOf = (tt: number, e = ecl as data.Eclipse) => calAt(e.el, tt, tzh());
function hms(tt: number, sec = true, e = ecl as data.Eclipse): string {
  const c = calOf(tt, e);
  const s = Math.floor(c.hour * 3600);
  const hh = Math.floor(s / 3600);
  const mm = Math.floor(s / 60) % 60;
  return sec ? `${hh}:${p2(mm)}:${p2(s % 60)}` : `${hh}:${p2(mm)}`;
}
const yearStr = (y: number) => (y < 0 ? `−${-y}` : String(y));
/** 地球全体での食の最大の時刻 */
const tGreatest = (e: data.Eclipse) => (e.entry.jd - e.el.jd0) * 24;
/**
 * 日付。目録の日付は力学時のものなので使わず、選んだ表記の暦で出す。
 * tt は基準の時刻で、省くと地球全体での食の最大。観測地で見える日食では、その場所での食の最大を渡す
 */
const dateStr = (e: data.Eclipse, tt = tGreatest(e)) => {
  const c = calOf(tt, e);
  return `${yearStr(c.year)}-${p2(c.month)}-${p2(c.day)}`;
};
const yearOf = (e: data.Eclipse) => yearStr(calOf(tGreatest(e), e).year);
const TYPE: Record<string, string> = { T: '皆既日食', A: '金環日食', H: '金環皆既日食', P: '部分日食' };
const TYPE_S: Record<string, string> = { T: '皆既', A: '金環', H: '金環皆既', P: '部分' };
const durStr = (s: number) => `${Math.floor(s / 60)}分${(s % 60).toFixed(1).padStart(4, '0')}秒`;
const durShort = (s: number) => {
  // 先に秒に丸める（299.6 秒が 4分60秒 にならないように）
  const r = Math.round(s);
  return s > 0 ? `${Math.floor(r / 60)}分${p2(r % 60)}秒` : '—';
};
const DIRS = [
  '北',
  '北北東',
  '北東',
  '東北東',
  '東',
  '東南東',
  '南東',
  '南南東',
  '南',
  '南南西',
  '南西',
  '西南西',
  '西',
  '西北西',
  '北西',
  '北北西',
];
const dirOf = (az: number) => DIRS[Math.round(((az * R2D) % 360) / 22.5) % 16];
const SUP: Record<string, string> = {
  '-': '⁻',
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
};
/** 小さい値を 5.7×10⁻⁵ の形に */
const sci = (v: number) => {
  const [m, e] = v.toExponential(1).split('e');
  return `${m.replace(/\.0$/, '')}×10${[...String(Number(e))].map((c) => SUP[c] ?? c).join('')}`;
};
const pct = (v: number) => (v >= 0.9999 && v < 1 ? '99.99' : (v * 100).toFixed(v > 0.995 ? 2 : 1));
const fluxStr = (f: number) => (f >= 0.01 ? f.toFixed(3) : f > 0 ? sci(f) : '0');

/* ---------- 日食を選ぶ ---------- */
async function selectEclipse(id: string, keepT = false): Promise<void> {
  const e = await data.find(id);
  if (!e) return;
  ecl = e;
  store('ecl', id);
  const el = e.el;
  // 経路: 中心線と本影（金環）の限界
  const step = 1 / 120;
  const ll = (q: { lat: number; lon: number }) => ({ lat: q.lat, lon: q.lon });
  paths = {
    central: trace(el, (tt) => centralPoint(el, tt), step).map((s) => s.map(ll)),
    limits: [
      trace(el, (tt) => limitPoint(el, tt, true, 1), step).map((s) => s.map(ll)),
      trace(el, (tt) => limitPoint(el, tt, true, -1), step).map((s) => s.map(ll)),
    ],
  };
  const yr = e.entry.year + (e.entry.month - 0.5) / 12;
  corona = makeCorona(e.entry.year * 400 + e.entry.month * 31 + e.entry.day + 7, sunAxisPA(e.entry.jd), activityOf(yr));
  local(keepT);
  dirty.list = true;
  void loadSaros();
  later();
}

/** 見出しの日付の時刻: 観測地で見える最大。見えなければ、地球全体での食の最大 */
const tHead = (e: data.Eclipse, Lx: Local) => Lx.seen?.t ?? tGreatest(e);

/** 観測地か日食が変わったとき: 地方食と、時刻の範囲 */
function local(keepT = false): void {
  if (!ecl) return;
  L = localCircumstances(ecl.el, siteRad());
  const tGE = tGreatest(ecl);
  if (L.seen && L.c1 && L.c4) span = [L.c1.t - 0.25, L.c4.t + 0.25];
  else span = [tGE - 1.5, tGE + 1.5];
  span = [Math.max(span[0], ecl.el.tmin - 1), Math.min(span[1], ecl.el.tmax + 1)];
  if (!keepT || t < span[0] || t > span[1]) t = tHead(ecl, L);
  Object.assign(dirty, { sky: true, curve: true, reg: true, globe: true, out: true });
  markSaros();
}

function setSite(p: Place, syncRows = true): void {
  site = p;
  regCenter = null;
  store('site', p);
  if (syncRows) {
    G.set('lat', p.lat, { silent: true });
    G.set('lon', p.lon, { silent: true });
    G.set('h', p.h, { silent: true });
  }
  for (const e of $$('.se-nm')) txt(e, p.name);
  txt('#loc-sub', p.sub && p.name !== p.sub ? `（${p.sub}）` : '');
  txt('#loc-coord', coordText(p.lat, p.lon));
  dirty.list = true;
  local(true);
  later();
}

/* ---------- 毎回の描画 ---------- */
function update(): void {
  raf = 0;
  if (!ecl || !L) return;
  const el = ecl.el;
  const S = siteRad();
  const P = observerXYZ(S.lat, S.lon, S.h);
  const g = geomAt(el, P, S, t, el.dt);
  const dk = disksOf(g);
  const flux = fluxOf(dk);
  const obs = overlapFraction(dk.sun, dk.moon, dk.sep);
  const phase = phaseOf(g);
  txt('#hd-ecl', `${dateStr(ecl, tHead(ecl, L))} ${TYPE[ecl.entry.type]}`);
  txt('#clk', hms(t));
  txt('#o-ph', phase);
  txt('#o-ob', `${pct(obs)} %`);
  txt('#o-f', fluxStr(flux));
  const day = Math.max(0, Math.min(1, (Math.sin(g.alt) + 0.105) / 0.157));
  const total = Math.hypot(g.u, g.v) < -g.L2;
  txt('#o-sb', fluxStr(total ? 1e-4 : Math.max(flux * day, day > 0 ? 1e-4 : 0)));
  txt('#o-sun', `高度 ${minus((g.alt * R2D).toFixed(1))}° 方位 ${(g.az * R2D).toFixed(1)}°`);
  drawSkyAndSun(g, dk, flux, total);
  if (dirty.curve) drawCurve();
  moveCursor();
  if (dirty.out) drawOut();
  if (dirty.list) void drawList();
  // 地図と地球儀は重いので、再生中は 0.12 秒に 1 度にする
  const now = perfNow();
  if (!playing || now - lastMap > 120) {
    lastMap = now;
    drawRegion();
    drawSpace();
  }
  dirty.sky = dirty.curve = dirty.out = dirty.list = dirty.reg = dirty.globe = false;
}

function phaseOf(g: Geom): string {
  if (!L || L.kind === 'none') return '欠けなし';
  if (g.alt < HORIZON) return '太陽は地平線の下';
  const m = Math.hypot(g.u, g.v);
  if (m >= g.L1) return t < L.max.t ? '食の前' : '食の後';
  if (m < Math.abs(g.L2)) return g.L2 < 0 ? '皆既' : '金環';
  const near = (c: { t: number } | null) => !!c && Math.abs(t - c.t) * 3600 < 15;
  if (near(L.c2) || near(L.c3)) return L.kind === 'total' ? 'ダイヤモンドリング' : '金環の直前・直後';
  if (L.kind === 'partial' && Math.abs(t - L.max.t) * 3600 < 30) return '食の最大';
  return '部分食';
}

/* 空（広角）と望遠の太陽 */
/** 空の図の幅の半分が表す角度 [°]。縦に近い形では狭くする */
const SKY_HALF = { wide: 62.5, tall: 40 };
const skyC = $<HTMLCanvasElement>('#sky');
const sunC = $<HTMLCanvasElement>('#sun');
const skyBusy = $('#sky-busy');
function drawSkyAndSun(g: Geom, dk: ReturnType<typeof disksOf>, flux: number, total: boolean): void {
  if (!L) return;
  // 空の向きは、見える最大のときの太陽の方位を中心に固定する（時刻を動かしても景色が回らないように）
  const azC = L.seen?.az ?? g.az;
  const half = (skyC.width / skyC.height < 1.6 ? SKY_HALF.tall : SKY_HALF.wide) * D2R;
  const alt1 = Math.min(90, Math.max(70, ((L.seen ?? L.max).alt * R2D + 18) | 0)) * D2R;
  let sunAz = g.az;
  while (sunAz - azC > Math.PI) sunAz -= 2 * Math.PI;
  while (sunAz - azC < -Math.PI) sunAz += 2 * Math.PI;
  const ang = dk.pa - g.zen;
  drawSky(skyC.getContext('2d') as CanvasRenderingContext2D, {
    w: skyC.width,
    h: skyC.height,
    az0: azC - half,
    az1: azC + half,
    alt0: -4 * D2R,
    alt1,
    sunAlt: g.alt,
    sunAz,
    sunR: dk.sun * dk.scale,
    moonR: dk.moon * dk.scale,
    moonDx: -Math.sin(ang) * dk.sep * dk.scale,
    moonDy: Math.cos(ang) * dk.sep * dk.scale,
    flux,
    total,
    seed: 7,
  });
  skyBusy.hidden = true;
  const sctx = sunC.getContext('2d') as CanvasRenderingContext2D;
  const down = g.alt < HORIZON;
  $('#sun-down').hidden = !down;
  if (down) {
    sctx.fillStyle = '#000';
    sctx.fillRect(0, 0, sunC.width, sunC.height);
    txt('#sun-lab', '');
    return;
  }
  const r = painter.draw(sctx, {
    w: sunC.width,
    h: sunC.height,
    half: Number(zm$.value) * D2R,
    disks: dk,
    zen: g.zen,
    flux,
    corona,
  });
  txt('#sun-lab', r.filtered ? '減光フィルター越し' : '肉眼');
}

/* 時刻の図: イベントのボタンと光の量の曲線 */
const tl = $('#tl');
const tlSvg = $<SVGSVGElement>('#tl-svg');
let tlW = 0;
function sampleAt(tt: number): Sample {
  const el = (ecl as data.Eclipse).el;
  const S = siteRad();
  const g = geomAt(el, observerXYZ(S.lat, S.lon, S.h), S, tt, el.dt);
  return { t: tt, f: fluxOf(disksOf(g)), alt: g.alt };
}
function drawCurve(): void {
  if (!ecl || !L) return;
  const N = 240;
  const samples = Array.from({ length: N + 1 }, (_, k) => sampleAt(span[0] + ((span[1] - span[0]) * k) / N));
  const events = eventsOf(L, tGreatest(ecl), samples, span);
  const { el } = ecl;
  const head = tHead(ecl, L);
  const keys = $('#keys');
  keys.style.setProperty('--n', String(events.length));
  keys.innerHTML = events
    .map((e) => {
      const { alt } = sampleAt(e.t);
      const low = !e.sun && alt < HORIZON - 1e-3;
      const note = e.sun ? '高度 0°' : low ? '地平線の下' : `高度 ${intMinus(alt * R2D)}°`;
      // 日をまたぐ日食では、見出しと違う日のイベントに「前日」「翌日」を添える
      const gap = dayGap(el, head, e.t, tzh());
      const day = gap < 0 ? '前日・' : gap > 0 ? '翌日・' : '';
      return `<button type="button" class="se-key${low ? ' se-low' : ''}" data-t="${e.t}"><span>${esc(e.name)}</span><b>${hms(e.t)}</b><small>${day}${note}</small></button>`;
    })
    .join('');
  tlW = tl.clientWidth;
  const h = tl.clientHeight;
  if (!tlW || !h) return;
  tlSvg.setAttribute('viewBox', `0 0 ${tlW} ${h}`);
  tlSvg.innerHTML = timelineSvg({
    w: tlW,
    h,
    span,
    samples,
    events,
    central: L.seen && L.c2 && L.c3 ? [L.c2.t, L.c3.t] : null,
    minute0: calOf(span[0]).hour * 60,
  });
}
function moveCursor(): void {
  if (tlW) $('#tl-cur').setAttribute('transform', `translate(${timeX(t, span, tlW).toFixed(1)} 0)`);
  tl.setAttribute('aria-valuenow', String(Math.round(((t - span[0]) / (span[1] - span[0])) * 1000)));
  tl.setAttribute('aria-valuetext', `${hms(t)} ${tzName()}`);
  for (const b of $$<HTMLButtonElement>('button', $('#keys')))
    b.setAttribute('aria-pressed', String(Math.abs(Number(b.dataset.t) - t) < 1e-6));
}
$('#keys').addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLButtonElement>('button[data-t]');
  if (!b) return;
  stop();
  setT(Number(b.dataset.t));
});
$('#tstep').addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLButtonElement>('button[data-s]');
  if (!b) return;
  stop();
  setT(t + Number(b.dataset.s) / 3600);
});
function setT(tt: number): void {
  t = Math.max(span[0], Math.min(span[1], tt));
  later();
}
{
  const at = (ev: PointerEvent) => {
    const r = tl.getBoundingClientRect();
    setT(span[0] + ((ev.clientX - r.left) / r.width) * (span[1] - span[0]));
  };
  tl.addEventListener('pointerdown', (ev) => {
    tl.setPointerCapture(ev.pointerId);
    stop();
    at(ev);
  });
  tl.addEventListener('pointermove', (ev) => {
    if (tl.hasPointerCapture(ev.pointerId)) at(ev);
  });
  tl.addEventListener('keydown', (ev) => {
    // ← → は 10 秒（Shift で 1 秒）、PageUp・PageDown は 1 分
    const d = { ArrowLeft: -10, ArrowRight: 10, PageDown: -60, PageUp: 60 }[ev.key];
    if (d === undefined) return;
    ev.preventDefault();
    setT(t + (ev.shiftKey && Math.abs(d) === 10 ? d / 10 : d) / 3600);
  });
}

/* 再生 */
let playing = false;
let last = 0;
function stop(): void {
  playing = false;
  $('#play').setAttribute('aria-pressed', 'false');
}
function tick(now: number): void {
  if (!playing) return;
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  t += (dt * Number(sp$.value)) / 3600;
  if (t >= span[1]) {
    t = span[1];
    stop();
  }
  update();
  if (playing) requestAnimationFrame(tick);
}
$('#play').addEventListener('click', () => {
  if (playing) return stop();
  if (t >= span[1] - 1e-6) t = span[0];
  playing = true;
  $('#play').setAttribute('aria-pressed', 'true');
  last = perfNow();
  requestAnimationFrame(tick);
});

/** キャンバスのドラッグ: 4 px 動くまではドラッグとみなさず、動かさずに離したら押したことにする */
function dragOn(
  c: HTMLCanvasElement,
  move: (dx: number, dy: number) => void,
  start: () => void,
  click?: (ev: PointerEvent) => void,
): void {
  let x0 = 0;
  let y0 = 0;
  let moved = false;
  let id: number | null = null;
  c.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0) return;
    id = ev.pointerId;
    try {
      c.setPointerCapture(ev.pointerId);
    } catch {
      /* 捕まえられなくても、キャンバスの上の動きは追える */
    }
    x0 = ev.clientX;
    y0 = ev.clientY;
    moved = false;
    start();
  });
  c.addEventListener('pointermove', (ev) => {
    if (ev.pointerId !== id) return;
    const dx = ev.clientX - x0;
    const dy = ev.clientY - y0;
    if (!moved && Math.hypot(dx, dy) < 4) return;
    moved = true;
    c.classList.add('drag');
    // CSS の大きさから、キャンバスの画素へ
    const k = c.width / c.getBoundingClientRect().width;
    move(dx * k, dy * k);
  });
  const end = (ev: PointerEvent) => {
    if (ev.pointerId !== id) return;
    id = null;
    c.classList.remove('drag');
    if (ev.type === 'pointerup' && !moved) click?.(ev);
  };
  c.addEventListener('pointerup', end);
  c.addEventListener('pointercancel', end);
}

/* 観測地のまわりの地図 */
const regC = $<HTMLCanvasElement>('#reg');
let regProj: Projection | null = null;
const regCache = {};
/** 地図の中心 [°]。null なら観測地 */
let regCenter: [number, number] | null = null;
let regRaf = 0;
function drawRegion(): void {
  if (!ecl || !paths || !rings110) return;
  const k = (9.3 / regC.width) * D2R;
  const [clat, clon] = regCenter ?? [site.lat, site.lon];
  regProj = equirect(regC.width, regC.height, clat * D2R, clon * D2R, k);
  const lut = fluxLUT(snapAt(ecl.el, t, ecl.el.dt));
  drawMap(regC.getContext('2d') as CanvasRenderingContext2D, {
    proj: regProj,
    rings: rings50 ?? rings110,
    lut,
    central: paths.central,
    limits: paths.limits,
    observer: { lat: site.lat * D2R, lon: site.lon * D2R, label: site.name },
    grat: 0,
    cache: regCache,
  });
  $('#lg-reg').hidden = ecl.entry.type === 'P';
  txt('#lg-zone', ecl.entry.type === 'A' ? '金環帯' : '皆既帯');
  $('#reg-home').hidden = !regCenter;
}
{
  let c0: [number, number] = [0, 0];
  dragOn(
    regC,
    (dx, dy) => {
      const k = 9.3 / regC.width;
      const lat = Math.max(-80, Math.min(80, c0[0] + dy * k));
      let lon = c0[1] - dx * k;
      lon = ((((lon + 180) % 360) + 360) % 360) - 180;
      regCenter = [lat, lon];
      if (!regRaf)
        regRaf = requestAnimationFrame(() => {
          regRaf = 0;
          drawRegion();
        });
    },
    () => {
      c0 = regCenter ?? [site.lat, site.lon];
    },
    async (ev) => {
      if (!regProj) return;
      const r = regC.getBoundingClientRect();
      const ll = regProj.inv(
        ((ev.clientX - r.left) / r.width) * regC.width,
        ((ev.clientY - r.top) / r.height) * regC.height,
      );
      if (!ll) return;
      const lat = ll[0] * R2D;
      let lon = ll[1] * R2D;
      lon = ((((lon + 180) % 360) + 360) % 360) - 180;
      const claim = claimSite();
      const p = await placeNear(lat, lon, 15, 4);
      if (!claim()) return;
      // 地図で選んだときは、地図の位置を動かさない
      const keep = regCenter ?? [site.lat, site.lon];
      setSite(p);
      regCenter = keep;
      drawRegion();
    },
  );
}
$('#reg-home').addEventListener('click', () => {
  regCenter = null;
  drawRegion();
});

/* 宇宙から */
const glC = $<HTMLCanvasElement>('#globe');
/** ドラッグで回した分 [rad]（視点の向きの緯度・経度に足す） */
let gOff: [number, number] = [0, 0];
let glRaf = 0;
function drawSpace(): void {
  if (!ecl || !paths || !mask) return;
  const v = view$.value;
  const s = snapAt(ecl.el, t, ecl.el.dt);
  const d = viewDir(s, v);
  const lat = Math.max(-1.55, Math.min(1.55, Math.asin(d[2]) + gOff[0]));
  const lon = Math.atan2(d[1], d[0]) + gOff[1];
  drawGlobe(glC.getContext('2d') as CanvasRenderingContext2D, {
    w: glC.width,
    h: glC.height,
    el: ecl.el,
    dt: ecl.el.dt,
    t,
    mask,
    dir: [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)],
    dist: v === 'geo' ? 6.62 : v === 'l1' ? 235 : 60,
    fill: 0.88,
    central: paths.central,
    observer: { lat: site.lat * D2R, lon: site.lon * D2R },
  });
  const turned = gOff[0] !== 0 || gOff[1] !== 0;
  const from = v === 'l1' ? '太陽の側から' : v === 'geo' ? 'ひまわりの位置から' : '月から';
  txt('#globe-cap', turned ? 'ドラッグで変えた視点から' : from);
  $('#globe-home').hidden = !turned;
}
{
  let o0: [number, number] = [0, 0];
  dragOn(
    glC,
    (dx, dy) => {
      // 画面の端から端で約 180° 回す
      const k = Math.PI / glC.width;
      gOff = [Math.max(-Math.PI, Math.min(Math.PI, o0[0] + dy * k)), o0[1] - dx * k];
      if (!glRaf)
        glRaf = requestAnimationFrame(() => {
          glRaf = 0;
          drawSpace();
        });
    },
    () => {
      o0 = gOff;
    },
  );
}
$('#globe-home').addEventListener('click', () => {
  gOff = [0, 0];
  drawSpace();
});

/* この観測地での見え方（見出しの右）と、最大のときの値 */
function drawOut(): void {
  if (!ecl || !L) return;
  const s = L.seen;
  if (s) {
    txt('#o-kind', s.kind === 'total' ? '皆既日食' : s.kind === 'annular' ? '金環日食' : '部分日食');
    txt('#o-big', s.duration > 0 ? durStr(s.duration) : '');
    txt('#o-pre', '最大時の太陽');
    txt('#o-sub', `${altStr(s)} ${dirOf(s.az)}の空`);
  } else {
    const none = L.kind === 'none';
    txt('#o-kind', none ? '欠けません' : '見えません');
    txt('#o-big', '');
    txt('#o-pre', none ? '月の影' : '太陽');
    txt('#o-sub', none ? 'ここを通りません' : '食の間は地平線の下');
  }
  txt('#o-mg', s ? s.mag.toFixed(3) : '—');
  txt('#o-oc', s ? `${pct(s.obs)} %` : '—');
  txt('#o-bdt', ecl.entry.type === 'A' ? '金環帯' : '皆既帯');
  txt('#o-bd', zoneStr());
}

/** 観測地から皆既（金環）帯までの距離と向き */
function zoneStr(): string {
  if (!ecl || !paths || !L) return '—';
  if (ecl.entry.type === 'P') return 'なし';
  const lat0 = site.lat * D2R;
  const kx = Math.cos(lat0) * 6371;
  const near = (lines: LatLon[][]) => {
    let best = { d: Number.POSITIVE_INFINITY, side: 0 };
    for (const seg of lines)
      for (let k = 1; k < seg.length; k++) {
        const a = seg[k - 1];
        const b = seg[k];
        let dl = a.lon - site.lon * D2R;
        dl = Math.atan2(Math.sin(dl), Math.cos(dl));
        let dl2 = b.lon - site.lon * D2R;
        dl2 = Math.atan2(Math.sin(dl2), Math.cos(dl2));
        const ax = dl * kx;
        const ay = (a.lat - lat0) * 6371;
        const bx = dl2 * kx;
        const by = (b.lat - lat0) * 6371;
        const vx = bx - ax;
        const vy = by - ay;
        const len = vx * vx + vy * vy || 1;
        const u = Math.max(0, Math.min(1, -(ax * vx + ay * vy) / len));
        const px = ax + u * vx;
        const py = ay + u * vy;
        const d = Math.hypot(px, py);
        // 線が東へ進むとして、観測地が線の左（北）なら +1
        if (d < best.d) best = { d, side: Math.sign(vx * -ay - vy * -ax) * Math.sign(vx || 1) };
      }
    return best;
  };
  const c = near(paths.central);
  if (!Number.isFinite(c.d)) return '—';
  const ns = (s: number) => (s > 0 ? '北' : '南');
  if (L.kind === 'total' || L.kind === 'annular') return `内側・中心線から${ns(c.side)}へ ${Math.round(c.d)} km`;
  const lim = near(paths.limits[c.side > 0 ? 0 : 1]);
  if (!Number.isFinite(lim.d) || lim.d > 3000) return '遠い';
  return `${ns(c.side)}限から${ns(c.side)}へ ${Math.round(lim.d)} km`;
}

/* ---------- 日食の一覧 ---------- */
type Mode = 'here' | 'find' | 'saros';
const itemHtml = (e: data.Eclipse, body: string, cls = '') =>
  `<button type="button" class="se-item${cls}" data-id="${e.id}" aria-pressed="${e.id === ecl?.id}">${body}</button>`;
const noneHtml = (msg: string) => `<p class="none">${msg}</p>`;
/** 観測地での見え方の短い表記 */
const hereStr = (s: Seen) =>
  s.kind === 'total'
    ? `皆既 ${durShort(s.duration)}`
    : s.kind === 'annular'
      ? `金環 ${durShort(s.duration)}`
      : `部分 ${s.mag.toFixed(3)}`;
const EDGE = { rise: '日の出', set: '日の入り' };
/** 見える最大のときの太陽の高度。日の出・日の入りなら、そう書く */
const altStr = (s: Seen) => (s.edge ? EDGE[s.edge] : `高度 ${intMinus(s.alt * R2D)}°`);

function hereItem(e: data.Eclipse, s: Seen): string {
  const d = disksOf(s);
  const icon = eclipseIcon(s.kind === 'none' ? 'partial' : s.kind, { ...d, ang: d.pa - s.zen });
  return itemHtml(
    e,
    `${icon}<b>${dateStr(e, s.t)}</b><span>世界で${TYPE_S[e.entry.type]}</span><strong>${hereStr(s)}</strong><small>${hms(s.t, false, e)}・${altStr(s)}</small>`,
  );
}
function foundItem(e: data.Eclipse): string {
  const n = e.entry;
  const kind = n.type === 'P' ? 'partial' : n.type === 'A' ? 'annular' : 'total';
  return itemHtml(
    e,
    `${eclipseIcon(kind, typicalDisks(kind, n.mag))}<b>${dateStr(e)}</b><span>${TYPE_S[n.type]}</span><strong>${n.duration > 0 ? `最長 ${durShort(n.duration)}` : `食分 ${n.mag.toFixed(3)}`}</strong><small>サロス ${n.saros}・γ ${minus(n.gamma.toFixed(4))}</small><small>${coordText(n.lat, n.lon, 1)}</small>`,
    ' se-found',
  );
}

let listToken = 0;
/** 一覧の中央に出した日食 */
let listAt = '';
async function drawList(): Promise<void> {
  if (!ecl) return;
  const my = ++listToken;
  const id = ecl.id;
  const y0 = ecl.entry.year - 10;
  const y1 = ecl.entry.year + 30;
  txt('#list-span', `${yearStr(y0)}〜${yearStr(y1)} 年`);
  const all = await data.range(y0, y1);
  if (my !== listToken) return;
  const S = siteRad();
  const box = $('#list');
  // 描き直すと消えるので、フォーカスのあった日食を覚えておく
  const focused = box.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.id : null;
  // 選ぶと並べる年の範囲も変わる。選んだ項目が見えていたなら、同じ高さに残す
  const was = box.querySelector<HTMLElement>(`[data-id="${id}"]`);
  const y = was ? was.offsetTop - box.scrollTop : 0;
  const keep = !!was && y > -was.offsetHeight && y < box.clientHeight;
  box.innerHTML =
    all
      .map((e) => {
        const { seen } = localCircumstances(e.el, S);
        return seen ? hereItem(e, seen) : '';
      })
      .join('') || noneHtml('この期間に見える日食はありません。');
  if (focused) box.querySelector<HTMLElement>(`[data-id="${focused}"]`)?.focus({ preventScroll: true });
  for (const b of $$('[data-id]', $('#find'))) b.setAttribute('aria-pressed', String(b.dataset.id === id));
  const on = box.querySelector<HTMLElement>('[aria-pressed="true"]');
  if (keep && on) {
    box.scrollTop = on.offsetTop - Math.max(0, Math.min(box.clientHeight - on.offsetHeight, y));
    listAt = id;
  } else if (listAt !== id) centerList();
}
/** 選んでいる日食を、一覧の中央に出す（一覧が隠れている間は、出したときに動かす） */
function centerList(): void {
  const box = $('#list');
  const on = box.querySelector<HTMLElement>('[aria-pressed="true"]');
  if (!ecl || !box.clientHeight) return;
  if (on) box.scrollTop = on.offsetTop - (box.clientHeight - on.offsetHeight) / 2;
  listAt = ecl.id;
}
for (const box of [$('#list'), $('#find')])
  box.addEventListener('click', (e) => {
    const id = (e.target as Element).closest<HTMLElement>('[data-id]')?.dataset.id;
    if (id) void selectEclipse(id).then(showView);
  });

/** 一覧の種類を切り替える */
function showMode(m: Mode): void {
  for (const k of ['here', 'find', 'saros']) $(`#m-${k}`).hidden = k !== m;
  if (m === 'here' && listAt !== ecl?.id) centerList();
}

/* ほかの日食を探す */
const fq = $<HTMLInputElement>('#fq');
function fillFind(): void {
  if (ecl) fq.value = String(fk$.value === 's' ? ecl.entry.saros : calOf(tGreatest(ecl)).year);
}
let findToken = 0;
async function runFind(): Promise<void> {
  const my = ++findToken;
  const v = Math.round(Number(fq.value));
  const byS = fk$.value === 's';
  txt('#f-note', byS ? '−13〜190' : '−1999〜3000 年');
  fq.placeholder = byS ? '例 145' : '例 2035';
  if (!fq.value.trim() || !Number.isFinite(v)) {
    $('#find').innerHTML = '';
    return;
  }
  let list: data.Eclipse[] = [];
  try {
    list = byS ? await data.saros(v) : await data.range(v - 5, v + 5);
  } catch {
    list = [];
  }
  if (my !== findToken) return;
  const box = $('#find');
  box.innerHTML = list.map(foundItem).join('') || noneHtml('見つかりません。');
  // 前後 5 年を並べるので、打った年を先頭に出す
  const first = byS ? undefined : list.find((e) => calOf(tGreatest(e), e).year >= v);
  box.scrollTop = first ? (box.querySelector<HTMLElement>(`[data-id="${first.id}"]`)?.offsetTop ?? 0) : 0;
}
fq.addEventListener('input', () => void runFind());
/* ---------- サロス系列 ---------- */
interface Member {
  e: data.Eclipse;
  c: string;
  band: string;
  edge: string;
  gx: number | null;
  gy: number | null;
  here: Seen | null;
}
let members: Member[] = [];
let sIdx = 0;
let sProj: Projection | null = null;
let sarosN = Number.NaN;
const sBase = $<HTMLCanvasElement>('#sbase');
const smap = $('.smap');
const sRng = $<HTMLInputElement>('#s-rng');
const tileCache = new Map<string, HTMLCanvasElement>();

async function loadSaros(): Promise<void> {
  if (!ecl) return;
  const n = ecl.entry.saros;
  if (n !== sarosN) {
    sarosN = n;
    const list = await data.saros(n);
    if (sarosN !== n) return;
    const lon0 = Math.round((ecl.entry.lon || 0) / 30) * 30 * D2R;
    sProj = equalEarth(sBase.width, lon0);
    drawSarosBase();
    const pr = sProj;
    const dOf = (pts: LatLon[]) =>
      `M${pts.map((p) => (pr.fwd(p.lat, p.lon) ?? []).map((v) => v.toFixed(1)).join(' ')).join('L')}`;
    const lineD = (seg: LatLon[]) => cutLine(alongGreatCircle(seg), lon0).map(dOf).join('');
    const bandD = (ring: LatLon[]) =>
      cutRing(alongGreatCircle(ring), lon0)
        .map((r) => `${dOf(r)}Z`)
        .join('');
    members = list.map((e) => {
      const el = e.el;
      const ll = (q: { lat: number; lon: number }) => ({ lat: q.lat, lon: q.lon });
      const c = trace(el, (tt) => centralPoint(el, tt), 1 / 30).map((s) => s.map(ll));
      const nn = trace(el, (tt) => limitPoint(el, tt, true, 1), 1 / 30).map((s) => s.map(ll));
      const ss = trace(el, (tt) => limitPoint(el, tt, true, -1), 1 / 30).map((s) => s.map(ll));
      /** 本影（金環）が通る範囲の輪郭: 北限を進み、南限を戻る */
      const rims = nn.flatMap((seg, k) => (ss[k] ? [[...seg, ...[...ss[k]].reverse()]] : []));
      const ge = pr.fwd(e.entry.lat * D2R, e.entry.lon * D2R);
      return {
        e,
        c: c.map(lineD).join(''),
        band: rims.map(bandD).join(''),
        // 面は極を通って閉じることがあるので、縁取りは輪郭だけを線で引く
        edge: rims.map((r) => lineD([...r, r[0]])).join(''),
        gx: ge ? ge[0] : null,
        gy: ge ? ge[1] : null,
        here: null,
      };
    });
    sRng.max = String(members.length);
  }
  sIdx = Math.max(
    0,
    members.findIndex((m) => m.e.id === ecl?.id),
  );
  markSaros();
}

function drawSarosBase(): void {
  if (!sProj || !rings110) return;
  drawMap(sBase.getContext('2d') as CanvasRenderingContext2D, {
    proj: sProj,
    rings: rings110,
    mask: mask ?? undefined,
    grat: 30,
    space: [12, 14, 18],
  });
}

/** 観測地が変わったとき: 系列の各回が観測地で見えるか */
function markSaros(): void {
  if (!members.length) return;
  const S = siteRad();
  for (const m of members) m.here = localCircumstances(m.e.el, S).seen;
  drawSarosPaths();
}

function drawSarosPaths(): void {
  if (!members.length) return;
  const one = sm$.value === 'one';
  for (const e of $$('.se-both')) e.hidden = one;
  let old = '';
  let fut = '';
  members.forEach((m, k) => {
    if (k < sIdx && !one) old += m.c;
    else if (k > sIdx && !one) fut += m.c;
  });
  const head = members[0].e;
  const total = head.entry.sarosLen;
  txt(
    '#hd-saros',
    `サロス ${head.entry.saros}：${yearOf(head)}〜${yearOf(members[members.length - 1].e)} 年の ${members.length} 回${members.length < total ? `（系列は全 ${total} 回）` : ''}`,
  );
  const sel = members[sIdx];
  $('#s-old').setAttribute('d', old);
  $('#s-fut').setAttribute('d', fut);
  $('#s-band').setAttribute('d', sel.band);
  $('#s-edge').setAttribute('d', sel.edge);
  $('#s-sel').setAttribute('d', sel.c);
  $('#s-sel2').setAttribute('d', sel.c);
  drawSlabs();
  sRng.value = String(sIdx + 1);
  const e = sel.e.entry;
  txt('#s-date', dateStr(sel.e));
  txt('#s-type', `${TYPE[e.type]}（${e.code}）`);
  txt('#s-pos', `${e.sarosPos} / ${e.sarosLen}`);
  txt('#s-gm', `${minus(e.gamma.toFixed(4))} · ${e.mag.toFixed(4)}`);
  txt('#s-dur', durShort(e.duration));
  const sg = deltaTSigma(e.year + (e.month - 0.5) / 12);
  txt(
    '#s-sig',
    `±${sg < 10 ? sg.toFixed(1) : Math.round(sg)} s（経度 ±${(sg * 0.004178).toFixed(sg > 100 ? 1 : 3)}°）`,
  );
  const h = sel.here;
  txt(
    '#s-hv',
    !h
      ? '見えない'
      : h.kind === 'total'
        ? `皆既 ${durShort(h.duration)}`
        : h.kind === 'annular'
          ? `金環 ${durShort(h.duration)}`
          : `${h.edge ? `${EDGE[h.edge]}の` : ''}部分食 食分 ${h.mag.toFixed(3)}`,
  );
  ($('#s-go') as HTMLButtonElement).disabled = sel.e.id === ecl?.id;
  drawTiles();
}

/** 年のラベル。選んだ回・観測地で見える回・3 回ごとの順に置き、3 回ごとのラベルは、ほかのラベルに重なるなら省く */
function drawSlabs(): void {
  const one = sm$.value === 'one';
  const pr = sProj;
  if (!pr) return;
  const k = smap.clientWidth / pr.w;
  const rank = (m: Member, i: number) => (i === sIdx ? 0 : m.here ? 1 : 2);
  const placed: { x: number; y: number; w: number; html: string }[] = [];
  const cand = members
    .map((m, i) => ({ m, r: rank(m, i) }))
    .filter(({ m, r }) => r === 0 || (!one && (r === 1 || m.e.entry.sarosPos % 3 === 2)))
    .sort((a, b) => a.r - b.r);
  for (const { m, r } of cand) {
    if (m.gx === null || m.gy === null) continue;
    const y = yearOf(m.e);
    const w = y.length * 6.5 + 10;
    const box = { x: m.gx * k, y: m.gy * k, w };
    if (r === 2 && placed.some((q) => Math.abs(q.x - box.x) < (q.w + w) / 2 && Math.abs(q.y - box.y) < 17)) continue;
    const cls = `slab${m.here ? ' vis' : ''}${r === 0 ? ' on' : ''}`;
    placed.push({
      ...box,
      html: `<span class="${cls}" style="--x:${((m.gx / pr.w) * 100).toFixed(2)}%;--y:${((m.gy / pr.h) * 100).toFixed(2)}%;--n:${y.length}">${y}</span>`,
    });
  }
  // 後のものが上に重なるので、選んだ回を最後にする
  $('#slabs').innerHTML = placed
    .reverse()
    .map((q) => q.html)
    .join('');
}

function drawTiles(): void {
  if (!mask || !rings110) return;
  const lo = Math.max(0, Math.min(members.length - 12, sIdx - 5));
  const box = $('#tiles');
  box.innerHTML = '';
  for (let k = lo; k < Math.min(members.length, lo + 12); k++) {
    const m = members[k];
    let cv = tileCache.get(m.e.id);
    if (!cv) {
      cv = document.createElement('canvas');
      cv.width = cv.height = 120;
      const el = m.e.el;
      const tge = (m.e.entry.jd - el.jd0) * 24;
      drawMap(cv.getContext('2d') as CanvasRenderingContext2D, {
        proj: orthographic(120, 120, m.e.entry.lat * D2R, m.e.entry.lon * D2R, 58),
        rings: rings110,
        mask,
        lut: fluxLUT(snapAt(el, tge, el.dt)),
        style: { ...MAP_STYLE, night: 0.22 },
        space: null,
      });
      tileCache.set(m.e.id, cv);
    }
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'tile';
    b.dataset.k = String(k);
    b.setAttribute('aria-pressed', String(k === sIdx));
    b.setAttribute('aria-label', `${dateStr(m.e)} ${TYPE[m.e.entry.type]}`);
    b.append(cv);
    const y = document.createElement('span');
    y.textContent = yearOf(m.e);
    const s = document.createElement('small');
    s.textContent = m.here ? 'ここで見える' : TYPE_S[m.e.entry.type];
    b.append(y, s);
    box.append(b);
  }
}
$('#tiles').addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLElement>('button[data-k]');
  if (!b) return;
  sIdx = Number(b.dataset.k);
  drawSarosPaths();
});
sRng.addEventListener('input', () => {
  sIdx = Math.max(0, Math.min(members.length - 1, Number(sRng.value) - 1));
  drawSarosPaths();
});
$('#s-go').addEventListener('click', () => {
  const m = members[sIdx];
  if (!m) return;
  setMain('sun');
  void selectEclipse(m.e.id).then(showView);
});

/* ---------- 地名の検索 ---------- */
const q = $<HTMLInputElement>('#q');
const sugg = $('#sugg');
let hits: Row[] = [];
let active = -1;
async function showSugg(composing = false): Promise<void> {
  hits = await suggestPlaces(q, $('#loc-msg'), composing);
  active = -1;
  if (!hits.length) {
    sugg.hidden = true;
    q.setAttribute('aria-expanded', 'false');
    return;
  }
  const head = ecl ? `<li class="sgh">候補と ${dateStr(ecl)} の日食の見え方</li>` : '';
  sugg.innerHTML =
    head +
    hits
      .map((r, k) => {
        let s2 = '';
        if (ecl) {
          const { seen } = localCircumstances(ecl.el, { lat: r[3] * D2R, lon: r[4] * D2R, h: 0 });
          s2 = seen ? hereStr(seen) : '見えない';
        }
        return `<li><button type="button" class="sg" data-k="${k}" role="option" aria-selected="false"><b>${esc(r[0])}</b><small>${esc(r[2])}</small><span>${s2}</span></button></li>`;
      })
      .join('');
  sugg.hidden = false;
  q.setAttribute('aria-expanded', 'true');
}
function pickPlace(k: number): void {
  const r = hits[k];
  if (!r) return;
  decideSite();
  setSite(placeOfRow(r));
  q.value = '';
  sugg.hidden = true;
  q.setAttribute('aria-expanded', 'false');
}
q.addEventListener('input', (e) => void showSugg((e as InputEvent).isComposing));
q.addEventListener('compositionend', () => void showSugg());
q.addEventListener('focus', preloadPlaces);
q.addEventListener('keydown', (ev) => {
  if (sugg.hidden) return;
  const n = hits.length;
  if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
    ev.preventDefault();
    active = stepHit(active, n, ev.key);
    sugg.querySelectorAll('.sg').forEach((b, k) => {
      b.setAttribute('aria-selected', String(k === active));
    });
  } else if (ev.key === 'Enter') {
    ev.preventDefault();
    pickPlace(active < 0 ? 0 : active);
  } else if (ev.key === 'Escape') {
    sugg.hidden = true;
    q.setAttribute('aria-expanded', 'false');
  }
});
sugg.addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLElement>('.sg');
  if (b) pickPlace(Number(b.dataset.k));
});
document.addEventListener('click', (e) => {
  if (!(e.target as Element).closest('.lsearch')) sugg.hidden = true;
});
$('#here').addEventListener('click', () => locateHere((t) => txt('#loc-msg', t), setSite));

/* ---------- 大きな図と小さな図 ---------- */
type View = 'sun' | 'sky' | 'reg' | 'globe' | 'saros';
const viewBox = $('#view');
let mainView: View = 'sun';
function setMain(v: View): void {
  if (v === mainView) return;
  mainView = v;
  for (const e of $$('.se-v', viewBox)) e.classList.toggle('se-on', e.dataset.k === v);
  for (const b of $$('.se-pick', viewBox)) b.hidden = b.dataset.k === v;
  // ラベルの重なりは地図の大きさで変わる
  if (v === 'saros') drawSlabs();
}
viewBox.addEventListener('click', (e) => {
  const v = (e.target as Element).closest<HTMLElement>('.se-pick')?.dataset.k as View | undefined;
  if (!v) return;
  const was = mainView;
  setMain(v);
  // 押したボタンは隠れるので、入れ替わりで小さくなった図のボタンへフォーカスを移す
  viewBox.querySelector<HTMLElement>(`.se-pick[data-k="${was}"]`)?.focus({ preventScroll: true });
  if (v === 'saros') {
    lm$.set('saros');
    showMode('saros');
  }
});
/** 図がほとんど見えていなければ、見える位置まで動かす */
function showView(): void {
  const r = viewBox.getBoundingClientRect();
  const seen = Math.min(r.bottom, innerHeight) - Math.max(r.top, 0);
  if (seen < r.height * 0.4) $('.se-main').scrollIntoView({ block: 'start', behavior: RM.matches ? 'auto' : 'smooth' });
}
$('#to-map').addEventListener('click', () => {
  setMain('reg');
  showView();
});

/** キャンバスの画素を表示の大きさに合わせる。空・地図・地球は塗る量が多いので、倍率を抑える */
const FIT: [HTMLCanvasElement, number][] = [
  [sunC, 2],
  [skyC, 1],
  [regC, 1],
  [glC, 1.5],
];
const fit = new ResizeObserver(() => {
  for (const [c, max] of FIT) {
    const k = Math.min(max, devicePixelRatio);
    const w = Math.round(c.clientWidth * k);
    const h = Math.round(c.clientHeight * k);
    if (!w || !h || (c.width === w && c.height === h)) continue;
    c.width = w;
    c.height = h;
  }
  dirty.curve = true;
  // 大きさを変えたキャンバスは消えるので、次のフレームを待たずに描く
  lastMap = 0;
  update();
  if (mainView === 'saros') drawSlabs();
});
for (const [c] of FIT) fit.observe(c);
fit.observe(tl);

/* ---------- 始める ---------- */
setSite(site);
void (async () => {
  rings110 = await data.land('110');
  mask = landMask(rings110, 2048, 1024);
  drawSarosBase();
  if (members.length) drawSarosPaths();
  dirty.reg = dirty.globe = true;
  later();
  rings50 = await data.land('50');
  later();
})();
void selectEclipse(storedString('ecl') ?? '2035-9-2')
  .then(async () => {
    if (!ecl) await selectEclipse('2035-9-2');
  })
  .finally(() => {
    /* 読めたときは空を描いたときに消す */
    if (!ecl) skyBusy.hidden = true;
  });
