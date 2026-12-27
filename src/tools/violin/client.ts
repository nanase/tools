/**
 * ヴァイオリンのエントリポイント: 弓・左手・胴・部屋の入力 → 弓と弦と胴のモデル（Worker）→ 図・弓の状態・胴の応答・
 * 音の波形・計算結果・音。弦を押すと、その位置を押さえて弓で弾き続ける（「弓を離す」まで）。曲は Worker が演奏する
 */

import { WaveView } from '@lib/acoustics/wave-view';
import { bindRoom } from '@lib/audio/room-panel';
import { autoPause } from '@lib/music/auto-pause';
import { logMap, MidiBox, touchOf } from '@lib/music/midi';
import { pickSingle } from '@lib/music/midi-file';
import { NO_PART } from '@lib/music/midi-file-box';
import { noteHz } from '@lib/music/note';
import { NoteStack } from '@lib/music/note-stack';
import { PieceCache } from '@lib/music/piece';
import { PiecePlayer } from '@lib/music/piece-player';
import { movePlayStore, outVol, type PlayKey, TEMPO } from '@lib/music/play-params';
import { scoreRetry } from '@lib/music/score-load';
import { StartGate } from '@lib/music/start-gate';
import { type Line, Transport, tableLine } from '@lib/music/transport';
import { nowS, perfNow } from '@lib/num/clock';
import { fmt, ro } from '@lib/num/format';
import { initToolPage } from '@lib/page/tool-page';
import { choice } from '@lib/ui/choice';
import { $, setHtml as html, setText as txt } from '@lib/ui/dom';
import { ParamGroup } from '@lib/ui/param';
import { paintBand } from '@lib/ui/param-band';
import { posOf } from '@lib/ui/param-core';
import { bindWindowCursor } from '@lib/ui/scope-input';
import { cssVars, onThemeChange } from '@lib/ui/theme';
import { ViolinAudio } from './audio';
import { BODY_DEFAULT, type BodySpec, BRIDGE, makeBody } from './body';
import { MU_INF, MU_S } from './bow';
import { type FigMode, type View, ViolinFigure } from './figure';
import { HI as FILE_HI, LO as FILE_LO, fileSong } from './file';
import {
  BETA,
  BOW_F,
  BOW_V,
  type BowKey,
  DIST,
  LEVELS,
  type LhKey,
  levelOf,
  MUTES,
  PIECE_BOW,
  TUNES,
  type TuneKey,
  VIB_HZ,
  VIB_W,
  VOL0,
} from './params';
import { OPEN } from './perform';
import type { Frame, Manual, PieceBow } from './player';
import { BH, bodyPlot, bodyRead } from './plot';
import { type Expr, type Piece, type PieceData, performPiece, pieceOf } from './score';
import { loadScore } from './scores/load';
import { L0, muOf, STRINGS, tensionOf, z0Of } from './strings';
import { SCOPE_N } from './synth';

initToolPage();

const NAMES = ['E', 'A', 'D', 'G'];
const PC = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
const noteName = (n: number) => {
  const r = Math.round(n);
  return `${PC[((r % 12) + 12) % 12]}${Math.floor(r / 12) - 1}`;
};

/* ---------- 入力 ---------- */
/** 起動を終えたか（数値の行は作るときにも変化を知らせるので、それまでは何もしない） */
let started = false;
const audio = new ViolinAudio();
const NO_SOUND = '音を出せませんでした。';
const sndMsg = (s: string) => txt('#snd-msg', s);

const view = choice<'top' | 'player'>('view', () => showView());
const nv = choice<FigMode>('nv', (v) => {
  fig.setMode(v);
  figBar();
});
const ex = choice<string>('ex', (v) => {
  fig.setExag(Number(v));
  figBar();
});
const sl = choice<string>('sl', (v) => {
  fig.setSlow(Number(v));
  figBar();
});
const dir = choice<'1' | '-1'>('dir', () => sendManual());
const lv = choice<string>('lv', () => {
  bowMetrics();
  sendManual();
});
const PB = new ParamGroup<BowKey>([BOW_V, BOW_F, BETA], () => {
  if (!started) return;
  bowMetrics();
  sendManual();
  sendFeel();
});
const fl = choice<string>('fl', () => sendFeel());
const rs = choice<string>('rs', () => sendFeel());
const vib = choice<string>('vib', () => sendVib());
const PL = new ParamGroup<LhKey>([VIB_W, VIB_HZ], () => {
  if (started) sendVib();
});
/** 弦ごとの調弦のずれ [セント]（0 = E 線 … 3 = G 線） */
const tuneC = [0, 0, 0, 0];
new ParamGroup<TuneKey>(TUNES, (v) => {
  for (let q = 0; q < 4; q++) tuneC[q] = v[`tn${NAMES[q]}` as TuneKey];
  if (!started) return;
  audio.tune(tuneC);
  tuneView();
  bowMetrics();
});
const hold = choice<string>('hold', () => rebuildBody());
const mute = choice<string>('mute', () => rebuildBody());
const inst = choice<string>('inst', () => rebuildBody());
const roomView = bindRoom({
  dist: () => PR.get('dist'),
  setOff: (off, note) => PR.setOff('dist', off, note),
  setRoom: (spec) => audio.setRoom(spec),
});
const PR = new ParamGroup<'dist'>([DIST], () => {
  if (started) roomView();
});
const expr = choice<Expr>('expr', () => retempo());
let tempo = 1;
movePlayStore();
new ParamGroup<PlayKey>([TEMPO, outVol(VOL0)], (v, k) => {
  tempo = v.tempo / 100;
  audio.vol(v.vol);
  if (started && k === 'tempo') retempo();
  /* 生成時の 1 回目（k なし）は、演奏の操作を作る前 */
  if (k) transport.refresh();
});

