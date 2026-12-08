/**
 * オルガンのページの入口: ストップ・風・調律・整音・部屋の入力 → 管の設定と調律（Worker）→
 * 管と鍵盤の図・計算結果・音の波形・音。鍵や管を押すと、その鍵盤の入っているストップの管が鳴る。
 * 曲の演奏は先の音を少しずつ予約する。手で押した鍵と曲の鍵は、鍵ごとに押している数を数え、
 * 押したときに弁を開いた管を覚えておいて、その管の弁を閉じる
 */

import { OH, specPlot, wavePlot } from '@lib/acoustics/plot';
import { autoPause, lookahead } from '@lib/audio/pause';
import { acoustics, ROOM_OFF_NOTE, reverbSpec, roomOf } from '@lib/audio/reverb';
import { barStarts } from '@lib/music/bars';
import { MidiBox } from '@lib/music/midi';
import { MidiFileBox, NO_PART } from '@lib/music/midi-file-box';
import { noteName } from '@lib/music/note';
import { movePlayStore, outVol, type PlayKey, TEMPO } from '@lib/music/play';
import { type Line, Transport, tableLine } from '@lib/music/transport';
import { perfNow } from '@lib/num/clock';
import { toDb } from '@lib/num/db';
import { fmt, fmtR, minus, plain, ro } from '@lib/num/format';
import { forget, store, stored } from '@lib/page/store';
import { initToolPage } from '@lib/page/tool-page';
import { Choice } from '@lib/ui/choice';
import { $, $$ } from '@lib/ui/dom';
import { ParamGroup } from '@lib/ui/param';
import { SW } from '@lib/ui/scope';
import { spectra } from '../spectrum/fft';
import { OrganAudio } from './audio';
import type { PipeMsg, WindDesc } from './engine';
import { fileDefaults, fileSong } from './file';
import { Keys, type Sounding } from './keys';
import { flueView, geoOf, type OrganSpec, panOf, pipeMsg, reedView, type Tuned } from './model';
import { CUT, DIST, SCALE, SWELL, VOL0, WIND } from './params';
import type { FlueSpec } from './pipes';
import {
  type Div,
  PIECES,
  type Piece,
  type PieceData,
  pieceOf,
  type Registration,
  type ScoreNote,
  TempoMap,
} from './score';
import { DIVS, divOf, STOPS, type Stop, shownStop, stopOf, VIEW0 } from './stops';
import type { TuneIn, TuneOut } from './tuner';
import type { Job, Reply } from './worker';

initToolPage();

const txt = (id: string, s: string) => {
  const el = $(id);
  if (el.textContent !== s) el.textContent = s;
};
const html = (id: string, s: string) => {
  const el = $(id);
  if (el.innerHTML !== s) el.innerHTML = s;
};

/* ---------- 状態 ---------- */
const choice = <V extends string>(k: string, fn: (v: V) => void) => new Choice<V>($(`#p-${k}`), fn);
/** 入っているストップ（保存する） */
const on = new Set<string>(
  (() => {
    const v = stored('stops');
    return Array.isArray(v) && v.every((x) => typeof x === 'string')
      ? (v as string[])
      : ['p8', 'p4', 'g8', 'sb16', 'ob8'];
  })().filter((id) => STOPS.some((s) => s.id === id)),
);
/** ストップごとの整音（スケールの偏差・カットアップ）の上書き（保存する） */
const voicing: Record<string, { scale?: number; cut?: number }> = (() => {
  const v = stored('voicing');
  return v && typeof v === 'object' ? (v as Record<string, { scale?: number; cut?: number }>) : {};
})();

/** 鍵盤ごとに選んだ、図に表示するストップ（保存する）と、整音の枠に出すストップ（最後に選んだもの） */
const chosen: Record<Div, string> = { ...VIEW0 };
let voStop = VIEW0.I;
{
  const v = stored('views');
  if (v && typeof v === 'object')
    for (const [d, id] of Object.entries(v))
      if (STOPS.some((s) => s.id === id && s.div === d)) chosen[d as Div] = id as string;
  /* 以前の保存（図に表示するストップ 1 つ）は、その鍵盤の選択と整音の枠へ移す */
  const old = stored('c:p-view');
  if (typeof old === 'string' && STOPS.some((s) => s.id === old)) {
    chosen[stopOf(old).div] = old;
    store('views', chosen);
    store('vo', old);
  }
  forget('c:p-view');
  const vo = stored('vo');
  if (typeof vo === 'string' && STOPS.some((s) => s.id === vo)) voStop = vo;
}
const trem = choice<'off' | 'on'>('trem', () => syncWind());
const sag = choice<string>('sag', () => syncWind());
const temp = choice<string>('temp', () => retune());
const a4 = choice<string>('a4', () => retune());
const room = choice<string>('room', () => roomView());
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
const span = choice<string>('span', () => drawOut());
const fmax = choice<string>('fmax', () => drawOut());
const ov = choice<'yt' | 'sp'>('ov', () => showOut());
const piece = $<HTMLSelectElement>('#piece');
{
  const v = stored('c:p-piece');
  if (typeof v === 'string' && PIECES.some((p) => p.v === v)) piece.value = v;
}
/* 手持ちの MIDI ファイル: 曲の一覧の「MIDI ファイルを開く…」と、パートごとに鍵盤を選ぶ一覧 */
const fileBox = new MidiFileBox(piece, {
  pick: 'div',
  inst: 'オルガン',
  divs: DIVS.map((d) => [d.v, d.short] as const),
  range: (v) => {
    const d = divOf(v === true ? 'I' : (v as Div));
    return [d.lo, d.hi];
  },
  defaults: (ps) => fileDefaults(ps),
  changed: () => pieceChanged(),
  say: (s) => sndMsg(s),
});
/** ファイルの曲（パートか鍵盤を選び直すたびに作り直す） */
let fileCur: ReturnType<typeof fileSong> | null = null;
/** 選んでいる曲。ファイルの曲はレジストレーションを画面のままにする。パートを 1 つも選んでいなければ null */
function curPiece(): Piece | null {
  if (!fileBox.active()) return pieceOf(piece.value);
  const ps = fileBox.selected();
  if (!ps.length || !fileBox.smf) return null;
  fileCur ??= fileSong(fileBox.smf, ps, fileBox.choice as Map<string, Div>, fileBox.shift, fileBox.name);
  return { ...fileCur.piece, stops: [...on], couplers: [...couplers] };
}
function pieceChanged(): void {
  fileCur = null;
  cache.delete('file');
  if (PL) stopPiece();
  void showLine();
}
piece.addEventListener('change', (e) => {
  store('c:p-piece', piece.value);
  /* 選んだ曲を頭から弾く（MIDI ファイルを読み込んだときなど、利用者が選んだのでなければ弾かない）。音は押した操作の中で動かす */
  if (e.isTrusted) void audio.ready();
  pieceChanged();
  if (e.isTrusted) transport.playNew();
});

