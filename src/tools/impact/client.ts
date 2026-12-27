/**
 * 天体衝突のページのエントリポイント。条件を変えるとワーカーで計算し直す。再生は押したときだけ始める。
 * 計算の途中で再生すると、できたコマまで進んで続きを待つ
 */

import { perfNow } from '@lib/num/clock';
import { initToolPage } from '@lib/page/tool-page';
import { Choice } from '@lib/ui/choice';
import { $, $$ } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { initFullscreen } from '@lib/ui/fullscreen';
import { RM } from '@lib/ui/motion';
import { ParamGroup } from '@lib/ui/param';
import { bodyView, CrossFig, craterView, defaultView, farView, PRE_N, RATIO, type View, zoomLimits } from './fig';
import { BODIES, type BodyKey, type Condition, EJECTA, type ImpactorKey, plan, type TargetKey } from './model';
import {
  FATES,
  fmtLen,
  fmtMt,
  fmtT,
  IFS,
  kindNote,
  PARAMS,
  type PKey,
  PRESETS,
  type RangeKey,
  sci,
  stageNames,
} from './params';
import { addFrame, analyze, fateOf, type Run } from './run';
import type { Out } from './worker';

initToolPage();

/** 標準の速さで 1 コマにかける時間 [ms] */
const MS_PER_FRAME = 110,
  FRAG_N = 14000;

const cv = $<HTMLCanvasElement>('#ip-cv'),
  fig = new CrossFig(cv),
  panel = $('#ip-fig');

const S = {
  L: 1000,
  v: 20,
  th: 45,
  imp: 'stone' as ImpactorKey,
  body: 'earth' as BodyKey,
  air: true,
  tgt: 'rock' as TargetKey,
  q: 70,
};
let run: Run | null = null,
  worker: Worker | null = null,
  fi = 0,
  playing = false,
  rate = 1,
  dirty = true,
  t0 = 0,
  timer = 0,
  ready = false,
  view: View = { w: 1, cx: 0, cy: 0 },
  /** 選んだ表示の範囲（手で動かしたら null）と、そこへ移る動き（k は進み具合 0〜1） */
  range: RangeKey | null = 'near',
  glide: { from: View; to: View; k: number } | null = null,
  showP = true,
  showLines = false;

const cond = (): Condition => ({ ...S, air: S.air && BODIES[S.body].rho0 > 0 });

function start(): void {
  worker?.terminate();
  worker = null;
  const c = cond(),
    pl = plan(c),
    b = BODIES[c.body];
  run = {
    c,
    pl,
    info: null,
    frames: [],
    land: [],
    res: null,
    secs: 0,
    lastGrid: null,
    tFall: null,
    tr: null,
    trFixed: false,
    aMax: -1,
    aSeen: 0,
    mt: null,
    st: [0, 0, Infinity, Infinity, Infinity],
    col: null,
  };
  fi = -PRE_N;
  playing = false;
  dirty = true;
  glide = null;
  /* 選んでいた表示の範囲は、条件を変えても保つ */
  range ??= 'near';
  showOut();
  showRange();
  if (pl.e.kind === 'airburst') return;
  t0 = perfNow();
  const r = run,
    w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  worker = w;
  w.onmessage = (e: MessageEvent<Out>) => {
    if (r !== run) return;
    const m = e.data;
    if (m.kind === 'info') {
      r.info = m.info;
      view = viewOf(r, shown() ?? 'near');
    } else if (m.kind === 'frame') {
      addFrame(r, m.f);
      analyze(r);
    } else {
      r.res = m.r;
      r.secs = (perfNow() - t0) / 1000;
      analyze(r);
      w.terminate();
      worker = null;
      showOut();
    }
    dirty = true;
  };
  w.postMessage({
    D: pl.domain,
    Lc: pl.Lc,
    v: pl.vS,
    thetaDeg: c.th,
    g: b.g,
    target: c.tgt,
    impactor: c.imp,
    airRho: c.air ? b.rho0 : 0,
    atmH: b.H,
    R: b.R,
    dxN: c.q,
    cVib: pl.cVib,
    /* 天体全体を解くときは、飛び散った物が集まり直すまで長く追う */
    tMaxF: pl.whole ? 10 : 6,
    ej: { law: EJECTA[c.tgt], a: c.L / 2, Rc: pl.size / 2, n: FRAG_N },
  });
}
const later = () => {
  clearTimeout(timer);
  timer = window.setTimeout(start, 300);
  showOut();
  syncPresets();
};