/* ---------- 図 ---------- */
const fig = new ViolinFigure($<SVGSVGElement>('#vtop'), $<SVGSVGElement>('#vpl'), $<SVGSVGElement>('#vbr'), {
  onPress: (si, n) => void press(si, n),
});
fig.setMode(nv.value);
fig.setExag(Number(ex.value));
fig.setSlow(Number(sl.value));
function showView(): void {
  $('#vw-top').hidden = view.value !== 'top';
  $('#vw-pl').hidden = view.value !== 'player';
}
function figBar(): void {
  txt('#vf-ex', `×${ex.value}`);
  txt('#vf-tm', nv.value === 'slow' ? `スロー 1/${sl.value}` : '実時間（残像）');
  $('#sl-row').hidden = nv.value !== 'slow';
}

/* ---------- 手で弾く ---------- */
/** 弓を当てているか、弦ごとに押さえている音の高さ（開放弦からの半音） */
const M = { bowing: false, stop: [0, 0, 0, 0] };
/** MIDI で弾いている間の、弓の速さと弓圧に掛ける倍率（ベロシティから。MIDI で弾いていなければ null） */
let midiK: number | null = null;
const level = () => Number(lv.value);
const levelStrings = (): number[] => [...LEVELS[level()].s];
/** 手で弾くときのいちばん高い弦 */
const manLead = () => Math.min(...levelStrings());
function manualMsg(): Manual {
  return {
    strings: M.bowing ? levelStrings() : [],
    stop: [...M.stop],
    v: Math.min(BOW_V.max, Math.max(BOW_V.min, PB.get('vb') * (midiK ?? 1))),
    F: Math.min(BOW_F.max, Math.max(BOW_F.min, PB.get('fb') * (midiK ?? 1))),
    beta: PB.get('beta'),
    dir: Number(dir.value),
  };
}
function sendManual(): void {
  if (M.bowing) audio.manual(manualMsg());
}
/** 曲の弓に掛ける倍率: 弓の値の、PIECE_BOW に対する比 */
const pieceBow = (): PieceBow => ({
  v: PB.get('vb') / PIECE_BOW.vb,
  f: PB.get('fb') / PIECE_BOW.fb,
  b: PB.get('beta') / PIECE_BOW.beta,
});
function sendFeel(): void {
  audio.feel(Number(fl.value), Number(rs.value), pieceBow());
}
function sendVib(): void {
  audio.setVib({ on: vib.value === '1', cent: PL.get('vw'), hz: PL.get('vh') });
}

/** 弦 si を、音の高さ n（null なら押さえる位置はそのまま）で弾く */
async function press(si: number, n: number | null): Promise<void> {
  gate.cancel();
  breakPiece();
  if (n !== null) M.stop[si] = Math.max(0, n - OPEN[si]);
  if (!levelStrings().includes(si)) lv.set(String(levelOf(si)));
  M.bowing = true;
  const ok = await audio.ready();
  if (!ok) {
    M.bowing = false;
    sndMsg(NO_SOUND);
    syncPlay();
    return;
  }
  sndMsg('');
  audio.manual(manualMsg());
  /* 準備を待つ間に弓を離していたら、弾いていることにしない */
  if (M.bowing) txt('#vf-live', `${NAMES[si]} 線 ${noteName(OPEN[si] + M.stop[si])} を弾いています`);
  bowMetrics();
  syncPlay();
}
function lift(): void {
  if (!M.bowing) return;
  M.bowing = false;
  audio.manual(manualMsg());
  txt('#vf-live', '弓を離しました');
  syncPlay();
}
/* キー操作: 上下で弦、左右で押さえる位置、スペースで弓を当てる・離す */
for (const id of ['#vw-top', '#vw-pl'])
  $(id).addEventListener('keydown', (e: KeyboardEvent) => {
    const q = manLead();
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      const nq = Math.max(0, Math.min(3, q + (e.key === 'ArrowUp' ? -1 : 1)));
      lv.set(String(levelOf(nq)));
      bowMetrics();
      sendManual();
      txt('#vf-live', `${NAMES[nq]} 線 ${noteName(OPEN[nq] + M.stop[nq])}`);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      M.stop[q] = Math.max(0, Math.min(24, M.stop[q] + (e.key === 'ArrowRight' ? 1 : -1)));
      bowMetrics();
      sendManual();
      txt('#vf-live', `${NAMES[q]} 線 ${noteName(OPEN[q] + M.stop[q])}`);
    } else if (e.key === ' ' || e.key === 'Enter') {
      if (M.bowing) lift();
      else void press(q, null);
    } else return;
    e.preventDefault();
  });