const V = { wind: WIND.v, dist: DIST.v, tempo: 100 };
const audio = new OrganAudio();
const nowS = () => perfNow() / 1000;

/* ---------- ストップとカプラー ---------- */
const stopBtns = $$<HTMLButtonElement>('button.stop');
function syncStops(): void {
  for (const b of stopBtns) b.setAttribute('aria-pressed', String(on.has(b.dataset.stop as string)));
  for (const b of cdBtns) {
    const d = b.dataset.v as Div,
      n = STOPS.filter((s) => s.div === d && on.has(s.id)).length,
      c = b.querySelector('.cd-n');
    if (c) c.textContent = String(n);
    b.setAttribute('aria-label', `${divOf(d).name}、入っているストップ ${n}`);
  }
}
/* 狭い画面では、ストップを 1 鍵盤ずつ出す */
const cdivs = $('.cdivs');
const cdBtns = $$<HTMLButtonElement>('#p-cd button');
const cd = choice<Div>('cd', (v) => {
  cdivs.dataset.cd = v;
});
cdivs.dataset.cd = cd.value;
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
/** カプラー: 第 2 手鍵盤を第 1 手鍵盤で、第 1・第 2 手鍵盤をペダルで鳴らす（同じ高さ） */
type Coupler = Registration['couplers'][number];
const COUPLERS: readonly Coupler[] = ['II/I', 'I/P', 'II/P'];
const couplers = new Set<Coupler>(
  (() => {
    const v = stored('couplers');
    return Array.isArray(v) ? (v as Coupler[]) : [];
  })().filter((c) => COUPLERS.includes(c)),
);
const cplBtns = $$<HTMLButtonElement>('button.cpl');
function syncCouplers(): void {
  for (const b of cplBtns) b.setAttribute('aria-pressed', String(couplers.has(b.dataset.cpl as Coupler)));
}
/** 鍵盤 d の鍵で鳴る鍵盤（自分と、カプラーでつないだ鍵盤。カプラーはつながない: I/P は II/I を通さない） */
function sourcesOf(d: Div): Div[] {
  if (d === 'I') return couplers.has('II/I') ? ['I', 'II'] : ['I'];
  if (d === 'P')
    return ['P', ...(couplers.has('I/P') ? (['I'] as const) : []), ...(couplers.has('II/P') ? (['II'] as const) : [])];
  return ['II'];
}
/**
 * ストップを入れる・切る。鍵を押している間なら、実際のオルガンのスライダーと同じく、その鍵の管の弁も開く・閉じる
 * （カプラーでつないだ鍵盤の鍵も）。曲の先の音で、弁を開くのがまだ先の鍵は、その時刻に合わせる。
 * at（AudioContext の時刻）を渡すと、その時刻に切り替える（曲の中のレジストレーションの切り替え）
 */
function setStop(id: string, v: boolean, at = 0): void {
  if (v === on.has(id)) return;
  if (v) on.add(id);
  else on.delete(id);
  syncStops();
  const s = stopOf(id),
    now = audio.now() ?? 0;
  for (const h of held.values()) {
    if (!sourcesOf(h.div).includes(s.div)) continue;
    const t = Math.max(at, h.at > now ? h.at : 0);
    if (v) openStop(h, id, t);
    else closeStop(h, id, t);
  }
  syncRanks();
}
/** カプラーを入れる・切る。鍵を押している間なら、つないだ鍵盤の入っているストップの弁も開く・閉じる（at は setStop と同じ） */
function setCoupler(c: Coupler, v: boolean, at = 0): void {
  if (v === couplers.has(c)) return;
  const before = new Map([...held.values()].map((h) => [h, sourcesOf(h.div)] as const));
  if (v) couplers.add(c);
  else couplers.delete(c);
  syncCouplers();
  const now = audio.now() ?? 0;
  for (const [h, was] of before) {
    const t = Math.max(at, h.at > now ? h.at : 0),
      now2 = sourcesOf(h.div);
    for (const st of STOPS) {
      if (!on.has(st.id)) continue;
      const a = was.includes(st.div),
        b = now2.includes(st.div);
      if (!a && b) openStop(h, st.id, t);
      else if (a && !b) closeStop(h, st.id, t);
    }
  }
  syncRanks();
}
/** レジストレーションに切り替える（at は setStop と同じ）。図は切り替え終えてから 1 度だけ描き直す */
function setRegistration(r: Registration, at = 0): void {
  holdRanks = true;
  for (const s of STOPS) setStop(s.id, r.stops.includes(s.id), at);
  for (const c of COUPLERS) setCoupler(c, r.couplers.includes(c), at);
  holdRanks = false;
  syncRanks();
  store('stops', [...on]);
  store('couplers', [...couplers]);
}
/** 計算が間に合わないときの、同時に鳴らす管の数の上限（AudioWorklet が知らせる） */
audio.onBudget = (n) => txt('#pp-load', n ? `計算が重いので管を ${n} 本までにしました` : '');
/** 弁の開いている管のストップのボタンを点ける（AudioWorklet が知らせる） */
audio.onStops = (ids) => {
  for (const b of stopBtns) b.querySelector('.led')?.classList.toggle('on', ids.includes(b.dataset.stop as string));
};

