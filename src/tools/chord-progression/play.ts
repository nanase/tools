/**
 * コード進行の演奏: 演奏の開始・停止・小節の移動、止まっている間の試聴、演奏中のコマごとの描き直し、音量と残響。
 * 音の準備を待つ間の操作は、弾き始めたあとの同じ操作と同じ結果にする。位置の移動と編集は弾き始める所を変え、試聴はしない
 */

import { autoPause } from '@lib/music/auto-pause';
import { outVol, type PlayKey } from '@lib/music/play-params';
import { Choice } from '@lib/ui/choice';
import { asleep } from '@lib/ui/device';
import { $, setText as txt } from '@lib/ui/dom';
import { ParamGroup } from '@lib/ui/param';
import { previewNotes } from './band';
import { litAt, MidiPlay } from './midi-play';
import { CLICK, VOL0 } from './params';
import { StartWait } from './start-wait';
import {
  audio,
  barAt,
  cueStart,
  curK,
  entryAt,
  hereBeat,
  isPlaying,
  mplay,
  player,
  S,
  setCue,
  soundingGroups,
} from './state';
import { draw, hitParts, posText, showEd } from './view';

const NO_SOUND = '音を出せませんでした';
const NO_GUITAR = 'ギターの音を出せませんでした';
const sndMsg = (s: string) => txt('#snd-msg', s);
/** 鳴らそうとした結果 ok の知らせ */
const noticeOf = (ok: boolean): string => (!ok ? NO_SOUND : audio.noGuitar ? NO_GUITAR : '');

/** 開いている曲を弾くもの */
const engine = () => (S.M ? mplay : player);

let previewBus: GainNode | null = null;
const previewWait = new StartWait();
/** 止まっている間の試聴（和音 1 つ）。弾き始めを待つ間は、演奏中と同じように試聴しない */
export function preview(k: number): void {
  const e = S.entries[k];
  if (!e || isPlaying() || engine().starting) return;
  void previewWait
    .run(() => audio.ready())
    .then((ok) => {
      if (ok === null) return resleep();
      sndMsg(noticeOf(ok));
      const ac = audio.ac,
        g = audio.bus();
      if (!ok || !ac || !g) return;
      if (previewBus) audio.drop(previewBus);
      previewBus = g;
      const w = ac.currentTime + 0.02;
      for (const x of previewNotes(e, S.song)) audio.note(x, w + x.t, w + x.end, g);
      setTimeout(() => {
        if (previewBus === g) audio.drop(g);
      }, 1800);
    });
}
/** 試聴を止める（音の準備を待っていれば取りやめる） */
export function stopPreview(): void {
  previewWait.cancel();
  if (previewBus) audio.drop(previewBus);
}
/** 画面が隠れて取りやめたときは、準備で動き出した AudioContext を止め直す（lib/music/auto-pause.ts） */
function resleep(): void {
  if (asleep()) audio.suspend();
}
const pp = $<HTMLButtonElement>('#cp-pp');
export function syncPlay(): void {
  const on = isPlaying();
  pp.classList.toggle('on', on);
  pp.setAttribute('aria-label', on ? '一時停止' : '演奏');
  pp.title = on ? '一時停止' : '選んだ和音から演奏';
  $('#cp-st').hidden = false;
  $('#cp-led').className = on ? 'led on' : 'led';
  $('#cp-stT').textContent = on ? '演奏中' : '待機中';
  posText(on ? Math.max(0, curK()) : S.cue);
}
export async function play(): Promise<void> {
  if (isPlaying()) return pause();
  /* 音の準備を待つ間の押し直しは、演奏中の押し直しと同じように止める */
  if (engine().starting) return engine().halt();
  stopPreview();
  const ok = await (S.M ? mplay.start(cueStart()) : player.start(S.sel ?? S.cue));
  if (ok === null) return resleep();
  /* 和音がなくて弾かないときは、鳴らせなかったことにしない */
  if (S.M || S.song.chords.length) sndMsg(noticeOf(ok));
  if (!ok) return;
  /* 小節を移した先の拍は、弾き始めたら使い終わる（OS が音を止めると、一時停止は位置を書き戻せない） */
  setCue(S.cue);
  syncPlay();
  requestAnimationFrame(frame);
}
function pause(): void {
  const k = curK();
  if (S.M) {
    mplay.halt();
    S.lit = [];
    hitParts(null);
  } else player.halt();
  if (k >= 0) setCue(k);
  syncPlay();
  draw();
}
player.onEnd = mplay.onEnd = () => {
  setCue(0);
  S.lit = [];
  hitParts(null);
  syncPlay();
  draw();
};
/** 弾き始めの位置を変える（演奏中はすぐそこへ移る） */
export function cueTo(k: number): void {
  setCue(k);
  if (S.M) mplay.jump(S.entries[k]?.start ?? 0);
  else player.jump(k);
  if (!isPlaying()) posText(k);
}
/**
 * 手で作った曲の小節の移動の元になる和音: 鳴っている和音。弾き始めを待っていれば弾き始める和音、
 * 止まっていれば次に弾き始める和音
 */
