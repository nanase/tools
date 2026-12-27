/** 波形と音色のページ */
import { onPick } from '@lib/audio/gesture';
import { COL, readCols } from '@lib/gfx/wave-canvas';
import { initToolPage } from '@lib/page/tool-page';
import { Choice } from '@lib/ui/choice';
import { asleep } from '@lib/ui/device';
import { $, $$, setText } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { ParamGroup } from '@lib/ui/param';
import { forget, store, stored } from '@lib/ui/store';
import { cssVars, onThemeChange } from '@lib/ui/theme';
import { Toggle } from '@lib/ui/toggle';
import { WaveAudio } from './audio';
import { type Form, nameOf, type Place, presetOf, sameForm } from './form';
import { glyph, MapView } from './map-view';
import { PARTS, PITCH, STEPS, TEMPO, VOL } from './params';
import { approach, CYCLE, openParts, saveParts } from './parts';
import { LENGTH, SONGS } from './songs';
import { drawHarmonics, drawScore, drawTone, drawWave } from './view';
import { type Wave, waveOf } from './wave';

initToolPage();

const root = $('#wf'),
  pp = $<HTMLButtonElement>('#wf-pp'),
  partBtns = $$<HTMLButtonElement>('#wf-parts [data-v]'),
  presetBtns = $$<HTMLButtonElement>('#wf-presets [data-v]');
/** 曲で波形を替える間隔 [拍] と、1 つの音で替える間隔 [秒] */
const EVERY = 4,
  EVERY_SEC = 1.8;

const parts = openParts();
let sel = 0,
  song = SONGS[0],
  /** 曲ではなく 1 つの音を鳴らす */
  tone = false,
  playing = false,
  beat = 0,
  /** 1 つの音を順に替え始めてからの秒数 */
  tour = 0,
  /** 図を描き直す */
  dirty = true,
  /** 止まってから譜面と地図を描き続ける残りの秒数。広がる輪と動いた跡が消えるまで描く */
  rest = 0,
  colors: readonly string[] = [];
const savedSel = stored('sel');
if (typeof savedSel === 'number' && PARTS[savedSel]) sel = savedSel;

const audio = new WaveAudio((b) => {
  if (playing && !tone) beat = b;
});

/* ---------- 音 ---------- */

/** 順に替える波形。初めて使うときに作る */
const cycleWaves: Wave[][] = [];
const cycleOf = (c: number): Wave[] => {
  cycleWaves[c] ??= CYCLE.map((f) => waveOf(f, PARTS[c].ref));
  return cycleWaves[c];
};
const cycleAt = (b: number): number => Math.floor(b / EVERY + 1e-6) % CYCLE.length;

/** パート c の波形を作り直して送る。ms はつなぎの長さ */
function rebuild(c: number, ms = 16): void {
  const p = parts[c];
  p.wave = waveOf(p.now, tone ? play.get('f') : PARTS[c].ref);
  if (!tone) audio.post({ type: 'table', c, t: p.wave.table, ms });
  else if (c === sel) audio.post({ type: 'table', c: 0, t: p.wave.table, ms });
  if (c === sel) dirty = true;
}
/** パートごとの音量と、曲の途中で替える波形を送る */
function mix(): void {
  dirty = true;
  PARTS.forEach((p, c) => {
    const heard = tone ? c === 0 : !solo.on || c === sel;
    audio.post({ type: 'gain', c, g: heard ? (tone ? 1 : p.gain) : 0 });
    audio.post({
      type: 'plan',
      c,
      every: EVERY,
      tables: !tone && parts[c].cyc ? cycleOf(c).map((w) => w.table) : null,
    });
  });
}
function run(): void {
  audio.post({ type: 'play', on: playing && !tone });
  audio.post({ type: 'drone', on: playing && tone });
}
function setPlaying(on: boolean): void {
  playing = on;
  pp.classList.toggle('on', on);
  pp.setAttribute('aria-label', on ? '一時停止' : '再生');
  run();
  if (!on) return;
  void audio.ready().then((ok) => {
    if (!playing) return;
    setText('#snd-msg', ok ? '' : '音を出せませんでした。');
    if (!ok) setPlaying(false);
  });
}
const begin = (): void => {
  if (!playing) setPlaying(true);
};
const sendTempo = (pct: number): void => audio.post({ type: 'tempo', bps: (song.bps * pct) / 100 });
const play = new ParamGroup<'tempo' | 'f' | 'vol'>([TEMPO, PITCH, VOL], (v, k) => {
  audio.vol(v.vol);
  sendTempo(v.tempo);
  if (k && k !== 'f') return;
  audio.post({ type: 'freq', f: v.f });
  if (tone) rebuild(sel);
});