/* ---------- スウェル ---------- */
/* 以前の保存（スライダの swell）は行の保存（p:swell）へ移す */
{
  const v = stored('swell');
  if (typeof v === 'number' && stored('p:swell') === undefined) store('p:swell', v);
  forget('swell');
}
new ParamGroup<'swell'>([SWELL], (v) => audio.setSwell(v.swell / 100));

/* ---------- 押している鍵と弁 ---------- */
/** 押している鍵 1 つ（鍵盤と鍵ごと） */
interface Held {
  div: Div;
  key: number;
  /** 押している数（手と曲の音、曲の中で重なる同じ鍵の音） */
  n: number;
  /** 弁を開いた時刻（AudioContext の時刻。0 ならすぐ） */
  at: number;
  /** 弁を開いた管の番号（ストップ → 列） */
  ids: Map<string, string[]>;
}
const held = new Map<string, Held>();
/**
 * 弁を開いている管（管の番号 → 開けている鍵の数と、弁を開いた時刻）。カプラーで、同じ管を 2 つの鍵盤の鍵が開けることがある
 */
const pipes = new Map<string, { n: number; at: number }>();
/** 手で押している鍵 */
const hand = new Set<string>();
const keyOf = (d: Div, k: number) => `${d}:${k}`;
const splitKey = (s: string): [Div, number] => {
  const i = s.indexOf(':');
  return [s.slice(0, i) as Div, Number(s.slice(i + 1))];
};
/**
 * 押している鍵 h の、ストップ id の管の弁を開く（調律がまだなら開かず、調律が届いたときに開く）。ほかの鍵が開けている管は、
 * 数を足すだけ（こちらのほうが早く開くなら、その時刻にも開く）
 */
function openStop(h: Held, id: string, at: number): void {
  const m = msgsOf(id, h.key);
  if (!m.length || h.ids.has(id)) return;
  h.ids.set(
    id,
    m.map((x) => x.id),
  );
  const send = m.filter((x) => {
    const c = pipes.get(x.id);
    if (!c) {
      pipes.set(x.id, { n: 1, at });
      return true;
    }
    c.n++;
    if (at >= c.at) return false;
    c.at = at;
    return true;
  });
  audio.on(send, at);
}
/** 押している鍵 h の、ストップ id の管の弁を閉じる（ほかの鍵が開けていない管だけ。弁を開く前なら、開いた時刻に） */
function closeStop(h: Held, id: string, at: number): void {
  closePipes(h.ids.get(id) ?? [], at);
  h.ids.delete(id);
}
function closePipes(ids: string[], at: number): void {
  const out: [string, number][] = [];
  for (const x of ids) {
    const c = pipes.get(x);
    if (!c || --c.n > 0) continue;
    pipes.delete(x);
    out.push([x, Math.max(at, c.at)]);
  }
  /* 閉じる時刻ごとにまとめて送る */
  const byAt = new Map<number, string[]>();
  for (const [x, t] of out) byAt.set(t, [...(byAt.get(t) ?? []), x]);
  for (const [t, xs] of byAt) audio.off(xs, t);
}
/** 鍵を押す（at は AudioContext の時刻。0 ならすぐ）。押している数が 0 から 1 になったら、入っているストップの弁を開く */
function keyOn(d: Div, k: number, at: number): void {
  const key = keyOf(d, k),
    cur = held.get(key);
  if (cur) {
    cur.n++;
    return;
  }
  const h: Held = { div: d, key: k, n: 1, at, ids: new Map() },
    src = sourcesOf(d);
  held.set(key, h);
  for (const s of STOPS) if (src.includes(s.div) && on.has(s.id)) openStop(h, s.id, at);
}
/** 鍵を離す。押している数が 0 になったら、押したときに開いた管の弁を閉じる（弁を開く前なら、開いた時刻に閉じる） */
function keyOff(d: Div, k: number, at: number): void {
  const key = keyOf(d, k),
    h = held.get(key);
  if (!h || --h.n > 0) return;
  held.delete(key);
  closePipes([...h.ids.values()].flat(), Math.max(at, h.at));
}

/** 押している鍵の見た目（赤い鍵と、列の管の振動）。手と曲の音で同じ鍵を押していれば数える */
const vis = new Map<string, number>();
function show(d: Div, k: number, down: boolean, t: number): void {
  const key = keyOf(d, k),
    was = vis.get(key) ?? 0,
    c = Math.max(0, was + (down ? 1 : -1));
  if (c) vis.set(key, c);
  else vis.delete(key);
  if (c > 0 === was > 0) return;
  keys.setDown(d, k, c > 0);
  syncRanks(t);
}
/** 押している鍵の見た目をすべて消す */
function clearShow(): void {
  vis.clear();
  keys.clear();
  for (const d of RANK_DIVS) vibrating[d].clear();
}

/* ---------- 図の管の列 ---------- */
const RANK_DIVS = DIVS.map((d) => d.v);
/** 列に描いているストップ */
const shown: Record<Div, string> = { ...chosen };
/** 列で振動を出している鍵 */
const vibrating: Record<Div, Set<number>> = { I: new Set(), II: new Set(), P: new Set() };
/** レジストレーションの切り替えの途中か（図を描き直さない） */
let holdRanks = false;
/** 列の管を描き直す（押している鍵の振動は syncRanks で出し直す） */
function drawRank(d: Div): void {
  const id = shown[d],
    dv = divOf(d),
    geo = [];
  for (let k = dv.lo; k <= dv.hi; k++) geo.push((pipesOf(id, k) ?? []).map(geoOf));
  keys.setRank(d, geo);
  vibrating[d].clear();
}
/**
 * 図を今の状態に合わせる: 列に描くストップを決め直し、振動は押している鍵（カプラーでつないだ鍵盤の鍵も）のうち、
 * 入っているストップの管にだけ出す。t は振動を始める・止める時刻
 */