/* ---------- MIDI ---------- */
/*
 * 押した音を、押さえる位置がいちばん低くなる弦で弾く（1 本の弦だけ）。ベロシティで弓の速さと弓圧を
 * 同じ倍率で変える（比を保つので、鳴る範囲から外れにくい）。押したまま別の鍵を押すと、弓を返さず左手だけ変える。
 * 離すと、まだ押している最後の音へ戻り、すべて離すと弓を離す。弾ける範囲の外の音は鳴らさない
 */
const midiStack = new NoteStack();
/** 押さえる位置の上限（開放弦から半音いくつ。鍵盤の操作と同じ） */
const STOP_MAX = 24;
/** 音 n を弾く弦（弾けなければ −1） */
function midiString(n: number): number {
  let best = -1;
  for (let si = 0; si < 4; si++) {
    const s = n - OPEN[si];
    if (s >= 0 && s <= STOP_MAX && (best < 0 || s < n - OPEN[best])) best = si;
  }
  return best;
}
function midiPlay(n: number): void {
  const si = midiString(n);
  lv.set(String(levelOf(si)));
  /* 音の準備の間に離していたら、弾き始めてすぐ弓を離す */
  void press(si, n).then(() => {
    if (!midiStack.held) lift();
  });
}
const midiBox = new MidiBox(
  {
    on: (n, vel) => {
      const si = midiString(n);
      midiBox.show(noteName(n), vel, si < 0 ? '' : `${NAMES[si]} 線`);
      if (si < 0) return;
      midiStack.push(n);
      midiK = logMap(touchOf(vel, 'std'), 0.4, 2);
      midiPlay(n);
    },
    off: (n) => {
      const r = midiStack.release(n);
      if (r.kind === 'back') midiPlay(r.n);
      if (r.kind !== 'empty') return;
      lift();
      midiK = null;
    },
  },
  { ready: () => audio.ready() },
);

/* ---------- 弓の値 ---------- */
/** 松脂の静止と動きの摩擦係数の差（モデルの値） */
const DMU = MU_S - MU_INF;
/**
 * 弓圧の下限の目安 [N]: Schoonderwaldt ほか (2008) が測った F_min β²（弓速によらない）を β² で割る。
 * D 線の開放 0.69 mN・押さえた D 線 1.56 mN・E 線 0.17 mN（A 線と G 線は D 線の値を使う）
 */
const fMin = (q: number, stopped: boolean, beta: number) =>
  ((q === 0 ? (stopped ? 0.38 : 0.17) : stopped ? 1.56 : 0.69) * 1e-3) / (beta * beta);
/** Schelleng の上限 [N]: 2 Z0 v / (β (μs − μd)) */
const fMax = (q: number, v: number, beta: number) => (2 * z0Of(STRINGS[q], tuneC[q]) * v) / (beta * DMU);
/** 弦 q の振動する長さ [m] */
const lenOf = (q: number, n: number) => L0 * 2 ** (-(n - OPEN[q]) / 12);
/* ---------- 弓の値の欄の色 ---------- */
/** 欄の色: 0 かすれる・1 余裕が少ない・2 よく鳴る・3 つぶれる（水晶発振回路のページと同じ色） */
const bandColors = () => {
  const c = cssVars();
  return [c('--vn-s0', '#c3c8c1'), c('--vn-s1', '#e3b23c'), c('--vn-s2', '#6aab3f'), c('--vn-s3', '#d2505a')];
};
/** 弓圧 F が、下限 lo と上限 hi に対してどの状態か。上限の 0.8 倍より上と下限の 1.3 倍より下は余裕が少ない */
const bowState = (F: number, lo: number, hi: number) =>
  F > hi ? 3 : F < lo ? 0 : F > 0.8 * hi || F < 1.3 * lo ? 1 : 2;
/** 曲で聞いた弓の値（倍率を掛ける前）: 時刻 [s]・弦・押さえているか・弓速・弓圧・β */
interface BowSample {
  t: number;
  q: number;
  stopped: boolean;
  v: number;
  F: number;
  b: number;
}
/** 曲の色に使う長さ [s] と、記録の間隔 [s] */
const SAMPLE_SPAN = 6,
  SAMPLE_DT = 0.05;
