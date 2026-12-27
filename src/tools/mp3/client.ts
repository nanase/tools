/**
 * MP3 のページのエントリポイント。上で音を圧縮して見比べ・聴き比べ、下の「MP3 のしくみ」で工程を追う。
 * エンコードと評価はワーカーで行い、復号はブラウザに任せる（本物の MP3 として読めることも確かめられる）
 */

import { CALC_FAIL, CALC_GONE, workerGone } from '@lib/audio/calc-fail';
import { Deck } from '@lib/audio/deck';
import { DeckPanel } from '@lib/audio/deck-panel';
import { onPick } from '@lib/audio/gesture';
import { PlayOnPick } from '@lib/audio/play-on-pick';
import { bindListenFile } from '@lib/audio-input/listen-file';
import { FS, type Stats } from '@lib/mp3/encoder';
import { powerDbPlus } from '@lib/num/db';
import { comma, minus } from '@lib/num/format';
import { initToolPage } from '@lib/page/tool-page';
import { Choice } from '@lib/ui/choice';
import { asleep } from '@lib/ui/device';
import { $, $$, setText as txt } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { HowPlayer } from '@lib/ui/how-player';
import { RM } from '@lib/ui/motion';
import { ParamGroup } from '@lib/ui/param';
import { onThemeChange } from '@lib/ui/theme';
import { type Evaluation, NBANDS, type Spectrogram } from './evaluate';
import { COL, drawSg, readCols, type SgMode, sgBottom, sgF, sgTime, sgY } from './fig';
import { followLp, LAME_LP, LP_NONE, lpKHz, lpView, PARAMS, type PKey } from './params';
import type { SrcName } from './sources';
import { caption, drawStory, type LpPair, STEPS, type StoryData } from './story';
import type { Job, Out } from './worker';

initToolPage();

/** ファイルの長さの上限 [s] と、しくみの図で見る時刻 [s] */
const MAX = 10,
  CAP_T = 1.05;

interface Result {
  kbps: number;
  lp: number;
  bytes: Uint8Array;
  stats: Stats;
  al: Float32Array[];
  diff: Float32Array[];
  ev: Evaluation;
  sd: Spectrogram;
}

const root = $('#mp3-page'),
  deck = new Deck(),
  starter = new PlayOnPick(deck),
  worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
deck.sel = 1;

const S = {
  kind: 'test' as 'test' | 'file',
  src: 'mix' as SrcName,
  kbps: 128,
  /** 0 はローパスなし */
  lp: 0,
  file: null as Float32Array[] | null,
};

/* ---------- 計算: 1 度に 1 つ。今の設定を先に、しくみが見えていれば比較の相手も計算して覚えておく ---------- */
const cache = new Map<string, Result>();
const CACHE_MAX = 8;
/** srcKey は今の入力の番号で、音の無い入力では空。入力を替えるたびに進め、同じ音源へ戻しても前の応答を使わない */
let srcKey = '',
  srcN = 0,
  orig: Float32Array[] | null = null,
  so: Spectrogram | null = null,
  res: Result | null = null,
  jobN = 0,
  job: { id: number; key: string; srcKey: string; kbps: number; lp: number } | null = null,
  /** 計算が異常終了したときのメッセージ。空なら異常はない。設定か入力を変えると消す（Worker を読み込めなければ残す） */
  failMsg = '',
  /** Worker を読み込めなかった。もう計算を頼めない */
  gone = false;
const post = (j: Job) => worker.postMessage(j);
const keyOf = (kbps: number, lp: number) => `${srcKey}|${kbps}|${lp}`;
/** 比較に使うローパス: 今かけていれば今の値、かけていなければ LAME の既定 */
const cutNow = () => S.lp || LAME_LP[S.kbps];

const DECODE_FAIL = 'このブラウザでは MP3 をデコードできません。';

