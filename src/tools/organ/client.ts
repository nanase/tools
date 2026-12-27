/**
 * オルガンのページのエントリポイント: ストップ・風・調律・整音・部屋の入力 → 管の設定と調律（Worker）→
 * 管と鍵盤の図・計算結果・音の波形・音。鍵や管を押すと、その鍵盤の入っているストップの管が鳴る。
 * 曲の演奏は先の音を少しずつ予約する。手で押した鍵と曲の鍵は、鍵ごとに押している数を数え、
 * 押したときに弁を開いた管を覚えておいて、その管の弁を閉じる。
 * 図は view.ts、演奏と鍵盤からの発音は play.ts、鍵と弁は valves.ts、ストップとカプラーは registration.ts、
 * MIDI 機器の入力は midi.ts にあり、ここでつなぐ
 */

import { bindRoom } from '@lib/audio/room-panel';
import { noteName } from '@lib/music/note';
import { movePlayStore, outVol, type PlayKey, TEMPO } from '@lib/music/play-params';
import { nowS } from '@lib/num/clock';
import { plain } from '@lib/num/format';
import { initToolPage } from '@lib/page/tool-page';
import { choice } from '@lib/ui/choice';
import { $, setHtml as html, setText as txt } from '@lib/ui/dom';
import { ParamGroup } from '@lib/ui/param';
import { forget, store, stored } from '@lib/ui/store';
import { storedFinite, storedRecord, storedString, storedStrings } from '@lib/ui/stored';
import { OrganAudio } from './audio';
import type { PipeMsg, WindDesc } from './engine';
import { createMidi } from './midi';
import { type OrganSpec, panOf, pipeMsg, type Tuned } from './model';
import { CUT, DIST, SCALE, SWELL, VOL0, WIND } from './params';
import type { FlueSpec } from './pipes';
import { createPlay } from './play';
import { type Coupler, createRegistration } from './registration';
import type { Div } from './score';
import { divOf, STOPS, type Stop, shownStop, stopOf, VIEW0 } from './stops';
import { runTuner } from './tune-run';
import type { TuneIn, TuneOut } from './tuner';
import { createValves } from './valves';
import { createView } from './view';

initToolPage();

/* ---------- 状態 ---------- */
/** 入っているストップ（保存する） */
const on = new Set<string>(
  (storedStrings('stops') ?? ['p8', 'p4', 'g8', 'sb16', 'ob8']).filter((id) => STOPS.some((s) => s.id === id)),
);
/** ストップごとの整音（スケールの偏差・カットアップ）の上書き（保存する） */
const voicing: Record<string, { scale?: number; cut?: number }> = (() => {
  const v = stored('voicing');
  return v && typeof v === 'object' ? (v as Record<string, { scale?: number; cut?: number }>) : {};
})();

/** 鍵盤ごとに選んだ、図に表示するストップ（保存する）と、「整音」に表示するストップ（最後に選んだもの） */
const chosen: Record<Div, string> = { ...VIEW0 };
let voStop = VIEW0.I;
{
  const v = storedRecord('views');
  if (v)
    for (const [d, id] of Object.entries(v))
      if (STOPS.some((s) => s.id === id && s.div === d)) chosen[d as Div] = id as string;
  /* 以前の保存（図に表示するストップ 1 つ）は、その鍵盤の選択と「整音」へ移す */
  const old = storedString('c:p-view');
  if (old !== undefined && STOPS.some((s) => s.id === old)) {
    chosen[stopOf(old).div] = old;
    store('views', chosen);
    store('vo', old);
  }
  forget('c:p-view');
  const vo = storedString('vo');
  if (vo !== undefined && STOPS.some((s) => s.id === vo)) voStop = vo;
}
const trem = choice<'off' | 'on'>('trem', () => syncWind());
const sag = choice<string>('sag', () => syncWind());
const temp = choice<string>('temp', () => retune());
const a4 = choice<string>('a4', () => retune());
const roomView = bindRoom({
  dist: () => V.dist,
  setOff: (off, note) => P1.setOff('dist', off, note),
  setRoom: (spec) => audio.setRoom(spec),
});
const nv = choice<'blur' | 'slow'>('nv', (v) => {
  keys.setMode(v);
  ppBar();
});
const ex = choice<string>('ex', (v) => {
  keys.setExag(Number(v));
  ppBar();
});
const sl = choice<string>('sl', (v) => {
  keys.setSlow(Number(v));
  ppBar();
});

const V = { wind: WIND.v, dist: DIST.v, tempo: 100 };
const audio = new OrganAudio();

