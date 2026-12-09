/**
 * ピアノのページの入口: 弦・打鍵・響板・部屋の入力 → ピアノの模型 → 鍵盤と弦の図・計算結果・響板の応答・
 * 音の波形・音。鍵や弦を押すとその鍵を打ち、離すとダンパーが下りる。曲の演奏は先の音を少しずつ予約する。
 * 図は view.ts、演奏と鍵盤からの打鍵は play.ts、MIDI 機器の入力は midi.ts にあり、ここでつなぐ
 */

import { PianoAudio } from '@lib/acoustics/piano/audio';
import { type BoardDesc, boardDesc } from '@lib/acoustics/piano/engine';
import { makePiano, NO_DAMPER, type Piano, type PianoSpec, type Strike, strikeKey } from '@lib/acoustics/piano/model';
import { PIANO_TYPES, pianoTypeOf } from '@lib/acoustics/piano/strings';
import { bindRoom } from '@lib/audio/room-panel';
import { movePlayStore, outVol, type PlayKey, TEMPO } from '@lib/music/play-params';
import { perfNow } from '@lib/num/clock';
import { initToolPage } from '@lib/page/tool-page';
import { Choice } from '@lib/ui/choice';
import { $ } from '@lib/ui/dom';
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
  /** 最後に MIDI で打ったハンマーの速さ [m/s]（鍵盤の図・打鍵の枠のベロシティで打ったあとは null） */
  lastV: null as number | null,
  /** 押している鍵（鍵盤） */
  held: new Set<number>(),
};

const choice = <V extends string>(k: string, fn: (v: V) => void) => new Choice<V>($(`#p-${k}`), fn);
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
/** 曲の打鍵のベロシティ: 自動（曲の強弱）か、固定（打鍵の枠のベロシティ） */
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
const nowS = () => perfNow() / 1000;

/* ---------- 模型 ---------- */
let PM: Piano, BD: BoardDesc;
const specOf = (): PianoSpec => {
  const t = pianoTypeOf(S.type);
  return {
    type: t,
    board: { wood: wood.value, area: t.area, h: V.h / 1000, f1: t.f1 },
    a4: Number(a4.value),
    stretch: tun.value === 'stretch',
    unison: V.uni,
    hard: Number(hard.value),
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
  const spec = specOf();
  PM = makePiano(spec, audio.fs);
  cacheClear();
  BD = boardDesc(PM.board);
  audio.setSpec(spec);
  audio.setBoard(BD);
  keys.setGeo(
    PM.keys.map((km) => ({
      L: km.s.L,
      x0: km.x0,
      damper: km.s.key < NO_DAMPER,
      wound: km.s.wound,
      d: km.s.d,
    })),
  );
  table();
  graphData();
  results();
  boardView();
  renderOut();
}

/** 鍵 key を速さ v で打ったときの模型（表示用。主スレッドで解く） */
function strikeOf(key: number, v: number, free: (k: number) => boolean = () => false): Strike {
  /* 接触はサンプル単位で解くので、サンプリング周波数ごとに覚える（スマートフォンでは AudioContext を作ると変わる） */
  const ck = `${key}|${v}|${softOn()}|${audio.fs}`,
    s = strikeKey(PM, { key, v, soft: softOn(), free, thump: Number(thump.value) }, audio.fs, contacts.get(ck));
  contacts.set(ck, s.contact);
  return s;
}
/** 図が読む模型 */
const model = {
  get PM() {
    return PM;
  },
  get BD() {
    return BD;
  },
};

/* ---------- 図 ---------- */
const { keys, setKbView, kbBar, graph, table, graphData, results, boardView, wave, renderOut, sdOf } = createView({
  S,
  V,
  audio,
  model,
  nowS,
  qv,
  strikeOf,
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

/* テンポと音量（演奏中も効く） */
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