/** 計算が落ちた: 計算中をやめ、前の図と音と数値を空にして知らせる。予約した自動再生も取り消す */
function fail(msg: string): void {
  failMsg = msg;
  job = null;
  pendings.clear();
  res = null;
  /* もう計算できないので、残っている結果を後から画面へ出さない */
  if (gone) cache.clear();
  /* 音源の準備が落ちたなら、音源の無い入力と同じ状態にする（設定を替えたら準備を頼み直す） */
  if (!orig) srcKey = '';
  starter.cancel();
  deck.set([], FS);
  show();
}

function setSource(): void {
  cache.clear();
  orig = null;
  so = null;
  res = null;
  failMsg = gone ? CALC_GONE : '';
  txt('#mp3-msg', failMsg);
  if (S.kind === 'file') {
    if (!S.file) {
      srcKey = '';
      starter.cancel();
      deck.set([], FS);
      show();
      return;
    }
    srcKey = String(++srcN);
    if (!gone) post({ kind: 'src', srcKey, ch: S.file });
  } else {
    srcKey = String(++srcN);
    if (!gone) post({ kind: 'gen', srcKey, name: S.src });
  }
  if (gone) fail(CALC_GONE);
  else showBusy(0);
}

function pump(): void {
  if (job || !orig || failMsg) return;
  const n = orig[0].length,
    wants: [number, number][] = [[S.kbps, S.lp]];
  if (how.seen) wants.push([S.kbps, S.lp ? 0 : cutNow()]);
  const want = wants.find(([k, l]) => !cache.has(keyOf(k, l)));
  if (!want) return;
  const [kbps, lp] = want;
  job = { id: ++jobN, key: keyOf(kbps, lp), srcKey, kbps, lp };
  if (kbps === S.kbps && lp === S.lp) showBusy(0);
  post({
    kind: 'enc',
    id: job.id,
    kbps,
    lp,
    capture: Math.min(Math.floor((CAP_T * FS) / 1152), Math.floor(n / 1152 / 2)),
  });
}

/** MP3 のバイト列をブラウザで復号する。標本化周波数は 44.1 kHz のまま取る */
async function decodeMp3(bytes: Uint8Array): Promise<Float32Array[]> {
  const a = new OfflineAudioContext(2, FS, FS),
    copy = bytes.slice().buffer as ArrayBuffer,
    b = await a.decodeAudioData(copy);
  return Array.from({ length: b.numberOfChannels }, (_, c) => b.getChannelData(c));
}

const pendings = new Map<number, { bytes: Uint8Array; stats: Stats }>();
/** 入力を変える前に依頼した圧縮の応答を捨てて、今の入力の分を依頼する */
function discard(id: number): void {
  pendings.delete(id);
  job = null;
  pump();
}
worker.onmessage = (e: MessageEvent<Out>) => {
  const m = e.data;
  if (m.kind === 'src') {
    /* 準備を待つ間に、入力を替えた */
    if (m.srcKey !== srcKey) return;
    orig = m.ch;
    so = m.so;
    show();
    pump();
    return;
  }
  if (m.kind === 'prog') {
    /* 入力を替える前の圧縮の途中経過では、計算中を出さない */
    if (job?.id === m.id && job.srcKey === srcKey && job.kbps === S.kbps && job.lp === S.lp) showBusy(m.p);
    return;
  }
  const cur = job;
  if (!cur || cur.id !== m.id) return;
  if (cur.srcKey !== srcKey) {
    discard(m.id);
    return;
  }
  if (m.kind === 'enc') {
    pendings.set(m.id, { bytes: m.bytes, stats: m.stats });
    decodeMp3(m.bytes)
      .then((dec) => {
        /* 復号を待つ間に計算が落ちたか、頼み直した */
        if (job !== cur) return;
        if (cur.srcKey !== srcKey) {
          discard(m.id);
          return;
        }
        post({ kind: 'an', id: m.id, lp: cur.lp, dec });
      })
      .catch(() => {
        if (job !== cur) return;
        if (cur.srcKey !== srcKey) discard(m.id);
        else fail(DECODE_FAIL);
      });
    return;
  }
  const enc = pendings.get(m.id);
  pendings.delete(m.id);
  if (enc) {
    cache.set(cur.key, { kbps: cur.kbps, lp: cur.lp, ...enc, al: m.al, diff: m.diff, ev: m.ev, sd: m.sd });
    if (cache.size > CACHE_MAX) {
      const old = [...cache.keys()].find((k) => k !== cur.key && k !== keyOf(S.kbps, S.lp));
      if (old) cache.delete(old);
    }
  }
  job = null;
  apply();
  pump();
};