let samples: BowSample[] = [],
  sampledAt = 0,
  bandsAt = 0;
/** 曲の弓の値を記録する（倍率で割って、倍率を掛ける前の値にする）。弓を当てて動かしている弦だけ */
function sampleBow(f: Frame, now: number): void {
  if (now - sampledAt < SAMPLE_DT) return;
  sampledAt = now;
  const k = pieceBow(),
    v = Math.abs(f.vb);
  if (v < 0.1) return;
  for (let q = 0; q < 4; q++)
    if (f.c[q] > 0.5 && f.f[q] > 0)
      samples.push({ t: now, q, stopped: f.n[q] - OPEN[q] > 0.05, v: v / k.v, F: f.f[q] / k.f, b: f.b[q] / k.b });
  const i = samples.findIndex((s) => s.t > now - SAMPLE_SPAN);
  if (i > 0) samples = samples.slice(i);
}
/**
 * 弓の値の欄を塗る。曲の演奏中は、記録した音のうちの割合で決める（かすれる・つぶれるが 3 割以上なら多いほう、
 * よく鳴るが 8 割以上ならよく鳴る、ほかは余裕が少ない）。ほかのときは、手で弾く弦の弓圧の上限と下限で決める
 */
function bowBands(): void {
  const C = bandColors(),
    cur = { vb: PB.get('vb'), fb: PB.get('fb'), beta: PB.get('beta') },
    piece = !!P && samples.length >= 10,
    strs = levelStrings();
  for (const d of [BOW_V, BOW_F, BETA]) {
    const k = d.k as BowKey,
      L = PB.list(k);
    if (L.length < 2) continue;
    const st = L.map((x) => {
      const a = { ...cur, [k]: x };
      if (!piece) {
        let lo = 0,
          hi = 0;
        for (const q of strs) {
          lo += fMin(q, M.stop[q] > 0, a.beta);
          hi += fMax(q, a.vb, a.beta);
        }
        return bowState(a.fb, lo, hi);
      }
      const kv = a.vb / PIECE_BOW.vb,
        kf = a.fb / PIECE_BOW.fb,
        kb = a.beta / PIECE_BOW.beta,
        n = [0, 0, 0, 0];
      for (const s of samples) {
        const b = Math.min(BETA.max, Math.max(BETA.min, s.b * kb));
        n[bowState(s.F * kf, fMin(s.q, s.stopped, b), fMax(s.q, s.v * kv, b))]++;
      }
      const N = samples.length;
      if (n[0] + n[3] >= 0.3 * N) return n[0] >= n[3] ? 0 : 3;
      return n[2] >= 0.8 * N ? 2 : 1;
    });
    paintBand(
      $(`#p-${k} .sc`),
      st.map((i) => C[i]),
      L.map((x) => posOf(L, (y) => y, x)),
    );
  }
}
onThemeChange(() => bowBands());

function bowMetrics(): void {
  const q = manLead(),
    beta = PB.get('beta'),
    v = PB.get('vb'),
    stopped = M.stop[q] > 0;
  html('#m-fmax', ro(fMax(q, v, beta), 'N', 3));
  html('#m-fmin', ro(fMin(q, stopped, beta), 'N', 3));
  html('#m-xb', ro(beta * lenOf(q, OPEN[q] + M.stop[q]), 'm', 3));
  html('#m-slip', `${(100 * beta).toFixed(1)}<span class="u">%</span>`);
  bowBands();
}

/** 調弦した開放弦の第 1 部分音（弦の曲げの硬さと駒との結合を除く）と張力 */
function tuneView(): void {
  for (let q = 0; q < 4; q++) {
    html(`#tf-${NAMES[q]}`, ro(noteHz(OPEN[q]) * 2 ** (tuneC[q] / 1200), 'Hz', 5));
    txt(`#tt-${NAMES[q]}`, `張力 ${tensionOf(STRINGS[q], tuneC[q]).toFixed(1)} N`);
  }
}

/* ---------- 胴 ---------- */
let bodySpec: BodySpec = { ...BODY_DEFAULT },
  body = makeBody(bodySpec),
  bodyFs: number[] = [];
