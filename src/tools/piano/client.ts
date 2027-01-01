/**
 * ピアノのページのエントリポイント: 弦・打鍵・響板・部屋の入力 → ピアノのモデル → 鍵盤と弦の図・計算結果・響板の応答・
 * 音の波形・音。鍵や弦を押すとその鍵を打ち、離すとダンパーが下りる。曲の演奏は先の音を少しずつ予約する。
 * 図は view.ts、演奏と鍵盤からの打鍵は play.ts、MIDI 機器の入力は midi.ts にあり、ここでつなぐ
 */

import { PianoAudio } from '@lib/acoustics/piano/audio';
import { BoardSound } from '@lib/acoustics/piano/board';
import { makePiano, NO_DAMPER, type Piano, type PianoSpec, type Strike, strikeKey } from '@lib/acoustics/piano/model';
import { PIANO_TYPES, pianoTypeOf } from '@lib/acoustics/piano/strings';
import { bindRoom } from '@lib/audio/room-panel';
import { movePlayStore, outVol, type PlayKey, TEMPO } from '@lib/music/play-params';
import { nowS } from '@lib/num/clock';
import { initToolPage } from '@lib/page/tool-page';
import { Choice, choice } from '@lib/ui/choice';
import { $, setText as txt } from '@lib/ui/dom';
import { ParamGroup } from '@lib/ui/param';
import { store } from '@lib/ui/store';
import { storedOneOf } from '@lib/ui/stored';
import type { KbView } from './keys';
import { createMidi } from './midi';
import { DIST, THICK, UNI, VEL, VOL0 } from './params';
import { createPlay } from './play';
import type { SgKind } from './strgraph';
import { createView } from './view';

initToolPage();

/** ハンマーの速さの刻み [m/s]（衝突を覚えておく単位） */
const V_STEP = 0.05;
const qv = (v: number) => Math.max(V_STEP, Math.round(v / V_STEP) * V_STEP);

/* ---------- 状態 ---------- */
type TypeV = 'concert' | 'grand' | 'upright';
const S = {
  type: (storedOneOf(
    'type',
    PIANO_TYPES.map((t) => t.v),
  ) ?? 'concert') as TypeV,
  /** 計算結果に出す鍵（最後に打った鍵） */
  last: 60,
  /** 最後に MIDI で打ったハンマーの速さ [m/s]（鍵盤の図・「打鍵」のベロシティで打った後は null） */
  lastV: null as number | null,
  /** 押している鍵（鍵盤） */
  held: new Set<number>(),
};

const typeCh = new Choice<TypeV>($('#p-type'), (v) => {
  S.type = v;
  store('type', v);
  rebuild();
});
typeCh.set(S.type);
const tun = choice<'stretch' | 'equal'>('tun', () => rebuild());
const a4 = choice<string>('a4', () => rebuild());
const wood = choice<string>('wood', () => rebuild());
const hard = choice<string>('hard', () => {
  cacheClear();
  rebuild();
});
const ped = choice<'auto' | 'on' | 'off'>('ped', () => syncPedal());
/** 曲の打鍵のベロシティ: 自動（曲の強弱）か、固定（「打鍵」のベロシティ） */
const pv = choice<'auto' | 'fix'>('pv', () => {});
const soft = choice<'off' | 'on'>('soft', () => renderOut());
const thump = choice<string>('th', () => renderOut());
const roomView = bindRoom({
  dist: () => V.dist,
  setOff: (off, note) => P1.setOff('dist', off, note),
  setRoom: (spec) => audio.setRoom(spec),
});
const nv = choice<'blur' | 'slow'>('nv', (v) => {
  keys.setMode(v);
  kbBar();
});
const ex = choice<string>('ex', (v) => {
  keys.setExag(Number(v));
  kbBar();
});
const sym = choice<'on' | 'off'>('sym', (v) => {
  keys.setSym(v === 'on');
  kbBar();
});
/** 鍵盤の上の図（弦・弦の振動・楽譜） */
const kv = choice<KbView>('kv', (v) => setKbView(v));
/** 弦のグラフの値（弦長・張力・外径・B・調律） */
const sg = choice<SgKind>('sg', (v) => graph.setKind(v));
const sl = choice<string>('sl', (v) => {
  keys.setSlow(Number(v));
  kbBar();
});

/** 数値の入力（保存する） */
const V = { vel: VEL.v, uni: UNI.v, h: THICK.v, dist: DIST.v, tempo: 100 };
const audio = new PianoAudio();

/* ---------- モデル ---------- */
/** 響板の表を読み込むまでは null */
let PM: Piano | null = null,
  BD: BoardSound;
