/**
 * 法線マップのページの入口: 入力 → 模様の用意（Worker）→ 板を描く（WebGL2）。
 * 光は図に触れている間は指やカーソルに付いてくる。離すとその位置から回り続ける（「光を回す」は切らない）
 */

import { type GLWatch, watchGLLoss } from '@lib/gfx/context-loss';
import { bindFileInput, loadImageElement } from '@lib/imgfmt/file';
import { initToolPage } from '@lib/page/tool-page';
import { Choice } from '@lib/ui/choice';
import { $ } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { initFullscreen } from '@lib/ui/fullscreen';
import { RM } from '@lib/ui/motion';
import { ParamGroup } from '@lib/ui/param';
import { HR, normalize, normalMap, type PatId } from './heights';
import { mountHow } from './how';
import { imagePattern, materialMap } from './materials';
import { EL, type Key, PARAMS } from './params';
import { type Camera, fitCamera, LIGHT_Y, PlateRenderer, pickLight, type Vec3 } from './render';
import { MODE } from './shader';
import { applyView, HOME, isHome, type View as Look, wrapAz, zoomAt } from './view';

initToolPage();

/** 光が回る速さ [rad/s]、初めの半径と角度（左奥） */
const SPEED = 0.6,
  RAD0 = 1.05,
  ANG0 = -2.3;
/** 画素数の倍率の上限（光線をたどる計算が重いため） */
const MAX_SCALE = 1.5;
/** 背景（画面の値） */
const BG: Vec3 = [0.03, 0.034, 0.038];

/* ---------- 図 ---------- */
const one = $('#nm-one'),
  two = $('#nm-two'),
  c0 = $<HTMLCanvasElement>('#nm-c0'),
  c1 = $<HTMLCanvasElement>('#nm-c1'),
  c2 = $<HTMLCanvasElement>('#nm-c2'),
  busy = $('#nm-busy'),
  msg = $('#nm-msg'),
  rotBtn = $<HTMLButtonElement>('#nm-rot');

interface View {
  cv: HTMLCanvasElement;
  r: PlateRenderer | null;
  ready: boolean;
}
const views: View[] = [];
/** 準備に失敗した理由（WebGL2 がない・シェーダが使えない）と、失敗した図の見張り。初めの図が作れなかったとき、準備の後でもう一度知らせる */
let failed = null as { e: unknown; w: GLWatch } | null;
/**
 * 止めた。図ごとに見張りがあり（watchGLLoss）、どれかが文脈を失ったら、どの図も描くのをやめて読み込み直しを頼む
 * （戻ったあとの作り直しはしない）。あとから作る比較の 2 枚も作らない
 */
let stopped = false;
function stopAll(): void {
  stopped = true;
  for (const x of views) x.r = null;
}
function makeView(cv: HTMLCanvasElement): View {
  const v: View = { cv, r: null, ready: false };
  const w = watchGLLoss(
    cv,
    { msg, view: $('#nm-fig'), busy },
    {
      /* 失うと空になる WebGL のキャンバスを直接見せるので、止まった絵は残らない */
      kept: () => false,
      stop: stopAll,
    },
  );
  try {
    v.r = new PlateRenderer(cv);
    v.r.ready.then(
      () => {
        /* 準備の途中に失っていたら、描かない */
        if (stopped) return;
        v.ready = true;
        kick();
      },
      (e) => fail(e, w),
    );
  } catch (e) {
    fail(e, w);
  }
  views.push(v);
  return v;
}
function fail(e: unknown, w: GLWatch): void {
  failed = { e, w };
  /* 失ったあとに届いた別の失敗で、読み込み直しの頼みを書き換えない */
  if (stopped) return;
  w.fail(e, 'このブラウザでは WebGL2 が使えないため表示できません');
  /* 準備の失敗として文脈の喪失が届いたら、ほかの図も止める（失ったことを受けるのを待たない） */
  if (w.lost) stopAll();
}
const v0 = makeView(c0);
/* 比較の 2 枚は初めて比較にしたときに作る */
let v1: View | null = null,
  v2: View | null = null;