function syncRanks(t = nowS()): void {
  if (holdRanks) return;
  for (const d of RANK_DIVS) {
    const id = shownStop(d, chosen[d], on);
    if (id !== shown[d]) {
      shown[d] = id;
      drawRank(d);
    }
    keys.setTitle(d, `${stopOf(id).name}・${divOf(d).name}${on.has(id) ? '' : '（ストップは切）'}`, !on.has(id));
    const want = new Set<number>();
    if (on.has(id))
      for (const k of vis.keys()) {
        const [src, key] = splitKey(k);
        if (sourcesOf(src).includes(d)) want.add(key);
      }
    const cur = vibrating[d];
    for (const k of cur)
      if (!want.has(k)) {
        keys.release(d, k, t);
        cur.delete(k);
      }
    for (const k of want)
      if (!cur.has(k)) {
        keys.set(d, k, soundingOf(id, k, t));
        cur.add(k);
      }
  }
  for (const b of drwBtns) {
    const id = b.dataset.v as string,
      d = stopOf(id).div,
      now = shown[d] === id && on.has(id);
    b.setAttribute('aria-pressed', String(chosen[d] === id));
    b.classList.toggle('now', now);
    if (now) b.setAttribute('aria-current', 'true');
    else b.removeAttribute('aria-current');
  }
}
const drwBtns = $$<HTMLButtonElement>('button.drw');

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
  try {
    tuner = new Worker(new URL('./tuner.ts', import.meta.url), { type: 'module' });
  } catch {
    tuner = null;
    txt('#pp-tune', '');
    return;
  }
  /* 列に描くストップと入っているストップを先に調律する */
  const order = [...RANK_DIVS.map((d) => shown[d]), ...on, ...STOPS.map((s) => s.id)].filter(
    (v, i, a) => a.indexOf(v) === i,
  );
  tuner.onmessage = (e: MessageEvent<TuneOut>) => {
    if (gen !== specGen) return;
    const m = e.data;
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
  };
  tuner.postMessage({ spec, fs: audio.fs, stops: order } satisfies TuneIn);
}
/** ストップ id の鍵 k の管（調律がまだなら null） */
const pipesOf = (id: string, k: number): Tuned[] | null => {
  const d = divOf(stopOf(id).div);
  return tuned.get(id)?.[k - d.lo] ?? null;
};
const msgsOf = (id: string, k: number): PipeMsg[] =>
  (pipesOf(id, k) ?? []).map((t) => pipeMsg(t, panOf(stopOf(id), k, t.rank)));

/* ---------- 管と鍵盤 ---------- */
const keys = new Keys($<SVGSVGElement>('#ppd'), {
  onKey: (d, k, down) => (down ? void press(d, k) : lift(d, k)),
  now: nowS,
});
keys.setMode(nv.value);
keys.setExag(Number(ex.value));
keys.setSlow(Number(sl.value));
/* 狭い画面では管を短くする（ページの CSS の狭い画面と同じ幅） */
{
  const narrow = matchMedia('(max-width:559px)');
  keys.setCompact(narrow.matches);
  narrow.addEventListener('change', (e) => keys.setCompact(e.matches));
}
function ppBar(): void {
  $('#sl-row').hidden = nv.value !== 'slow';
  txt('#pp-ex', `×${ex.value}`);
  txt('#pp-tm', nv.value === 'slow' ? `スロー 1/${sl.value}` : '実時間（残像）');
}
/** 鍵 k を押したときの、ストップ id の管の振動 */
function soundingOf(id: string, k: number, t0: number): Sounding[] {
  return (pipesOf(id, k) ?? []).map((t, i) => ({
    slot: i,
    f: t.fMeas,
    amp: t.amp,
    ph: t.ph,
    t0,
    t1: Infinity,
    rise: Math.max(0.005, t.rise / 3),
  }));
}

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

/* ---------- 残響（部屋） ---------- */
function roomView(): void {
  const r = roomOf(room.value),
    off = r.v === 'off',
    a = acoustics(r);
  P1.setOff('dist', off, off ? ROOM_OFF_NOTE : '');
  html('#r-t', off ? '—' : ro(a.t60, 's', 3));
  html('#r-th', off ? '—' : ro(a.t60Hi, 's', 3));
  html('#r-rc', off ? '—' : ro(a.rc, 'm', 3));
  html('#r-dr', off ? '—' : `${minus((20 * Math.log10(V.dist / a.rc)).toFixed(1))}<span class="u">dB</span>`);
  audio.setRoom(reverbSpec(r, V.dist));
}

/* ---------- 計算結果 ---------- */
/** 計算結果の 1 項目。fixed は補足が変わらない文（折り返して全文を見せる） */
const mrow = (dt: string, dd: string, sub = '', fixed = false) =>
  `<div class="m"><dt>${dt}</dt><dd><span>${dd}</span>${sub ? `<span class="m-sub${fixed ? ' static' : ''}">${sub}</span>` : ''}</dd></div>`;
