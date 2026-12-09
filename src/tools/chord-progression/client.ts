/**
 * コード進行のページの入口: 和音の地図で和音を並べ、緊張のレールとバンドで鳴らす。
 * 地図の三角形を押すと選んだ和音の後ろ（なければ最後）に足し、マウスでなぞると続けて足す。道の番号か駅を押すと選ぶ。
 * 曲は開き直しても戻るようにブラウザに保存し、名前を付けた保存は別のキーに持つ（設定をもとに戻しても消さない）。
 * 役割ごとのファイルをつなぐ。状態は state.ts、描画は view.ts、演奏は play.ts、編集は edit.ts、
 * 地図とレールの操作は pointer.ts、小窓は pops.ts、バンドと設定の行は controls.ts、曲の保存は library.ts、MIDI ファイルは midi.ts。
 * 操作の受け付けは、どのファイルも読み込まれたときに登録する
 */

import { $ } from '@lib/ui/dom';
import { onThemeChange } from '@lib/ui/theme';
import { syncControls, syncLoop, syncMet } from './controls';
import { changed } from './edit';
import { renderSaved, say } from './library';
import { syncPlay } from './play';
import { closePops, keyPop, songPop } from './pops';
import { fromFile } from './song';
import { redo, remember, S, snap, undo } from './state';
import { coaster, draw, mapView, mapw, reveal, showEd } from './view';
import './midi';
import './pointer';

function travel(from: string[], to: string[]): void {
  const prev = from.pop();
  if (!prev) return;
  to.push(snap());
  const f = fromFile(JSON.parse(prev));
  if (!f) return;
  S.song = f;
  S.sel = null;
  changed();
  syncControls();
}
$('#cp-undo').addEventListener('click', () => travel(undo, redo));
$('#cp-redo').addEventListener('click', () => travel(redo, undo));

const rcw = $('#cp-rcw'),
  /** 緊張のレールの左右の端を地図に溶かす幅 [px]（style.css の .cp-rcw と合わせる） */
  FADE_L = 40,
  FADE_R = 18;
function layout(): void {
  mapView.layout();
  /* 緊張のレールは地図の右下の空いた所に重ねる。入らなければ地図の下に置く */
  const sc = $('#cp-mapsc'),
    box = sc.scrollWidth > sc.clientWidth + 1 ? null : mapView.freeBox(120, 150);
  rcw.classList.toggle('below', !box);
  if (box) {
    /* 左の端は地図に溶かすので、その分だけ三角形の上へ広げる */
    const w = Math.round(Math.min(box.w + FADE_L, 400));
    rcw.style.left = `${box.x + box.w - w}px`;
    rcw.style.top = `${box.y}px`;
    coaster.layout(w, box.h, FADE_R + 4);
  } else {
    rcw.style.left = rcw.style.top = '';
    coaster.layout(rcw.clientWidth || mapw.clientWidth, 128);
  }
  draw();
  reveal(S.sel);
  showEd();
}
$('#cp-mapsc').addEventListener('scroll', () => {
  if (S.sel !== null) showEd();
});
new ResizeObserver(layout).observe(mapw);
onThemeChange(draw);
document.addEventListener('keydown', (ev) => {
  const t = ev.target as Element;
  if (t.closest('input, textarea')) return;
  if (S.M && ev.key !== 'Escape') return;
  if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z') {
    ev.preventDefault();
    if (ev.shiftKey) travel(redo, undo);
    else travel(undo, redo);
  } else if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'y') {
    ev.preventDefault();
    travel(redo, undo);
  } else if ((ev.key === 'Delete' || ev.key === 'Backspace') && S.sel !== null) {
    ev.preventDefault();
    remember();
    S.song.chords.splice(S.sel, 1);
    S.sel = null;
    changed();
  } else if (ev.key === 'Escape' && (!keyPop.hidden || !songPop.hidden)) {
    closePops();
  } else if (ev.key === 'Escape' && S.sel !== null) {
    /* 小窓が開いていれば閉じ、閉じていれば選ぶのをやめる */
    if (S.edOpen) S.edOpen = false;
    else S.sel = null;
    draw();
    showEd();
  }
});

renderSaved();
say('');
syncControls();
syncLoop();
syncMet();
syncPlay();
layout();