function rebuildBody(): void {
  const mm = MUTES.find((m) => m[0] === mute.value)?.[2] ?? 0;
  bodySpec = { ...BODY_DEFAULT, hold: Number(hold.value), mute: mm, seed: Number(inst.value) };
  body = makeBody(bodySpec);
  audio.setBody(bodySpec);
  const f = (name: string) => body.raw.find((m) => m.name === name)?.f ?? 0;
  html('#b-a0', ro(f('A0'), 'Hz', 3));
  html('#b-cbr', ro(f('CBR'), 'Hz', 3));
  html('#b-b1m', ro(f('B1-'), 'Hz', 3));
  html('#b-b1p', ro(f('B1+'), 'Hz', 3));
  /* 弱音器を載せた駒の共振（足を固定したとき）: 揺れは慣性モーメント、上下は質量が増える */
  const I = bodySpec.inertia,
    fr = bodySpec.fRock * Math.sqrt(I / (I + mm * BRIDGE.L * BRIDGE.L)),
    fbn = bodySpec.fBounce * Math.sqrt(bodySpec.mBounce / (bodySpec.mBounce + mm));
  html('#b-rock', ro(fr, 'Hz', 3));
  html('#b-bnc', ro(fbn, 'Hz', 3));
  drawBody();
}
let bodyNote = -1;
function drawBody(): void {
  const b = bodyPlot(body, bodyFs);
  $('#b-t1').setAttribute('d', b.y);
  $('#b-t2').setAttribute('d', b.p);
  html('#b-mk', b.marks);
  html('#b-pt', b.partials);
  html('#b-axes', b.axes);
  bodyCursor();
}
/** 弾いている音の部分音のマーク（音が変わったときだけ描き直す） */
function bodyPartials(n: number): void {
  const r = Math.round(n * 2) / 2;
  if (r === bodyNote) return;
  bodyNote = r;
  const f1 = noteHz(r);
  bodyFs = [];
  for (let k = 1; k * f1 < 10000; k++) bodyFs.push(k * f1);
  drawBody();
}
let bodyCur: number | null = null;
function bodyCursor(): void {
  const r = bodyCur === null ? null : bodyRead(body, bodyCur);
  $('#b-cur').setAttribute('d', r?.d ?? '');
  txt('#b-rd', r?.text ?? '');
}
bindWindowCursor($<SVGSVGElement>('#b-svg'), BH, (x) => {
  bodyCur = x;
  bodyCursor();
});

/* ---------- 音の波形（直前の音を Worker から受け取る） ---------- */
const wave = new WaveView({ nfft: SCOPE_N, tail: true });
wave.box.addEventListener('toggle', () => audio.scope(wave.box.open));
audio.onWave = (y, fs) => wave.set(y, fs, y);

/* ---------- 曲の演奏 ---------- */
/**
 * 演奏中の曲。b0 は弾き始めた拍、heard は弾き始めた位置の音が聞こえ始めたか
 * （Worker が先に作った前の位置の音が聞こえ終わるまでは、その拍を演奏の位置に使わない）、pos は聞こえている拍
 */
let P: { v: string; b0: number; heard: boolean; pos: number } | null = null;
/* 曲（ドロップダウン）。選んだ曲は保存する。手持ちの MIDI ファイル: 曲の一覧の「MIDI ファイルを開く…」と、パートの一覧（1 つ選ぶ） */
const piece = $<HTMLSelectElement>('#piece');
const player = new PiecePlayer({
  select: piece,
  pieceOf,
  pick: 'one',
  inst: 'ヴァイオリン',
  range: () => [FILE_LO, FILE_HI],
  defaults: (ps) => {
    const id = pickSingle(ps, FILE_LO, FILE_HI);
    return new Map(id ? [[id, true]] : []);
  },
  fileSong: (smf, [p], box) => fileSong(smf, p.notes, box.shift, box.name),
  changed: () => {
    gate.cancel();
    scoreCache.dropFile();
    if (P) stopPiece();
    void showLine();
  },
  say: (s) => sndMsg(s),
  ready: () => audio.ready(),
  playNew: () => transport.playNew(),
});
const retry = scoreRetry<PieceData>(
  () => new Worker(new URL('./score-worker.ts', import.meta.url), { type: 'module' }),
);
/** 読み込んだ曲（演奏の位置の欄と、弾き始めに使う）。ファイルの曲は作ってあるデータを使う */
const scoreCache = new PieceCache<Piece, PieceData>((pc) =>
  pc.v === 'file' && player.file ? Promise.resolve(player.file.data) : retry(() => loadScore(pc.file), pc.file),
);
/**
 * 曲の小節と時間。時間は表情を付けない演奏（楽譜どおり、テンポ 100 %）で求め、最初の音を 0 秒とする
 * （抑揚と揺らぎで変わる長さは 1 % 未満）。弱起の音は拍が負で、小節 1 に入る
 */
