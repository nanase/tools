/**
 * オーバーサンプリングのページの入口。音はワークレットで作り、図は設定と今の周波数が変わったときだけ描き直す。
 * スペクトルを横に動かすと周波数が変わる。スイープは再生中だけ進み、図はワークレットから届く周波数で描く
 */
import { Choice } from '../../lib/choice';
import { $ } from '../../lib/dom';
import { onPick, pickAct } from '../../lib/gesture';
import { ParamGroup } from '../../lib/param';
import { handheld } from '../../lib/pause';
import { initToolPage } from '../../lib/tool-page';
import { OsAudio } from './audio';
import type { Setting, WaveId } from './dsp';
import { drawSpec, drawWave, fAtX, hz, readCols } from './fig';
import { F_MAX, F_MIN, PARAMS, type PKey, type Stage } from './params';

initToolPage();

const root = $('#os'),
  audio = new OsAudio(),
  cvS = $<HTMLCanvasElement>('#os-s'),
  cvW = $<HTMLCanvasElement>('#os-w');

const S = {
  wave: 'square' as WaveId,
  f: 1760,
  n: 1,
  lpf: true,
  stage: 'out' as Stage,
  sweep: false,
  swd: 10,
  playing: false,
  /** スイープの時刻 [s] と、ワークレットから届いた周波数 */
  t: 0,
  fNow: 1760,
  /** スペクトルのつまみを動かしたか（動かすまで「ドラッグ」の案内を出す） */
  dragged: false,
};
let dirty = true;

const send = (): void => audio.set({ wave: S.wave, n: S.n, lpf: S.lpf, f: S.f, sweep: S.sweep, swd: S.swd });
const txt = (id: string, s: string) => {
  const n = $(id);
  if (n.textContent !== s) n.textContent = s;
};

/* ---------- 設定 ---------- */
const params = new ParamGroup<PKey>(PARAMS, (v) => {
  S.f = v.f;
  S.swd = v.swd;
  audio.vol(v.vol);
  send();
  dirty = true;
});
new Choice<WaveId>($('#p-wave'), (v) => {
  S.wave = v;
  send();
  dirty = true;
});
new Choice<string>($('#p-n'), (v) => {
  S.n = Number(v);
  send();
  dirty = true;
});
new Choice<string>($('#p-lpf'), (v) => {
  S.lpf = v === '1';
  send();
  dirty = true;
});
new Choice<Stage>($('#os-stage'), (v) => {
  S.stage = v;
  dirty = true;
});

/* ---------- 試聴 ---------- */
const pp = $<HTMLButtonElement>('#os-pp'),
  swBtn = $<HTMLButtonElement>('#os-sweep');
/** 止まっている間に入力・倍率・ローパスフィルタを選んだら鳴らし始める（利用者の操作だけ） */
function autoPlay(e: Event): void {
  if (pickAct(e, S.playing) === 'start') start();
}
for (const id of ['#p-wave', '#p-n', '#p-lpf']) onPick($(id), autoPlay);
function syncPlay(): void {
  pp.classList.toggle('on', S.playing);
  pp.title = pp.ariaLabel = S.playing ? '停止' : '再生';
  $('#os-led').classList.toggle('on', S.playing);
  txt('#os-st', S.playing ? '再生中' : '停止中');
}
function start(): void {
  S.playing = true;
  syncPlay();
  send();
  void audio.ready().then((ok) => {
    if (!ok || !S.playing) {
      S.playing = false;
      syncPlay();
      return;
    }
    audio.play(true, S.t);
  });
}
function stop(): void {
  if (!S.playing) return;
  S.playing = false;
  audio.play(false, S.t);
  syncPlay();
  dirty = true;
}
pp.addEventListener('click', () => (S.playing ? stop() : start()));
audio.onPos = (m) => {
  S.t = m.t;
  S.fNow = m.f;
};
function setSweep(on: boolean, e?: Event): void {
  S.sweep = on;
  swBtn.setAttribute('aria-pressed', String(on));
  params.setOff('f', on, 'スイープ中は使いません');
  /* スイープは 1 周の頭から */
  S.t = 0;
  S.fNow = S.f;
  send();
  if (S.playing) audio.play(true, 0);
  else if (e && on) autoPlay(e);
  dirty = true;
}
swBtn.addEventListener('click', (e) => setSweep(!S.sweep, e));

/** 図に描く設定（スイープ中は今の周波数） */
const view = (): Setting => ({
  wave: S.wave,
  f0: S.sweep && S.playing ? S.fNow : S.f,
  n: S.n,
  lpf: S.lpf,
});

/* ---------- スペクトルを横に動かすと周波数 ---------- */
function fAt(clientX: number): number {
  const r = cvS.getBoundingClientRect();
  return Math.round(Math.max(F_MIN, Math.min(F_MAX, fAtX(clientX - r.left, r.width, r.height))));
}
function setF(f: number): void {
  if (S.sweep) setSweep(false);
  if (f !== params.get('f')) params.set('f', f);
}
cvS.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  cvS.setPointerCapture(e.pointerId);
  S.dragged = true;
  setF(fAt(e.clientX));
  dirty = true;
  const move = (ev: PointerEvent) => setF(fAt(ev.clientX)),
    up = () => {
      cvS.removeEventListener('pointermove', move);
      cvS.removeEventListener('pointerup', up);
    };
  cvS.addEventListener('pointermove', move);
  cvS.addEventListener('pointerup', up);
});
cvS.addEventListener('keydown', (e) => {
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
  e.preventDefault();
  S.dragged = true;
  const L = params.list('f'),
    cur = params.get('f'),
    i = L.reduce((b, x, j) => (Math.abs(Math.log(x / cur)) < Math.abs(Math.log(L[b] / cur)) ? j : b), 0),
    k = Math.max(0, Math.min(L.length - 1, i + (e.key === 'ArrowRight' ? 1 : -1) * (e.shiftKey ? 10 : 1)));
  setF(L[k]);
});

/* ---------- 毎フレーム ---------- */
const recolor = () => {
  readCols(root);
  dirty = true;
};
new MutationObserver(recolor).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', recolor);
new ResizeObserver(() => {
  dirty = true;
}).observe(cvS);
document.addEventListener('visibilitychange', () => {
  if (document.hidden && handheld()) {
    stop();
    audio.sleep();
  }
});

let lastKey = '';
function loop(): void {
  const v = view(),
    key = `${v.wave}/${v.f0.toFixed(1)}/${v.n}/${v.lpf}/${S.stage}`;
  if (dirty || key !== lastKey) {
    dirty = false;
    lastKey = key;
    drawSpec(cvS, v, S.dragged);
    drawWave(cvW, v, S.stage);
    cvS.setAttribute('aria-valuenow', String(Math.round(v.f0)));
    cvS.setAttribute('aria-valuetext', hz(v.f0));
  }
  requestAnimationFrame(loop);
}
recolor();
syncPlay();
requestAnimationFrame(loop);
