/**
 * コード進行のページの描き分け: 地図と緊張のレールの絵、選んだ和音の小窓、MIDI ファイルのパートの表。
 * 絵と、絵の元の要素（canvas・パートの表）を持つ。押された操作の受け付けは pointer.ts・edit.ts・midi.ts が持つ
 */

import { $, esc, setText } from '@lib/ui/dom';
import { Coaster, type CoasterState } from './coaster';
import { ICON } from './icons';
import { type MapState, MapView } from './map';
import { partIcon, soundingAt, voiceName } from './midi-play';
import { keyAt, LENGTHS } from './song';
import { barAt, cueStart, curK, hereBeat, isPlaying, nextOf, playing, S } from './state';
import { chordName, type Key, keyName, md, QUAL_ORDER, roman } from './theory';

/** 位置の表示: 小節と k 番目の和音の度数。MIDI ファイルは和音が複数の小節にまたがるので、今いる拍の小節 */
export function posText(k: number): void {
  const e = S.entries[k],
    t = e ? `${S.M ? barAt(hereBeat()) : e.bar} 小節 · ${roman(e.ch, e.key)}` : '–';
  setText('#cp-pos', t);
}

/* ---------- 地図 ---------- */
export const mapCv = $<HTMLCanvasElement>('#cp-map');
export const mapView = new MapView(mapCv);
export const mapw = $('#cp-mapw');
export const mapState = (): MapState => {
  const k = playing();
  return {
    song: S.song,
    entries: S.entries,
    sel: S.sel,
    play: k,
    next: nextOf(k),
    drag: S.ndrag?.moved ? { k: S.ndrag.k, at: S.ndrag.at } : null,
    age: S.age,
    hover: S.hover,
    ...(S.M ? { next: -1, prev: k - 1, lit: S.lit, bar: S.entries[k] ? barAt(hereBeat()) : undefined } : {}),
  };
};
export const local = (ev: PointerEvent, el: HTMLElement): [number, number] => {
  const r = el.getBoundingClientRect();
  return [ev.clientX - r.left, ev.clientY - r.top];
};

/* ---------- 緊張のレール ---------- */
export const rcCv = $<HTMLCanvasElement>('#cp-rc');
export const coaster = new Coaster(rcCv);
/** 止まっている間のトロッコは、次に弾き始める和音の先頭に置く。MIDI ファイルで小節を移した後は、その小節の先頭 */
export const coasterState = (): CoasterState => ({
  entries: S.entries,
  beats: S.beats,
  sel: S.sel,
  play: S.M ? (isPlaying() ? curK() : -1) : playing(),
  cart: S.cartBeat ?? cueStart(),
  playing: isPlaying(),
  loop: S.loop,
  caret: S.rdrag?.moved ? S.rdrag.cx : null,
});

/* ---------- 選んだ和音の小窓 ---------- */
const NEAR_KEYS: [string, string][] = [
  ['', 'そのまま'],
  ['h1', '半音上'],
  ['w1', '全音上'],
  ['dom', '属調'],
  ['sub', '下属調'],
  ['rel', '平行調'],
  ['par', '同主調'],
];
export function modKey(prev: Key, v: string): Key {
  const to: Record<string, [number, Key['m']]> = {
    dom: [7, prev.m],
    sub: [5, prev.m],
    h1: [1, prev.m],
    w1: [2, prev.m],
    rel: prev.m === 'maj' ? [9, 'min'] : [3, 'maj'],
    par: [0, prev.m === 'maj' ? 'min' : 'maj'],
  };
  const [dt, m] = to[v];
  return { t: md(prev.t + dt), m };
}
const iconBtn = (a: string, icon: string, name: string) =>
  `<button type="button" class="cp-pi" data-a="${a}" title="${name}" aria-label="${name}">${icon}</button>`;
export const chipRow = (lb: string, a: string, opts: readonly (readonly [string | number, string])[], cur: unknown) =>
  `<div class="cp-er">${lb ? `<span class="cp-el">${lb}</span>` : ''}<div class="chips">${opts
    .map(
      ([v, t]) =>
        `<button type="button" class="chip" data-a="${a}" data-v="${v}" aria-pressed="${String(v) === String(cur)}">${t}</button>`,
    )
    .join('')}</div></div>`;
