/**
 * ギターのページの入口: 弦・弾き方・胴・部屋の入力 → 弦と胴の模型 → 指板の図・計算結果・胴の応答・音の波形・音。
 * 弦を押すと、そのフレットを押さえて弾く。曲の演奏は先の音を少しずつ AudioWorklet へ予約する。
 * 模型は model.ts、図は view.ts、演奏と指板からの発音は play.ts、コードの枠は chord-box.ts、MIDI 機器の入力は midi.ts にあり、
 * ここでつなぐ
 */

import { bodyTypeOf } from '@lib/acoustics/guitar/body';
import { tuneCoupled } from '@lib/acoustics/guitar/model';
import { MATERIALS, type StringSpec, setOf, tuningOf } from '@lib/acoustics/guitar/strings';
import { bindRoom } from '@lib/audio/room-panel';
import { noteHz } from '@lib/music/note';
import { movePlayStore, outVol, type PlayKey, TEMPO } from '@lib/music/play-params';
import { perfNow } from '@lib/num/clock';
import { initToolPage } from '@lib/page/tool-page';
import { Choice } from '@lib/ui/choice';
import { $ } from '@lib/ui/dom';
import { ParamGroup } from '@lib/ui/param';
import { store, stored } from '@lib/ui/store';
import { storedOneOf } from '@lib/ui/stored';
import { GuitarAudio } from './audio';
import { createChordBox } from './chord-box';
import { createMidi } from './midi';
import { createModel } from './model';
import {
  AMP,
  ANGLE,
  DIA,
  DIST,
  HOLE,
  POS,
  SCALE,
  SLANT,
  type StrKey,
  TEN,
  THICK,
  VIB_HZ,
  VIB_W,
  VOL0,
  VOLUME,
} from './params';
import { createPlay } from './play';
import { createView } from './view';

initToolPage();

/* ---------- 状態 ---------- */
type SetV = 'nylon' | 'steel';
const presetSpecs = (v: SetV): StringSpec[] => setOf(v).strings.map((s) => ({ ...s }));
/** 保存した弦の指定。形が合わなければ既定 */
function loadSpecs(): Record<SetV, StringSpec[]> {
  const sv = stored('str') as Partial<Record<SetV, StringSpec[]>> | undefined,
    ok = (a: unknown): a is StringSpec[] =>
      Array.isArray(a) &&
      a.length === 6 &&
      a.every(
        (s) =>
          s &&
          MATERIALS.some((m) => m.v === s.m) &&
          Number.isFinite(s.d) &&
          s.d >= DIA.min / 1000 &&
          s.d <= DIA.max / 1000 &&
          Number.isFinite(s.T) &&
          s.T >= TEN.min &&
          s.T <= TEN.max,
      );
  return {
    nylon: ok(sv?.nylon) ? sv.nylon : presetSpecs('nylon'),
    steel: ok(sv?.steel) ? sv.steel : presetSpecs('steel'),
  };
}
const S = {
  set: storedOneOf<SetV>('set', ['nylon', 'steel']) ?? 'nylon',
  body: (stored('body') === 'dread' ? 'dread' : 'classical') as 'classical' | 'dread',
  specs: loadSpecs(),
  /** 弦ごとの押さえているフレット */
  left: [0, 0, 0, 0, 0, 0],
  /** 弦ごとの、鳴らさない（コードの形で × の）弦か。右手で弾いても鳴らない */
  mute: [false, false, false, false, false, false],
  /** 計算結果に出す音（最後に弾いた音） */
  last: { si: 5, fret: 0 },
};
const specs = () => S.specs[S.set];

