/**
 * VVVF のページの初期化。上は運転しながら走行の記録・波形・モード図と音を確かめる。
 * 下は「VVVF のしくみ」（固定の値で 8 つの工程を順に動かす）。音と運転はワークレットで計算し、図は送られた値で描く
 */

import { readCols } from '@lib/gfx/wave-canvas';
import { initToolPage } from '@lib/page/tool-page';
import { Choice } from '@lib/ui/choice';
import { asleep } from '@lib/ui/device';
import { $, $$, setText as txt } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { HowPlayer } from '@lib/ui/how-player';
import { RM } from '@lib/ui/motion';
import { ParamGroup } from '@lib/ui/param';
import { forget, store } from '@lib/ui/store';
import { storedOneOf } from '@lib/ui/stored';
import { onThemeChange } from '@lib/ui/theme';
import { VvvfAudio } from './audio';
import { CARS, type CarId, modeOf } from './cars';
import type { DriveKind } from './drive';
import type { EchoKind, MotorEcho } from './echo';
import { drawCycle, drawMap, modeName, modeNote, RecordView, timesText } from './fig';
import { CAR_IDS, PARAMS, type PKey } from './params';
import { CAPTIONS, drawStory, drawThumb, STEPS } from './story';

initToolPage();

const root = $('#vvvf'),
  audio = new VvvfAudio(),
  rec = new RecordView($<HTMLCanvasElement>('#vv-sp'));

const S = {
  car: CARS.tokyu5000,
  v: 0,
  a: 0,
  power: false,
  brake: false,
  slip: 0,
  kind: 'stop' as DriveKind,
  lever: 0,
  notch: 0,
  drift: 0,
};
let dirtyMap = true,
  dirtyCycle = true,
  dirtyRec = true;

/* ---------- 運転 ---------- */
const NO_SOUND = '音を出せませんでした。';
/** 音の準備（押した操作の中で呼ぶ）。鳴らせなければ知らせる */
function audioReady(): void {
  void audio.ready().then((ok) => txt('#snd-msg', ok ? '' : NO_SOUND));
}
const autoBtn = $<HTMLButtonElement>('#vv-auto'),
  stopBtn = $<HTMLButtonElement>('#vv-stop'),
  levBtns = $$<HTMLButtonElement>('#vv-lev button');
function syncUi(): void {
  autoBtn.setAttribute('aria-pressed', String(S.kind === 'auto'));
  /* aria-pressed は押した段（目標）で、on は今の段。手動で途中の段を通る間だけ 2 つが分かれる */
  for (const b of levBtns) {
    const l = Number(b.dataset.l);
    b.setAttribute('aria-pressed', String(S.kind === 'hand' && l === S.lever));
    b.classList.toggle('on', S.kind !== 'stop' && l === S.notch);
  }
  $('#vv-led').classList.toggle('on', S.kind !== 'stop');
  txt('#vv-st', S.kind === 'auto' ? '自動運転中' : S.kind === 'hand' ? '手動運転中' : '停止');
}
audio.onRun = (m) => {
  const change = m.kind !== S.kind || m.lever !== S.lever || m.notch !== S.notch || m.brake !== S.brake;
  S.v = m.v;
  S.a = m.a;
  S.power = m.power;
  S.brake = m.brake;
  S.slip = m.slip;
  S.kind = m.kind;
  S.lever = m.lever;
  S.notch = m.notch;
  rec.add(S, S.car, m.t);
  dirtyMap = true;
  if (change) syncUi();
};
autoBtn.addEventListener('click', () => {
  audioReady();
  if (S.kind === 'auto') audio.post({ type: 'hand', lever: 0 });
  else audio.post({ type: 'auto' });
});
stopBtn.addEventListener('click', () => {
  rec.halt();
  audio.halt();
});
$('#vv-lev').addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLButtonElement>('button[data-l]');
  if (!b) return;
  audioReady();
  audio.post({ type: 'hand', lever: Number(b.dataset.l) });
});
/* 車種を変えても速度と運転の状態は保つ（同じ速度で音を比べられる） */
const sel = $<HTMLSelectElement>('#vv-sel'),
  /* 前のチップの群（#vv-car）のときのキーのまま。保存した車種を引き継ぐ */
  CAR_KEY = 'c:vv-car';
function setCar(v: CarId): void {
  sel.value = v;
  S.car = CARS[v];
  audio.car(v);
  dirtyMap = true;
  dirtyCycle = true;
}
function pickCar(v: CarId): void {
  setCar(v);
  if (v === CAR_IDS[0]) forget(CAR_KEY);
  else store(CAR_KEY, v);
}
const stepCar = (d: number): void =>
  pickCar(CAR_IDS[(CAR_IDS.indexOf(S.car.id) + d + CAR_IDS.length) % CAR_IDS.length]);