/** 計算の例外か、Worker を読み込めなかった（応答が来ないので、依頼中の計算があれば異常終了とみなす） */
worker.onerror = (e) => {
  e.preventDefault();
  if (workerGone(e)) gone = true;
  if (gone || job || (!orig && srcKey)) fail(gone ? CALC_GONE : CALC_FAIL);
};

/** 今の設定の結果があれば画面へ出す */
function apply(): void {
  const r = cache.get(keyOf(S.kbps, S.lp));
  if (r && r !== res) {
    res = r;
    if (orig) deck.set([orig, r.al, r.diff], FS);
  }
  if (res && orig) starter.ready();
  show();
}

/* ---------- 文と数値 ---------- */
function showBusy(p: number): void {
  $('#mp3-busy').hidden = false;
  $('#mp3-prog').style.width = `${p * 100}%`;
}
const num = (v: number) => comma(Math.round(v));
function dbOfDiff(r: Result, x: Float32Array): string {
  let s = 0,
    e = 0;
  const d = r.diff[0];
  for (let i = 0; i < x.length; i += 4) {
    s += x[i] * x[i];
    e += d[i] * d[i];
  }
  return minus(powerDbPlus(e / (s + 1e-12), 1e-12).toFixed(1));
}
let storyDirty = true;
function show(): void {
  const r = res && res.kbps === S.kbps && res.lp === S.lp ? res : null,
    wait = !r && !failMsg && (!!orig || !!srcKey);
  $('#mp3-busy').hidden = !wait;
  if (!wait) $('#mp3-prog').style.width = '0';
  txt('#mp3-msg', failMsg);
  if (orig && res) {
    const ch = orig.length,
      pcm = (ch * 705.6) / res.kbps;
    txt('#rd-ratio', `1/${Math.max(1, Math.round(pcm))}`);
    txt('#rd-over', (res.ev.over * 100).toFixed(1));
    txt('#rd-nmr', minus(res.ev.nmr.toFixed(1)));
    txt('#k-0', `${num((ch * 2 * orig[0].length) / 1000)} KB`);
    txt('#k-1', `${num(res.bytes.length / 1000)} KB`);
    txt('#k-2', `${dbOfDiff(res, orig[0])} dB`);
    txt('#how-set', `${res.kbps} kbps・${res.lp ? `ローパス ${lpKHz(res.lp)}` : 'ローパスなし'}`);
  } else if (!srcKey || failMsg) {
    /* 音の無い入力と計算が落ちたときは、前の音の数値を残さない（開いた直後の表示に戻す） */
    for (const id of ['#rd-ratio', '#rd-over', '#rd-nmr']) txt(id, '—');
    for (const id of ['#k-0', '#k-1', '#k-2']) txt(id, '\u00a0');
    txt('#how-set', '');
  }
  for (const b of $$<HTMLButtonElement>('#lp-pre .chip'))
    b.setAttribute('aria-pressed', String(b.dataset.v === 'none' ? S.lp === 0 : S.lp === LAME_LP[S.kbps]));
  storyDirty = true;
  panel.touch();
}