function setSource(k: string): void {
  tone = k === 'tone';
  $<HTMLButtonElement>('#wf-solo').disabled = tone;
  $('#p-f').hidden = !tone;
  $('#p-tempo').hidden = tone;
  setText(cycLabel, tone ? '形を順に替える' : '2 小節ごとに形を替える');
  const next = SONGS.find((s) => s.k === k);
  if (next) {
    song = next;
    beat = 0;
    audio.post({ type: 'song', notes: song.notes.map(({ t, d, f, c }) => ({ t, d, f, c })), len: LENGTH });
    sendTempo(play.get('tempo'));
  }
  tour = 0;
  mix();
  for (const c of parts.keys()) rebuild(c);
  run();
}

/* ---------- 波形を選ぶ ---------- */

/** 行の表示を合わせている間は true で、行の値を形へ書き戻さない。初めは最初の show まで */
let syncing = true;
const shape = new ParamGroup<'steps'>(
  [STEPS],
  (v) => {
    if (!syncing) edit({ steps: v.steps });
  },
  null,
  { save: false },
);
const solo = new Toggle($('#wf-solo'), { key: 'solo', onChange: mix }),
  cyc = new Toggle($('#wf-cyc'), {
    onChange: (on) => {
      parts[sel].cyc = on;
      tour = 0;
      mix();
      saveParts(parts);
      if (on) begin();
      else rebuild(sel);
    },
  }),
  /** 「替える」の文字（LED の後ろ） */
  cycLabel = $('#wf-cyc').lastChild;

const map = new MapView({
  select,
  move: (p) => edit(p),
  nudge(dx, dy) {
    const { x, y } = parts[sel].to,
      clamp = (v: number, lo: number): number => Math.min(1, Math.max(lo, v));
    edit({ x: clamp(x + dx, 0), y: clamp(y + dy, -1) });
  },
  done: begin,
});

/** 丸・ボタン・行の表示を、今の形に合わせる */
function show(): void {
  map.place(
    parts.map((p) => p.now),
    sel,
  );
  partBtns.forEach((b, c) => {
    b.setAttribute('aria-pressed', String(c === sel));
    $('path', b).setAttribute('d', glyph(parts[c].to, 40, 18));
  });
  for (const b of presetBtns)
    b.setAttribute('aria-pressed', String(sameForm(parts[sel].to, presetOf(b.dataset.v ?? ''))));
  syncing = true;
  /* 同じ値を入れ直すと、打ちかけの数字が消える */
  if (shape.get('steps') !== parts[sel].to.steps) shape.set('steps', parts[sel].to.steps);
  syncing = false;
  dirty = true;
}
/** 選んだ形へ、動かさずにすぐ替える */
function jump(c: number): void {
  parts[c].now = { ...parts[c].to };
  rebuild(c);
}
/** 選んだパートの形を手で変える。順に替えるのはやめる */
function edit(f: Partial<Form> | Place, slide = false): void {
  const p = parts[sel];
  if (p.cyc) {
    p.cyc = false;
    cyc.set(false);
    mix();
  }
  p.to = { ...p.to, ...f };
  if (!slide) jump(sel);
  show();
  saveParts(parts);
}
function select(c: number): void {
  sel = c;
  if (c) store('sel', c);
  else forget('sel');
  cyc.set(parts[c].cyc);
  mix();
  if (tone) rebuild(c, 25);
  show();
}

