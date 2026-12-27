/**
 * ADPCM のページのエントリポイント。上は 4 秒全体と拡大の図で、段階の間隔と誤差の変化を PCM と比べて確認する。
 * 下は「ADPCM のしくみ」（固定の値で 6 つの工程を順に動かす）。音の計算はワーカーで行う
 */

import { CalcLoop } from '@lib/audio/calc-loop';
import { Deck } from '@lib/audio/deck';
import { DeckPanel } from '@lib/audio/deck-panel';
import { levelLabel, snrLabel } from '@lib/audio/labels';
import { type SrcName, TEST_FS } from '@lib/audio/test-source';
import { ListenSource, type Rec, type SrcKind } from '@lib/audio-input/listen-source';
import { trigger } from '@lib/gfx/wave-canvas';
import { initToolPage } from '@lib/page/tool-page';
import { Choice } from '@lib/ui/choice';
import { $, $$, setText as txt } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { ParamGroup } from '@lib/ui/param';
import { StoryHow } from '@lib/ui/story-how';
import type { Marks } from './adpcm';
import { drawGap, drawWhole, drawZoom, WHOLE_L, WHOLE_R, type Win } from './fig';
import { PARAMS, type PKey, PRESETS } from './params';
import { CAPTIONS, drawStory, drawThumb, STEPS } from './story';
import type { Job, Out } from './worker';

initToolPage();

/** ファイルとマイクの長さの上限 [s] */
const MAX = 10;

const root = $('#adpcm'),
  deck = new Deck(),
  worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
/* 開いたときは ADPCM の音を選んでおく */
deck.sel = 2;

const S = {
  kind: 'test' as SrcKind,
  src: 'mix' as SrcName,
  f: 440,
  lv: -3,
  fs: 8000,
  bits: 4,
  pred: true,
  adapt: true,
  gap: 337,
  ms: 10,
  file: null as Rec | null,
  mic: null as Rec | null,
};
let res: Out | null = null;

/** 計算を頼む。動いている間に頼まれたら、終わってから最新の条件で 1 度だけ頼み直す（CalcLoop） */
function run(): void {
  calc.run();
}

/* ---------- 文と数値 ---------- */
function show(): void {
  txt('#k-0', `${levelLabel(S.lv)} dB`);
  txt('#k-1', res ? `SN 比 ${snrLabel(res.snrQ)} dB` : ' ');
  txt('#k-2', res ? `SN 比 ${snrLabel(res.snrA)} dB` : ' ');
  txt('#zm-eff', res ? `SN 比 ${snrLabel(res.snrA)} dB（同じビット数の PCM は ${snrLabel(res.snrQ)} dB）` : '');
  for (const b of presetBtns) {
    const p = PRESETS[Number(b.dataset.i)];
    b.setAttribute('aria-pressed', String(p.fs === S.fs && p.bits === S.bits && S.pred && S.adapt));
  }
  panel.touch();
}

/* ---------- 図 ---------- */
const cvA = $<HTMLCanvasElement>('#all-cv'),
  cvZ = $<HTMLCanvasElement>('#zm-w'),
  cvG = $<HTMLCanvasElement>('#zm-g');
/** 拡大する範囲: 止めている間は選んだ位置、再生中は波が止まって見えるよう 0 を横切る位置に合わせる */
function win(r: Out): Win {
  const p = deck.pos();
  return { t: deck.playing ? trigger(r.so, r.F, p) : p, ms: S.ms };
}
function drawFigs(): void {
  const r = res;
  if (!r) {
    for (const c of [cvA, cvZ, cvG]) c.getContext('2d')?.clearRect(0, 0, c.width, c.height);
    return;
  }
  const w = win(r);
  drawWhole(cvA, r, w);
  drawZoom(cvZ, r, w);
  drawGap(cvG, r, w);
}

