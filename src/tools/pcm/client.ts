/**
 * PCM のページの入口。上は標本化周波数とビット数を変えて、標本化だけ・量子化だけ・両方の波形とスペクトルと音を確かめる。
 * 下は「PCM のしくみ」（固定の値で 5 つの工程を順に動かす）。音の計算はワーカーで行う
 */

import { CalcLoop } from '@lib/audio/calc-loop';
import { Deck } from '@lib/audio/deck';
import { DeckPanel } from '@lib/audio/deck-panel';
import { onPick, pickAct } from '@lib/audio/gesture';
import { levelLabel, snrLabel } from '@lib/audio/labels';
import { type SrcName, TEST_FS } from '@lib/audio/test-source';
import { ListenSource, type Rec, type SrcKind } from '@lib/audio-input/listen-source';
import type { Law } from '@lib/dsp/quantize';
import type { Rc } from '@lib/dsp/resample';
import { COL, trigger } from '@lib/gfx/wave-canvas';
import { initToolPage } from '@lib/page/tool-page';
import { Choice } from '@lib/ui/choice';
import { $, $$, setText as txt } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { reserveHeight } from '@lib/ui/keep-height';
import { ParamGroup } from '@lib/ui/param';
import { StoryHow } from '@lib/ui/story-how';
import { drawScope, drawSpec } from './fig';
import { PARAMS, type PKey, PRESETS } from './params';
import { specAt } from './pcm';
import { CAPTIONS, drawStory, drawThumb, STEPS } from './story';
import { kHzLabel, pcmLabel } from './text';
import type { Job, Out } from './worker';

initToolPage();

/** ファイルとマイクの長さの上限 [s]、スペクトルの点数、図の時間の幅 [ms] */
const MAX = 10,
  M = 4096,
  WIN = 5;

const root = $('#pcm'),
  deck = new Deck(),
  worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });

const S = {
  kind: 'test' as SrcKind,
  src: 'mix' as SrcName,
  f: 440,
  lv: -3,
  fs: 8000,
  bits: 4,
  law: 'lin' as Law,
  dith: false,
  aa: true,
  rc: 'smooth' as Rc,
  file: null as Rec | null,
  mic: null as Rec | null,
};
let res: Out | null = null;
/** 実際のビット数（G.711 は 8 bit） */
const bitsNow = () => (S.law === 'lin' ? S.bits : 8);

/** 計算を頼む。動いている間に頼まれたら、終わってから最新の条件で 1 度だけ頼み直す（CalcLoop） */
function run(): void {
  calc.run();
}

/* ---------- 文と数値 ---------- */
function show(): void {
  const N = bitsNow(),
    ny = kHzLabel(S.fs / 2);
  const F = res?.F ?? TEST_FS;
  txt('#s-eff', S.fs >= F ? '音の変化なし' : S.aa ? `${ny} kHz より上をカット` : `${ny} kHz より上は折り返し`);
  txt('#k-0', `${levelLabel(S.lv)} dB`);
  txt('#k-1', `${kHzLabel(S.fs)} kHz`);
  txt('#k-2', S.law === 'lin' ? `${N} bit` : `8 bit ${S.law === 'mu' ? 'μ-law' : 'A-law'}`);
  txt('#k-3', pcmLabel(S.fs, N, S.law));
  if (res) {
    txt('#q-eff', `SN 比 ${snrLabel(res.snrQ)} dB${S.law === 'lin' ? '・1 ビットあたり約 6 dB' : ''}`);
  } else {
    txt('#q-eff', '');
  }
  for (const b of presetBtns) {
    const p = PRESETS[Number(b.dataset.i)];
    b.setAttribute('aria-pressed', String(p.fs === S.fs && p.bits === N && p.law === S.law));
  }
  panel.touch();
}

/* ---------- 下の図 ---------- */
const cvS = $<HTMLCanvasElement>('#s-w'),
  cvQ = $<HTMLCanvasElement>('#q-w'),
  spS = $<HTMLCanvasElement>('#s-s'),
  spQ = $<HTMLCanvasElement>('#q-s');
function drawBottom(): void {
  const r = res;
  if (!r) {
    for (const c of [cvS, cvQ, spS, spQ]) c.getContext('2d')?.clearRect(0, 0, c.width, c.height);
    return;
  }
  /* 図は先頭のチャンネルで描く */
  const x = r.x[0],
    so = r.so[0],
    qy = r.qy[0],
    pos = deck.pos(),
    t = trigger(x, r.F, pos),
    N = r.bits,
    stair = r.fs >= r.F || S.rc === 'stair';
  drawScope(cvS, { F: r.F, fs: r.fs, t, ms: WIN, x, s: r.ss, ...(stair ? { stair: r.ss } : { o: so }) });
  drawScope(cvQ, { F: r.F, fs: r.F, t, ms: WIN, x, stair: qy, bits: N, law: S.law, e: r.qe });
  const c0 = pos * r.F,
    bin = r.F / M,
    sx = specAt(x, c0, M);
  drawSpec(spS, r.F, r.fs / 2, [
    { sp: specAt(so, c0, M), bin, col: COL.ch1, lw: 1.2, fill: true },
    { sp: sx, bin, col: COL.ch2, lw: 1 },
  ]);
  drawSpec(spQ, r.F, null, [
    { sp: specAt(qy, c0, M), bin, col: COL.ch1, lw: 1.2, fill: true },
    { sp: specAt(r.qe, c0, M), bin, col: COL.err, lw: 1 },
    { sp: sx, bin, col: COL.ch2, lw: 1 },
  ]);
}