function results(): void {
  const { stop, key } = S.last,
    s = stopOf(stop),
    t = pipesOf(stop, key)?.[0];
  if (!t) {
    html('#res', '');
    return;
  }
  let h = `<div class="m m-main"><dt>鳴る高さ <i>f</i><sub>1</sub></dt><dd><span>${ro(t.fMeas, 'Hz', 5)}</span><span class="m-sub">${s.name}、鍵 ${noteName(key)}（目標 ${fmtR(t.f, 'Hz', 5)}）</span></dd></div>`;
  if (t.kind === 'flue') {
    const v = flueView(t, chestOf(s)),
      fl = v.s;
    h += mrow(
      '管の長さ <i>l</i>',
      ro(fl.l, 'm', 4),
      `内径 ${(fl.d * 1000).toFixed(1)} mm、${fl.stopped ? '閉管' : '開管'}`,
    );
    h += mrow('口の幅 <i>H</i>', ro(fl.H, 'm', 3), `カットアップ ${(fl.W * 1000).toFixed(2)} mm`);
    h += mrow('ジェットの厚さ <i>h</i>', ro(fl.h, 'm', 3), `唇のずれ ${(fl.y0 * 1e6).toFixed(0)} µm`);
    h += mrow('足の圧力', ro(v.pFoot, 'Pa', 3), `風箱の ${plain(fl.toe, 3, true)} 倍`);
    h += mrow('ジェットの速さ <i>U</i><sub>j</sub>', ro(v.Uj, 'm/s', 3));
    h += mrow('走行時間 <i>τ</i>', ro(v.tau, 's', 3), `周期の ${plain(v.tau * t.fMeas, 3, true)} 倍`);
    h += mrow(
      '<i>θ</i> = <i>U</i><sub>j</sub>/<i>fW</i>',
      plain(v.theta, 3, true),
      '大きすぎると上のモードへ跳びます',
      true,
    );
    h += mrow('口の端補正 <i>M</i>', ro(v.M, 'm', 3), `音響的な長さ ${fmtR(v.Lac, 'm', 4)}`);
  } else {
    const v = reedView(t),
      rd = v.s;
    h += mrow(
      '舌の固有振動数 <i>f</i><sub>r</sub>',
      ro(rd.fr, 'Hz', 4),
      `鳴る高さの ${plain(rd.fr / t.fMeas, 3, true)} 倍`,
    );
    h += mrow(
      '共鳴管の長さ <i>L</i>',
      ro(rd.L, 'm', 4),
      `${rd.bore === 'cone' ? '円錐' : '円筒'}、内径 ${(rd.d0 * 1000).toFixed(1)}–${(rd.d1 * 1000).toFixed(1)} mm`,
    );
    h += mrow('共鳴管の第 1 共鳴', ro(v.fRes, 'Hz', 4), `鳴る高さの ${plain(v.fRes / t.fMeas, 3, true)} 倍`);
    h += mrow('閉じる圧力 <i>p</i><sub>c</sub>', ro(v.pc, 'Pa', 3), `風箱の ${plain(v.pc / chestOf(s), 3, true)} 倍`);
    h += mrow('先の開き <i>y</i><sub>0</sub>', ro(rd.y0, 'm', 3), `流れの幅 ${(rd.w * 1000).toFixed(1)} mm、Q ${rd.Q}`);
  }
  h += mrow('立ち上がり', ro(t.rise, 's', 3), '定常の −3 dB まで', true);
  h += mrow('音圧（1 m 先）', ro(t.rms, 'Pa', 3), `${(20 * Math.log10(t.rms / 2e-5)).toFixed(1)} dB SPL`);
  h += mrow(
    '調律のずれ',
    `${plain(1200 * Math.log2(t.fMeas / t.f), 2, true)}<span class="u">セント</span>`,
    '調律のあとの残り',
  );
  html('#res', h);
  txt('#pp-note', `${s.name}  ${noteName(key)}  ${fmtR(t.fMeas, 'Hz', 4)}`);
}

/* ---------- 音の波形（Web Worker で計算） ---------- */
const OUT_S = 2,
  NFFT = 32768;
let out: Float32Array | null = null,
  outFs = 48000,
  spec = new Float32Array(NFFT / 2 + 1),
  jobId = 0,
  worker: Worker | null = null,
  outTimer: ReturnType<typeof setTimeout> | undefined;
const waveBox = $<HTMLDetailsElement>('details.a-wave');
let outDirty = true;
waveBox.addEventListener('toggle', () => {
  if (waveBox.open && outDirty) renderOut();
});
function renderOut(): void {
  clearTimeout(outTimer);
  if (!waveBox.open) {
    outDirty = true;
    return;
  }
  outDirty = false;
  outTimer = setTimeout(() => {
    const p = pipesOf(S.last.stop, S.last.key);
    if (!p) return;
    const j: Job = {
      id: ++jobId,
      pipes: p.map((t) => pipeMsg(t, 0)),
      wind: windDesc(),
      fs: audio.fs,
      dur: OUT_S,
      offAt: 1.6,
    };
    outFs = j.fs;
    if (!worker)
      try {
        worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
        worker.onmessage = (e: MessageEvent<Reply>) => {
          if (e.data.id === jobId) gotOut(e.data.y);
        };
      } catch {
        worker = null;
      }
    worker?.postMessage(j);
  }, 60);
}
function gotOut(y: Float32Array): void {
  out = y;
  /* スペクトラムは定常の部分（0.6 s から） */
  const s0 = Math.round(0.6 * outFs),
    seg = y.subarray(s0, s0 + NFFT),
    px = new Float32Array(NFFT / 2 + 1);
  spectra(seg, seg, NFFT, 'bh', px, new Float32Array(NFFT / 2 + 1));
  spec = px;
  drawOut();
}
let outCur: number | null = null;
function drawOut(): void {
  if (!out) return;
  if (ov.value === 'yt') {
    const w = wavePlot(out, outFs, Number(span.value));
    $('#w-t1').setAttribute('d', w.d);
    html('#w-axes', w.axes);
    txt('#w-vd', `${plain(w.vd, 3)} Pa`);
    txt('#w-hd', fmt(w.hd, 's', 3));
    let pk = 0;
    for (const v of out) pk = Math.max(pk, Math.abs(v));
    txt('#w-st', `PEAK ${fmtR(pk, 'Pa', 3)}`);
  } else {
    const fm = Number(fmax.value),
      s = specPlot(spec, outFs, NFFT, fm);
    $('#s-t1').setAttribute('d', s.d);
    html('#s-axes', s.axes);
    txt('#s-x', `0–${fmt(fm, 'Hz', 3)}`);
  }
  outCursor();
}
function showOut(): void {
  $('#v-yt').hidden = ov.value !== 'yt';
  $('#v-sp').hidden = ov.value !== 'sp';
  outCur = null;
  drawOut();
}
function outCursor(): void {
  const sp = ov.value === 'sp',
    id = sp ? 's' : 'w',
    x = outCur;
  $(`#${sp ? 'w' : 's'}-cur`).setAttribute('d', '');
  if (x === null || !out) {
    $(`#${id}-cur`).setAttribute('d', '');
    txt(`#${id}-rd`, '');
    return;
  }
  if (sp) {
    const fm = Number(fmax.value),
      km = Math.round((fm / outFs) * NFFT),
      c = Math.round((x / SW) * km);
    let b = c;
    for (let i = Math.max(1, c - 6); i <= Math.min(km, c + 6); i++) if (spec[i] > spec[b]) b = i;
    const f = (b / NFFT) * outFs,
      f1 = pipesOf(S.last.stop, S.last.key)?.[0]?.fMeas ?? 0,
      h = f1 ? f / f1 : 0,
      xb = (b / km) * SW;
    $('#s-cur').setAttribute('d', `M${xb.toFixed(1)} 0V${OH}`);
    txt(
      '#s-rd',
      `f ${fmtR(f, 'Hz', 4)}${h > 0.5 ? `（${plain(h, 4, true)} 倍）` : ''}   CH1 ${minus(toDb(spec[b]).toFixed(1))} dB`,
    );
  } else {
    const n = Math.round(Number(span.value) * outFs),
      i = Math.min(out.length - 1, Math.round((x / SW) * n));
    $('#w-cur').setAttribute('d', `M${x.toFixed(1)} 0V${OH}`);
    txt(
      '#w-rd',
      `t ${i ? fmtR(i / outFs, 's', 4) : '0'}   CH1 ${out[i] >= 0 ? '+' : '−'}${fmtR(Math.abs(out[i]), 'Pa', 4)}`,
    );
  }
}
function cursor(svg: SVGSVGElement, h: number, fn: (x: number | null) => void): void {
  svg.addEventListener('pointermove', (e) => {
    const m = svg.getScreenCTM();
    if (!m) return;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    fn(p.x >= 0 && p.x <= SW && p.y >= 0 && p.y <= h ? p.x : null);
  });
  svg.addEventListener('pointerleave', () => fn(null));
}
for (const id of ['#w-svg', '#s-svg'])
  cursor($<SVGSVGElement>(id), OH, (x) => {
    outCur = x;
    outCursor();
  });