/* 全体の図: クリックした位置とドラッグした位置を拡大する。指はスクロールと分けるため、離したときに移す */
const seekCentered = (t: number) => {
  const w = S.ms / 1000;
  deck.seek(Math.max(0, Math.min(Math.max(0, deck.dur - w), t - w / 2)));
};
const allAt = (e: PointerEvent) => {
  const q = cvA.getBoundingClientRect(),
    PW = q.width - WHOLE_L - WHOLE_R;
  seekCentered(((e.clientX - q.left - WHOLE_L) / PW) * deck.dur);
};
cvA.addEventListener('pointerdown', (e) => {
  cvA.setPointerCapture(e.pointerId);
  if (e.pointerType === 'mouse') allAt(e);
});
cvA.addEventListener('pointermove', (e) => {
  if (cvA.hasPointerCapture(e.pointerId)) allAt(e);
});
cvA.addEventListener('pointerup', (e) => {
  if (e.pointerType !== 'mouse') allAt(e);
});
cvA.addEventListener('keydown', (e) => {
  const d = e.key === 'ArrowLeft' ? -0.1 : e.key === 'ArrowRight' ? 0.1 : 0;
  if (d) deck.seek(Math.max(0, deck.pos() + d));
  else if (e.key === 'Home') deck.seek(0);
  else return;
  e.preventDefault();
});
/* 移動先: 変化が図の左から 1/3 の所に来るようにする */
$('#all-jump').addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLElement>('.chip');
  if (!b || !res) return;
  const k = b.dataset.m as keyof Marks;
  deck.seek(Math.max(0, res.marks[k] - (k === 'low' ? 0 : S.ms / 3000)));
});

/* ---------- 試聴 ---------- */
const panel = new DeckPanel(deck, { root });
/* 左右に並ぶパネルの一方だけを開閉しても根の大きさは変わらないので、図の大きさの変化でも描き直す */
const figSize = new ResizeObserver(() => panel.touch());
for (const c of [cvA, cvZ, cvG]) figSize.observe(c);

/* ---------- 入力 ---------- */
let ready = false;
const P = new ParamGroup<PKey>(PARAMS, (v, k) => {
  S.fs = v.fs;
  S.bits = v.bits;
  S.f = v.f;
  S.lv = v.lv;
  S.gap = v.gap;
  S.ms = v.ms;
  deck.volume(v.vol);
  /* 生成時の 1 回目は値を受け取るだけ（画面の部品がまだそろっていない） */
  if (!ready || k === 'vol') return;
  if (k === 'ms') {
    panel.dirty = true;
    return;
  }
  show();
  run();
});
const predC = new Choice<string>($('#p-pred'), (v) => {
  S.pred = v === '1';
  show();
  run();
});
const adaptC = new Choice<string>($('#p-adapt'), (v) => {
  S.adapt = v === '1';
  input.syncTab();
  show();
  run();
});
const input = new ListenSource(S, {
  deck,
  max: MAX,
  run,
  tab: (el) => {
    el.dataset.adapt = String(S.adapt);
  },
});
const calc = new CalcLoop<Job, Out>({
  worker,
  source: input,
  job: (id) => ({
    kind: 'run',
    id,
    lv: S.lv,
    fs: S.fs,
    set: { bits: S.bits, pred: S.pred, adapt: S.adapt, fix: S.gap },
  }),
  empty: () => {
    res = null;
    deck.set([], TEST_FS);
    show();
  },
  done: (out) => {
    res = out;
    deck.set([res.x, res.po, res.yo, res.df], res.F);
    show();
  },
});
const presetBtns = $$<HTMLButtonElement>('#ls-pre .chip');
$('#ls-pre').addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLElement>('.chip');
  if (!b) return;
  const p = PRESETS[Number(b.dataset.i)];
  S.pred = true;
  S.adapt = true;
  predC.choose('1');
  adaptC.choose('1');
  P.set('fs', p.fs);
  P.set('bits', p.bits);
  input.syncTab();
  show();
  run();
});

/* ---------- ADPCM のしくみ ---------- */
const story = new StoryHow({ steps: STEPS, dura: 6, hold: 1.2, captions: CAPTIONS, drawStory, drawThumb });

/* ---------- 毎フレーム ---------- */
let lastPos = -1;
function loop(dt: number, now: number): void {
  story.draw(now, dt);
  const d = deck.dur,
    t = deck.pos();
  if (deck.playing || panel.dirty || t !== lastPos) {
    panel.dirty = false;
    lastPos = t;
    drawFigs();
  }
  panel.paint(t);
  cvA.setAttribute('aria-valuemax', d.toFixed(2));
  cvA.setAttribute('aria-valuenow', t.toFixed(2));
}
input.syncTab();
story.how.sync();
ready = true;
queueMicrotask(() => {
  input.syncTab();
  show();
  run();
});
frameLoop(loop, { maxDt: 0.1, from: 'origin' }).start();