/* ---------- 入力 ---------- */
const P = new ParamGroup<PKey>(PARAMS, (v) => {
  S.L = v.L;
  S.v = v.v;
  S.th = v.th;
  if (ready) later();
});
const cImp = new Choice<ImpactorKey>($('#p-imp'), (v) => {
    S.imp = v;
    later();
  }),
  cBody = new Choice<BodyKey>($('#p-body'), (v) => {
    S.body = v;
    syncAir();
    later();
  }),
  cAir = new Choice<'1' | '0'>($('#p-air'), (v) => {
    S.air = v === '1';
    later();
  }),
  cTgt = new Choice<TargetKey>($('#p-tgt'), (v) => {
    S.tgt = v;
    later();
  });
new Choice<'70' | '100' | '140'>($('#p-q'), (v) => {
  S.q = +v;
  later();
});
function syncAir(): void {
  cAir.setOff(BODIES[S.body].rho0 === 0, '大気なし');
}
S.imp = cImp.value;
S.body = cBody.value;
S.air = cAir.value === '1';
S.tgt = cTgt.value;
S.q = +(new Choice<string>($('#p-q')).value || 70);
syncAir();

const preBox = $('#ip-pre'),
  ALL = [...PRESETS, ...IFS];
function syncPresets(): void {
  $$('button', preBox).forEach((b, i) => {
    const p = ALL[i],
      on =
        p.L === S.L &&
        p.v === S.v &&
        p.th === S.th &&
        p.imp === S.imp &&
        p.body === S.body &&
        p.tgt === S.tgt &&
        (S.air || BODIES[S.body].rho0 === 0);
    b.setAttribute('aria-pressed', String(on));
  });
}
preBox.addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLButtonElement>('button[data-i]');
  if (!b) return;
  const p = ALL[Number(b.dataset.i)];
  P.set('L', p.L, { silent: true });
  P.set('v', p.v, { silent: true });
  P.set('th', p.th, { silent: true });
  cImp.choose(p.imp);
  cBody.choose(p.body);
  cTgt.choose(p.tgt);
  cAir.choose('1');
  Object.assign(S, { L: p.L, v: p.v, th: p.th, imp: p.imp, body: p.body, tgt: p.tgt, air: true });
  syncAir();
  syncPresets();
  clearTimeout(timer);
  start();
});

/* ---------- 表示の切り替え ---------- */
new Choice<'1' | '0'>($('#ip-p'), (v) => {
  showP = v === '1';
  dirty = true;
});
new Choice<'1' | '0'>($('#ip-l'), (v) => {
  showLines = v === '1';
  showRange();
  dirty = true;
});
new Choice<string>($('#ip-rate'), (v) => {
  rate = +v;
});
rate = +new Choice<string>($('#ip-rate')).value;
const linesRow = $('#ip-l-row'),
  rangeBox = $('#ip-range'),
  viewOf = (r: Run, k: RangeKey): View =>
    ({ crater: craterView, near: defaultView, body: bodyView, far: farView })[k](r);