const lineOf = (pc: Piece, d: PieceData): Line => {
  const perf = performPiece(pc, d, 'plain', 1),
    s0 = perf.sec(perf.beat(0));
  return tableLine({
    starts: [0, ...d.bars],
    end: perf.beat(perf.end),
    sec: (b) => Math.max(0, perf.sec(b) - s0),
  });
};
/** 選んだ曲を読み込んで、演奏の位置の欄に小節を描く */
async function showLine(): Promise<void> {
  const pc = player.current(),
    rev = player.revision;
  transport.setLine(null);
  if (!pc) return;
  const d = await scoreCache.get(pc);
  if (player.revision !== rev) return;
  if (d) transport.setLine(lineOf(pc, d));
  else sndMsg('曲を読み込めませんでした。');
}
function syncPlay(): void {
  $<HTMLButtonElement>('#liftBtn').disabled = !M.bowing;
  /* 曲の演奏中は、消音しても続きの音がすぐ鳴るので使わない */
  $<HTMLButtonElement>('#muteBtn').disabled = !!P;
  /* 図の左下のボタン: 弾き続けている間は弓を離す、曲の間は演奏を止める */
  $('#vf-stop').hidden = !(M.bowing || P);
  txt('#vf-stopT', P ? '演奏を止める' : '弓を離す');
  transport.sync();
}
/** 音の準備と曲の読み込みを待っている弾き始め */
const gate = new StartGate();
/** 音の準備をして、選んでいる曲を読み込む。弾けなければ知らせて null。弾き始めを中止したら（live が false）、知らせずに null */
async function loadPiece(live: () => boolean): Promise<{ pc: Piece; data: PieceData } | null> {
  const ok = await audio.ready();
  if (!live()) return null;
  if (!ok) {
    sndMsg(NO_SOUND);
    return null;
  }
  const pc = player.current();
  if (!pc) {
    sndMsg(NO_PART);
    return null;
  }
  sndMsg('');
  const data = await scoreCache.get(pc);
  if (!live()) return null;
  if (!data) {
    sndMsg('曲を読み込めませんでした。');
    return null;
  }
  return { pc, data };
}
/**
 * 演奏の位置の拍から演奏する（0 は曲の先頭から。途中からは、その拍より前のひと弓と音符を Worker が飛ばし、
 * その拍で弾いている音は途中から弾く）。待つ間の操作は弾き始めたあとの同じ操作と同じにする: 押し直し・手で弾く・
 * 曲やパートの選び直しは中止し、位置を動かしたら動かした先から弾く
 */
async function startPiece(): Promise<void> {
  /* 待つ間に押し直したときと、中止したときは始めない */
  const loaded = await gate.start(loadPiece);
  /* 曲を読み込む間に計算の Worker が壊れたら、始めない（メッセージは onBroken が表示している） */
  if (!loaded || P || audio.broken) return;
  const { pc, data } = loaded;
  /* 手で当てていた弓は曲に代わるので、「弾いています」を消す */
  if (M.bowing) txt('#vf-live', '');
  M.bowing = false;
  const b0 = transport.at;
  P = { v: pc.v, b0, heard: false, pos: b0 };
  audio.playPiece(pc, data, expr.value, tempo, b0 > 0 ? b0 : null);
  syncPlay();
}
function stopPiece(): void {
  if (!P) return;
  P = null;
  audio.stopPiece();
  syncPlay();
}
/** 一時停止: 曲をやめる（弓を離し、弦は鳴り残る。その間も手で弾ける）。聞こえていた拍を返す */
function pausePiece(): number {
  const b = P?.pos ?? 0;
  stopPiece();
  return b;
}
/** 手で弾くなど、演奏の操作の外で曲を止める（止めた小節を、次に弾き始める位置に残す） */
function breakPiece(): void {
  if (!P) return;
  stopPiece();
  transport.stopped(false);
}
function retempo(): void {
  if (P) audio.retempo(expr.value, tempo);
}
audio.onDone = () => {
  /* 止めた後に届いたメッセージでは、残した位置を先頭に戻さない */
  if (!P) return;
  P = null;
  transport.stopped(true);
  syncPlay();
};
audio.onError = (msg) => sndMsg(`計算で問題が起きました（${msg}）`);
/* 曲を始められなかったら、曲をやめて知らせる。弾き始める前に当てていた弓も離す */
audio.onPieceFail = () => {
  breakPiece();
  audio.manual(manualMsg());
  sndMsg(NO_SOUND);
};
/* 計算の Worker が壊れたら、曲と弓を止めてメッセージを表示し、図を止めた状態に戻す */
audio.onBroken = () => {
  breakPiece();
  lift();
  frames = [];
  sndMsg(NO_SOUND);
};
const transport = new Transport({
  active: () => !!P,
  start: startPiece,
  stop: stopPiece,
  pause: pausePiece,
  tempo: () => tempo * 100,
});
autoPause(audio, { pause: () => transport.pause(), hidden: () => {} });
$('#liftBtn').addEventListener('click', () => lift());
$('#vf-stop').addEventListener('click', () => {
  if (P) breakPiece();
  else lift();
});
/* 消音: 手で弾いて鳴っている弦をすべて止める（曲の演奏中は押せない） */
$('#muteBtn').addEventListener('click', () => {
  if (P) return;
  M.bowing = false;
  audio.mute();
  syncPlay();
});

