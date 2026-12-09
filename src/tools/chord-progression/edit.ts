/**
 * コード進行の編集: 和音を足す・移す・選ぶ・消す・移調する操作と、変えたあとの描き直しと保存、小窓の操作
 */

import { cueTo, preview } from './play';
import { keyAt, nearestPlace, newId, type Place, type SChord, triadOf } from './song';
import { curK, isPlaying, player, recompute, remember, S, saveCurrent } from './state';
import { md, QUALS, type Qual } from './theory';
import { draw, mapw, modKey, posText, showEd } from './view';

/** 選んだ和音の後ろ（なければ最後）に三角形の和音を足す */
export function addAt(p: Place, after: number | null): number {
  const t = triadOf(p),
    ix = after === null ? S.song.chords.length : after + 1,
    c: SChord = { id: newId(), r: t.r, q: t.q, b: 0, at: p, mod: null };
  S.song.chords.splice(ix, 0, c);
  return ix;
}
/** 和音を別の三角形へ移す。長短の系統が同じなら 7 などの種類はそのまま */
export function moveTo(c: SChord, p: Place): void {
  const t = triadOf(p),
    fam = QUALS[c.q].b;
  c.r = t.r;
  if (t.q === 'M' ? fam !== 'M' : fam === 'M') c.q = t.q;
  c.at = p;
}
/** 和音を選ぶ。小窓は道の点か駅を押したときだけ開き、同じ和音をもう一度押すと閉じる */
export function pick(k: number): void {
  if (S.sel === k && S.edOpen) S.edOpen = false;
  else {
    S.sel = k;
    S.edOpen = true;
    cueTo(k);
    preview(k);
  }
  draw();
  showEd();
}

mapw.addEventListener('click', (ev) => {
  const b = (ev.target as Element).closest<HTMLElement>('#cp-ed [data-a]');
  if (!b || S.sel === null) return;
  const k = S.sel,
    c = S.song.chords[k],
    a = b.dataset.a,
    v = b.dataset.v ?? '';
  if (a === 'tab') {
    S.edTab = S.edTab === v ? null : (v as typeof S.edTab);
    return showEd();
  }
  if (a === 'close') {
    S.edOpen = false;
    return showEd();
  }
  if (a === 'aud') return preview(k);
  if (a === 'del') {
    remember();
    S.song.chords.splice(k, 1);
    S.sel = k > 0 ? k - 1 : S.song.chords.length ? 0 : null;
    S.edOpen = false;
  } else if (a === 'q') {
    remember();
    const q = v as Qual,
      flip = QUALS[q].b !== QUALS[c.q].b;
    c.q = q;
    /* 長短が変わったら、同じ根音の向きの違う三角形へ移す */
    if (flip) c.at = nearestPlace(c.r, q, c.at);
    changed();
    return preview(k);
  } else if (a === 'b') {
    remember();
    c.b = Number(v);
  } else if (a === 'mod') {
    remember();
    c.mod = v ? modKey(k > 0 ? keyAt(S.song, k - 1) : S.song.key, v) : null;
  }
  changed();
});

/** 曲全体を n 半音移す。地図の上は、前の和音に近い三角形へ置き直す */
export function transpose(n: number): void {
  if (!n) return;
  S.song.key = { ...S.song.key, t: md(S.song.key.t + n) };
  let prev: Place | null = null;
  for (const c of S.song.chords) {
    c.r = md(c.r + n);
    if (c.mod) c.mod = { ...c.mod, t: md(c.mod.t + n) };
    c.at = nearestPlace(c.r, c.q, prev);
    prev = c.at;
  }
}

export function changed(): void {
  recompute();
  S.dirty = true;
  saveCurrent();
  player.resync();
  draw();
  showEd();
  posText(isPlaying() ? Math.max(0, curK()) : (S.sel ?? S.cue));
}