/* ---------- 鍵盤 ---------- */
const NO_SOUND = '音を出せませんでした';
const sndMsg = (s: string) => txt('#snd-msg', s);
/** 鍵盤 d の鍵 k を手で押す（曲の演奏中も、一時停止の間も弾ける） */
async function press(d: Div, k: number): Promise<void> {
  const key = keyOf(d, k);
  if (hand.has(key)) return;
  hand.add(key);
  show(d, k, true, nowS());
  const ok = await audio.ready();
  sndMsg(ok ? '' : NO_SOUND);
  /* 音を出せないか、準備の間に離した */
  if (!ok || !hand.has(key)) return;
  if (audio.fs !== tunedFs) retune();
  audio.setWind(windDesc());
  keyOn(d, k, 0);
  txt('#pp-live', `${divOf(d).short} ${noteName(k)}`);
  if (on.has(shown[d])) {
    S.last = { stop: shown[d], key: k };
    results();
    renderOut();
  }
}
function lift(d: Div, k: number): void {
  const key = keyOf(d, k);
  if (!hand.delete(key)) return;
  show(d, k, false, nowS());
  keyOff(d, k, 0);
}

/* ---------- MIDI ---------- */
/* 選んだ鍵盤に入れる（ベロシティは使わない）。押している間に鍵盤を選び直しても、押した鍵盤で離す */
const md = choice<Div>('md', () => {});
const midiDiv = new Map<number, Div>();
const midiBox = new MidiBox(
  {
    on: (n, vel) => {
      const d = md.value,
        dv = divOf(d);
      midiBox.show(noteName(n), vel, '');
      if (n < dv.lo || n > dv.hi || midiDiv.has(n)) return;
      midiDiv.set(n, d);
      void press(d, n);
    },
    off: (n) => {
      const d = midiDiv.get(n);
      if (!d) return;
      midiDiv.delete(n);
      lift(d, n);
    },
  },
  { ready: () => audio.ready() },
);

/* テンポと音量（演奏中も効く） */
movePlayStore();
new ParamGroup<PlayKey>([TEMPO, outVol(VOL0)], (v, k) => {
  V.tempo = v.tempo;
  audio.vol(v.vol);
  /* 生成時の 1 回目（k なし）は、演奏の操作を作る前 */
  if (k) transport.refresh();
});
/*
 * 消音: すべての弁を閉じる。演奏は続け、鳴っている曲の音は離したことにする。止めたときに消えた先の予約は、
 * 今から先の出来事として予約し直す（レジストレーションも、その位置のものに戻してから）
 */
$('#muteBtn').addEventListener('click', () => {
  audio.stop();
  held.clear();
  pipes.clear();
  hand.clear();
  clearShow();
  const p = PL,
    an = audio.now();
  if (!p || an === null) return;
  for (const x of p.down) {
    x.st = 2;
    x.vis = 2;
  }
  p.down.clear();
  while (p.i > 0 && atOf(p, p.ev[p.i - 1].b) >= an) {
    const e = p.ev[--p.i];
    if (e.type === 'on') {
      e.n.st = 0;
      e.n.vis = 0;
    } else if (e.type === 'off') {
      e.n.st = 2;
      e.n.vis = 2;
    }
  }
  setRegistration(regAt(p.piece, p.ev, p.i));
  p.until = an;
  tick();
});
/**
 * リリース: いま押しているすべての鍵（手でも曲でも、すべての鍵盤）から手を離し、すべての弁を閉じる（管は自然に鳴り止む）。
 * 演奏は止めず、まだ鳴り始めていない曲の音は予定どおり鳴らす。離した曲の音は、あとで離す予定が来ても何もしない
 */
