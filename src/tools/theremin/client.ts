/**
 * テルミンのページ。操作パネルの横が音の高さ、縦が音の大きさで、曲を選ぶと次に鳴らす音の丸を出す。
 * 1 コマごとに演奏（play.ts）を進め、見えている図だけを描き直す
 */

import { nowS } from '@lib/num/clock';
import { initToolPage } from '@lib/page/tool-page';
import { oscTrace } from '@lib/plot/osc-trace';
import { Choice } from '@lib/ui/choice';
import { $, setText } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { ParamGroup } from '@lib/ui/param';
import { store, stored, storeToggle } from '@lib/ui/store';
import { onThemeChange } from '@lib/ui/theme';
import { Toggle } from '@lib/ui/toggle';
import { C1, drawChain } from './chain';
import { handC } from './field';
import { drawStrip, Panel, stripAt } from './panel';
import { SCOPE, VIB, VOL } from './params';
import { type Backing, Perf } from './play';
import { type Cam, HAND_Y, Scene, span, tag } from './scene';
import { SONGS } from './songs';

initToolPage();
const p = new Perf(),
  pad = $('#tmn-pad'),
  panel = new Panel($<HTMLCanvasElement>('#tmn-panel'), p),
  view = $('#tmn-stage'),
  chain = $<HTMLCanvasElement>('#tmn-chain'),
  strip = $<HTMLCanvasElement>('#tmn-strip'),
  osc = $<SVGPathElement>('#tmn-osc-t'),
  pick = $<HTMLSelectElement>('#tmn-song'),
  demo = $<HTMLButtonElement>('#tmn-demo'),
  again = $<HTMLButtonElement>('#tmn-again'),
  home = $<HTMLButtonElement>('#tmn-home'),
  back = $<HTMLButtonElement>('#tmn-back'),
  fwd = $<HTMLButtonElement>('#tmn-fwd');
const cam = (narrow: boolean): Cam =>
  narrow
    ? { yaw: 2.5, pitch: 0.2, to: [-195, 172, 90], span: 540, wide: 850 }
    : { yaw: 2.5, pitch: 0.2, to: [-190, 118, 80], span: 640, wide: 740 };
const sc = new Scene(
  {
    view,
    gl: $<HTMLCanvasElement>('#tmn-gl'),
    over: $<HTMLCanvasElement>('#tmn-over'),
    msg: $('#tmn-msg'),
    busy: $('#tmn-busy'),
  },
  cam,
);

/* ---------- 操作パネル ---------- */
let id = -1;
const where = (e: PointerEvent): { m: number; v: number } => {
  const r = pad.getBoundingClientRect();
  return panel.at(e.clientX - r.left, e.clientY - r.top);
};
const press = (m: number, v: number): void => {
  p.press(m, v);
  heard();
};
pad.addEventListener('pointerdown', (e) => {
  if (e.button || id >= 0) return;
  id = e.pointerId;
  p.aim = false;
  pad.setPointerCapture(id);
  const q = where(e);
  press(q.m, q.v);
});
pad.addEventListener('pointermove', (e) => {
  if (e.pointerId !== id) return;
  const q = where(e);
  p.drag(q.m, q.v);
});
for (const t of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
  pad.addEventListener(t, (e) => {
    if (e.pointerId !== id) return;
    id = -1;
    p.release();
  });
/* 矢印キーで位置を動かし、スペースキーを押している間だけ鳴らす */
pad.addEventListener('keydown', (e) => {
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.key === ' ') {
    e.preventDefault();
    if (!e.repeat) press(p.at.m, p.at.v);
    return;
  }
  const s = e.shiftKey ? 0.1 : 1,
    d = { ArrowRight: [s, 0], ArrowLeft: [-s, 0], ArrowUp: [0, 0.09], ArrowDown: [0, -0.09] }[e.key];
  if (!d) return;
  e.preventDefault();
  p.nudge(d[0], d[1], e.shiftKey);
});
pad.addEventListener('keyup', (e) => {
  if (e.key === ' ') p.release();
});
pad.addEventListener('blur', () => p.release());
document.addEventListener('visibilitychange', () => {
  if (document.hidden) p.halt();
});
/** 音を出せないときだけ知らせる */
const heard = (): void => setText($('#snd-msg'), p.sound ? '' : '音を出せない環境のため、動きだけを表示しています。');