/* ---------- 表示の状態（Worker の音に合わせる） ---------- */
let frames: Frame[] = [];
audio.onFrames = (fs) => {
  frames.push(...fs);
  if (frames.length > 400) frames = frames.slice(-400);
};
/** いま聞こえている時刻の状態 */
function heard(): Frame | null {
  if (!frames.length) return null;
  const at = audio.heardAt();
  if (at === null) return frames[frames.length - 1];
  let lo = 0,
    hi = frames.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (frames[mid].at < at) lo = mid + 1;
    else hi = mid;
  }
  if (lo > 8) frames = frames.slice(lo - 8);
  return frames[Math.min(lo, 8)] ?? frames[frames.length - 1];
}
/** 曲で最後に弓が触れていた弦 */
let lastTouch: number[] = [1];
/** 弾く前の弓の位置 [m]（毛の元から。player.ts の初めの位置） */
const POS0 = 0.3;
/** 弓が弦に触れていないときに弓を置いておく弦（曲では最後に触れていた弦、手で弾くときは選んだ弦） */
const restOf = (): number[] => (P ? lastTouch : levelStrings());
/** 弓が触れている弦のうちいちばん高い弦（なければ弓を置いておく弦のいちばん高い弦） */
const leadOf = (f: Frame | null) => {
  if (f) for (let q = 0; q < 4; q++) if (f.c[q] > 0.3) return q;
  return Math.min(...restOf());
};
function viewOf(f: Frame | null): View {
  const q = leadOf(f),
    playing = !!P;
  if (!f)
    return {
      c: [0, 0, 0, 0],
      n: OPEN.map((o, i) => o + M.stop[i]),
      a: [0, 0, 0, 0],
      vb: 0,
      fb: PB.get('fb'),
      xb: PB.get('beta') * lenOf(q, OPEN[q] + M.stop[q]) * 1000,
      beta: PB.get('beta'),
      dir: Number(dir.value),
      pos: POS0,
      bowing: M.bowing,
      rest: restOf(),
    };
  const fb = f.f.reduce((s, x) => s + x, 0),
    /* 曲でなく弓も離しているときは、弓の位置は手で弾く値で描く */
    beta = playing || M.bowing ? f.b[q] : PB.get('beta'),
    n = playing || M.bowing ? f.n[q] : OPEN[q] + M.stop[q];
  return {
    c: f.c,
    n: f.n,
    a: f.a,
    vb: f.vb,
    fb: playing || M.bowing ? fb : PB.get('fb'),
    xb: beta * lenOf(q, n) * 1000,
    beta,
    dir: Number(dir.value),
    pos: f.pos,
    bowing: M.bowing || playing,
    rest: restOf(),
  };
}