/** 実際に表示している範囲。天体全体を解くときは、クレーターと周辺の代わりに天体全体を出す */
function shown(): RangeKey | null {
  return run?.pl.whole && (range === 'crater' || range === 'near') ? 'body' : range;
}
function showRange(): void {
  const off = run?.pl.e.kind === 'airburst';
  for (const b of $$<HTMLButtonElement>('button', rangeBox)) {
    const v = b.dataset.v;
    b.setAttribute('aria-pressed', String(!off && v === shown()));
    b.disabled = off;
    b.hidden = !!run?.pl.whole && (v === 'crater' || v === 'near');
  }
  /* 補助線（一時的なクレーターと文献の式の形）は、天体全体を解くときはない */
  linesRow.hidden = !!run?.pl.whole;
  panel.classList.toggle('lines', showLines && !run?.pl.whole);
}
rangeBox.addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLButtonElement>('button[data-v]');
  if (!b || !run?.info) return;
  range = b.dataset.v as RangeKey;
  const to = viewOf(run, range);
  if (RM.matches) view = to;
  else glide = { from: view, to, k: 0 };
  showRange();
  dirty = true;
});
/** 表示の範囲を手で動かした。ボタンの選択と、移る途中の動きをやめる */
function byHand(): void {
  glide = null;
  if (range) {
    range = null;
    showRange();
  }
}
/** 選んだ範囲へ移る。大きさは同じ倍率ずつ変え、中心はそれに合わせて動かす */
function glideStep(dt: number): void {
  if (!glide) return;
  glide.k = Math.min(1, glide.k + dt / 500);
  const { from: a, to: b, k } = glide,
    u = k * k * (3 - 2 * k),
    w = a.w * (b.w / a.w) ** u,
    m = Math.abs(b.w / a.w - 1) < 0.01 ? u : (w - a.w) / (b.w - a.w);
  view = k === 1 ? { ...b } : { w, cx: a.cx + (b.cx - a.cx) * m, cy: a.cy + (b.cy - a.cy) * m };
  if (k === 1) glide = null;
  dirty = true;
}

/* ---------- 図の操作: ホイール・2 本指で拡大と縮小、ドラッグで移動 ---------- */
function zoomAt(w: number, ax: number, ay: number): void {
  if (!run?.info) return;
  byHand();
  const [lo, hi] = zoomLimits(run),
    nw = Math.max(lo, Math.min(hi, w)),
    k = view.w - nw;
  view.cx += ax * k;
  view.cy -= ay * k;
  view.w = nw;
  dirty = true;
}
const relX = (x: number, b: DOMRect) => (x - b.left) / b.width - 0.5,
  relY = (y: number, b: DOMRect) => ((y - b.top) / b.height - 0.5) * RATIO;
cv.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    const b = cv.getBoundingClientRect();
    zoomAt(view.w * Math.exp(e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0015)), relX(e.clientX, b), relY(e.clientY, b));
  },
  { passive: false },
);
const pts = new Map<number, [number, number]>();
let pinch = 0;
cv.addEventListener('pointerdown', (e) => {
  cv.setPointerCapture(e.pointerId);
  pts.set(e.pointerId, [e.clientX, e.clientY]);
  pinch = 0;
  cv.classList.add('drag');
});
cv.addEventListener('pointermove', (e) => {
  const p = pts.get(e.pointerId);
  if (!p || !run?.info) return;
  const b = cv.getBoundingClientRect();
  if (pts.size === 1) {
    byHand();
    view = { ...view };
    view.cx -= ((e.clientX - p[0]) / b.width) * view.w;
    view.cy += ((e.clientY - p[1]) / b.width) * view.w;
    dirty = true;
  }
  pts.set(e.pointerId, [e.clientX, e.clientY]);
  if (pts.size === 2) {
    const [a, c] = [...pts.values()],
      dist = Math.hypot(a[0] - c[0], a[1] - c[1]);
    if (pinch) zoomAt((view.w * pinch) / dist, relX((a[0] + c[0]) / 2, b), relY((a[1] + c[1]) / 2, b));
    pinch = dist;
  }
});
const ptrEnd = (e: PointerEvent) => {
  pts.delete(e.pointerId);
  pinch = 0;
  cv.classList.remove('drag');
};
cv.addEventListener('pointerup', ptrEnd);
cv.addEventListener('pointercancel', ptrEnd);

