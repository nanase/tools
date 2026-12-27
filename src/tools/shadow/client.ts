/** シャドウマップのページのエントリポイント */
import { pixelRatio } from '@lib/gfx/canvas';
import { watchGLLoss } from '@lib/gfx/context-loss';
import { initToolPage } from '@lib/page/tool-page';
import { Choice } from '@lib/ui/choice';
import { $, setText } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { RM } from '@lib/ui/motion';
import { Toggle } from '@lib/ui/toggle';
import { Ctl } from './ctl';
import type { Cam, Engine } from './engine';
import { fly } from './fly';
import { mountHow } from './how';
import { len, sub } from './mesh';
import { splitter } from './splitter';
import { type Place, type Show, Tour } from './tour';

initToolPage();
mountHow($('#shd-how'));

const view = $('#shd-view'),
  cv = $<HTMLCanvasElement>('#shd-cv'),
  busy = $('#shd-busy'),
  tour = new Tour();
let ctl: Ctl | null = null,
  /** 深度の明暗の範囲。場面か条件が変わったら測り直す */
  range: readonly [number, number] | null = null;
const wake = (): void => loop.start();
/** 条件と見どころのメニューを操作できるか */
function lock(on: boolean): void {
  for (const q of ['.shd-low', '#shd-case']) $(q).inert = on;
}

const watch = watchGLLoss(
  cv,
  { msg: $('#shd-msg'), view, busy },
  {
    kept: () => false,
    stop: () => {
      ctl = null;
      loop.cancel();
      lock(true);
      $('#shd-scene').inert = true;
    },
  },
);

/* ---------- 視点と面の表示 ---------- */
const to = new Choice<Place>($('#shd-fly'), (v) => {
    tour.stop();
    tour.at = v;
    wake();
  }),
  show = new Choice<Show>($('#shd-show'), (v) => {
    tour.stop();
    tour.show = v;
    wake();
  }),
  play = new Toggle($('#shd-play'), {
    onChange(on) {
      if (on) tour.play();
      else halt();
      wake();
    },
  });
/** ほかの操作をしたので順に見せるのをやめ、ふだんの画面に戻す */
function halt(): void {
  if (!tour.on) return;
  tour.stop();
  tour.at = 'cam';
  tour.show = '0';
  wake();
}
/** 見る向きを変えるので、画面の視点へ戻す */
function mine(): Ctl | null {
  halt();
  if (tour.at === 'light') {
    tour.at = 'cam';
    wake();
  }
  return ctl;
}
/** 視点と面の表示のボタンを、いまの状態に合わせる */
function buttons(): void {
  if (to.value !== tour.at) to.set(tour.at);
  if (show.value !== tour.show) show.set(tour.show);
  if (play.on !== tour.on) play.set(tour.on);
}

const grid = new Toggle($('#shd-grid'), { key: 'grid', onChange: wake }),
  split = splitter(wake);

let drag: { x: number; y: number; id: number; on: boolean } | null = null;
cv.addEventListener('pointerdown', (e) => {
  if (e.button || !e.isPrimary) return;
  halt();
  drag = { x: e.clientX, y: e.clientY, id: e.pointerId, on: false };
});
cv.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  const dx = e.clientX - drag.x,
    dy = e.clientY - drag.y;
  if (!drag.on) {
    if (Math.hypot(dx, dy) < 5) return;
    drag.on = true;
    cv.setPointerCapture(e.pointerId);
  }
  drag.x = e.clientX;
  drag.y = e.clientY;
  /* 指の上下はページのスクロールに使う */
  mine()?.turn(-dx * 0.006, e.pointerType === 'mouse' ? dy * 0.006 : 0);
});
for (const k of ['pointerup', 'pointercancel'] as const)
  cv.addEventListener(k, () => {
    drag = null;
  });
cv.addEventListener('keydown', (e) => {
  const d = { ArrowLeft: [-0.08, 0], ArrowRight: [0.08, 0], ArrowUp: [0, 0.06], ArrowDown: [0, -0.06] }[e.key];
  if (!d) return;
  e.preventDefault();
  mine()?.turn(d[0], d[1]);
});
$('#shd-ops').addEventListener('click', (e) => {
  const v = (e.target as Element).closest<HTMLElement>('[data-v]')?.dataset.v;
  if (!v) return;
  const c = mine();
  if (v === 'home') c?.home();
  else c?.scale(v === 'in' ? 0.8 : 1.25);
});

/* ---------- 描画 ---------- */
/** 表示の大きさに合わせてキャンバスの画素を決める */
function sizeUp(c: Ctl): number {
  const r = pixelRatio(2);
  c.eng.resize(Math.max(1, Math.round(cv.clientWidth * r)), Math.max(1, Math.round(cv.clientHeight * r)));
  return r;
}
/** 画素の境目を描けるか。画面の上で 1 画素が細かすぎると、線がつぶれるので描かない（shader.ts の fade と同じ境） */
function visible(e: Engine, cam: Cam): boolean {
  const dist = len(sub(cam.eye, cam.at)),
    L = e.light,
    px = (L.span * (L.persp ? len(sub(L.pos, L.def.at)) : 1)) / e.opt.n,
    screen = (2 * dist * Math.tan((cam.fov * Math.PI) / 360)) / e.size[1];
  return px / screen > 3.4;
}
const loop = frameLoop(
  (dt) => {
    if (!ctl?.ready) return false;
    const moving = tour.step(dt),
      dpr = sizeUp(ctl),
      e = ctl.eng;
    /* 動きを減らす設定では、途中を見せずに行き先へ移す */
    if (RM.matches) tour.jump();
    buttons();
    /* 動き始めと終わりをなめらかにする */
    const s = tour.t ** 3 * (tour.t * (6 * tour.t - 15) + 10),
      f = fly(ctl.cam(), e.light, s, e.size[0] / e.size[1], ctl.scene.reach ?? 45);
    range ??= e.span();
    const more = e.frame(
      {
        cam: f.cam,
        fogEye: f.fogEye,
        show: tour.fade,
        grid: grid.on,
        range,
        split: split.at,
        dpr,
        fine: tour.fine,
        back: (1 - Math.max(0, Math.min(1, s * 2 - 0.7))) * (1 - tour.fade[1]),
      },
      4,
    );
    busy.hidden = true;
    const cap =
      tour.caption || (grid.on && !visible(e, f.cam) ? '解像度を下げるとシャドウマップの画素の境目が見える' : '');
    setText('#shd-cap', cap);
    $('#shd-note').hidden = cap !== '';
    $('#shd-key').hidden = tour.show !== '2';
    $('#shd-trk').style.setProperty('--t', String(s));
    return moving || more;
  },
  { maxDt: 0.05 },
);
new ResizeObserver(wake).observe(cv);

async function open(): Promise<void> {
  lock(true);
  $('#shd-scene').inert = true;
  const c = new Ctl(cv, {
    view: wake,
    cond() {
      range = null;
      halt();
      wake();
    },
    loading(on) {
      if (watch.lost) return;
      lock(on);
      if (on) busy.hidden = false;
    },
  });
  await c.eng.init();
  if (watch.lost) return;
  ctl = c;
  sizeUp(c);
  $('#shd-scene').inert = false;
  await c.start();
}
open().catch((e: unknown) => watch.fail(e, 'このブラウザでは WebGL2 を使えないため、映像を表示できません。'));