/* ---------- スペクトログラム ---------- */
const figs: [HTMLCanvasElement, SgMode][] = [
  [$<HTMLCanvasElement>('#sg-o'), 'orig'],
  [$<HTMLCanvasElement>('#sg-m'), 'mp3'],
  [$<HTMLCanvasElement>('#sg-n'), 'over'],
];
function drawFigs(): void {
  if (!res || !orig || !so) {
    for (const [c] of figs) c.getContext('2d')?.clearRect(0, 0, c.width, c.height);
    return;
  }
  const dur = orig[0].length / FS,
    t = deck.pos(),
    pos = deck.playing || t > 0 ? t : null,
    key = `${srcKey}|${res.kbps}|${res.lp}`;
  drawSg(figs[0][0], { mode: 'orig', sg: so, lp: S.lp, dur }, srcKey, pos);
  drawSg(figs[1][0], { mode: 'mp3', sg: res.sd, lp: S.lp, dur, types: res.stats.types }, key, pos);
  drawSg(
    figs[2][0],
    { mode: 'over', sg: so, lp: S.lp, dur, ratio: res.ev.ratio, ratioT: res.ev.T, nBands: NBANDS },
    key,
    pos,
  );
}
/*
 * 選んでいない図を押すとその音を選ぶ（聴き比べられるよう位置は保つ）。選んでいる図を押すと再生位置を移動する。
 * 破線はドラッグでローパス。押した瞬間でなく click で受けるので、スマートフォンで図の上をスクロールしても反応しない
 */
for (const [i, [c, mode]] of figs.entries()) {
  let drag = false,
    /* 破線を実際に動かしたか。動かさずに押しただけなら、ふつうに押したのと同じに扱う */
    moved = false;
  const nearLine = (e: PointerEvent) => {
    if (!S.lp || mode === 'orig') return false;
    const r = c.getBoundingClientRect();
    return Math.abs(e.clientY - r.top - sgY(S.lp, mode, r.height)) < 10;
  };
  c.addEventListener('pointerdown', (e) => {
    moved = false;
    if (!nearLine(e)) return;
    drag = true;
    c.setPointerCapture(e.pointerId);
  });
  c.addEventListener('click', (e) => {
    /* 破線のドラッグの終わりにも click が来る */
    if (moved) {
      moved = false;
      return;
    }
    if (deck.sel !== i) {
      deck.select(i);
      starter.pick(e);
      return;
    }
    const r = c.getBoundingClientRect();
    if (e.clientY - r.top <= sgBottom(mode, r.height))
      deck.seek(Math.max(0, sgTime(e.clientX - r.left, r.width)) * deck.dur);
    panel.dirty = true;
    starter.pick(e);
  });
  c.addEventListener('pointermove', (e) => {
    c.style.cursor = drag || nearLine(e) ? 'ns-resize' : '';
    if (!drag) return;
    const r = c.getBoundingClientRect(),
      f = sgF(e.clientY - r.top, mode, r.height),
      v = Math.max(4000, Math.min(20000, Math.round(f / 1000) * 1000));
    if (v !== S.lp) {
      moved = true;
      P.set('lp', v);
    }
  });
  /* 離したときも取り消されたときも来る */
  c.addEventListener('lostpointercapture', () => {
    drag = false;
  });
}

/* ---------- 試聴 ---------- */
/* 聴く音と同じ並び: 原音・MP3・閾値を超えた雑音（原音との差に対応） */
const panes = $$<HTMLElement>('#mp3-page .mp3-pane');
const panel: DeckPanel = new DeckPanel(deck, {
  root,
  keyClass: 'mp3-key',
  color: () => (deck.sel === 0 ? COL.ink3 : deck.sel === 1 ? COL.ch1 : COL.over),
  onState: () => {
    panes.forEach((p, i) => {
      p.classList.toggle('on', i === deck.sel);
    });
  },
  onToggle: () => starter.cancel(),
  onSelect: (e) => starter.pick(e),
});
$('#ls-save').addEventListener('click', () => {
  if (!res) return;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([res.bytes as BlobPart], { type: 'audio/mpeg' }));
  a.download = `sample-${res.kbps}kbps${res.lp ? `-${lpView(res.lp)}Hz` : ''}.mp3`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});

