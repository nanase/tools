/** マイクロフォンのページのエントリポイント: 共通の操作（再生・音・音量・周波数）と、2 つの図の切り替え */
import { onPick } from '@lib/audio/gesture';
import { watchGLLoss } from '@lib/gfx/context-loss';
import { glFailText } from '@lib/gfx/gl';
import { autoPause } from '@lib/music/auto-pause';
import { initToolPage } from '@lib/page/tool-page';
import { widthQuery } from '@lib/ui/breakpoints';
import { Choice } from '@lib/ui/choice';
import { $, $$, setText } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { ParamGroup } from '@lib/ui/param';
import { cssVars } from '@lib/ui/theme';
import { Toggle } from '@lib/ui/toggle';
import { micScene } from './mic-scene';
import { HZ, VOL } from './params';
import { roomScene } from './room-scene';
import { type SceneId, Sound, type SrcId } from './sound';
import { type Scene, Stage } from './stage';

initToolPage();

const box = $('#mph-stage'),
  glc = $<HTMLCanvasElement>('#mph-gl'),
  /** グラフを図の下へ置く幅。style.css の境目と同じ */
  small = widthQuery('--max-720'),
  sound = new Sound('dyn', 'voice', HZ.v, VOL.v, import.meta.env.BASE_URL, (s) => setText($('#snd-msg'), s)),
  stage = new Stage(glc, $<HTMLCanvasElement>('#mph-ov'), cssVars()('--sans', 'sans-serif'), () => small.matches);

/* ---------- 音 ---------- */
let wired = false;
const group = new ParamGroup<'hz' | 'vol'>([HZ, VOL], (v, k) => {
  sound.tone(v.hz);
  sound.volume(v.vol);
  if (wired && k !== 'vol') scenes[now].redraw();
});
const toggle = new Toggle($('#mph-on'), { onChange: (on) => play(on) });
function play(on: boolean): void {
  toggle.set(on);
  pitch();
  if (on)
    void sound.start().then((ok) => {
      if (ok) return;
      toggle.set(false);
      pitch();
    });
  else sound.stop();
}
const src = new Choice<SrcId>($('#mph-src'), (v) => {
  sound.src = v;
  if (sound.on) play(true);
  refresh();
});
onPick(src.root, () => {
  if (!sound.on) play(true);
});
new Choice<'mic' | 'raw'>($('#mph-raw'), (v) => sound.setRaw(v === 'raw'));
autoPause(sound, { pause: () => play(false), hidden: () => undefined });

/* ---------- 図の切り替え ---------- */
let now: SceneId = 'mic';
const hz = (): number => group.get('hz'),
  scenes: Record<SceneId, Scene> = { mic: micScene(stage, sound, hz), room: roomScene(stage, sound, hz) };
/** 周波数の行。「外観と断面」では、鳴らしていないときの図も周波数で決まるので、曲を鳴らす間だけ無効にする */
function pitch(): void {
  const song = sound.src !== 'tone';
  $('#mph-pitch').hidden = now === 'room' && song;
  group.setOff('hz', song && toggle.on, '正弦波だけで使います');
}
function refresh(): void {
  pitch();
  scenes[now].redraw();
}
new Choice<SceneId>($('#mph-scene'), (v) => {
  now = v;
  for (const e of $$('[data-scene]')) e.hidden = e.dataset.scene !== v;
  sound.show(v);
  refresh();
});
wired = true;
refresh();

/* ---------- 描画 ---------- */
const gl = watchGLLoss(
  glc,
  { msg: $('#mph-msg'), view: box, busy: $('#mph-busy') },
  {
    kept: () => false,
    stop: () => {
      stage.painter = null;
    },
  },
);
const frames = frameLoop((dt, t) => scenes[now].frame(dt, t / 1000), { maxDt: 0.05 });
new ResizeObserver(() => scenes[now].redraw()).observe(box);
/* 図が画面の外にある間は描かない */
new IntersectionObserver((es) => {
  if (es.at(-1)?.isIntersecting) frames.resume();
  else frames.cancel();
}).observe(box);
stage.make().then(
  (p) => {
    if (gl.lost) return;
    stage.painter = p;
    $('#mph-busy').hidden = true;
    scenes[now].redraw();
  },
  (e: unknown) => gl.fail(e, glFailText(e, '立体図', '音とグラフは使えます。')),
);