$('#relBtn').addEventListener('click', () => {
  const now = audio.now() ?? 0,
    t = nowS();
  for (const key of hand) {
    const [d, k] = splitKey(key);
    show(d, k, false, t);
  }
  hand.clear();
  const p = PL,
    ahead: Note[] = [];
  if (p)
    for (const x of p.down) {
      if (x.at > now) {
        ahead.push(x);
        continue;
      }
      p.down.delete(x);
      x.st = 2;
      if (x.vis === 1) show(x.div, x.key, false, t);
      x.vis = 2;
    }
  for (const [key, h] of held) if (h.at <= now) held.delete(key);
  audio.release();
  /* 弁を数え直す: まだ先の鍵の弁を、その時刻に開き直す */
  pipes.clear();
  for (const h of held.values()) {
    const ids = [...h.ids.keys()];
    h.ids.clear();
    for (const id of ids) openStop(h, id, h.at);
  }
  /* 鳴り始めた鍵とまとめて数えていた、まだ先の曲の音は押し直す */
  for (const x of ahead) if (!held.has(keyOf(x.div, x.key))) keyOn(x.div, x.key, x.at);
});

/* ---------- 演奏 ---------- */
/** 曲の音 1 つ。st は 0 = まだ・1 = 押している・2 = 離した、vis は図の鍵の印（0 = まだ・1 = 出している・2 = 消した） */
interface Note {
  key: number;
  div: Div;
  /** 弁を開いた時刻（AudioContext の時刻） */
  at: number;
  st: 0 | 1 | 2;
  vis: 0 | 1 | 2;
}
type Ev = { b: number; type: 'on' | 'off'; n: Note } | { b: number; type: 'reg'; reg: number };
interface Play {
  ev: Ev[];
  i: number;
  tm: TempoMap;
  at0: number;
  tau0: number;
  spb: number;
  /** 予約を済ませた先の AudioContext の時刻 */
  until: number;
  last: number;
  timer: ReturnType<typeof setInterval>;
  piece: Piece;
  /** 予約した時点で押している曲の音 */
  down: Set<Note>;
}
let PL: Play | null = null;
const cache = new Map<string, PieceData>();
const spbOf = (pc: Piece) => 60 / (pc.bpm * (V.tempo / 100));
/** 曲の出来事（音の始まりと終わり、レジストレーションの切り替え）。同じ拍では 終わり → 切り替え → 始まり の順 */
function eventsOf(pc: Piece, notes: ScoreNote[], reg: readonly (readonly [number, number])[] = []): Ev[] {
  const ev: Ev[] = [],
    marks = reg.filter(([, r]) => pc.regs?.[r]).sort((a, b) => a[0] - b[0]);
  for (const [b, r] of marks) ev.push({ b, type: 'reg', reg: r });
  /* 譜表を弾く鍵盤は、音の始まりで入っているレジストレーションのもの（鍵盤の指定がなければ曲のもの） */
  const handsAt = (t: number) => {
    let h = pc.hands;
    for (const [b, r] of marks) if (b <= t) h = pc.regs?.[r]?.hands ?? pc.hands;
    return h;
  };
  for (const x of notes) {
    const n: Note = { key: x.n, div: handsAt(x.t)[x.h] ?? 'I', at: 0, st: 0, vis: 0 };
    ev.push({ b: x.t, type: 'on', n });
    /* 同じ鍵を続けて弾くときに弁が閉じる間をあける */
    ev.push({ b: x.t + Math.max(x.d * 0.95, x.d - 0.06), type: 'off', n });
  }
  return ev.sort(byBeat);
}
const rank = { off: 0, reg: 1, on: 2 };
/** 拍の順。同じ拍では 終わり → 切り替え → 始まり の順 */
const byBeat = (a: Ev, b: Ev) => a.b - b.b || rank[a.type] - rank[b.type];
/** 拍 b の AudioContext の時刻 */
const atOf = (p: Play, b: number) => p.at0 + (p.tm.tau(b) - p.tau0) * p.spb;
const endOf = (d: PieceData) => Math.max(...d.notes.map((x) => x.t + x.d));
const firstOf = (d: PieceData) => Math.min(...d.notes.map((x) => x.t));
const tempoOf = (pc: Piece, d: PieceData) => new TempoMap(pc.tempoMap.length ? pc.tempoMap : d.tempo);
/** 出来事の列の i 番目の前で入っているレジストレーション（切り替えがまだなら曲の始めのもの） */
function regAt(pc: Piece, ev: Ev[], i: number): Registration {
  for (let j = i - 1; j >= 0; j--) {
    const e = ev[j];
    if (e.type === 'reg') return pc.regs?.[e.reg] ?? pc;
  }
  return pc;
}
/** 曲を読み込む（読み込んだ曲は覚えておく。読めなければ null） */
async function loadPiece(pc: Piece): Promise<PieceData | null> {
  let data = cache.get(pc.v);
  if (!data) {
    try {
      data = await pc.load();
    } catch {
      return null;
    }
    cache.set(pc.v, data);
  }
  return data;
}
/** 曲の小節（拍子の変化に従う）。時間は、演奏と同じく最初の音の前の無音を飛ばして数える */
function lineOf(pc: Piece, d: PieceData): Line {
  const tm = tempoOf(pc, d),
    t0 = tm.tau(firstOf(d)),
    end = endOf(d);
  return tableLine({
    starts: barStarts(d.meter ?? [[0, pc.bar]], pc.pickup, end),
    end,
    sec: (b) => (Math.max(0, tm.tau(b) - t0) * 60) / pc.bpm,
  });
}
/** 選んだ曲を読み込んで、演奏の位置の欄に小節を描く */
async function showLine(): Promise<void> {
  const pc = curPiece();
  transport.setLine(null);
  if (!pc) return;
  const d = await loadPiece(pc);
  if (piece.value !== pc.v) return;
  if (d) transport.setLine(lineOf(pc, d));
  else sndMsg('曲を読み込めませんでした');
}
function syncPlay(): void {
  transport.sync();
}
/**
 * 途中から弾くときに、弾き始める拍より前でも含める音の拍。演奏の記録（BWV 565）では、小節の頭の音が少し早く弾かれていることがある
 * （楽譜から変換した曲では、小節の頭の直前の短い音も 1/16 拍以上前にある）
 */