/* 弓の状態のメータ（表示だけ） */
const meter = (k: string, v: number, lo: number, hi: number, okLo: number, okHi: number, text: string) => {
  const X = (x: number) => (300 * (Math.min(hi, Math.max(lo, x)) - lo)) / (hi - lo);
  $(`#bm-${k}-ok`).setAttribute('x', X(okLo).toFixed(1));
  $(`#bm-${k}-ok`).setAttribute('width', Math.max(0, X(okHi) - X(okLo)).toFixed(1));
  $(`#bm-${k}-bar`).setAttribute('width', X(v).toFixed(1));
  $(`#bm-${k}-nd`).setAttribute('d', `M${X(v).toFixed(1)} 0V10`);
  digits(k, text);
};
/** 弓の状態の値。小数点の位置を 4 つの行で揃えるため、整数部と小数部を別の欄に書く */
const digits = (k: string, text: string) => {
  const d = text.indexOf('.');
  txt(`#bm-${k}-i`, text.slice(0, d));
  txt(`#bm-${k}-f`, text.slice(d));
};
function meters(f: Frame | null, v: View): void {
  const beta = v.beta,
    live = !!f && (!!P || M.bowing),
    speed = Math.abs(f && live ? f.vb : PB.get('vb')),
    /* 弓圧は触れている弦の和なので、よく鳴る範囲も触れている弦ごとの範囲の和にする（弦ごとに β と押さえ方が違う） */
    on = f && live ? [0, 1, 2, 3].filter((q) => f.c[q] > 0.3) : [],
    strs = on.length ? on : P ? [leadOf(f)] : levelStrings();
  let lo = 0,
    hi = 0;
  for (const q of strs) {
    const bq = f && live ? f.b[q] : beta,
      stopped = (live ? v.n[q] - OPEN[q] : M.stop[q]) > 0.05;
    lo += fMin(q, stopped, bq);
    hi += fMax(q, Math.max(0.05, speed), bq);
  }
  meter('v', speed, 0, 1, 0.1, 0.6, speed.toFixed(2));
  meter('f', v.fb, 0, 4, lo, hi, v.fb.toFixed(2));
  meter('b', beta, 0, 0.25, 0.05, 0.15, beta.toFixed(3));
  /* 演奏者から見た向き（元が右）。下げ弓では、弦に触れる点が先の側（左）へ動く。
     針の位置は、横に伸ばす中の SVG（棹の 0〜640 mm）の左端からの割合 */
  const pos = f ? f.pos : POS0,
    x = 1 - pos / 0.64;
  $('#bm-p-nd').style.setProperty('--bw-f', x.toFixed(4));
  digits('p', pos.toFixed(2));
}
/** 弾いている音の表示（図の左上。弦ごとに 1 行、高い弦から） */
function noteBar(f: Frame | null): void {
  if (!f) {
    html('#vf-note', '');
    return;
  }
  html(
    '#vf-note',
    [0, 1, 2, 3]
      .filter((q) => f.c[q] > 0.3)
      .map(
        (q) =>
          `<span>${NAMES[q]} 線</span><span>${noteName(f.n[q])}</span><span>${(noteHz(Math.round(f.n[q])) * 2 ** (tuneC[q] / 1200)).toFixed(2)} Hz</span>`,
      )
      .join(''),
  );
}
/** 計算結果（いちばん高い弦） */
let lastOut = 0;
function results(f: Frame | null, v: View): void {
  const now = perfNow();
  if (now - lastOut < 200) return;
  lastOut = now;
  const q = leadOf(f),
    /* 弓を当てていない間は、手で弾くときに押さえる音 */
    n = P || M.bowing ? v.n[q] : OPEN[q] + M.stop[q],
    sp = STRINGS[q],
    T = tensionOf(sp, tuneC[q]),
    mu = muOf(sp),
    c = Math.sqrt(T / mu),
    L = lenOf(q, n),
    f1 = c / (2 * L),
    z0 = z0Of(sp, tuneC[q]),
    beta = v.beta,
    speed = Math.abs(f && (P || M.bowing) ? f.vb : PB.get('vb'));
  html('#o-f1', ro(f1, 'Hz', 4));
  txt('#o-f1s', `${NAMES[q]} 線 ${noteName(n)}（弦の曲げの硬さを除く値）`);
  html('#o-l', ro(L, 'm', 3));
  html('#o-t', ro(T, 'N', 3));
  html('#o-mu', ro(mu * 1000, 'g/m', 3));
  html('#o-c', ro(c, 'm/s', 3));
  html('#o-z0', ro(z0, 'kg/s', 3));
  html('#o-fb', ro((z0 * speed) / beta, 'N', 3));
  const a = f ? f.a[q] : 0;
  html('#o-amp', a > 1e-7 ? ro(a, 'm', 3) : '—');
  txt('#o-amps', `Helmholtz の運動の目安 v/(4βf) = ${fmt(speed / (4 * beta * f1), 'm', 3)}`);
}

/* 描く: 画面の更新ごと */
/** 弾き始めた位置の音が聞こえ始めたとみなす拍の範囲（弾き始めた拍の前・後） */
const HEARD_BEFORE = 2,
  HEARD_AFTER = 4;
function tick(): void {
  const f = heard(),
    now = nowS();
  if (f && P) {
    const on = [0, 1, 2, 3].filter((q) => f.c[q] > 0.3);
    if (on.length) lastTouch = on;
    sampleBow(f, now);
  } else if (samples.length) {
    /* 曲を止めたら、手で弾く弦の色に戻す */
    samples = [];
    bowBands();
  }
  if (P && now - bandsAt > 0.25) {
    bandsAt = now;
    bowBands();
  }
  const v = viewOf(f);
  fig.draw(v, now, view.value === 'top');
  meters(f, v);
  noteBar(f && (P || M.bowing || f.c.some((c) => c > 0)) ? f : null);
  results(f, v);
  const q = leadOf(f);
  if (f && f.c[q] > 0.3) bodyPartials(f.n[q] + tuneC[q] / 100);
  if (P && f && f.beat !== null) {
    /* 弾き始めた位置の近く（弱起の負の拍を含む）の拍が届いたら、聞こえ始めたとみなす */
    if (!P.heard) P.heard = f.beat > P.b0 - HEARD_BEFORE && f.beat < P.b0 + HEARD_AFTER;
    if (P.heard) {
      P.pos = f.beat;
      transport.setPos(f.beat);
    }
  }
  requestAnimationFrame(tick);
}

/* ---------- 起動 ---------- */
started = true;
showView();
figBar();
bowMetrics();
rebuildBody();
roomView();
sendVib();
sendFeel();
audio.tune(tuneC);
tuneView();
wave.show();
syncPlay();
void showLine();
queueMicrotask(() => {
  bowMetrics();
  rebuildBody();
  roomView();
});
requestAnimationFrame(tick);