sel.addEventListener('change', () => pickCar(sel.value as CarId));
$('#vv-prev').addEventListener('click', () => stepCar(-1));
$('#vv-next').addEventListener('click', () => stepCar(1));
const savedCar = storedOneOf(CAR_KEY, CAR_IDS);
if (savedCar) setCar(savedCar);

/* ---------- 音 ---------- */
const snd = $('#vv-snd');
new Choice<string>($('#p-road'), (v) => {
  audio.post({ type: 'road', on: v === '1' });
  /* 走行音がなしの間は音量の行を隠す */
  snd.dataset.road = v;
});
new ParamGroup<PKey>(PARAMS, (v) => {
  audio.vol(v.vol);
  audio.post({ type: 'forceMix', q: v.forceMix / 100 });
  audio.post({ type: 'roadDb', db: v.roadDb });
  audio.post({ type: 'brakeDb', db: v.brakeDb });
});
new Choice<MotorEcho>($('#p-motorEcho'), (v) => audio.motorEcho(v));
const Snd = { echo: 'ground' as EchoKind, stereo: true };
new Choice<EchoKind>($('#p-echo'), (v) => {
  Snd.echo = v;
  audio.echo(v, Snd.stereo);
  audio.post({ type: 'tunnel', on: v === 'tunnel' });
});
new Choice<string>($('#p-rail'), (v) => {
  audio.post({ type: 'rail', len: Number(v) });
  /* レールの音がなしの間は席の行を隠す */
  snd.dataset.rail = v;
});
new Choice<string>($('#p-equip'), (v) => audio.post({ type: 'equip', on: v === '1' }));
new Choice<string>($('#p-seat'), (v) => audio.post({ type: 'seat', end: v === 'end' }));
new Choice<string>($('#p-st'), (v) => {
  Snd.stereo = v === '1';
  audio.post({ type: 'stereo', on: Snd.stereo });
  audio.echo(Snd.echo, Snd.stereo);
});

document.addEventListener('visibilitychange', () => {
  if (!asleep()) return;
  rec.halt();
  audio.sleep();
});

/* ---------- VVVF のしくみ ---------- */
const cvH = $<HTMLCanvasElement>('#how-cv'),
  how = new HowPlayer({
    names: STEPS.map((s) => s[0]),
    /* 1 工程の時間 [s]。止めて見せる間は置かず、止まっているときは工程の先頭を見せる */
    dura: 7,
    still: 'start',
    captions: CAPTIONS,
    watch: $('.a-how'),
  }),
  thumbs = how.cards.map((b) => $<HTMLCanvasElement>('canvas', b));
let thumbsDirty = true;
function drawHow(dt: number): void {
  if (!how.seen) return;
  how.advance(dt);
  drawStory(cvH, how.i, how.t);
  if (thumbsDirty) {
    thumbsDirty = false;
    thumbs.forEach((c, i) => {
      drawThumb(c, i);
    });
  }
  how.paintBar();
}

/* ---------- 毎フレーム ---------- */
const cvC = $<HTMLCanvasElement>('#vv-cy'),
  cvM = $<HTMLCanvasElement>('#vv-map');
const recolor = () => {
  readCols(root);
  dirtyMap = true;
  dirtyCycle = true;
  thumbsDirty = true;
};
onThemeChange(recolor);
/* 走行の記録とモード図は変わったときだけ描くので、書体が届いたら描き直す */
void document.fonts.ready.then(() => {
  dirtyMap = true;
  dirtyRec = true;
});
new ResizeObserver(() => {
  dirtyMap = true;
  dirtyCycle = true;
  dirtyRec = true;
  thumbsDirty = true;
}).observe(root);

let lastV = -1;
function loop(dt: number): void {
  drawHow(dt);
  const M = modeOf(S.car, S),
    moving = S.kind !== 'stop' || S.v > 0;
  /* 非同期のパルスはキャリアが基本波と無関係なのでずれていく。図で追えるようゆっくり動かす */
  if (moving && M.on && !M.sync && !RM.matches) S.drift = (S.drift + dt * 0.35) % 1;
  if (moving || dirtyCycle || S.v !== lastV) {
    dirtyCycle = false;
    lastV = S.v;
    drawCycle(cvC, M, S, S.car, S.drift);
    txt('#m-v', S.v.toFixed(1));
    txt('#m-f', `${M.f1.toFixed(1)} Hz`);
    txt('#m-c', !M.on ? '—' : M.one ? 'なし' : `${M.fc >= 100 ? M.fc.toFixed(0) : M.fc.toFixed(1)} Hz`);
    txt('#m-q', timesText(M));
    txt('#m-m', modeName(M, S));
    txt('#m-n', modeNote(M, S));
  }
  if (dirtyMap) {
    dirtyMap = false;
    drawMap(cvM, S, M.on, S.car);
  }
  rec.draw(audio.analyser, S, S.car, dirtyRec);
  dirtyRec = false;
}
readCols(root);
syncUi();
how.sync();
frameLoop(loop, { maxDt: 0.1, from: 'origin' }).start();
