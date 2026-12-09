/**
 * FMシンセサイザのページの一覧の図: 鳴らした出来事を画面の側でも覚えておき、パートの行（鍵盤かパッド・バー・波形・
 * アルゴリズム・エンベロープ・音量）とマスターの波形とメーターを、lib/acoustics/fm/engine.ts と同じ式（envAt・snapshot）で描く。
 * サイドバーの図は side.ts が描き、frame から呼ぶ
 */

import { SCOPE_N, type SynthAudio } from '@lib/acoustics/fm/audio';
import { DRUM_PART, envAt, isCarrier, snapshot, type Tone, velGain } from '@lib/acoustics/fm/engine';
import { PADS, padOf } from '@lib/music/gm';
import { perfNow } from '@lib/num/clock';
import { powerDb } from '@lib/num/db';
import { $ } from '@lib/ui/dom';
import { cssVars } from '@lib/ui/theme';
import { algSvg, bindAlg, drawEnv, drawKeys, drawPads, fitCanvas, liveAlg, mainCarrier } from './draw';
import type { Part, State } from './parts';

export const nowS = () => perfNow() / 1000;
export const css = (el: Element, k: string) => cssVars(el)(k);

interface Colors {
  white: string;
  black: string;
  down: string;
  sus: string;
  line2: string;
  ink2: string;
  grid: string;
  faint: string;
  surface: string;
}

/** 波形に出す標本の数（48 kHz で約 11 ms） */
const SCOPE_W = 512;
/** パッドを塗っておく時間 [s] */
const PAD_LIT = 0.12;
/** 音を出している（鍵を押している）か。打楽器は叩いた直後の短い間 */
function sounding(p: Part, t: number): boolean {
  if (p.ch !== DRUM_PART) return p.down.size > 0;
  for (const h of p.hits) if (t - h < PAD_LIT) return true;
  return false;
}
/**
 * 結線図に重ねる働き: オペレータごとのエンベロープの大きさと、モジュレータの変調指数の目安（6 rad で 1）。
 * t は鳴り始めからの時間（鳴らしていなければ null）
 */
export function algWork(tone: Tone, t: number | null, hold: number, pitch: number, vel: number): [number[], number[]] {
  const lv = tone.ops.map((o) => (t === null ? 0 : envAt(o, t, hold, pitch, vel))),
    mod = tone.ops.map((o, k) => (isCarrier(tone.alg, k) ? 0 : Math.min(1, o.i / 6)));
  return [lv, mod];
}
/** 波形の表示でフルスケールにする大きさ（キャリアの出力レベルの和） */
function fullScale(t: Tone): number {
  let s = 0;
  for (let k = 0; k < 4; k++) if (isCarrier(t.alg, k)) s += 10 ** (t.ops[k].l / 20);
  return Math.max(1e-6, s * 10 ** (t.gain / 20));
}

/** 一覧の図へ鳴らした出来事を知らせる（view.ts） */
export interface Notify {
  vOn: (ch: number, n: number, vel: number) => void;
  vOff: (ch: number, n: number) => void;
  vCc: (ch: number, num: number, v: number) => void;
  vBend: (ch: number, v: number) => void;
}

/** 一覧の図が使う状態と動き（client.ts と各ファイルの持つもの） */
export interface ViewCtx {
  audio: SynthAudio;
  parts: Map<number, Part>;
  st: State;
  /** GM の音色の表と、打楽器の音の音色 */
  gm: Tone[];
  drumTone: (n: number) => Tone;
  /** 曲を演奏しているか（play.ts） */
  playing: () => boolean;
  /** サイドバーのグループが開いているか・エンベロープ・波形・結線図の働きを描く（side.ts） */
  sideOpen: (g: string) => boolean;
  drawSideEnv: (t: number) => void;
  drawSideWave: (t: number, grid: string) => void;
  sideWork: (t: number) => void;
}

