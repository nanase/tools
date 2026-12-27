/**
 * フォーカシングマスクのページのエントリポイント: 入力 → 星の像（Worker で回折を計算）→ カメラの映像・光条の解析・
 * グラフ・横から見た光の通り道・計算結果。
 * 画像の入力は image-input.ts、像の計算は render.ts、入力で決まる図は panels.ts、カメラの映像は camera-view.ts、
 * 計算結果は results.ts、ピントの位置の操作は focus.ts、拡大と移動は zoom.ts にあり、ここでつなぐ。
 * 共有する状態は state.ts にある
 */

import { initToolPage } from '@lib/page/tool-page';
import { Choice } from '@lib/ui/choice';
import { $, setText as txt } from '@lib/ui/dom';
import { initFullscreen } from '@lib/ui/fullscreen';
import { reserveHeight } from '@lib/ui/keep-height';
import { ParamGroup } from '@lib/ui/param';
import { mark } from '@lib/ui/reset';
import { stored } from '@lib/ui/store';
import { createCameraView } from './camera-view';
import { BASE, type Cond, LAMBDA, type Obj, objHalf, RAD, RAD_AS } from './cond';
import { bindFocus } from './focus';
import { createImageInput } from './image-input';
import type { Mask, MaskKind, Scope } from './mask';
import type { Aberr } from './optics';
import { createPanels } from './panels';
import { type Key, MAG0, OBS0, PARAMS, type ScopeKind, type SrcKind, SW0, TH0 } from './params';
import { scaleRange } from './plot';
import { createRender } from './render';
import { results } from './results';
import { cluster, doubleStar } from './source';
import { V } from './state';
import { bindZoom } from './zoom';

initToolPage();

/* ---------- 入力 ---------- */
let G: ParamGroup<Key>;
/** 入力を組み立て終えたか（ParamGroup は生成の中で一度 onChange を呼ぶ） */
let ready = false;
/** 保存した値を戻している間（選択肢の onChange が生成の直後に呼ばれる） */
let boot = true;
const later = () => {
  if (ready) render.schedule();
};
const mk$ = new Choice<MaskKind>($('#p-mk'), (v) => setMask(v));
const tp$ = new Choice<ScopeKind>($('#p-tp'), (v) => setScope(v));
const or$ = new Choice<'std' | 'rev'>($('#p-or'), later);
const ov$ = new Choice<'on' | 'off'>($('#p-ov'), () => camera.draw());
const gv$ = new Choice<'both' | 'one'>($('#p-gv'), () => panels.drawGraph());
const st$ = new Choice<'lin' | 'asinh'>($('#p-st'), () => camera.draw());
const cm$ = new Choice<'color' | 'mono'>($('#p-cm'), () => camera.draw());
const ic$ = new Choice<'white' | 'black'>($('#p-ic'), later);
const im$ = new Choice<'circle' | 'whole'>($('#p-im'), later);
/** 等級と色温度の行の名前（二重星は主星、星団は最も明るい星） */
const MAG_NAMES = ['等級', '主星の等級', '最も明るい星の等級'],
  T_NAMES = ['星の色温度', '主星の色温度'];
const src$ = new Choice<SrcKind>($('#p-src'), (v) => setSrc(v));

const images = createImageInput({ mk$, src$, ready: () => ready, schedule: () => render.schedule(), setSrc });

G = new ParamGroup<Key>(PARAMS, later);

/**
 * マスクを選んだとき: 斜めの格子の角度の既定値を、マスクごとの値にする。
 * 開き直して保存した値を戻している間は、角度を保存していればその値を残す
 */
function setMask(v: MaskKind): void {
  const t0 = TH0[v];
  if (t0 != null) {
    G.update('th', { v: t0 });
    if (!boot || stored('p:th') === undefined) G.set('th', t0, { silent: true });
  }
  later();
}
/** 望遠鏡の形式を選んだとき: 中央遮蔽の既定値を形式ごとの値にする（屈折では使わない） */
function setScope(v: ScopeKind): void {
  if (v !== 'refr') {
    G.update('obs', { v: OBS0[v] });
    if (!boot || stored('p:obs') === undefined) G.set('obs', OBS0[v], { silent: true });
  }
  later();
}
/**
 * 光源を選んだとき: 幅の既定値を光源ごとの値にし、押して選んだときは光源の全体が映るまで引く
 * （保存した値を戻している間は、幅を保存していればその値を残し、拡大も変えない）
 */
function setSrc(v: SrcKind): void {
  for (const [k, d] of [
    ['sw', SW0[v]],
    ['mag', MAG0[v]],
  ] as const) {
    if (d == null) continue;
    G.update(k, { v: d });
    if (!boot || stored(`p:${k}`) === undefined) G.set(k, d, { silent: true });
  }
  labelMag(v);
  if (!ready) return;
  render.schedule();
  if (!boot) {
    const h = objHalf(V.C);
    V.vx = V.vy = 0;
    if (h > 0) zoomer.setZoom(Math.min(1, BASE / (2.3 * h)));
  }
}

/* 光源を替えると行の名前の長さが変わる。いちばん長い名前の高さを取っておき、行を動かさない */
reserveHeight(
  $('#n-mag'),
  MAG_NAMES.map((n) => `<span class="sr">等級 </span>${n}`),
  { html: true },
);
reserveHeight(
  $('#n-T'),
  T_NAMES.map((n) => `<span class="sr">T </span>${n}`),
  { html: true },
);
function labelMag(v: SrcKind): void {
  const name = v === 'double' ? MAG_NAMES[1] : v === 'cluster' ? MAG_NAMES[2] : MAG_NAMES[0];
  if (G.def('mag').name !== name) G.update('mag', { name });
  const tn = v === 'double' ? T_NAMES[1] : T_NAMES[0];
  if (G.def('T').name !== tn) G.update('T', { name: tn });
}

