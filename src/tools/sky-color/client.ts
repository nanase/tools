import { watchGLLoss } from '@lib/gfx/context-loss';
import { isUnsupportedGL } from '@lib/gfx/gl';
import { minus } from '@lib/num/format';
import { cssOf } from '@lib/optics/spectral-color';
import { initToolPage } from '@lib/page/tool-page';
import { Choice } from '@lib/ui/choice';
import { $, $$, setText } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { RM } from '@lib/ui/motion';
import { ParamGroup } from '@lib/ui/param';
import { forget, store } from '@lib/ui/store';
import { storedRecord, storedString } from '@lib/ui/stored';
import type { Dust, Planet } from './air';
import { drawBars, zoom } from './bars';
import { AIRS, EXAMPLES, example, explain, FIRST, framing, orbit } from './examples';
import { fromSlide, GlobeView, massText, SLIDE, SUN, toSlide } from './globe';
import { LAM } from './grid';
import { AIR, EYE, OZ, TAU } from './inputs';
import { MOON, MOON_DIM, moonDir, readStars } from './night';
import { PhotoView } from './photo';
import { direct } from './scatter';
import { SectionView } from './section';
import { SkyGL } from './sky-gl';
import { hue, lum, N, sunAt, toRgb } from './spectrum';
import { readShot } from './state';
import { DAY_EV, dip, graze, moonUp, RAD, type Shot, SPACE, sky } from './view';

initToolPage();

const BASE = import.meta.env.BASE_URL.replace(/\/?$/, '/');
const COLORS = LAM.map((l) => cssOf(l)),
  S0 = LAM.map((l) => sunAt(l)),
  REF = S0.map((v) => v / Math.max(...S0));
const pct = (v: number): string =>
  v >= 0.1 ? `${Math.round(v * 100)} %` : v >= 0.001 ? `${(v * 100).toPrecision(2)} %` : v > 0 ? 'ほぼ 0 %' : '0 %';
const deg = (v: number): string => `${minus(v.toFixed(Math.abs(v) < 10 ? 1 : 0))}°`;
/** 倍率の書き方。上から 1 桁だけを見せる */
const big = (v: number): string => {
  const n = v < 10 ? Math.max(1, Math.round(v)) : Number(v.toPrecision(1));
  return n >= 1e8 ? `${n / 1e8} 億` : n >= 1e4 ? `${n / 1e4} 万` : `${n} `;
};

/* ---------- 状態 ---------- */
let cur = structuredClone(example(FIRST).s);
/** いま選んでいる例。条件を変えると空にする */
let picked = '';
/** 空の絵の向きを自分で変えたか。変えた後は、太陽の高さに合わせて向きを変えない */
let turned = false;
/** 条件の行へ値をコピーしている間は、行からの通知を受けない */
let syncing = false;
let gl: SkyGL | null = null;

const slider = $<HTMLInputElement>('#sky-el');
const chips = $$<HTMLElement>('[data-ex]');
const globeCv = $<HTMLCanvasElement>('#sky-globe');
const globe = new GlobeView(globeCv);
const section = new SectionView($<HTMLCanvasElement>('#sky-sec'));

function set(p: Partial<Shot>, keep = false): void {
  cur = { ...cur, ...p };
  if (!keep) mark('');
  ask();
}
/** 宇宙の目から地上へ戻る。空気はそのままにする */
function land(): void {
  cur = { ...structuredClone(example('noon').s), air: cur.air };
  turned = false;
  photo.at = aimOf(cur);
}
/** 太陽の高さを変える。向きを自分で変えていなければ、太陽が低いほど太陽の側へ向ける */
function low(v: number): void {
  if (cur.h > SPACE) {
    land();
    sync();
  }
  v = Math.max(SUN[0], Math.min(SUN[1], v));
  if (!turned) {
    cur = { ...cur, ...framing(cur.air, v, cur.moon) };
    photo.at = aimOf(cur);
  }
  set({ sun: v });
}
const photo = new PhotoView($('#sky-photo'), cur, {
  sun: (v) => low(v),
  turn: (az, el) => {
    turned = true;
    set({ az, el }, true);
  },
  pick: (az, el) => {
    photo.at = { az, el };
    ask();
  },
});