const specOf = (): PianoSpec => {
  const t = pianoTypeOf(S.type);
  return {
    type: t,
    a4: Number(a4.value),
    stretch: tun.value === 'stretch',
    unison: V.uni,
    hard: Number(hard.value),
    board: V.h === THICK.v && wood.value !== 'fir' ? undefined : { h: V.h / THICK.v, fir: wood.value === 'fir' },
  };
};
/** 衝突の結果（鍵・速さ・ソフトペダル） */
let contacts = new Map<string, Strike['contact']>();
const cacheClear = () => {
  contacts = new Map();
};
let rebuildTimer: ReturnType<typeof setTimeout> | undefined;
function rebuild(): void {
  clearTimeout(rebuildTimer);
  rebuildTimer = setTimeout(rebuildNow, 30);
}
function rebuildNow(): void {
  audio.setSpec(specOf());
}
/* 響板の表を読み込めたら、図と計算結果を作り直す */
audio.onBoard = (spec, board, fell) => {
  txt('#bd-msg', fell ? '響板の木材と厚さを音に反映できませんでした。標準の響板の音で鳴らします。' : '');
  PM = makePiano(spec, board, audio.fs);
  cacheClear();
  BD = new BoardSound(board, audio.fs);
  keys.setGeo(
    PM.keys.map((km) => ({
      L: km.s.L,
      x0: km.x0,
      damper: km.s.key < NO_DAMPER,
      wound: km.s.wound,
    })),
  );
  table();
  graphData();
  results();
  boardView();
  renderOut();
};
audio.onBoardFail = () => txt('#snd-msg', 'ピアノのデータを読み込めませんでした。');

/** 鍵 key を速さ v で打ったときのモデル（表示用。メインスレッドで解く） */
function strikeOf(key: number, v: number, free: (k: number) => boolean = () => false): Strike {
  /* 接触はサンプル単位で解くので、サンプリング周波数ごとに覚える（スマートフォンでは AudioContext を作ると変わる） */
  const ck = `${key}|${v}|${softOn()}|${audio.fs}`,
    s = strikeKey(pm(), { key, v, soft: softOn(), free, view: true }, audio.fs, contacts.get(ck));
  contacts.set(ck, s.contact);
  return s;
}
/** 読み込めたあとのモデル（図は、読み込むまで読まない） */
const pm = (): Piano => {
  if (!PM) throw new Error('no board');
  return PM;
};
/** 図が読むモデル */
const M = {
  get ready() {
    return PM !== null;
  },
  get PM() {
    return pm();
  },
  get BD() {
    return BD;
  },
};

/* ---------- 図 ---------- */
const { keys, setKbView, kbBar, graph, table, graphData, results, boardView, wave, renderOut, sdOf } = createView({
  S,
  V,
  M,
  nowS,
  qv,
  strikeOf,
  job: (key, v) => {
    const { spec, board } = audio.current() ?? {};
    return spec && board ? { fs: audio.fs, spec, board, key, v, soft: softOn(), thump: Number(thump.value) } : null;
  },
  press: (k) => void press(k),
  lift: (k) => lift(k),
  rollNow: () => rollNow(),
  kv,
  sym,
  nv,
  ex,
  sl,
  sg,
  a4,
  tun,
});

/* ---------- 入力 ---------- */
const P1 = new ParamGroup<string>([VEL, UNI, THICK, DIST], (v, k) => {
  V.vel = v.vel;
  V.uni = v.uni;
  V.h = v.h;
  V.dist = v.dist;
  if (!PM) return;
  if (k === 'vel') {
    S.lastV = null;
    results();
    renderOut();
  } else if (k === 'uni' || k === 'h') rebuild();
  else if (k === 'dist') roomView();
});

/* ---------- MIDI ---------- */
const { livePedal, softOn } = createMidi({
  choice,
  ped,
  soft,
  V,
  qv,
  audio,
  keys,
  press: (k, vel) => void press(k, vel),
  lift: (k, midi) => lift(k, midi),
  syncPedal: () => syncPedal(),
  playing: () => playing(),
});

/* テンポと音量（演奏中も反映する） */
movePlayStore();
new ParamGroup<PlayKey>([TEMPO, outVol(VOL0)], (v, k) => {
  V.tempo = v.tempo;
  audio.vol(v.vol);
  /* 生成時の 1 回目（k なし）は、演奏の操作を作る前 */
  if (k) transport.refresh();
});

/* ---------- 演奏 ---------- */
const { press, lift, syncPedal, showLine, rollNow, transport, playing } = createPlay({
  S,
  V,
  audio,
  keys,
  nowS,
  qv,
  ped,
  pv,
  thump,
  livePedal,
  softOn,
  sdOf,
  table,
  results,
  boardView,
  renderOut,
});

/* ---------- 起動 ---------- */
rebuildNow();
void showLine();
setKbView(kv.value);
wave.show();
roomView();
syncPedal();