/* ---------- 条件 ---------- */

function cond(): Cond {
  const v = G.values(),
    kind = mk$.value,
    tp = tp$.value,
    R = v.D / 2,
    grating = kind === 'bahtinov' || kind === 'tri' || kind === 'carey',
    isImg = kind === 'image',
    /* JWST と、開口全体として使う画像は、鏡筒の口・中央遮蔽・スパイダーを使わない */
    own = kind === 'jwst' || (isImg && im$.value === 'whole');
  G.setOff('th', !grating, 'このマスクでは使いません');
  G.setOff('bf', !grating, 'このマスクでは使いません');
  G.setOff('hd', kind !== 'hartmann' && kind !== 'scheiner', '穴のマスクだけで使います');
  G.setOff('obs', tp === 'refr' || own, own ? 'このマスクでは使いません' : '屈折では使いません');
  for (const id of ['#p-thr', '#p-ic', '#p-im', '#mf-f']) $(id).hidden = !isImg;
  $('#mf-drop').hidden = !isImg || !!images.mask();
  txt('#mf-n', isImg ? (images.mask()?.name ?? '') : '');
  /* 光源 */
  const sk = src$.value,
    star = sk === 'star' || sk === 'double';
  $('#p-sw').hidden = star;
  $('#p-mag').hidden = sk === 'image';
  $('#p-sb').hidden = sk !== 'image';
  for (const id of ['#p-sep', '#p-dm', '#p-T2']) $(id).hidden = sk !== 'double';
  $('#src-f').hidden = sk !== 'image';
  txt('#src-n', sk === 'image' ? (images.light()?.name ?? '') : '');
  G.setOff('T', !star, 'この光源では使いません');
  ov$.setOff(sk !== 'star');
  /* 解析が使えないときは、ボタンの代わりに破線の囲みで理由を出す */
  $('#p-ov').hidden = sk !== 'star';
  $('#ov-off').hidden = sk === 'star';
  const W = v.sw * 60 * RAD_AS;
  let obj: Obj | null = null,
    objKey = sk;
  if (sk === 'double') {
    obj = { kind: 'stars', stars: doubleStar(v.sep, v.dm, v.T, v.T2) };
    objKey += ` ${v.sep} ${v.dm} ${v.T} ${v.T2}`;
  } else if (sk === 'cluster') {
    obj = { kind: 'stars', stars: cluster(W) };
    objKey += ` ${v.sw}`;
  } else if (sk === 'image') {
    const light = images.light();
    if (light) {
      obj = { kind: 'raster', img: light.img, W };
      objKey += ` ${v.sw} ${light.id}`;
    }
  }
  mark();
  const sc: Scope = {
    obs: tp === 'refr' ? 0 : v.obs / 100,
    vanes: tp === 'newt' ? 4 : 0,
    /* スパイダーの幅 2 mm */
    vw: 2 / R,
  };
  const m: Mask = {
    kind,
    p: v.f / v.bf / R,
    th: v.th * RAD,
    th2: kind === 'carey' ? ((v.th * 10) / 12) * RAD : undefined,
    duty: 0.5,
    bar: v.bar / R,
    rot: v.rot * RAD,
    holes: 3,
    hd: (2 * v.hd) / 100,
    hr: 0.6,
    flip: or$.value === 'rev',
    img: isImg ? images.maskImage(v.thr, ic$.value === 'white') : undefined,
    whole: isImg && im$.value === 'whole',
  };
  const ab: Aberr | undefined =
    v.coma || v.ast ? { cx: v.coma * LAMBDA, cy: 0, a0: v.ast * LAMBDA, a45: 0, sph: 0 } : undefined;
  const N = v.f / v.D,
    cfz = 2 * LAMBDA * N * N;
  return {
    kind,
    D: v.D,
    f: v.f,
    N,
    sc,
    m,
    ab,
    T: v.T,
    cam: { pitch: v.px, n: 224, see: v.see },
    ex: v.ex,
    mag: v.mag,
    sb: v.sb,
    cfz,
    R: scaleRange(cfz),
    src: sk,
    obj,
    objKey,
  };
}

/* ---------- 部品 ---------- */
const render = createRender({
  cond,
  draw: () => camera.draw(),
  drawStatic: () => panels.drawStatic(),
  drawMask: () => panels.drawMask(),
});
V.C = cond();
bindFocus({ drawStatic: () => panels.drawStatic(), rerun: (whole) => render.rerun(whole) });
const panels = createPanels({ gv$, form: () => tp$.value, th: () => G.get('th'), hasMaskImage: () => !!images.mask() });
const camera = createCameraView({ st$, cm$, ov$, results: (meas, Y, n) => results(meas, Y, n, G.get('bf')) });
const zoomer = bindZoom({ view: () => camera.view(), refresh: () => render.refresh(), rerun: (w) => render.rerun(w) });

ready = true;
images.restoreMask();
/* 全画面: 映像を画面いっぱいに。ピントの位置・重ねる線・マスクの種類・シーイング・表示の設定はフローティングパネルに */
initFullscreen({
  root: $('#sv-fs'),
  btn: $<HTMLButtonElement>('#sv-fs-b'),
  pop: () => [$('.foc'), $('#p-ov'), [$('#p-mk'), $('#p-see')], $('#g-view')],
  focus: $('#sv-c'),
});
images.restoreLight();
render.schedule();
queueMicrotask(() => {
  boot = false;
});