const lenName = (b: number) => (b === 0 ? `1 小節（${S.song.meter} 拍）` : `${b} 拍`);
export function showEd(): void {
  let ed = document.getElementById('cp-ed');
  const k = S.sel,
    e = k === null ? undefined : S.entries[k];
  if (!S.edOpen || k === null || !e || S.M) {
    ed?.remove();
    return;
  }
  if (!ed) {
    ed = document.createElement('div');
    ed.id = 'cp-ed';
    ed.className = 'cp-ed';
    ed.setAttribute('role', 'dialog');
    ed.setAttribute('aria-label', '選んだ和音');
    mapw.appendChild(ed);
  }
  const c = e.c,
    prevKey = k > 0 ? keyAt(S.song, k - 1) : S.song.key,
    modV = c.mod
      ? (NEAR_KEYS.find(([v]) => v && modKey(prevKey, v).t === c.mod?.t && modKey(prevKey, v).m === c.mod?.m)?.[0] ??
        'x')
      : '',
    tab = (v: 'q' | 'b' | 'mod', lb: string, cur: string) =>
      `<button type="button" class="cp-et" data-a="tab" data-v="${v}" aria-expanded="${S.edTab === v}"><span>${lb}</span>${cur}<i aria-hidden="true">▾</i></button>`;
  const body =
    S.edTab === 'q'
      ? chipRow(
          '',
          'q',
          QUAL_ORDER.map((q) => [q, chordName({ ...e.ch, q }, e.key)]),
          c.q,
        )
      : S.edTab === 'b'
        ? chipRow(
            '',
            'b',
            LENGTHS.map((b) => [b, lenName(b)]),
            c.b,
          )
        : S.edTab === 'mod'
          ? chipRow('', 'mod', NEAR_KEYS, modV)
          : '';
  ed.innerHTML = `<div class="cp-eh"><b>${k + 1}</b>${tab('q', '種類', chordName(e.ch, e.key))}${tab('b', '長さ', lenName(c.b))}${tab('mod', '転調', c.mod ? `→ ${keyName(c.mod)}` : 'なし')}${iconBtn('aud', ICON.aud, '試聴')}${iconBtn('del', ICON.del, '削除')}<button type="button" class="cp-ex" data-a="close" aria-label="閉じる" title="閉じる">×</button></div>${body}`;
  /*
   * 番号の周りの和音を隠さないように、地図の上端か下端に寄せる（番号が下半分なら上端、上半分なら下端）。
   * 左右は番号に近づけるが、上端では左上の演奏の操作と調のボタンを、下端では右下の緊張の図を避ける。
   * 位置は外側の要素（mapw）からの値。狭い画面では小窓を地図の下に並べるので（CSS で static）、この値は使われない
   */
  const st = mapState(),
    wr = mapw.getBoundingClientRect(),
    rel = (el: Element) => {
      const r = el.getBoundingClientRect();
      return { l: r.left - wr.left, r: r.right - wr.left, t: r.top - wr.top, b: r.bottom - wr.top };
    },
    cv = rel(mapCv),
    [px, py] = mapView.nodePos(st, k),
    nx = px + cv.l,
    ny = py + cv.t,
    w = ed.offsetWidth,
    h = ed.offsetHeight,
    mw = mapw.clientWidth,
    atTop = ny > cv.t + (cv.b - cv.t) / 2;
  let lo = 8,
    hi = mw - w - 8;
  if (atTop) for (const el of [$('.cp-tools'), $('.cp-meta')]) lo = Math.max(lo, rel(el).r + 8);
  else {
    const rc = $('#cp-rcw');
    if (!rc.classList.contains('below')) hi = Math.min(hi, rel(rc).l - w - 8);
  }
  const left = hi >= lo ? Math.max(lo, Math.min(hi, nx - w / 2)) : Math.max(8, Math.min(mw - w - 8, nx - w / 2));
  ed.style.left = `${left}px`;
  ed.style.top = `${atTop ? cv.t + 8 : Math.max(cv.t + 8, cv.b - h - 8)}px`;
}