/* ---------- 曲 ---------- */
const jump = (i: number): void => {
  p.stopDemo();
  p.guide.jump(Math.max(0, Math.min(p.guide.notes.length - 1, i)));
};
const choose = (v: string): void => {
  p.pick(v);
  $('#tmn-song-row').classList.toggle('tmn-free', !p.song);
};
pick.onchange = () => {
  choose(pick.value);
  store('song', pick.value);
};
const kept = stored('song');
pick.value = kept === '' || SONGS.some((s) => s.id === kept) ? String(kept) : SONGS[0].id;
choose(pick.value);
home.onclick = () => jump(0);
back.onclick = () => jump(p.guide.i - 1);
fwd.onclick = () => jump(p.guide.i + 1);
demo.onclick = () => {
  p.play(p.demo < 0);
  heard();
};
again.onclick = () => {
  p.listen(p.replay < 0);
  heard();
};
let held = false;
strip.addEventListener('pointerdown', (e) => {
  if (e.button) return;
  held = true;
  strip.setPointerCapture(e.pointerId);
  jump(stripAt(strip, p, e.offsetX));
});
strip.addEventListener('pointermove', (e) => {
  if (held) jump(stripAt(strip, p, e.offsetX));
});
for (const t of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
  strip.addEventListener(t, () => {
    held = false;
  });

/* ---------- 設定 ---------- */
new Toggle($('#tmn-assist'), {
  onChange: (on) => {
    p.assist = on;
  },
});
storeToggle($('#tmn-assist'));
new Choice($('#p-voice'), (v) => p.tone.pick(v));
new Choice<Backing>($('#p-back'), (v) => {
  p.backing = v;
});
new ParamGroup([VIB, VOL], (v) => {
  p.vib = v.vib;
  p.tone.vol(v.vol);
});

/* ---------- 1 コマごとの描き直し ---------- */
const FLAT = osc.getAttribute('d') ?? '';
/** 音が出ているときだけ、立ち上がりを左端にそろえた波形を描く */
const wave = (): void => {
  const w = p.sounding ? p.tone.shape() : null,
    d = w ? oscTrace(w.x, w.fs, SCOPE.span, 200) : FLAT;
  if (osc.getAttribute('d') !== d) osc.setAttribute('d', d);
};
const scene = (): void => {
  const b = p.body,
    g = sc.draw(b);
  if (!g) return;
  const narrow = sc.w < 560,
    z = 5 + b.x * 10,
    /* 静電容量が大きいほど、力線を濃くする */
    near = Math.min(1, Math.max(0, (handC(b.x) - 0.22) / 0.24));
  sc.lines(g, b, nowS(), (p.level > 0.01 || !p.touched ? 1 : 0.35) * near);
  const size = narrow ? 11.5 : 12.5,
    r = sc.at([0, HAND_Y + 128, z + 60]),
    l = sc.leftAt(b),
    q = sc.at([l[0], l[1] + 215, 60]);
  span(g, sc.at([0, HAND_Y - 132, 5]), sc.at([0, HAND_Y - 132, z]), C1);
  tag(g, '右手 音の高さ', Math.max(46, r[0] - (narrow ? 14 : 0)), Math.max(18, r[1]), size);
  tag(g, '左手 音の大きさ', Math.min(sc.w - 50, q[0] + 26), Math.max(18, q[1]), size);
};
/** 曲の全体の図とボタン。変わったときだけ直す */
let was = '';
const controls = (): void => {
  const G = p.guide,
    on = p.auto,
    at = on && p.song ? p.now.i : G.i,
    key = [G.i, at, p.demo >= 0, p.replay >= 0, p.canReplay, p.song?.id, strip.clientWidth].join(' ');
  if (key === was) return;
  was = key;
  drawStrip(strip, p);
  demo.setAttribute('aria-pressed', `${p.demo >= 0}`);
  again.setAttribute('aria-pressed', `${p.replay >= 0}`);
  again.disabled = !p.canReplay;
  home.disabled = back.disabled = G.i === 0;
  fwd.disabled = G.i >= G.notes.length - 1;
  setText($('#tmn-count'), p.song ? `${Math.min(at + 1, G.notes.length)} / ${G.notes.length}` : '');
};
onThemeChange(() => {
  was = '';
  loop.start();
});
const seen = new Set<Element>();
const loop = frameLoop(
  (dt) => {
    p.step(dt);
    controls();
    if (seen.has(pad)) panel.draw();
    if (seen.has(view)) scene();
    wave();
    if (seen.has(chain)) drawChain(chain, p, dt);
    /* どの図も見えず、音も出ていなければ休む */
    return seen.size > 0 || !p.still;
  },
  { maxDt: 0.08 },
);
const look = new IntersectionObserver((es) => {
  for (const e of es) e.isIntersecting ? seen.add(e.target) : seen.delete(e.target);
  if (seen.size) loop.resume();
});
/* 曲の行も見る。図が見えなくても、ボタンを押したら動くようにする */
for (const el of [pad, view, chain, $('#tmn-song-row')]) look.observe(el);
loop.start();
void sc.start();