/* ---------- 条件の行 ---------- */
const params = new ParamGroup<'air' | 'tau' | 'oz' | 'eye'>(
  [AIR, TAU, OZ, EYE],
  (v, k) => {
    if (syncing || !k) return;
    const air = { ...cur.air, air: v.air, tau: v.tau, du: cur.air.planet === 'mars' ? 0 : v.oz };
    if (k === 'eye' && v.eye > SPACE) {
      cur = orbit(air, v.eye);
      photo.at = aimOf(cur);
      sync();
      return set({});
    }
    if (k === 'eye' && cur.h > SPACE) land();
    set({ air, h: v.eye });
  },
  null,
  { save: false },
);
const planet = new Choice<Planet>($('#p-pl'), (v) => {
  /* 太陽の高さはそのままで、空気を選んだ惑星のものに替える */
  if (cur.h > SPACE) land();
  cur = { ...cur, air: { ...AIRS[v] }, h: EYE.v, moon: false };
  turned = false;
  sync();
  low(cur.sun);
});
const dust = new Choice<Dust>($('#p-du'), (v) => {
  /* 保存した選択が戻るときにも呼ばれるので、いまと同じなら何もしない */
  if (cur.air.planet === 'earth' && v !== cur.air.dust) set({ air: { ...cur.air, dust: v } });
});
const moonRow = new Choice<'on' | 'off'>($('#p-mo'), (v) => {
  if (cur.air.planet === 'earth' && (v === 'on') !== cur.moon) {
    cur.moon = v === 'on';
    low(cur.sun);
  }
});
/* 夜の見せ方。保存は Choice に任せる */
const see = $('#sky-see');
const how = new Choice<'cam' | 'eye'>($('#sky-bare'), () => ask());
/** 条件の行を、いまの条件に合わせる */
function sync(): void {
  const { air, h } = cur,
    mars = air.planet === 'mars';
  syncing = true;
  params.update('tau', { v: AIRS[air.planet].tau });
  params.set('air', air.air);
  params.set('tau', air.tau);
  params.set('oz', mars ? OZ.v : air.du);
  params.set('eye', h);
  params.setOff('oz', mars, '火星にはほとんどない');
  params.setOff('eye', mars, '火星では地面だけ');
  dust.setOff(mars, '火星のちり');
  moonRow.setOff(mars, '火星では表示しない');
  if (!mars) moonRow.choose(cur.moon ? 'on' : 'off');
  planet.set(air.planet);
  if (!mars) dust.choose(air.dust);
  syncing = false;
}

/* ---------- 例 ---------- */
function mark(k: string): void {
  picked = k;
  for (const c of chips) c.setAttribute('aria-pressed', String(c.dataset.ex === k));
}
/** 例の絵の中で、色を調べる向き */
function aimOf(s: Shot): { az: number; el: number } {
  if (s.h > SPACE) return { az: 0, el: 0.6 - dip(s.air.planet, s.h) };
  if (s.fov < 30) return { az: s.az + 5, el: s.el + 3 };
  return { az: s.az + (s.az > 60 ? -6 : 9), el: s.el + 6 };
}
function use(k: string): void {
  cur = structuredClone(example(k).s);
  turned = false;
  photo.at = aimOf(cur);
  sync();
  mark(k);
  ask();
}
for (const c of chips) c.addEventListener('click', () => use(c.dataset.ex ?? FIRST));
slider.addEventListener('input', () => low(fromSlide(Number(slider.value))));