for (const b of partBtns) b.addEventListener('click', () => select(Number(b.dataset.v)));
for (const b of presetBtns) b.addEventListener('click', () => edit(presetOf(b.dataset.v ?? ''), playing));
onPick($('#wf-presets'), begin);
pp.addEventListener('click', () => setPlaying(!playing));
$('#wf-home').addEventListener('click', () => {
  beat = 0;
  tour = 0;
  dirty = true;
  audio.post({ type: 'play', on: playing && !tone, at: 0 });
});
/* スマートフォンでは、画面を隠すと止める */
document.addEventListener('visibilitychange', () => {
  if (!asleep()) return;
  if (playing) setPlaying(false);
  audio.suspend();
});

/* ---------- 描画 ---------- */

const roll = $<HTMLCanvasElement>('#wf-roll'),
  waveCv = $<HTMLCanvasElement>('#wf-wave'),
  harmCv = $<HTMLCanvasElement>('#wf-harm');
function recolor(): void {
  readCols(root);
  colors = [COL.ch1, COL.ch2, cssVars(root)('--wf-3')];
  map.recolor();
  dirty = true;
}
onThemeChange(recolor);
/* 畳んだパネルを開いたときも、図の大きさが変わるので描き直す */
const resized = new ResizeObserver(() => {
  dirty = true;
});
for (const c of [roll, waveCv, harmCv]) resized.observe(c);
void document.fonts?.ready.then(() => {
  dirty = true;
});

/** パート c の今の音が鳴り始めてからの秒数。鳴っていなければ負 */
function ageOf(c: number): number {
  if (!playing || (c !== sel && (tone || solo.on))) return -1;
  if (tone) return 0;
  const n = song.notes.findLast((q) => q.c === c && beat >= q.t && beat < q.t + q.d);
  return n ? ((beat - n.t) / song.bps) * (100 / play.get('tempo')) : -1;
}
function drawRoll(): void {
  if (tone) {
    drawTone(roll, parts[sel].wave.y, play.get('f'), colors[sel], playing);
    return;
  }
  const turning = parts[sel].cyc ? sel : parts.findIndex((p) => p.cyc);
  drawScore(roll, song, {
    beat,
    playing,
    only: solo.on ? sel : null,
    colors,
    waveAt: (c, b) => (parts[c].cyc ? cycleOf(c)[cycleAt(b)] : parts[c].wave).y,
    head: (b) =>
      turning < 0 ? { text: `${b / 2 + 1} 小節目` } : { text: CYCLE[cycleAt(b)].name, color: colors[turning] },
  });
}
/** 順に替えているパートの形を、鳴っている形に合わせる */
function turn(dt: number): void {
  tour += dt;
  parts.forEach((p, c) => {
    if (!p.cyc || (tone && c !== sel)) return;
    const { x, y, steps } = CYCLE[tone ? Math.floor(tour / EVERY_SEC) % CYCLE.length : cycleAt(beat)],
      f = { x, y, steps };
    if (sameForm(p.to, f)) return;
    p.to = f;
    if (!playing) jump(c);
    show();
  });
}

recolor();
select(sel);
const source = new Choice($('#wf-src'), setSource);
onPick($('#wf-src'), begin);
setSource(source.value);

frameLoop(
  (dt) => {
    /* 止まっている間も、曲の先頭へ戻したときと読み込んだときに、譜面の位置の形へ合わせる */
    turn(playing ? dt : 0);
    parts.forEach((p, c) => {
      if (!approach(p, dt)) return;
      rebuild(c, 20);
      show();
    });
    if (playing || dirty) rest = 2;
    if (rest <= 0) return;
    rest -= dt;
    drawRoll();
    map.draw(
      parts.map((p, c) => ({ form: p.now, color: colors[c], age: ageOf(c) })),
      dt,
    );
    if (!dirty) return;
    dirty = false;
    const { wave, to } = parts[sel];
    drawWave(waveCv, wave.y, colors[sel]);
    drawHarmonics(harmCv, wave.h, colors[sel]);
    setText('#wf-name', nameOf(to));
    setText('#wf-who', tone ? '' : PARTS[sel].name);
  },
  { maxDt: 0.1 },
).start();