/* ---------- 状態 ---------- */
let V = {} as Record<Key, number>;
let ready = false;
const st = {
  cmp: false,
  pat: 'brick' as PatId,
  nm: true,
  col: true,
  rgh: true,
  rot: !RM.matches,
  /** 回る角度と半径 */
  ang: ANG0,
  rad: RAD0,
  /** 指やカーソルが図に触れている */
  hold: false,
  light: [RAD0 * Math.cos(ANG0), LIGHT_Y, RAD0 * Math.sin(ANG0)] as Vec3,
  /** 拡大と見る方位（保存しない） */
  look: { ...HOME } as Look,
  /** 右ボタンで回している */
  turn: null as { x: number; y: number; el: number; az: number } | null,
};

/* ---------- 模様（高さ・法線マップ・色とつや） ---------- */
interface PatData {
  h: Float32Array;
  nm: Uint8Array;
  col: Uint8Array;
}
const cache = new Map<string, PatData>();
let worker: Worker | null = null;
/** 今描きたい模様のキー（画像は読み直すたびに変える） */
let want = '';
/** 画像の模様の元（HR × HR の RGBA）と、高さを反転するか */
let imgPx: Uint8ClampedArray | null = null;
let imgInv = false;
let imgVer = 0;
const canvas2d = (): [HTMLCanvasElement, CanvasRenderingContext2D] => {
  const c = document.createElement('canvas');
  c.width = c.height = HR;
  return [c, c.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D];
};
function textPattern(): PatData {
  const [c, g] = canvas2d();
  g.fillStyle = '#000';
  g.fillRect(0, 0, HR, HR);
  g.fillStyle = '#fff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `bold ${HR * 0.37}px "Yu Gothic UI","Hiragino Sans","Noto Sans JP",sans-serif`;
  g.fillText('法線', HR / 2, HR * 0.4);
  g.font = `bold ${HR * 0.11}px system-ui,"Segoe UI",sans-serif`;
  g.fillText('NORMAL MAP', HR / 2, HR * 0.76);
  g.lineWidth = HR * 0.027;
  g.strokeStyle = '#fff';
  g.strokeRect(HR * 0.043, HR * 0.043, HR * 0.914, HR * 0.914);
  /* ぼかして縁を斜面にする */
  const [, gb] = canvas2d();
  gb.filter = `blur(${HR / 128}px)`;
  gb.drawImage(c, 0, 0);
  const d = gb.getImageData(0, 0, HR, HR).data,
    h = new Float32Array(HR * HR);
  for (let i = 0; i < HR * HR; i++) h[i] = d[i * 4] / 255;
  normalize(h);
  return { h, nm: normalMap(h), col: materialMap('text', h) };
}
/** 画像を開くまでの見本: 空と山と太陽の絵 */
function samplePixels(): Uint8ClampedArray {
  const [, g] = canvas2d(),
    sky = g.createLinearGradient(0, 0, 0, HR);
  sky.addColorStop(0, '#2f5f9e');
  sky.addColorStop(0.6, '#9cc3e6');
  g.fillStyle = sky;
  g.fillRect(0, 0, HR, HR);
  g.fillStyle = '#ffe7a0';
  g.beginPath();
  g.arc(HR * 0.74, HR * 0.24, HR * 0.1, 0, 7);
  g.fill();
  const hill = (col: string, pts: [number, number][]) => {
    g.fillStyle = col;
    g.beginPath();
    g.moveTo(0, HR);
    for (const [x, y] of pts) g.lineTo(x * HR, y * HR);
    g.lineTo(HR, HR);
    g.closePath();
    g.fill();
  };
  hill('#6b7f8f', [
    [0, 0.62],
    [0.22, 0.38],
    [0.4, 0.55],
    [0.58, 0.33],
    [0.82, 0.56],
    [1, 0.5],
  ]);
  hill('#3f7a45', [
    [0, 0.78],
    [0.3, 0.66],
    [0.6, 0.76],
    [1, 0.64],
  ]);
  hill('#2c5a30', [
    [0, 0.9],
    [0.45, 0.84],
    [1, 0.92],
  ]);
  return g.getImageData(0, 0, HR, HR).data;
}
/** 画像を板に合わせて切り取る（短い辺を合わせて中央） */
async function readImage(file: File): Promise<Uint8ClampedArray> {
  const im = await loadImageElement(file),
    [, g] = canvas2d(),
    k = HR / Math.min(im.naturalWidth, im.naturalHeight);
  g.drawImage(
    im,
    (HR - im.naturalWidth * k) / 2,
    (HR - im.naturalHeight * k) / 2,
    im.naturalWidth * k,
    im.naturalHeight * k,
  );
  return g.getImageData(0, 0, HR, HR).data;
}
function imageData(): PatData {
  imgPx ??= samplePixels();
  const { h, col } = imagePattern(imgPx, imgInv);
  return { h, nm: normalMap(h), col };
}
const keyOf = (id: PatId): string => (id === 'image' ? `image:${imgVer}` : id);
/** 模様を用意して送る。届くまでは前の模様のまま描く */
function loadPattern(id: PatId): void {
  const key = keyOf(id);
  want = key;
  const have = cache.get(key);
  if (have) {
    use(key, have);
    return;
  }
  if (id === 'text' || id === 'image') {
    const p = id === 'text' ? textPattern() : imageData();
    cache.set(key, p);
    use(key, p);
    return;
  }
  busy.hidden = false;
  if (!worker) {
    worker = new Worker(new URL('./pattern-worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<{ id: PatId } & PatData>) => {
      const { id: got, h, nm, col } = e.data;
      cache.set(got, { h, nm, col });
      if (got === want) use(got, { h, nm, col });
    };
  }
  worker.postMessage({ id });
}
function use(key: string, p: PatData): void {
  for (const v of views) if (v.r && v.r.pat !== key) v.r.setPattern(key, p.h, p.nm, p.col);
  busy.hidden = true;
  dirty = true;
  kick();
}

/* ---------- 描画 ---------- */
let dirty = true;
const frames = frameLoop(frame, { maxDt: 0.1 });
let visible = true;
const shown = (): View[] => (st.cmp ? [v1, v2].filter((v): v is View => !!v) : [v0]);
const cams = new WeakMap<HTMLCanvasElement, { key: string; cam: Camera }>();
function camOf(cv: HTMLCanvasElement): Camera {
  const asp = cv.clientWidth / Math.max(1, cv.clientHeight),
    key = `${V.el}:${asp.toFixed(3)}:${st.look.az}`,
    c = cams.get(cv);
  if (c && c.key === key) return applyView(c.cam, st.look);
  const cam = fitCamera(V.el, asp, st.look.az);
  cams.set(cv, { key, cam });
  return applyView(cam, st.look);
}
const moving = (): boolean => st.rot && !st.hold && !RM.matches;
function kick(): void {
  if (visible) frames.start();
}
function frame(dt: number): boolean {
  /* 失ったら描かない。光を回す計算も止める */
  if (stopped) return false;
  if (moving()) {
    st.ang += dt * SPEED;
    st.light = [Math.cos(st.ang) * st.rad, LIGHT_Y, Math.sin(st.ang) * st.rad];
    dirty = true;
  }
  if (dirty && ready) {
    const vs = shown();
    if (vs.every((v) => v.ready && v.r?.pat)) {
      dirty = false;
      const scale = Math.min(MAX_SCALE, devicePixelRatio || 1);
      for (const v of vs) {
        const r = v.r as PlateRenderer;
        r.resize(scale);
        const mode = st.cmp ? (v === v1 ? MODE.REAL : MODE.NMAP) : st.nm ? MODE.NMAP : MODE.FLAT;
        r.draw({ cam: camOf(v.cv), light: st.light, mode, hs: V.hs, col: st.col, rgh: st.rgh, bg: BG });
      }
    }
  }
  if (moving() && visible) return true;
  frames.reset();
  return false;
}

/* ---------- 光を指やカーソルに付ける ---------- */
function follow(cv: HTMLCanvasElement, e: PointerEvent): void {
  const b = cv.getBoundingClientRect(),
    x = ((e.clientX - b.left) / b.width) * 2 - 1,
    y = 1 - ((e.clientY - b.top) / b.height) * 2,
    p = pickLight(camOf(cv), x, y, b.width / b.height);
  if (p) st.light = p;
  st.hold = true;
  dirty = true;
  kick();
}
/** 離れたら、その位置から回し続ける */
function release(): void {
  if (!st.hold) return;
  st.hold = false;
  resume();
}
function resume(): void {
  st.rad = Math.max(0.3, Math.hypot(st.light[0], st.light[2]));
  st.ang = Math.atan2(st.light[2], st.light[0]);
  frames.reset();
  dirty = true;
  kick();
}
/* ---------- 拡大と回転 ---------- */
const home = $<HTMLButtonElement>('#nm-home');
function setLook(v: Look): void {
  st.look = v;
  home.classList.toggle('on', !isHome(v));
  dirty = true;
  kick();
}
home.addEventListener('click', () => setLook({ ...HOME }));
/** 画面の点（縦の端が ±1、横は縦横比を掛けた座標）と縦横比 */
function screenOf(cv: HTMLCanvasElement, e: { clientX: number; clientY: number }): [number, number, number] {
  const b = cv.getBoundingClientRect(),
    asp = b.width / b.height;
  return [(((e.clientX - b.left) / b.width) * 2 - 1) * asp, 1 - ((e.clientY - b.top) / b.height) * 2, asp];
}
function zoom(cv: HTMLCanvasElement, sx: number, sy: number, f: number): void {
  const asp = cv.clientWidth / Math.max(1, cv.clientHeight);
  setLook(zoomAt(st.look, sx, sy, f, asp));
}
for (const cv of [c0, c1, c2]) {
  cv.addEventListener('contextmenu', (e) => e.preventDefault());
  cv.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY,
        [sx, sy] = screenOf(cv, e);
      zoom(cv, sx, sy, Math.exp(-dy * 0.0015));
    },
    { passive: false },
  );
  cv.addEventListener('pointermove', (e) => {
    if (st.turn) {
      const t = st.turn,
        el = Math.round(Math.max(EL.min, Math.min(EL.max, t.el + (e.clientY - t.y) * 0.3)));
      setLook({ ...st.look, az: wrapAz(Math.round(t.az - (e.clientX - t.x) * 0.4)) });
      if (el !== V.el) G.set('el', el);
      return;
    }
    if (e.pointerType === 'mouse' || e.buttons) follow(cv, e);
  });
  cv.addEventListener('pointerdown', (e) => {
    cv.setPointerCapture(e.pointerId);
    if (e.button === 2) {
      release();
      st.turn = { x: e.clientX, y: e.clientY, el: V.el, az: st.look.az };
      return;
    }
    follow(cv, e);
  });
  cv.addEventListener('pointerup', (e) => {
    if (st.turn) {
      st.turn = null;
      return;
    }
    if (e.pointerType !== 'mouse') release();
  });
  cv.addEventListener('pointerleave', () => {
    if (!st.turn) release();
  });
  cv.addEventListener('pointercancel', () => {
    st.turn = null;
    release();
  });
  /* 矢印キーで光を動かす（画面の向きに合わせる）。+ と − で拡大・縮小 */
  cv.addEventListener('keydown', (e) => {
    if (e.key === '+' || e.key === '=' || e.key === '-') {
      e.preventDefault();
      zoom(cv, 0, 0, e.key === '-' ? 1 / 1.25 : 1.25);
      return;
    }
    const d = e.shiftKey ? 0.3 : 0.1,
      mv: Record<string, [number, number]> = {
        ArrowLeft: [-d, 0],
        ArrowRight: [d, 0],
        ArrowUp: [0, d],
        ArrowDown: [0, -d],
      },
      m = mv[e.key];
    if (!m) return;
    e.preventDefault();
    /* 画面の右と奥の向き（板の面の上） */
    const a = (st.look.az * Math.PI) / 180,
      rx = Math.cos(a),
      rz = -Math.sin(a),
      fx = -Math.sin(a),
      fz = -Math.cos(a),
      cl = (v: number) => Math.max(-1.6, Math.min(1.6, v));
    st.light = [cl(st.light[0] + m[0] * rx + m[1] * fx), LIGHT_Y, cl(st.light[2] + m[0] * rz + m[1] * fz)];
    resume();
  });
}