/* ---------- 再生 ---------- */
const nFrames = () => run?.frames.length ?? 0;
function setFi(i: number): void {
  playing = false;
  fi = Math.max(0, Math.min(nFrames() - 1, i));
  dirty = true;
}
const pp = $('#ip-pp');
function toggle(): void {
  if (!nFrames()) return;
  if (playing) playing = false;
  else {
    if (fi >= nFrames() - 1) fi = -PRE_N;
    playing = true;
  }
  dirty = true;
}
pp.addEventListener('click', toggle);
$('#ip-home').addEventListener('click', () => {
  playing = false;
  fi = -PRE_N;
  dirty = true;
});
const trk = $('#ip-trk');
let seeking = false;
const seek = (e: PointerEvent) => {
  const b = trk.getBoundingClientRect();
  setFi(((e.clientX - b.left) / b.width) * (nFrames() - 1));
};
trk.addEventListener('pointerdown', (e) => {
  seeking = true;
  trk.setPointerCapture(e.pointerId);
  seek(e);
});
trk.addEventListener('pointermove', (e) => {
  if (seeking) seek(e);
});
trk.addEventListener('pointerup', () => {
  seeking = false;
});
trk.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowRight') setFi(Math.floor(fi) + 1);
  else if (e.key === 'ArrowLeft') setFi(Math.ceil(fi) - 1);
  else if (e.key === 'Home') setFi(0);
  else if (e.key === 'End') setFi(nFrames() - 1);
  else if (e.key === ' ') toggle();
  else return;
  e.preventDefault();
});
const stBox = $('#ip-st');
stBox.addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLButtonElement>('button[data-i]');
  const r = run;
  if (!b || !r || !nFrames()) return;
  const i = Number(b.dataset.i),
    k = r.frames.findIndex((f) => f.t >= r.st[i]);
  setFi(k < 0 ? nFrames() - 1 : k);
});

/* ---------- 表示 ---------- */
const stageBtns = $$<HTMLButtonElement>('button', stBox),
  stageT = stageBtns.map((b) => b.querySelector('span') as HTMLElement),
  stageN = stageBtns.map((b) => b.querySelector('b') as HTMLElement),
  tkEl = $<SVGSVGElement>('#ip-tk'),
  ledEl = $('#ip-led'),
  stEl = $('#ip-state'),
  tagEl = $('#ip-tag'),
  msgEl = $('#ip-msg'),
  fillEl = $('#ip-fill'),
  thEl = $('#ip-th'),
  nowEl = $('#ip-now'),
  endEl = $('#ip-end');

/** 再生位置の線の上に、工程の始まりの目盛りを出す */
let tkKey = '';
function showTicks(r: Run): void {
  const n = r.frames.length,
    at = r.st
      .slice(1)
      .filter((t) => t < Infinity)
      .map((t) => r.frames.findIndex((f) => f.t >= t) / Math.max(1, n - 1)),
    key = at.map((x) => x.toFixed(3)).join();
  if (key === tkKey) return;
  tkKey = key;
  tkEl.innerHTML = at
    .filter((x) => x >= 0)
    .map((x) => `<line x1="${(x * 100).toFixed(2)}%" x2="${(x * 100).toFixed(2)}%" y1="0" y2="7"/>`)
    .join('');
}