/* ---------- 管の設定と調律（Worker） ---------- */
const S = {
  /** 計算結果に出す管（最後に弾いた鍵と、その鍵盤の列のストップ） */
  last: { stop: VIEW0.I, key: 60 },
};
/** 調律した管（ストップ → 鍵 → 列） */
let tuned = new Map<string, (Tuned[] | undefined)[]>();
let specGen = 0;
const specOf = (): OrganSpec => ({
  temp: temp.value,
  a4: Number(a4.value),
  voicing,
});
/** 調律の Worker を読み込めなかったとき（途中で例外を投げたときも）のメッセージ。鳴らせない管があるので、再読み込みを促す */
const TUNE_FAILED = '調律できませんでした。ページを再読み込みしてください。';
let tuner: Worker | null = null;
/** 調律したサンプリング周波数（音を出すときに違っていれば、調律し直す） */
let tunedFs = 0;
function retune(): void {
  const gen = ++specGen,
    spec = specOf();
  tunedFs = audio.fs;
  tuned = new Map();
  txt('#pp-tune', '調律中');
  tuner?.terminate();
  /* 列に描くストップと入っているストップを先に調律する */
  const order = [...RANK_DIVS.map((d) => shown[d]), ...on, ...STOPS.map((s) => s.id)].filter(
    (v, i, a) => a.indexOf(v) === i,
  );
  tuner = runTuner(
    () => new Worker(new URL('./tuner.ts', import.meta.url), { type: 'module' }),
    { spec, fs: audio.fs, stops: order } satisfies TuneIn,
    {
      result(m: TuneOut) {
        if (gen !== specGen) return;
        tuned.set(m.stop, m.pipes);
        txt('#pp-tune', m.done < m.total ? `調律中 ${m.done}/${m.total}` : '');
        /* 押している鍵で、調律がまだで開けなかった管の弁を開く */
        if (on.has(m.stop)) {
          const d = stopOf(m.stop).div,
            now = audio.now() ?? 0;
          for (const h of held.values())
            if (sourcesOf(h.div).includes(d) && !h.ids.has(m.stop)) openStop(h, m.stop, h.at > now ? h.at : 0);
        }
        const d = stopOf(m.stop).div;
        if (m.stop === shown[d]) {
          drawRank(d);
          syncRanks();
        }
        if (m.stop === voStop) syncVoice();
        if (m.stop === S.last.stop) {
          results();
          renderOut();
        }
      },
      fail() {
        if (gen === specGen) txt('#pp-tune', TUNE_FAILED);
      },
    },
  );
}
/** ストップ id の鍵 k の管（調律がまだなら null） */
const pipesOf = (id: string, k: number): Tuned[] | null => {
  const d = divOf(stopOf(id).div);
  return tuned.get(id)?.[k - d.lo] ?? null;
};
const msgsOf = (id: string, k: number): PipeMsg[] =>
  (pipesOf(id, k) ?? []).map((t) => pipeMsg(t, panOf(stopOf(id), k, t.rank)));

/* ---------- 風 ---------- */
/** ストップの風箱の圧力 [Pa] */
const chestOf = (s: Stop) => V.wind * divOf(s.div).windK;
function windDesc(): WindDesc {
  return {
    p0: { I: V.wind, II: V.wind * divOf('II').windK, P: V.wind * divOf('P').windK },
    tremHz: 5.5,
    tremDepth: trem.value === 'on' ? 0.08 : 0,
    sag: Number(sag.value) * 2.5,
    tau: 0.06,
  };
}
function syncWind(): void {
  audio.setWind(windDesc());
}

/* ---------- 押している鍵と弁 ---------- */
const { held, pipes, openStop, closeStop, keyOn, keyOff } = createValves({
  audio,
  on,
  msgsOf,
  sourcesOf: (d) => sourcesOf(d),
});

/* ---------- ストップとカプラー ---------- */
const { couplers, syncStops, syncCouplers, sourcesOf, setStop, setCoupler, setRegistration, holding } =
  createRegistration({
    choice,
    on,
    audio,
    held,
    openStop,
    closeStop,
    syncRanks: () => syncRanks(),
  });
$('#stops').addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLButtonElement>('button.stop, button.cpl, button.drw');
  if (!b) return;
  if (b.classList.contains('drw')) {
    const id = b.dataset.v as string;
    chosen[stopOf(id).div] = id;
    voStop = id;
    store('views', chosen);
    store('vo', id);
    syncRanks();
    syncVoice();
  } else if (b.dataset.stop) {
    setStop(b.dataset.stop, !on.has(b.dataset.stop));
    store('stops', [...on]);
  } else {
    const c = b.dataset.cpl as Coupler;
    setCoupler(c, !couplers.has(c));
    store('couplers', [...couplers]);
  }
});