/* ---------- 入力 ---------- */
const tab = $('#ls-tab');
let ready = false;
const P = new ParamGroup<PKey>(PARAMS, (v, k) => {
  const before = S.kbps;
  S.kbps = v.kbps;
  S.lp = v.lp >= LP_NONE ? 0 : v.lp;
  deck.volume(v.vol);
  if (ready && k === 'kbps') {
    const lp = followLp(S.lp, before, S.kbps);
    if (lp !== S.lp) {
      S.lp = lp;
      P.set('lp', lp, { silent: true });
    }
  }
  if (!ready || k === 'vol') return;
  failMsg = gone ? CALC_GONE : '';
  /* 音源の準備が落ちていたら、頼み直す */
  if (!orig && !srcKey && (S.kind === 'test' || S.file)) {
    setSource();
    return;
  }
  apply();
  pump();
});
new Choice<'test' | 'file'>($('#ls-src'), (v) => {
  S.kind = v;
  tab.dataset.src = v;
  syncFileAway();
  setSource();
});
new Choice<SrcName>($('#p-src'), (v) => {
  S.src = v;
  setSource();
});
onPick($('#p-src'), (e) => starter.pick(e, !res));
$('#lp-pre').addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLElement>('.chip');
  if (b) P.set('lp', b.dataset.v === 'none' ? LP_NONE : LAME_LP[S.kbps]);
});

/* ファイル: 選択・ドロップ。44.1 kHz へ変換して読む */
const syncFileAway = bindListenFile({
  max: MAX,
  context: () => new OfflineAudioContext(2, FS, FS),
  take: (b, n) => {
    S.file = Array.from({ length: Math.min(2, b.numberOfChannels) }, (_, c) => b.getChannelData(c).slice(0, n));
  },
  isFile: () => S.kind === 'file',
  reload: setSource,
});

document.addEventListener('visibilitychange', () => {
  if (asleep()) deck.suspend();
});

/* ---------- MP3 のしくみ ---------- */
const cvH = $<HTMLCanvasElement>('#how-cv'),
  how = new HowPlayer({
    names: STEPS.map((s) => s[0]),
    dura: 3.4,
    hold: 1.8,
    watch: cvH,
    threshold: 0.3,
    onSeen() {
      storyDirty = true;
      pump();
    },
  }),
  thumbs = how.cards.map((b) => $<HTMLCanvasElement>('canvas', b));

function pairNow(): LpPair | null {
  const cut = cutNow(),
    a = cache.get(keyOf(S.kbps, 0)),
    b = cache.get(keyOf(S.kbps, S.lp || cut));
  return a && b ? { cut, none: a.stats, with: b.stats, nmrNone: a.ev.nmr, nmrWith: b.ev.nmr } : null;
}
function storyData(): StoryData | null {
  if (!res || !orig || !res.stats.capture) return null;
  return {
    cap: res.stats.capture,
    stats: res.stats,
    x: orig[0],
    dur: orig[0].length / FS,
    pair: pairNow(),
    cut: cutNow(),
  };
}
$('#to-mask').addEventListener('click', () => {
  const f = $('#hd-how');
  if (f.getAttribute('aria-expanded') === 'false') f.click();
  how.go(2);
  $('.a-how').scrollIntoView({ block: 'start', behavior: RM.matches ? 'auto' : 'smooth' });
});
let lastI = -1;
function drawHow(dt: number): void {
  /* 結果が変わったら、画面の外でも描いておく（スクロールしたときに空にならないように） */
  if (!how.seen && !storyDirty) return;
  how.advance(dt);
  const d = storyData();
  drawStory(cvH, how.i, how.u, d);
  if (storyDirty || lastI !== how.i) {
    txt('#how-cap', caption(how.i, d));
    lastI = how.i;
  }
  if (storyDirty) {
    storyDirty = false;
    thumbs.forEach((c, i) => {
      drawStory(c, i, 1, d, true);
    });
  }
  how.paintBar();
}

/* ---------- 毎フレーム ---------- */
const recolor = () => {
  readCols(root);
  show();
};
onThemeChange(recolor);
new ResizeObserver(() => {
  storyDirty = true;
}).observe(root);
function loop(dt: number): void {
  drawHow(dt);
  if (deck.playing || panel.dirty) {
    panel.dirty = false;
    drawFigs();
  }
  panel.paint();
}
readCols(root);
tab.dataset.src = S.kind;
how.sync();
ready = true;
queueMicrotask(() => {
  setSource();
  show();
});
frameLoop(loop, { maxDt: 0.1, from: 'origin' }).start();