const EARLY = 0.05;
/** 拍 b0 から演奏する */
async function startPiece(b0: number): Promise<void> {
  const ok = await audio.ready();
  if (!ok) {
    sndMsg(NO_SOUND);
    return;
  }
  const pc = curPiece();
  if (!pc) {
    sndMsg(NO_PART);
    return;
  }
  sndMsg('');
  if (audio.fs !== tunedFs) retune();
  const data = await loadPiece(pc);
  if (!data) {
    sndMsg('曲を読み込めませんでした');
    return;
  }
  if (PL || piece.value !== pc.v) return;
  /*
   * 途中から弾くときは、その拍より前の出来事を飛ばし、レジストレーションはその時点のものにする。その拍で伸ばしている音
   * （前に始まり、まだ終わらない音）は、その拍で弾き直す。曲の頭からなら、最初の音の前の無音は飛ばす
   * （演奏の記録は、始めに数秒の間があることがある）
   */
  const all = eventsOf(pc, data.notes, data.reg),
    i0 = all.findIndex((e) => e.b >= b0 - EARLY),
    i = i0 < 0 ? all.length : i0,
    rest = all.slice(i),
    ends = new Map<Note, number>(),
    now = audio.now() ?? 0,
    tm = tempoOf(pc, data);
  for (const e of rest) if (e.type === 'off') ends.set(e.n, e.b);
  for (const e of all.slice(0, i)) if (e.type === 'on' && (ends.get(e.n) ?? 0) > b0 + 1e-6) rest.push({ ...e, b: b0 });
  /* 飛ばした出来事も残す（消音でレジストレーションを戻すときに、前の切り替えを探す） */
  const ev = [...all.slice(0, i), ...rest.sort(byBeat)];
  setRegistration(regAt(pc, ev, i));
  audio.setWind(windDesc());
  PL = {
    ev,
    i,
    tm,
    at0: now + 0.3,
    tau0: tm.tau(Math.max(b0, firstOf(data))),
    spb: spbOf(pc),
    until: now + AHEAD,
    last: endOf(data),
    timer: setInterval(tick, 40),
    piece: pc,
    down: new Set(),
  };
  syncPlay();
  tick();
}
function stopPiece(): void {
  if (!PL) return;
  clearInterval(PL.timer);
  PL = null;
  audio.stop();
  held.clear();
  pipes.clear();
  hand.clear();
  clearShow();
  syncPlay();
}
/** 一時停止: 演奏を止めて、すべての弁を閉じる（管は自然に鳴り止み、その間も手で弾ける）。止めた拍を返す */
function pausePiece(): number {
  const p = PL;
  if (!p) return 0;
  const beat = Math.min(p.last, beatOf(p, audio.now() ?? p.at0));
  stopPiece();
  return beat;
}
/** AudioContext の時刻 an での曲の拍（鳴り始める前は、弾き始める位置） */
const beatOf = (p: Play, an: number) => p.tm.beat(p.tau0 + Math.max(0, an - p.at0) / p.spb);
const later = (t: number, fn: () => void) => setTimeout(fn, Math.max(0, (t - nowS()) * 1000));
const AHEAD = 0.4;
function tick(): void {
  const p = PL;
  if (!p) return;
  const an = audio.now();
  if (an === null) return;
  /* 画面が隠れている間は、タイマが間引かれるぶん先まで予約する */
  const ahead = lookahead(AHEAD);
  /* タイマが止まっていた間（スリープ、重い処理）に過ぎた分は、後ろへずらして続きから弾く（遅れた音をまとめて鳴らさない） */
  if (an > p.until) p.at0 += an - p.until;
  p.until = Math.max(p.until, an + ahead);
  const spb = spbOf(p.piece);
  if (spb !== p.spb) {
    p.tau0 += Math.max(0, an - p.at0) / p.spb;
    p.at0 = Math.max(an, p.at0);
    p.spb = spb;
  }
  const toPerf = (a: number) => nowS() + (a - an);
  while (p.i < p.ev.length && atOf(p, p.ev[p.i].b) < an + ahead) {
    const e = p.ev[p.i++],
      at = Math.max(an, atOf(p, e.b)),
      tp = toPerf(at);
    /* レジストレーションの切り替え: 押している鍵の管も、その時刻に開け閉めする */
    if (e.type === 'reg') {
      const r = p.piece.regs?.[e.reg];
      if (r) setRegistration(r, at);
      continue;
    }
    const x = e.n;
    if (e.type === 'on') {
      x.st = 1;
      x.at = at;
      p.down.add(x);
      keyOn(x.div, x.key, at);
      later(tp, () => {
        if (PL !== p || x.vis) return;
        x.vis = 1;
        show(x.div, x.key, true, tp);
      });
    } else {
      /* リリースで離した音は何もしない */
      if (x.st !== 1) continue;
      x.st = 2;
      p.down.delete(x);
      keyOff(x.div, x.key, at);
      later(tp, () => {
        if (PL !== p || x.vis !== 1) return;
        x.vis = 2;
        show(x.div, x.key, false, tp);
      });
    }
  }
  /* 鳴り始める前（予約の 0.3 秒）は、弾き始める位置に置く */
  const beat = beatOf(p, an);
  transport.setPos(Math.min(beat, p.last));
  if (p.i >= p.ev.length && beat > p.last + 3) {
    clearInterval(p.timer);
    PL = null;
    transport.stopped(true);
    syncPlay();
  }
}
const transport = new Transport({
  active: () => !!PL,
  start: startPiece,
  stop: stopPiece,
  pause: pausePiece,
  tempo: () => V.tempo,
});
autoPause(audio, { pause: () => transport.pause(), hidden: tick });

/* ---------- 起動 ---------- */
syncStops();
syncCouplers();
ppBar();
showOut();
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