/* ---------- 惑星の図の操作 ---------- */
let hold = -1;
const aimSun = (e: PointerEvent): void => {
  const r = globeCv.getBoundingClientRect();
  low(globe.sunAt(e.clientX - r.left, e.clientY - r.top));
};
globeCv.addEventListener('pointerdown', (e) => {
  if (e.button || hold >= 0) return;
  hold = e.pointerId;
  globeCv.setPointerCapture(hold);
  aimSun(e);
});
globeCv.addEventListener('pointermove', (e) => {
  if (e.pointerId === hold) aimSun(e);
});
for (const n of ['pointerup', 'pointercancel'] as const)
  globeCv.addEventListener(n, (e) => {
    if (e.pointerId === hold) hold = -1;
  });
globeCv.addEventListener('keydown', (e) => {
  const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
  if (!d || e.altKey || e.ctrlKey || e.metaKey) return;
  e.preventDefault();
  low(cur.sun + d * (e.shiftKey ? 5 : 1));
});

/* ---------- 描画 ---------- */
/** まっすぐ届く光。太陽が沈んでいれば満月の光で、どちらもなければ null。宇宙の目には、空気をかすめた光が届く */
function sunlight(s: Shot): ReturnType<typeof direct> {
  const { o } = sky(s.air);
  if (s.h <= SPACE) return direct(o, s.h, moonUp(s) ? moonDir(s.sun)[1] : Math.sin(s.sun * RAD));
  const g = graze(s);
  return g && direct(o, g.h, g.mu);
}
function numbers(): void {
  const moon = moonUp(cur),
    d = sunlight(cur),
    space = cur.h > SPACE;
  const at = toSlide(cur.sun);
  slider.value = String(at);
  slider.setAttribute('aria-valuetext', deg(cur.sun));
  slider.style.setProperty('--p', String((at - SLIDE[0]) / (SLIDE[1] - SLIDE[0])));
  slider.disabled = space;
  setText('#sky-elv', space ? '—' : deg(cur.sun));
  setText('#sky-say', explain(cur, photo.bare));
  setText('#sky-nb', d ? pct(d.T[3]) : '—');
  setText('#sky-nr', d ? pct(d.T[10]) : '—');
  globeCv.setAttribute('aria-valuenow', cur.sun.toFixed(1));
  globeCv.setAttribute(
    'aria-valuetext',
    `太陽の高さ ${deg(cur.sun)}${d && !moon && cur.air.air > 0 ? `、通る空気の量 ${massText(d.col[0])}` : ''}`,
  );

  /* 3 つの光 */
  const near = photo.picked(),
    through = REF.map((v, i) => (d ? v * d.T[i] * (moon ? MOON[i] / MOON[N - 1] : 1) : 0)),
    z = d ? zoom(through) : 1,
    scattered = S0.map((v, i) => v * near.L[i]),
    top = Math.max(...scattered, 1e-12),
    cv = (n: number) => $<HTMLCanvasElement>(`#sky-l${n} canvas`),
    dot = (n: number) => $(`#sky-l${n} .sky-sw`).style;
  drawBars(cv(0), REF, REF, LAM, COLORS);
  drawBars(
    cv(1),
    through.map((v) => v * z),
    REF,
    LAM,
    COLORS,
  );
  drawBars(
    cv(2),
    scattered.map((v) => v / top),
    REF,
    LAM,
    COLORS,
  );
  const y = d ? lum(toRgb(d.T)) : 0;
  dot(0).background = hue(new Float64Array(N).fill(1));
  dot(1).background = d ? hue(d.T, Math.max(0.35, y ** 0.2)) : '#000';
  dot(2).background = photo.color(near.L);
  setText(
    '#sky-l1 small',
    moon && d
      ? `満月の光・${y > 1e-3 ? `太陽の ${big(MOON_DIM / y)}分の 1` : 'ほとんど届かない'}`
      : d
        ? `元の明るさの ${pct(y)}${z > 1 ? `・グラフは ${z} 倍` : ''}`
        : '太陽が沈んで届かない',
  );
  see.hidden = space || cur.sun >= 0;
  setText('#sky-ev', photo.bare ? '' : `昼の ${big(photo.ev / DAY_EV)}倍の露出`);
  setText('#sky-l2 small', near.ground ? '画像の ○ の位置の地面' : '画像の ○ の位置の空');
}
/** 星は夜の絵で初めて要るので、そのときに読み込む */
let starsAsked = false;
async function loadStars(): Promise<void> {
  if (starsAsked || !gl) return;
  starsAsked = true;
  const r = await fetch(`${BASE}proper-motion/stars.bin`);
  if (!r.ok || !gl) {
    starsAsked = false;
    return;
  }
  gl.setStars(readStars(await r.arrayBuffer()));
  ask();
}
let queued = false;
function paint(): void {
  queued = false;
  photo.bare = how.value === 'eye' && cur.sun < 0 && cur.h <= SPACE;
  if (cur.sun < -4) {
    /* 読み込めなければ、次に条件を変えたときに試し直す */
    loadStars().catch(() => {
      starsAsked = false;
    });
  }
  photo.draw(cur, gl);
  globe.draw(cur, gl);
  section.draw(cur);
  numbers();
  const t = RM.matches ? 0 : performance.now() / 1000;
  globe.frame(t);
  section.frame(t);
  if (ready) keep();
}
function ask(): void {
  if (queued) return;
  queued = true;
  requestAnimationFrame(paint);
}
/** 条件を保存する。初めの例のままなら、保存から消す */
let ready = false;
function keep(): void {
  if (picked === FIRST) {
    forget('ex');
    forget('shot');
  } else if (picked) {
    store('ex', picked);
    forget('shot');
  } else {
    store('shot', { ...cur, turned });
    forget('ex');
  }
}