const choice = <V extends string>(k: string, fn: (v: V) => void) => new Choice<V>($(`#p-${k}`), fn);
/* 設定する弦と材質は弦の指定（弦ごとの値）に従うので、選択肢としては保存しない */
$('#p-mat').setAttribute('data-nosave', '');
$('#p-sel').setAttribute('data-nosave', '');
const setCh = new Choice<SetV>($('#p-set'), (v) => changeSet(v));
setCh.set(S.set);
const bodyCh = new Choice<'classical' | 'dread'>($('#p-body'), (v) => changeBody(v));
bodyCh.set(S.body);
const tun = choice<string>('tun', () => {
  retune();
  rebuild();
  chordRetune();
});
const tm = choice<'auto' | 'man'>('tm', () => {
  retune();
  rebuild();
});
const sel = choice<string>('sel', () => syncStrRows());
const mat = choice<string>('mat', (v) => {
  specs()[selI()].m = v;
  retune(selI());
  rebuild();
});
const wood = choice<string>('wood', () => rebuild());
const tool = choice<string>('tool', () => renderOut());
const nz = choice<string>('nz', () => {});
/* 弦の共鳴（次に弾いた音から効く。音の波形は描き直す） */
const symc = choice<string>('sym', () => renderOut());
/* 曲のビブラート（まだ予約していない音から効く） */
const vib = choice<string>('vib', () => {});
const roomView = bindRoom({
  dist: () => V.dist,
  setOff: (off, note) => P1.setOff('dist', off, note),
  setRoom: (spec) => audio.setRoom(spec),
});
const nv = choice<'blur' | 'slow'>('nv', (v) => {
  neck.setMode(v);
  neckBar();
});
const ex = choice<string>('ex', (v) => {
  neck.setExag(Number(v));
  neckBar();
});
const sl = choice<string>('sl', (v) => {
  neck.setSlow(Number(v));
  neckBar();
});
const selI = () => Number(sel.value);

/** 数値の入力（保存する） */
const V = {
  pos: POS.v,
  slant: SLANT.v,
  amp: AMP.v,
  ang: ANGLE.v,
  L: SCALE.v,
  h: THICK.v,
  V: VOLUME.v,
  dh: HOLE.v,
  dist: DIST.v,
  /** テンポ（曲の標準に対する %） */
  tempo: 100,
};
const audio = new GuitarAudio();
const nowS = () => perfNow() / 1000;

/* ---------- 模型 ---------- */
const { M, modes, posOf, posAll, pluckSpec, msgOf, handFrets, panOf, slidePan, retune, rebuild } = createModel({
  S,
  V,
  specs,
  audio,
  tun,
  tm,
  wood,
  tool,
  symc,
  neck: () => neck,
  player: () => player,
  syncStrRows,
  table: () => table(),
  results: () => results(),
  bodyView: () => bodyView(),
  renderOut: () => renderOut(),
});

/* ---------- 入力 ---------- */
/* 演奏中に変えても止めない。まだ予約していない音から新しい弦と胴で鳴る */
function changeSet(v: SetV): void {
  S.set = v;
  store('set', v);
  /* 弦長は弦のセットの標準。胴もセットに合う形にする */
  P1.update('L', { v: setOf(v).L * 1000 });
  P1.set('L', setOf(v).L * 1000, { silent: true });
  V.L = setOf(v).L * 1000;
  const b = v === 'nylon' ? 'classical' : 'dread';
  bodyCh.set(b);
  applyBody(b);
  retune();
  rebuild();
  chordRetune();
}
function applyBody(b: 'classical' | 'dread'): void {
  S.body = b;
  store('body', b);
  const t = bodyTypeOf(b);
  V.h = t.h * 1000;
  V.V = t.V * 1000;
  V.dh = t.dh * 1000;
  for (const k of ['h', 'V', 'dh'] as const) {
    P1.update(k, { v: V[k] });
    P1.set(k, V[k], { silent: true });
  }
}
/** 既定値（行末の ↺ で戻す値）を弦のセットと胴の形に合わせる。弦長はセットの標準、表板の厚さ・容積・穴は胴の形の値 */
function bodyDefaults(): void {
  const t = bodyTypeOf(S.body);
  P1.update('L', { v: setOf(S.set).L * 1000 });
  P1.update('h', { v: t.h * 1000 });
  P1.update('V', { v: t.V * 1000 });
  P1.update('dh', { v: t.dh * 1000 });
}
function changeBody(b: 'classical' | 'dread'): void {
  applyBody(b);
  rebuild();
}

/**
 * 選んだ弦の材質・外径・張力の行を合わせる。既定値は、外径が弦のセットの値、張力が調弦に合う値
 * （調弦に合わせる間は今の値、手で決める間は胴との結合まで含めて合う値を求める）
 */