export function initView(ctx: ViewCtx) {
  const { audio, parts, st, gm, drumTone, playing, sideOpen, drawSideEnv, drawSideWave, sideWork } = ctx;
  /* ---------- 一覧の図に使う出来事 ---------- */
  /** 受けたノートを鳴らす高さへ（パーカッションは移さない） */
  const shifted = (ch: number, note: number) => (ch === DRUM_PART ? note : Math.max(0, Math.min(127, note + st.shift)));
  function vOn(ch: number, n: number, vel: number): void {
    const p = parts.get(ch);
    if (!p) return;
    const t = nowS(),
      note = shifted(ch, n);
    p.shown.set(n, note);
    p.down.set(note, vel);
    p.pend.delete(note);
    p.last = { note, vel, t0: t, off: Number.POSITIVE_INFINITY };
    if (ch === DRUM_PART) {
      const i = padOf(note);
      if (i >= 0) p.hits[i] = t;
    }
    p.row.dirty = true;
    wake();
  }
  function vOff(ch: number, n: number): void {
    const p = parts.get(ch);
    if (!p) return;
    const note = p.shown.get(n) ?? n;
    p.shown.delete(n);
    if (!p.down.has(note)) return;
    p.down.delete(note);
    p.row.dirty = true;
    if (ch === DRUM_PART) return;
    /* ダンパーペダルの間は延ばしている音として残す */
    if (p.sus) p.pend.add(note);
    else if (p.last && p.last.note === note) p.last.off = nowS();
  }
  function vCc(ch: number, num: number, v: number): void {
    const p = parts.get(ch);
    if (!p) return;
    if (num === 7) p.cc7 = v;
    else if (num === 10) p.cc10 = v;
    else if (num === 11) p.cc11 = v;
    else if (num === 121) {
      p.cc7 = 100;
      p.cc10 = 64;
      p.cc11 = 127;
      p.bend = 0;
      p.sus = false;
      p.pend.clear();
    } else if (num === 64) {
      p.sus = v >= 64;
      if (!p.sus) {
        if (p.last && p.pend.has(p.last.note)) p.last.off = nowS();
        p.pend.clear();
      }
    }
    p.row.dirty = true;
    wake();
  }
  function vBend(ch: number, v: number): void {
    const p = parts.get(ch);
    if (!p) return;
    p.bend = v;
    p.row.dirty = true;
    wake();
  }
  function vAll(): void {
    const t = nowS();
    for (const p of parts.values()) {
      p.down.clear();
      p.pend.clear();
      p.shown.clear();
      p.sus = false;
      if (p.last && p.last.off > t) p.last.off = t;
      p.row.dirty = true;
    }
    wake();
  }

  /* ---------- 描画 ---------- */
  let raf = 0;
  function wake(): void {
    if (!raf) raf = requestAnimationFrame(frame);
  }
  /** 鳴っている（減衰の途中を含む）か */
  function busy(p: Part, t: number): boolean {
    if (p.down.size || p.pend.size) return true;
    const l = p.last;
    if (!l) return false;
    const tone = p.ch === DRUM_PART ? drumTone(l.note) : gm[p.prog],
      c = mainCarrier(tone),
      hold = p.ch === DRUM_PART ? Number.POSITIVE_INFINITY : l.off - l.t0;
    return envAt(tone.ops[c], t - l.t0, hold, tone.key ?? l.note, l.vel) > 1e-3 || t - l.t0 < 0.3;
  }
  function frame(): void {
    raf = 0;
    const t = nowS(),
      root = document.documentElement,
      list = $('.fy-list'),
      colors: Colors = {
        white: css(list, '--fy-kw') || '#fff',
        black: css(list, '--fy-kb') || '#000',
        down: css(list, '--fy-down') || '#d0342c',
        sus: css(list, '--fy-sus') || '#2f6fd0',
        line2: css(root, '--line-2') || '#999',
        ink2: css(root, '--ink-2') || '#444',
        grid: css(root, '--grid') || '#ddd',
        faint: css(root, '--grid-2') || '#aaa',
        surface: css(root, '--surface') || '#fff',
      };
    let more = false;
    for (const p of parts.values()) {
      const b = busy(p, t);
      if (b) more = true;
      if (b || p.row.dirty) drawRow(p, t, colors);
    }
    if (sideOpen('op')) drawSideEnv(t);
    const sp = parts.get(st.sel);
    if (sp && (busy(sp, t) || st.sideDirty)) {
      st.sideDirty = false;
      drawSideWave(t, colors.grid);
      sideWork(t);
    }
    if (drawMaster(colors)) more = true;
    if (more || playing()) wake();
  }

  /* ---------- マスターの波形とメーター ---------- */
  const scopeBuf = new Float32Array(SCOPE_N);
  /** 波形の縦の大きさ（鳴っている音の最大に合わせ、小さくなったらゆっくり縮める） */
  let scopeAmp = 0;
  let scopeDrawn = false;
  /** 出力の波形を、上りで 0 を横切る所にそろえて描く。まだ音が残っていれば true */
  function drawMaster(c: Colors): boolean {
    const cv = $<HTMLCanvasElement>('#ms-wave'),
      vm = $('#ms-vm'),
      live = audio.scope(scopeBuf);
    let peak = 0,
      sq = 0;
    if (live)
      for (const v of scopeBuf) {
        peak = Math.max(peak, Math.abs(v));
        sq += v * v;
      }
    const quiet = peak < 1e-4;
    if (quiet && !scopeDrawn) return false;
    scopeDrawn = !quiet;
    /* メーター: 実効値を −60〜0 dBFS で */
    const db = quiet ? -120 : powerDb(sq / scopeBuf.length);
    vm.style.height = `${Math.round(Math.max(0, Math.min(1, (db + 60) / 60)) * 100)}%`;
    if (!cv.clientWidth) return !quiet;
    const [g, w, h] = fitCanvas(cv);
    g.fillStyle = c.grid;
    g.fillRect(0, h / 2, w, 1);
    if (quiet) {
      scopeAmp = 0;
      return false;
    }
    scopeAmp = Math.max(peak, scopeAmp * 0.97);
    /* いったん 0 より下（最大の 1 割より下）へ行ってから 0 以上に上る所 */
    const lo = -0.1 * peak;
    let at = 0,
      armed = false;
    for (let i = 0; i < scopeBuf.length - SCOPE_W; i++) {
      if (scopeBuf[i] < lo) armed = true;
      else if (armed && scopeBuf[i] >= 0) {
        at = i;
        break;
      }
    }
    g.strokeStyle = c.ink2;
    g.lineWidth = 1.5;
    g.beginPath();
    for (let i = 0; i < SCOPE_W; i++) {
      const x = (i / (SCOPE_W - 1)) * w,
        y = h / 2 - (scopeBuf[at + i] / scopeAmp) * (h / 2 - 3);
      if (i) g.lineTo(x, y);
      else g.moveTo(x, y);
    }
    g.stroke();
    return true;
  }
  function drawRow(p: Part, t: number, c: Colors): void {
    const r = p.row,
      col = css(r.el, '--pc') || c.ink2,
      l = p.last,
      drum = p.ch === DRUM_PART,
      tone = drum ? drumTone(l?.note ?? 36) : gm[p.prog],
      pitch = tone.key ?? l?.note ?? 60,
      hold = l ? (drum ? Number.POSITIVE_INFINITY : l.off - l.t0) : 0,
      age = l ? t - l.t0 : 0;
    r.dirty = false;
    r.mute.classList.toggle('on', sounding(p, t));
    /* 鍵盤かパッド */
    {
      const [g, w, h] = fitCanvas(r.kb);
      if (drum)
        drawPads(
          g,
          w,
          h,
          PADS.map((_, i) => t - p.hits[i] < PAD_LIT),
          /* 鳴ったパッドはパートの色で塗り、アイコンを白で抜く */
          { face: c.surface, edge: c.line2, ink: c.ink2, on: col, onInk: '#ffffff' },
        );
      else drawKeys(g, w, h, p.down.keys(), p.pend, { white: c.white, black: c.black, down: c.down, sus: c.sus });
    }
    /* 鍵盤の下の小さなバー: 音量・エクスプレッション・ピッチベンドと定位（中央から左右へ） */
    r.ctl[0].style.width = `${((p.cc7 / 127) * 100).toFixed(1)}%`;
    r.ctl[1].style.width = `${((p.cc11 / 127) * 100).toFixed(1)}%`;
    /* 定位は音源と同じく、パートの定位に MIDI の定位（CC 10）を足す */
    const pan = Math.max(-1, Math.min(1, p.pan + (p.cc10 - 64) / 63));
    for (const [i, v] of [
      [2, p.bend],
      [3, pan],
    ]) {
      r.ctl[i].style.left = `${(50 + Math.min(0, v) * 50).toFixed(1)}%`;
      r.ctl[i].style.width = `${(Math.abs(v) * 50).toFixed(1)}%`;
    }
    /* 波形: 最後に鳴り始めた音の 2 周期 */
    drawWave(r.wv, p, t, c.grid, col, 2);
    /* アルゴリズム */
    const key = `${tone.alg}|${col}`;
    if (r.algDrawn !== key) {
      r.algDrawn = key;
      r.alg.innerHTML = algSvg(tone.alg, col, 72, 44);
      r.algLive = bindAlg(r.alg, false);
    }
    if (r.algLive) {
      const [lv, mod] = algWork(tone, l ? age : null, hold, pitch, l?.vel ?? 1);
      liveAlg(r.algLive, lv, mod);
    }
    /* エンベロープ: 音量の目安のキャリア */
    const mc = mainCarrier(tone);
    {
      const [g, w, h] = fitCanvas(r.ev);
      drawEnv(
        g,
        w,
        h,
        tone.ops[mc],
        col,
        2,
        l ? age : null,
        hold,
        pitch,
        tone.ops.filter((_, k) => k !== mc),
        c.faint,
        l?.vel ?? 1,
      );
    }
    /* 音量のメーター */
    const lv = l ? envAt(tone.ops[mc], age, hold, pitch, l.vel) * velGain(tone.ops[mc].vs, l.vel) : 0;
    r.vm.style.height = `${Math.round(Math.min(1, lv) * 100)}%`;
  }
  /** パートの最後に鳴り始めた音の波形を periods 周期ぶん描く（その時刻のエンベロープを掛ける） */
  function drawWave(cv: HTMLCanvasElement, p: Part, t: number, grid: string, col: string, periods: number): void {
    const [g, w, h] = fitCanvas(cv),
      l = p.last;
    g.fillStyle = grid;
    g.fillRect(0, h / 2, w, 1);
    if (!l) return;
    const drum = p.ch === DRUM_PART,
      tone = drum ? drumTone(l.note) : gm[p.prog],
      n = Math.max(64, Math.round((w * 1.5) / periods)),
      y = snapshot(
        tone,
        t - l.t0,
        drum ? Number.POSITIVE_INFINITY : l.off - l.t0,
        l.vel,
        tone.key ?? l.note,
        periods,
        n,
      ),
      full = fullScale(tone);
    g.strokeStyle = col;
    g.lineWidth = 1.5;
    g.beginPath();
    for (let i = 0; i < y.length; i++) {
      const x = (i / (y.length - 1)) * w,
        v = h / 2 - Math.max(-1, Math.min(1, y[i] / full)) * (h / 2 - 3);
      if (i) g.lineTo(x, v);
      else g.moveTo(x, v);
    }
    g.stroke();
  }

  return { vOn, vOff, vCc, vBend, vAll, wake, drawWave };
}