function paint(): void {
  const r = run;
  if (!r) return;
  const frames = r.frames,
    n = frames.length,
    burst = r.pl.e.kind === 'airburst';
  const i0 = Math.max(0, Math.floor(fi)),
    f = frames[i0],
    next = frames[Math.min(n - 1, i0 + 1)],
    t = f ? f.t + (next.t - f.t) * Math.max(0, fi - i0) : 0,
    working = !burst && !r.res;
  ledEl.classList.toggle('on', working);
  panel.classList.toggle('busy', working);
  stEl.textContent = burst
    ? ''
    : working
      ? r.tFall != null
        ? '噴出物を計算中…'
        : `計算中… ${n && r.info ? Math.min(95, ((frames[n - 1].t / r.info.Tg / (r.pl.whole ? 8 : 3)) ** 0.5 * 100) | 0) : 0}%`
      : `計算 ${r.secs.toFixed(0)} 秒・${r.info?.n.toLocaleString('en-US')} 粒子`;
  msgEl.hidden = !burst;
  if (burst) fig.clear();
  else fig.draw(r, fi, view, { showP, showLines: showLines && !r.pl.whole, flash: !RM.matches });
  /* 壊れた天体は図から出ていくので、何も見えなくなった訳を添える */
  const tag =
    burst || !f || fi < 0 ? '' : `衝突から ${fmtT(t)}${r.res?.left === 0 && t >= r.st[2] ? '・天体は飛散' : ''}`;
  tagEl.textContent = tag;
  tagEl.hidden = !tag;
  let cur = 0;
  r.st.forEach((s, i) => {
    if (t >= s) cur = i;
  });
  const names = stageNames(r.pl.whole, r.res?.left == null ? undefined : fateOf(r.res.left));
  stBox.style.setProperty('--n', String(names.length));
  stageBtns.forEach((b, i) => {
    b.setAttribute('aria-pressed', String(!burst && i === cur));
    b.hidden = i >= names.length;
    if (b.hidden) return;
    b.disabled = burst || !n || r.st[i] === Infinity;
    stageN[i].textContent = `${i + 1}. ${names[i]}`;
    stageT[i].textContent = r.st[i] < Infinity ? (i === 0 ? '0 秒〜' : `${fmtT(r.st[i])}〜`) : '—';
  });
  const pos = n > 1 ? Math.max(fi, 0) / (n - 1) : 0;
  fillEl.style.width = `${pos * 100}%`;
  thEl.style.left = `${pos * 100}%`;
  trk.setAttribute('aria-valuenow', pos.toFixed(3));
  trk.setAttribute('aria-valuetext', burst ? '' : `衝突から ${fi < 0 ? '0 秒' : fmtT(t)}`);
  showTicks(r);
  nowEl.textContent = burst ? '' : `衝突から ${fi < 0 ? '0 秒' : fmtT(t)}`;
  endEl.textContent = burst ? '' : r.res && n ? fmtT(frames[n - 1].t) : '計算中';
  pp.classList.toggle('on', playing);
  pp.title = playing ? '一時停止' : '再生';
  pp.setAttribute('aria-label', pp.title);
}