/* 進む光の粒。図が画面にある間だけ動かす */
let seen = false;
const loop = frameLoop(
  (_, now) => {
    if (!queued) {
      globe.frame(now / 1000);
      section.frame(now / 1000);
    }
    return seen && !RM.matches;
  },
  { maxDt: 0.1 },
);
new IntersectionObserver((es) => {
  seen = es.at(-1)?.isIntersecting ?? seen;
  if (seen && !RM.matches) loop.start();
}).observe($('#sky-figs'));
new ResizeObserver(ask).observe($('#sky-figs'));

/* ---------- 開いたとき ---------- */
const saved = storedRecord('shot'),
  back = readShot(saved),
  ex = storedString('ex');
if (back) {
  cur = back;
  turned = saved?.turned !== false;
  photo.at = aimOf(cur);
  sync();
  mark('');
} else use(EXAMPLES.some((e) => e.k === ex) ? (ex ?? FIRST) : FIRST);
ready = true;

/* ---------- 空の絵の準備 ---------- */
const busy = $('#sky-busy');
async function open(): Promise<void> {
  let v: SkyGL;
  try {
    v = new SkyGL();
  } catch (e) {
    busy.hidden = true;
    const m = $('#sky-msg');
    m.hidden = false;
    m.textContent = isUnsupportedGL(e)
      ? 'このブラウザでは WebGL2 を使えないため、空の画像を表示できません。'
      : '空の画像を準備できませんでした。';
    return;
  }
  const watch = watchGLLoss(
    v.cv,
    { msg: $('#sky-msg'), view: $('#sky-photo'), busy },
    {
      kept: () => !!gl,
      stop: () => {
        gl = null;
      },
    },
  );
  try {
    await v.prepare();
  } catch (e) {
    return watch.fail(e, '空の画像を準備できませんでした。');
  }
  if (watch.lost) return;
  gl = v;
  busy.hidden = true;
  globe.stale();
  ask();
  /* 陸の形は後から届く。届くまでは海と雲だけを描く */
  const r = await fetch(`${BASE}solar-eclipse/land110.json`);
  if (!r.ok || !gl) return;
  const rings = (await r.json()) as number[][];
  gl.setLand(
    rings.map((q) =>
      Array.from({ length: q.length / 2 }, (_, i) => [q[2 * i] / 100, q[2 * i + 1] / 100] as [number, number]),
    ),
  );
  globe.stale();
  ask();
}
open().catch(() => {});