/* ---------- 入力 ---------- */
function setRot(on: boolean): void {
  st.rot = on;
  rotBtn.setAttribute('aria-pressed', String(on));
  if (on) resume();
}
rotBtn.addEventListener('click', () => setRot(!st.rot));
setRot(st.rot);

const nm$ = new Choice<string>($('#p-nm'), (v) => {
  st.nm = v === '1';
  dirty = true;
  kick();
});
const mode$ = new Choice<string>($('#nm-mode'), (v) => setMode(v === 'cmp'));
function setMode(cmp: boolean): void {
  st.cmp = cmp;
  one.hidden = cmp;
  two.hidden = !cmp;
  if (cmp && !v1 && !stopped) {
    v1 = makeView(c1);
    v2 = makeView(c2);
    const p = cache.get(want);
    if (p) for (const v of [v1, v2]) v.r?.setPattern(want, p.h, p.nm, p.col);
  }
  nm$.setOff(cmp, '比較では使いません');
  dirty = true;
  kick();
}
const col$ = new Choice<string>($('#p-col'), (v) => {
  st.col = v === '1';
  dirty = true;
  kick();
});
const rgh$ = new Choice<string>($('#p-rgh'), (v) => {
  st.rgh = v === '1';
  dirty = true;
  kick();
});
/* 画像の模様: 開く・高さの向き。行は模様が画像のときだけ出す */
const imgRows = $('#nm-imgrows'),
  imgName = $('#nm-imgname'),
  imgFile = $<HTMLInputElement>('#nm-file');