function syncStrRows(): void {
  const i = selI(),
    sp = specs()[i];
  mat.set(sp.m);
  P2.update('d', { v: Number((setOf(S.set).strings[i].d * 1000).toFixed(3)) });
  const Ta =
    tm.value === 'auto' || !M.G
      ? sp.T
      : Math.min(TEN.max, Math.max(TEN.min, tuneCoupled(M.G, i, noteHz(tuningOf(tun.value).notes[i]))));
  P2.update('T', { v: Number(Ta.toFixed(1)) });
  P2.set('d', Number((sp.d * 1000).toFixed(3)), { silent: true });
  P2.set('T', Number(sp.T.toFixed(1)), { silent: true });
  /* 手で決める間の注意は行の印に出す（演奏の枠に文を出し入れしない） */
  P2.note(
    'T',
    tm.value === 'auto'
      ? `${tuningOf(tun.value).name}の調弦に合わせた値`
      : '張力を手で決めているため、音程がずれることがあります',
  );
}

const P1 = new ParamGroup<string>([POS, SLANT, AMP, ANGLE, SCALE, THICK, VOLUME, HOLE, DIST], (v, k) => {
  V.pos = v.pos;
  V.slant = v.slant;
  V.amp = v.amp;
  V.ang = v.ang;
  V.L = v.L;
  V.h = v.h;
  V.V = v.V;
  V.dh = v.dh;
  V.dist = v.dist;
  if (!M.G) return;
  if (k === 'pos' || k === 'slant') {
    neck.setPos(posAll());
    results();
    renderOut();
  } else if (k === 'amp' || k === 'ang') {
    results();
    renderOut();
  } else if (k === 'L') {
    retune();
    rebuild();
  } else if (k === 'h' || k === 'V' || k === 'dh') rebuild();
  else if (k === 'dist') roomView();
});
const P2 = new ParamGroup<StrKey>(
  [DIA, TEN],
  (v, k) => {
    if (!M.G || !k) return;
    const sp = specs()[selI()];
    if (k === 'd') {
      sp.d = v.d / 1000;
      retune(selI());
    } else {
      sp.T = v.T;
      if (tm.value === 'auto') {
        /* 張力を手で変えたら、手で決める方へ切り替える */
        tm.set('man');
        store('c:p-tm', 'man');
        retune();
      }
    }
    rebuild();
  },
  null,
  { save: false },
);

/* ---------- 図 ---------- */
const { neck, neckBar, table, results, bodyView, wave, renderOut } = createView({
  S,
  specs,
  audio,
  M,
  modes,
  posOf,
  pluckSpec,
  msgOf,
  handFrets,
  nowS,
  P1,
  syncStrRows,
  selI,
  pluck: (si, fret, gain) => void pluck(si, fret, gain),
  tun,
  sel,
  nv,
  ex,
  sl,
});

/* ---------- MIDI ---------- */
createMidi({
  M,
  audio,
  tun,
  pluck: (si, fret, gain) => void pluck(si, fret, gain),
  lift: (si, f, mute) => lift(si, f, mute),
});

/* ---------- コード ---------- */
const { chordRetune, releaseChord, holdFret, estimate } = createChordBox({
  S,
  M,
  audio,
  neck,
  nowS,
  tun,
  pluck: (si, fret, gain) => void pluck(si, fret, gain),
  lift: (si, f, mute) => lift(si, f, mute),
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
/* 曲のビブラートの幅と速さ（まだ予約していない音から効く） */
const PV = new ParamGroup<'vw' | 'vh'>([VIB_W, VIB_HZ], () => {});

/* ---------- 演奏 ---------- */
const { player, pluck, lift, showLine, transport, playing } = createPlay({
  S,
  V,
  audio,
  nowS,
  M,
  modes,
  posOf,
  pluckSpec,
  msgOf,
  handFrets,
  panOf,
  slidePan,
  retune,
  rebuild,
  neck,
  tun,
  nz,
  vib,
  PV,
  chordRetune,
  releaseChord,
  holdFret,
  estimate,
  results,
  bodyView,
  renderOut,
});

/* ---------- 起動 ---------- */
bodyDefaults();
retune();
rebuild();
void showLine();
neck.setPos(posAll());
neckBar();
wave.show();
roomView();
/* 保存した値を戻したあと（マイクロタスク）にもう一度合わせる */
queueMicrotask(() => {
  neck.setPos(posAll());
  table();
});