/** 「計算結果」のパネル */
const O = {
  d: $('#o-d'),
  ds: $('#o-ds'),
  dp: $('#o-dp'),
  dps: $('#o-dps'),
  kind: $('#o-kind'),
  kinds: $('#o-kinds'),
  v: $('#o-v'),
  vs: $('#o-vs'),
  far: $('#o-far'),
  fars: $('#o-fars'),
  t: $('#o-t'),
  ts: $('#o-ts'),
  esc: $('#o-esc'),
  escs: $('#o-escs'),
  e: $('#o-e'),
  es: $('#o-es'),
};
/** 天体全体を解くかどうかで替わる項目の名前 */
const LABELS = [
  ['#o-d-l', '直径', '残った質量'],
  ['#o-dp-l', '深さ（縁から底）', '残った天体の直径'],
  ['#o-kind-l', '形', '天体の状態'],
  ['#o-far-l', '噴出物の 99% が落ちた距離', 'くぼみの直径'],
  ['#o-t-l', '噴出物がほぼ落ちるまで', '破片がほぼ落ちるまで'],
] as const;
/** 天体全体を解いたときの計算結果 */
function showWhole(r: Run | null, c: Condition): void {
  const R = BODIES[c.body].R,
    res = r?.res,
    left = res?.left ?? 0,
    gone = !!res && left === 0,
    fate = fateOf(left),
    day = Math.abs(res?.spin ?? 0) / 86400,
    wait = (s: string) => (res ? s : '計算中'),
    held = (s: string) => wait(gone ? '—' : s);
  O.d.textContent = wait(`${(left * 100).toFixed(1)}%`);
  O.ds.textContent = '天体と衝突体の合計に対する割合';
  O.dp.textContent = held(fmtLen(2 * R * Math.cbrt(left * (res?.total ?? 1))));
  O.dps.textContent = `衝突の前は ${fmtLen(2 * R)}`;
  O.kind.textContent = wait(FATES[fate]);
  /* 1 か月より遅い自転は、計算の誤差と区別できない */
  O.kinds.textContent = !gone && day > 0 && day < 30 ? `自転の周期\n${fmtT(day * 86400)}` : '';
  O.far.textContent = wait(r?.mt ? fmtLen(r.mt.D) : '—');
  O.fars.textContent = r?.mt ? '地表に沿った長さ' : '';
  O.t.textContent = held(res && res.tDone < res.t ? fmtT(res.tDone) : `${fmtT(res?.t ?? 0)}以上`);
  O.ts.textContent = '';
  O.esc.textContent = wait(`${((res?.escFrac ?? 0) * 100).toFixed(1)}%`);
}
function showOut(): void {
  const c = cond(),
    pl = plan(c),
    same = !!run?.res && JSON.stringify(run.c) === JSON.stringify(c),
    m = same ? run?.mt : null,
    res = same ? run?.res : null,
    burst = pl.e.kind === 'airburst',
    wait = burst ? '—' : '計算中',
    /* 文献の式は天体より十分小さいクレーターのもの */
    inRange = pl.f.Dfr < BODIES[c.body].R;
  for (const [id, part, whole] of LABELS) $(id).textContent = pl.whole ? whole : part;
  O.d.textContent = m ? fmtLen(m.D) : wait;
  O.ds.textContent = burst ? '空中で爆発' : inRange ? `文献の式 ${fmtLen(pl.f.Dfr)}` : '文献の式の範囲外';
  O.dp.textContent = m ? fmtLen(m.depth) : wait;
  O.dps.textContent = burst || !inRange ? '' : `文献の式 ${fmtLen(pl.f.dfr)}`;
  O.kind.textContent = burst || c.tgt === 'water' ? '—' : pl.f.kind;
  O.kinds.textContent = burst || c.tgt === 'water' || !inRange ? '' : kindNote(pl.f.Dc);
  O.v.textContent = `${(pl.e.v / 1000).toFixed(1)} km/s`;
  O.vs.textContent =
    pl.e.kind === 'none'
      ? '大気なし'
      : pl.e.zs != null
        ? pl.e.v > 0.999 * c.v * 1000
          ? '大気の影響はわずか'
          : `高度 ${(pl.e.zs / 1000).toFixed(0)} km で砕ける`
        : '砕けない';
  O.far.textContent = res ? fmtLen(res.farS) : wait;
  O.fars.textContent = '';
  O.t.textContent = res ? fmtT(res.tDone) : wait;
  O.ts.textContent = res ? `崩壊の終わり ${fmtT(res.tFall)}` : '';
  O.esc.textContent = res ? `${(res.escFrac * 100).toFixed(1)}%` : wait;
  /* 改行は style.css の white-space:pre-line で出る。impact.astro の data-ph にも同じ改行がある */
  O.escs.textContent = res ? `軌道に残った物 ${(res.orbitFrac * 100).toFixed(1)}%\n（${fmtT(res.t)} 後）` : '';
  O.e.textContent = fmtMt(pl.E);
  O.es.textContent = `広島型原爆の約 ${sci(pl.E / 6.3e13)} 倍`;
  if (pl.whole) showWhole(same ? run : null, c);
}

const anim = frameLoop(frame, { maxDt: 100, unit: 'ms', from: 'origin' });
function frame(dt: number): void {
  glideStep(dt);
  if (playing) {
    const n = nFrames();
    if (fi >= n - 1) {
      if (run?.res) playing = false;
    } else fi = Math.min(n - 1, fi + (dt / MS_PER_FRAME) * rate);
    dirty = true;
  }
  if (dirty) {
    dirty = false;
    paint();
  }
}
new ResizeObserver(() => {
  dirty = true;
}).observe(cv);

/* 保存した値は ParamGroup と Choice がマイクロタスクで戻すので、そのあとに始める */
queueMicrotask(() => {
  const v = P.values();
  S.L = v.L;
  S.v = v.v;
  S.th = v.th;
  ready = true;
  syncPresets();
  start();
  anim.start();
});
/* 全画面: 断面を画面いっぱいに。再生・工程・表示・衝突の条件は図に重ねたパネルに */
initFullscreen({
  root: $('.ip-wrap'),
  btn: $<HTMLButtonElement>('#ip-fs'),
  pop: () => [$('.ip-tp'), $('#ip-st'), $('.ip-tog'), $('.ip-pre'), $('.a-in .ptab')],
});