function here(): number {
  let k = player.cued ?? S.cue;
  if (player.playing) {
    /* 鳴っている和音は、編集で番号がずれるので id で探す。消えていれば、同じ番号に来た次の和音 */
    const o = player.current(),
      ix = S.entries.findIndex((e) => e.c.id === o?.id);
    k = ix >= 0 ? ix : (o?.k ?? 0);
  }
  /* 末尾から消えていれば、くり返しで戻る先の頭 */
  return k < S.entries.length ? k : 0;
}
function barJump(dir: -1 | 1): void {
  if (!S.entries.length) return;
  if (S.M) {
    /* MIDI ファイルは和音が複数の小節にまたがるので、今いる拍の小節から数え、移った小節の頭から弾き直す。
       前へは、小節の頭から 1 拍より後ろならその小節の頭へ */
    const st = S.M.m.smf.starts,
      b = hereBeat(),
      n = barAt(b) - 1,
      to = dir < 0 && b - st[n] > 1 ? st[n] : st[Math.max(0, Math.min(st.length - 1, n + dir))];
    setCue(entryAt(to), isPlaying() ? null : to);
    mplay.jump(to);
    if (!isPlaying()) posText(S.cue);
    draw();
    return;
  }
  const cur = here();
  const target = S.entries[cur].bar + dir;
  let k = S.entries.findIndex((e) => e.bar >= target);
  if (target < 1) k = 0;
  if (k < 0) return;
  S.sel = k;
  cueTo(k);
  draw();
  showEd();
}
pp.addEventListener('click', () => void play());
$('#cp-prev').addEventListener('click', () => barJump(-1));
$('#cp-next').addEventListener('click', () => barJump(1));
/** 画面が隠れた・ブラウザや OS が AudioContext を止めた: 演奏を一時停止し、待っている弾き始めと試聴は取りやめる */
function interrupt(): void {
  if (isPlaying()) pause();
  /* スマートフォンやタブレットで画面が隠れている間は取りやめず、準備ができた時点の画面で決める（start-wait.ts） */
  if (asleep()) return;
  previewWait.cancel();
  if (engine().starting) engine().halt();
}
autoPause(audio, { pause: interrupt, hidden: () => engine().tick() });
new ParamGroup<PlayKey>([outVol(VOL0)], (v) => audio.vol(v.vol));
export const clickGroup = new ParamGroup<'clk'>([CLICK], (v) => {
  audio.click = 10 ** (v.clk / 20);
});
new Choice<string>($('#p-room'), (v) => audio.setRoom(v));

function frame(): void {
  if (!isPlaying()) {
    S.cartBeat = null;
    draw();
    return;
  }
  if (S.M) {
    const b = mplay.beat() ?? 0,
      k = entryAt(b),
      e = S.entries[k];
    S.cartBeat = b;
    S.age = e ? ((S.M.m.tm.tau(b) - S.M.m.tm.tau(e.start)) * 60) / S.M.m.smf.bpm : 0;
    S.lit = litAt(soundingGroups(), b, S.M.band && e ? MidiPlay.chordTones(e) : []);
    hitParts(b);
    posText(k);
    draw();
    requestAnimationFrame(frame);
    return;
  }
  const occ = player.current(),
    now = audio.now() ?? 0;
  if (occ) {
    S.age = now - occ.at;
    S.cartBeat = occ.e.start + Math.min(1, S.age / occ.dur) * occ.e.beats;
    posText(occ.k);
  }
  draw();
  requestAnimationFrame(frame);
}