/* ---------- 試聴 ---------- */
/* キーの値は方式とビット数で長さが変わる。いちばん長い値の高さを取っておき、折り返しで行を動かさない */
const KEY_PH = [pcmLabel(11025, 8, 'mu'), pcmLabel(11025, 24, 'lin'), pcmLabel(192000, 8, 'a')];
/** 止まっている間にサンプル音源・プリセットを選んだとき、計算し直した音がそろったら鳴らし始める */
let startNext = false;
const panel = new DeckPanel(deck, {
  root,
  onToggle: () => {
    startNext = false;
  },
  onSelect: (e) => autoPlay(e),
});
for (const k of panel.keys) {
  const sm = k.querySelector<HTMLElement>('small');
  if (sm) reserveHeight(sm, KEY_PH);
}
/**
 * 止まっている間に試聴する音・サンプル音源・プリセットを選んだら鳴らし始める（利用者の操作だけ。録音中は除く）。
 * next は計算し直した音がそろってから（前の条件の音を鳴らさない）
 */
function autoPlay(e: Event, next = false): void {
  if (input.rec.on || pickAct(e, deck.playing) !== 'start') return;
  if (!next) {
    void deck.play();
    return;
  }
  startNext = true;
  /* iPhone の Safari は、押した操作の中で resume しないと鳴らない */
  void deck
    .ctx()
    ?.resume()
    .catch(() => {});
  run();
}

/* ---------- 入力 ---------- */
let ready = false;
const P = new ParamGroup<PKey>(PARAMS, (v, k) => {
  S.fs = v.fs;
  S.bits = v.bits;
  S.f = v.f;
  S.lv = v.lv;
  deck.volume(v.vol);
  /* 生成時の 1 回目は値を受け取るだけ（画面の部品がまだそろっていない） */
  if (!ready || k === 'vol') return;
  show();
  run();
});
const dithC = new Choice<string>($('#p-dith'), (v) => {
  S.dith = v === '1';
  run();
});
function applyLaw(): void {
  const off = S.law !== 'lin';
  P.setOff('bits', off, 'G.711 は 8 bit です');
  dithC.setOff(off, '線形で使います');
}
const lawC = new Choice<Law>($('#p-law'), (v) => {
  S.law = v;
  applyLaw();
  show();
  run();
});
const input = new ListenSource(S, { deck, max: MAX, run });
const calc = new CalcLoop<Job, Out>({
  worker,
  source: input,
  job: (id) => ({
    kind: 'run',
    id,
    lv: S.lv,
    set: { fs: S.fs, bits: bitsNow(), law: S.law, dith: S.dith, aa: S.aa, rc: S.rc },
  }),
  empty: () => {
    res = null;
    startNext = false;
    deck.set([], TEST_FS);
    show();
  },
  done: (out) => {
    res = out;
    deck.set([res.x, res.so, res.qy, res.bo], res.F);
    if (startNext) {
      startNext = false;
      if (!deck.playing) void deck.play();
    }
    show();
  },
});
onPick($('#p-src'), (e) => autoPlay(e, true));
new Choice<string>($('#p-aa'), (v) => {
  S.aa = v === '1';
  show();
  run();
});
new Choice<Rc>($('#p-rc'), (v) => {
  S.rc = v;
  run();
});
const presetBtns = $$<HTMLButtonElement>('#ls-pre .chip');
$('#ls-pre').addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLElement>('.chip');
  if (!b) return;
  const p = PRESETS[Number(b.dataset.i)];
  S.law = p.law;
  lawC.choose(p.law);
  P.setOff('bits', false);
  P.set('fs', p.fs);
  P.set('bits', p.bits);
  applyLaw();
  show();
  run();
  autoPlay(e, true);
});

/* ---------- PCM のしくみ ---------- */
const story = new StoryHow({ steps: STEPS, dura: 3.4, hold: 1.8, captions: CAPTIONS, drawStory, drawThumb });

/* ---------- 毎フレーム ---------- */
function loop(dt: number, now: number): void {
  story.draw(now, dt);
  if (deck.playing || panel.dirty) {
    panel.dirty = false;
    drawBottom();
  }
  panel.paint();
}
input.syncTab();
story.how.sync();
ready = true;
queueMicrotask(() => {
  applyLaw();
  show();
  run();
});
frameLoop(loop, { maxDt: 0.1, from: 'origin' }).start();