const inv$ = new Choice<string>($('#p-inv'), (v) => {
  imgInv = v === 'dark';
  imgVer++;
  if (st.pat === 'image') loadPattern('image');
});
/** 画像として読めなかったファイルの知らせ */
const mFile = $('#m-file');
/** ファイルを選ぶか、画像でない模様を押すたびに増やす。その後に届いた前の読み込みは、成功も失敗も画面に出さない */
let picked = 0;
bindFileInput($('#nm-openb'), imgFile, [], (f) => {
  const id = ++picked;
  mFile.textContent = '';
  busy.hidden = false;
  readImage(f).then(
    (px) => {
      if (id !== picked) return;
      imgPx = px;
      imgVer++;
      imgName.textContent = f.name;
      imgName.title = f.name;
      if (st.pat !== 'image') pat$.set('image');
      st.pat = 'image';
      showImgRows();
      loadPattern('image');
    },
    () => {
      if (id !== picked) return;
      busy.hidden = cache.has(want);
      mFile.textContent = `${f.name} を画像として読めませんでした`;
    },
  );
});
const showImgRows = (): void => {
  imgRows.hidden = st.pat !== 'image';
};
const pat$ = new Choice<PatId>($('#p-pat'), (v) => {
  st.pat = v;
  showImgRows();
  loadPattern(v);
});
/* 画像でない模様を押したら、読み込みを取り消して知らせを消す。選んでいる模様の押し直しは Choice が知らせないので、押下で受ける */
$('#p-pat').addEventListener('click', (e) => {
  const v = (e.target as Element).closest<HTMLElement>('button[data-v]')?.dataset.v;
  if (!v || v === 'image') return;
  picked++;
  mFile.textContent = '';
  busy.hidden = cache.has(want);
});
const G = new ParamGroup<Key>(PARAMS, (v) => {
  V = v;
  dirty = true;
  kick();
});
V = G.values();
st.nm = nm$.value === '1';
st.pat = pat$.value;
st.col = col$.value === '1';
st.rgh = rgh$.value === '1';
imgInv = inv$.value === 'dark';
showImgRows();
ready = true;
setMode(mode$.value === 'cmp');
loadPattern(st.pat);

/* 見えない間は止める */
new IntersectionObserver((e) => {
  visible = e[e.length - 1].isIntersecting;
  if (visible) {
    dirty = true;
    kick();
  }
}).observe($('#nm-fig'));
new ResizeObserver(() => {
  dirty = true;
  kick();
}).observe($('#nm-fig'));
document.addEventListener('visibilitychange', () => {
  frames.reset();
  if (!document.hidden) kick();
});
RM.addEventListener('change', () => {
  dirty = true;
  kick();
});

initFullscreen({
  root: $('#nm-fig'),
  btn: $<HTMLButtonElement>('#nm-fs'),
  pop: () => [
    $('.nm-aux'),
    [$('#p-pat'), $('#nm-imgrows'), $('#p-el'), $('#p-hs'), $('#p-nm'), $('#p-col'), $('#p-rgh')],
  ],
  popTitle: '設定',
  focus: st.cmp ? c1 : c0,
});

if (failed) fail(failed.e, failed.w);
mountHow($('#nm-how'));
