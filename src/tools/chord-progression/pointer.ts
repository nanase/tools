/**
 * 地図と緊張のレールを押す・なぞる・ドラッグする操作の受け付け
 */

import { addAt, changed, moveTo, pick } from './edit';
import { cueTo, preview } from './play';
import { closePops } from './pops';
import { type Place, samePlace } from './song';
import { isPlaying, remember, S } from './state';
import { coaster, coasterState, draw, local, mapCv, mapState, mapView, rcCv, reveal, showEd } from './view';

let drawing: { last: Place } | null = null;
mapCv.addEventListener('pointerdown', (ev) => {
  if (ev.button > 0) return;
  /* 調や曲の小窓が開いていれば、地図を押しても和音は足さずに閉じるだけ */
  if (closePops() || S.M) return;
  const [x, y] = local(ev, mapCv),
    k = mapView.nodeAt(mapState(), x, y);
  if (k >= 0) {
    S.ndrag = { k, x0: x, y0: y, moved: false, at: null };
    mapCv.setPointerCapture(ev.pointerId);
    return;
  }
  const p = mapView.hit(x, y);
  if (!p) return;
  remember();
  S.sel = addAt(p, S.sel);
  S.edOpen = false;
  changed();
  preview(S.sel);
  /* マウスとペンはなぞると続けて足す（タッチはスクロールのため押すだけ） */
  if (ev.pointerType !== 'touch') {
    drawing = { last: p };
    mapCv.setPointerCapture(ev.pointerId);
  }
});
mapCv.addEventListener('pointermove', (ev) => {
  const [x, y] = local(ev, mapCv),
    p = mapView.hit(x, y);
  if (S.ndrag) {
    if (!S.ndrag.moved && Math.hypot(x - S.ndrag.x0, y - S.ndrag.y0) > 6) {
      S.ndrag.moved = true;
      S.edOpen = false;
      showEd();
    }
    if (S.ndrag.moved && !(p && S.ndrag.at && samePlace(p, S.ndrag.at))) {
      S.ndrag.at = p;
      draw();
    }
    return;
  }
  if (drawing && p && !samePlace(p, drawing.last)) {
    drawing.last = p;
    S.sel = addAt(p, S.sel);
    changed();
    preview(S.sel);
    return;
  }
  if (!(p === S.hover || (p && S.hover && samePlace(p, S.hover)))) {
    S.hover = S.M ? null : p;
    if (!isPlaying()) mapView.draw(mapState());
  }
});
mapCv.addEventListener('pointerup', () => {
  const d = S.ndrag;
  S.ndrag = null;
  if (!d) return;
  if (!d.moved) return pick(d.k);
  const c = S.song.chords[d.k];
  if (!c || !d.at || samePlace(c.at, d.at)) return draw();
  remember();
  moveTo(c, d.at);
  S.sel = d.k;
  changed();
  preview(d.k);
});
mapCv.addEventListener('pointercancel', () => {
  S.ndrag = null;
  draw();
});
addEventListener('pointerup', () => {
  drawing = null;
});
mapCv.addEventListener('pointerleave', () => {
  S.hover = null;
  if (!isPlaying()) mapView.draw(mapState());
});

rcCv.addEventListener('pointerdown', (ev) => {
  const [x] = local(ev, rcCv),
    k = coaster.stationAt(coasterState(), x);
  if (k < 0) return;
  S.rdrag = { k, x0: x, moved: false, slot: k, cx: x };
  rcCv.setPointerCapture(ev.pointerId);
});
rcCv.addEventListener('pointermove', (ev) => {
  if (!S.rdrag) return;
  const [x] = local(ev, rcCv);
  if (Math.abs(x - S.rdrag.x0) > 6 && !S.M) S.rdrag.moved = true;
  [S.rdrag.slot, S.rdrag.cx] = coaster.slotAt(coasterState(), x);
  if (S.rdrag.moved) coaster.draw(coasterState());
});
rcCv.addEventListener('pointerup', () => {
  const d = S.rdrag;
  S.rdrag = null;
  if (!d) return;
  if (!d.moved) {
    if (S.M) {
      /* MIDI ファイルでは駅を押すとその和音から弾く */
      cueTo(d.k);
      return draw();
    }
    reveal(d.k);
    return pick(d.k);
  }
  let to = d.slot;
  if (to === d.k || to === d.k + 1) return draw();
  remember();
  const [c] = S.song.chords.splice(d.k, 1);
  if (d.k < to) to--;
  S.song.chords.splice(to, 0, c);
  S.sel = to;
  changed();
});
