/** 世界の音階のページのエントリポイント: 音階・旋律の選択 → 演奏（player.ts）→ 音（sound.ts）と階段の図（stage.ts） */
import { autoPause } from '@lib/music/auto-pause';
import { initToolPage } from '@lib/page/tool-page';
import { Choice, choice } from '@lib/ui/choice';
import { $, $$, setText } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { RM } from '@lib/ui/motion';
import { ParamGroup } from '@lib/ui/param';
import { forget, store, stored } from '@lib/ui/store';
import { TEMPO, VOL } from './params';
import { Player } from './player';
import { SCALES } from './scales';
import { Sound } from './sound';
import { Stage } from './stage';
import { TUNES } from './tunes';
import type { Timbre } from './wave';

initToolPage();

/** 保存の名前: 選んだ音階と旋律 */
const SCALE = 'scale',
  TUNE = 'tune';
/** PC で画面が隠れている間に、先に予約する時間 [s] */
const HIDDEN = 2.5;
const sound = new Sound(VOL.v),
  p = new Player(sound),
  stage = new Stage(p),
  pp = $('#wsc-pp'),
  tune = $<HTMLSelectElement>('#wsc-tune'),
  pos = $('#wsc-pos'),
  chips = $$<HTMLButtonElement>('#wsc-list [data-v]'),
  notes = $$('#wsc-abouts > [data-v]');
sound.busy = () => p.playing;

/* ---------- 演奏 ---------- */
function show(): void {
  pp.classList.toggle('on', p.playing);
  pp.setAttribute('aria-label', p.playing ? '一時停止' : '再生');
  stage.touch();
}
/** 音を使える状態にする */
async function wake(): Promise<boolean> {
  const ok = await sound.ready();
  setText('#snd-msg', ok ? '' : '音を出せませんでした。');
  return ok;
}
/** 再生を頼んだ回。準備を待つ間に止めたら、始めない */
let ask = 0;
async function play(): Promise<void> {
  const n = ++ask;
  if (!(await wake()) || n !== ask) return;
  p.play(true);
  show();
}
function pause(): void {
  ask++;
  p.play(false);
  show();
}
pp.addEventListener('click', () => (p.playing ? pause() : void play()));
stage.ring = (i) => {
  void wake().then((ok) => {
    if (ok) p.tap(i);
  });
};

/* ---------- 音階と旋律 ---------- */
p.onScale = () => {
  const s = p.scale;
  setText('#wsc-now', s.name);
  for (const c of chips) c.setAttribute('aria-pressed', String(c.dataset.v === s.id));
  for (const a of notes) a.classList.toggle('on', a.dataset.v === s.id);
  $('#wsc-k-core').hidden = !s.core.length;
  $('#wsc-k-off').hidden = s.c.every((_, i) => p.uses(i));
  stage.touch();
};
/** 選んだ音階で、止まっていれば旋律の先頭から鳴らす */
for (const c of chips)
  c.addEventListener('click', () => {
    const s = SCALES.find((v) => v.id === c.dataset.v) ?? SCALES[0];
    p.demo = false;
    p.set(s);
    if (s === SCALES[0]) forget(SCALE);
    else store(SCALE, s.id);
    if (p.playing) return;
    p.rewind();
    void play();
  });
function pickTune(id: string): void {
  const t = TUNES.find((v) => v.id === id) ?? TUNES[0];
  tune.value = t.id;
  p.pick(t);
  p.onScale();
}
tune.addEventListener('change', () => {
  p.demo = false;
  pickTune(tune.value);
  if (p.tune === TUNES[0]) forget(TUNE);
  else store(TUNE, p.tune.id);
  if (!p.playing) void play();
});
const was = stored(TUNE),
  had = SCALES.find((s) => s.id === stored(SCALE));
if (typeof was === 'string') pickTune(was);
if (had) p.set(had);
p.onScale();

/* ---------- 鳴らし方 ---------- */
new Choice<Player['repeat']>($('#p-rep'), (v) => {
  p.repeat = v;
});
choice<Timbre>('tb', (v) => {
  sound.timbre = v;
});
choice('lo', (v) => p.setLow(v === 'on'));
new ParamGroup([TEMPO, VOL], (v) => {
  p.speed = v.tempo / 100;
  sound.vol(v.vol);
});

/* ---------- 毎フレーム ---------- */
/** 図が画面の中にあるか */
let visible = true;
new IntersectionObserver((es) => {
  visible = es.at(-1)?.isIntersecting ?? true;
}).observe($('#wsc-stage'));
/* 前に選んだ音階があるときは、デモの動きで音階を替えない */
p.demo = !RM.matches;
p.tour = !had;
frameLoop(
  (dt) => {
    if (p.demo && !visible) return;
    p.step();
    if (!visible) return;
    stage.draw(dt);
    pos.style.setProperty('--p', `${100 * p.place}%`);
  },
  { maxDt: 0.1 },
).start();
void stage.start();

/* 画面が隠れたら、スマートフォンでは止める。PC では、間引かれるタイマで先まで予約して続ける */
let ticker: ReturnType<typeof setInterval> | undefined;
autoPause(sound, {
  pause,
  hidden: () => {
    if (!p.playing) return;
    p.step(HIDDEN);
    ticker = setInterval(() => p.step(HIDDEN), 500);
  },
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  clearInterval(ticker);
  p.rebook();
});