/* ---------- スウェル ---------- */
/* 以前の保存（スライダの swell）は行の保存（p:swell）へ移す */
{
  const v = storedFinite('swell');
  if (v !== undefined && stored('p:swell') === undefined) store('p:swell', v);
  forget('swell');
}
new ParamGroup<'swell'>([SWELL], (v) => audio.setSwell(v.swell / 100));

/* ---------- 図 ---------- */
const { keys, RANK_DIVS, shown, drawRank, syncRanks, show, clearShow, ppBar, results, wave, renderOut } = createView({
  S,
  audio,
  on,
  chosen,
  nowS,
  pipesOf,
  sourcesOf,
  holding,
  chestOf,
  windDesc,
  press: (d, k) => void press(d, k),
  lift: (d, k) => lift(d, k),
  nv,
  ex,
  sl,
});

/* ---------- 入力 ---------- */
const P1 = new ParamGroup<string>([WIND, SCALE, CUT, DIST], (v, k) => {
  V.wind = v.wind;
  V.dist = v.dist;
  if (k === 'wind') syncWind();
  else if (k === 'dist') roomView();
  else if (k === 'scale' || k === 'cut') {
    const s = stopOf(voStop);
    if (s.kind !== 'flue') return;
    /* 既定と同じ値は上書きしない（既定の整音なら調律の表を使える） */
    const o = { ...voicing[s.id] },
      x = k === 'scale' ? v.scale : v.cut,
      def = k === 'scale' ? s.scale : s.beta;
    o[k] = Math.abs(x - def) < 1e-9 ? undefined : x;
    if (o.scale === undefined && o.cut === undefined) delete voicing[s.id];
    else voicing[s.id] = o;
    store('voicing', voicing);
    retune();
  }
});
/** 整音の行を、最後に選んだストップの値に合わせる */
function syncVoice(): void {
  const s = stopOf(voStop),
    o = voicing[s.id] ?? {},
    reed = s.kind === 'reed';
  txt('#vo-aux', s.name);
  /* 既定値（行末の ↺ で戻す値）はストップの標準の整音 */
  const sd = s.kind === 'flue' ? s.scale : 0,
    cd = s.kind === 'flue' ? s.beta : 0.25;
  P1.update('scale', { v: sd });
  P1.update('cut', { v: cd });
  P1.set('scale', o.scale ?? sd, { silent: true });
  P1.set('cut', o.cut ?? cd, { silent: true });
  P1.setOff('scale', reed, 'リード管には使いません');
  P1.setOff('cut', reed, 'リード管には使いません');
  html('#v-al', s.kind === 'flue' ? plain(s.alpha, 3, true) : '—');
  html('#v-ga', s.kind === 'flue' ? plain(s.gamma, 3, true) : '—');
  const d = divOf(s.div);
  html('#v-rng', `${noteName(d.lo)}–${noteName(d.hi)}`);
  const t = pipesOf(s.id, S.last.key)?.[0];
  html('#v-toe', t && t.kind === 'flue' ? plain((t.spec as FlueSpec).toe, 3, true) : '—');
}

/* ---------- MIDI ---------- */
createMidi({ choice, audio, press: (d, k) => void press(d, k), lift: (d, k) => lift(d, k) });

/* テンポと音量（演奏中も反映する） */
movePlayStore();
new ParamGroup<PlayKey>([TEMPO, outVol(VOL0)], (v, k) => {
  V.tempo = v.tempo;
  audio.vol(v.vol);
  /* 生成時の 1 回目（k なし）は、演奏の操作を作る前 */
  if (k) transport.refresh();
});

/* ---------- 演奏 ---------- */
const { press, lift, showLine, transport } = createPlay({
  S,
  V,
  audio,
  nowS,
  on,
  couplers,
  held,
  pipes,
  openStop,
  keyOn,
  keyOff,
  shown,
  show,
  clearShow,
  setRegistration,
  retune,
  tunedFs: () => tunedFs,
  windDesc,
  results,
  renderOut,
});

/* ---------- 起動 ---------- */
syncStops();
syncCouplers();
ppBar();
wave.show();
roomView();
syncWind();
for (const d of RANK_DIVS) {
  shown[d] = shownStop(d, chosen[d], on);
  drawRank(d);
}
syncRanks();
syncVoice();
retune();
void showLine();
$('#pp-busy').hidden = true;