/* ---------- 描画 ---------- */
export const keyBtn = $<HTMLButtonElement>('#cp-key');
export function draw(): void {
  mapView.draw(mapState());
  coaster.draw(coasterState());
  keyBtn.textContent = keyName(S.M ? (S.entries[playing()]?.key ?? S.song.key) : S.song.key);
}
/** 狭い画面で地図を横にスクロールしているとき、k 番目の和音（なければ最後）が見えるようにする */
export function reveal(k: number | null): void {
  const sc = $('#cp-mapsc'),
    n = S.song.chords.length;
  if (sc.scrollWidth <= sc.clientWidth || !n) return;
  const [x] = mapView.nodePos(mapState(), Math.min(k ?? n - 1, n - 1)),
    m = 60;
  if (x < sc.scrollLeft + m || x > sc.scrollLeft + sc.clientWidth - m) sc.scrollLeft = x - sc.clientWidth / 2;
}

/* ---------- MIDI ファイルのパートの表 ---------- */
export const plistEl = $('#cp-plist');
export const srcEl = $('#cp-src');
/** 音域の図の範囲（ピアノの 88 鍵） */
const LO = 21,
  HI = 108;
/**
 * パートの表: アイコン・パート・音色・音域・解析に使うか・ミュート。
 * バンドのときは、バンドが代わりに弾くパート（解析に使ったパートと打楽器）を薄くする
 */
export function renderParts(): void {
  if (!S.M) return;
  const { m, use, mute, band, prog } = S.M,
    pc = (n: number) => ((Math.max(LO, Math.min(HI, n)) - LO) / (HI - LO)) * 100,
    last = use.size === 1;
  plistEl.innerHTML = `<div class="cp-ph" aria-hidden="true"><span></span><span>パート</span><span>音色</span><span>音域</span><span>解析</span><span>音</span></div>${m.parts
    .map((p) => {
      const on = use.has(p.id),
        mu = mute.has(p.id),
        by = band && (p.drum || on),
        voice = voiceName(p.drum, prog.get(p.id) ?? 0),
        dis = p.drum || (on && last);
      return `<div class="cp-pl${mu ? ' mu' : ''}${by ? ' by' : ''}" data-p="${esc(p.id)}"><span class="cp-pi">${partIcon(p.drum, prog.get(p.id) ?? 0)}</span><span class="cp-pn">${esc(p.name)}</span><span class="cp-pg">${esc(voice === p.name ? '' : voice)}</span><span class="cp-rng" aria-hidden="true"><i style="left:${pc(p.lo)}%;width:${Math.max(1.5, pc(p.hi) - pc(p.lo))}%"></i></span><span class="cp-pu"><input type="checkbox" data-a="use"${on ? ' checked' : ''}${dis ? ' disabled' : ''} aria-label="${esc(`${p.name}を解析に使う`)}"${p.drum ? ' title="打楽器は解析に使いません"' : ''} /></span><button type="button" class="cp-pm" data-a="mute" aria-pressed="${mu}" aria-label="${esc(`${p.name}をミュート`)}" title="${mu ? 'ミュートを解除' : 'ミュート'}">${mu ? ICON.mute : ICON.aud}</button></div>`;
    })
    .join('')}`;
}
/** 鳴っているパートの行に色を付ける */
export function hitParts(b: number | null): void {
  if (!S.M) return;
  for (const row of plistEl.querySelectorAll<HTMLElement>('.cp-pl')) {
    const notes = S.M.m.notes.get(row.dataset.p ?? ''),
      on =
        b !== null &&
        !!notes &&
        !S.M.mute.has(row.dataset.p ?? '') &&
        !row.classList.contains('by') &&
        soundingAt(notes, b);
    if (row.classList.contains('hit') !== on) row.classList.toggle('hit', on);
  }
}
