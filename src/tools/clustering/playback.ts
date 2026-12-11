/** クラスタリングのページの再生: 操作の帯（再生・頭出し・1 手・つまみ・速さ）と、状態の表示 */

import { Choice } from '@lib/ui/choice';
import { $ } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { RM } from '@lib/ui/motion';
import { frameAt, type Run } from './core';
import { type Mode, SYNC_T, T } from './state';

/** 再生が読むページの状態と、ほかの部分の操作（client.ts が渡す） */
export interface PlaybackCtx {
  mode(): Mode;
  /** 単独の表示の手順の記録。計算の途中は null */
  run(): Run | null;
  isDrawing(): boolean;
  paint(): void;
}

export type Playback = ReturnType<typeof createPlayback>;

export function createPlayback(c: PlaybackCtx) {
  const total = (): number => (c.mode() === 'one' ? c.run()?.T || 1 : SYNC_T);
  function setPlay(on: boolean): void {
    T.on = on;
    const b = $('#tp-pp'),
      t = on ? '一時停止' : '再生';
    b.classList.toggle('on', on);
    b.title = t;
    b.setAttribute('aria-label', t);
    if (on) {
      if (T.ms >= total()) T.ms = 0;
      frames.rebase();
      frames.start();
    }
    syncStatus();
  }
  const frames = frameLoop(tick, { maxDt: 100, unit: 'ms', noNegative: true });
  function tick(dt: number): boolean {
    if (!T.on) return false;
    T.ms += dt * T.sp;
    if (T.ms >= total()) {
      T.ms = total();
      setPlay(false);
    }
    c.paint();
    return T.on;
  }
  /** 開いた直後や選び直した直後は、動きを減らす設定でなければ再生する */
  function autoStart(): void {
    if (RM.matches) {
      T.ms = total();
      setPlay(false);
    } else {
      T.ms = 0;
      setPlay(true);
    }
    c.paint();
  }
  function seek(ms: number): void {
    T.ms = Math.max(0, Math.min(total(), ms));
    c.paint();
  }
  function stepBy(dir: number): void {
    setPlay(false);
    const run = c.run();
    if (c.mode() === 'one' && run) {
      const j = Math.max(0, Math.min(run.frames.length - 1, frameAt(run, T.ms) + dir));
      seek(j ? run.t[j - 1] + 0.01 : 0);
    } else seek(T.ms + (dir * SYNC_T) / 60);
  }
  $('#tp-pp').addEventListener('click', () => setPlay(!T.on));
  $('#tp-home').addEventListener('click', () => seek(0));
  $('#tp-back').addEventListener('click', () => stepBy(-1));
  $('#tp-step').addEventListener('click', () => stepBy(1));
  {
    const trk = $('#tp-trk'),
      at = (e: PointerEvent): number => {
        const b = trk.getBoundingClientRect();
        return Math.max(0, Math.min(1, (e.clientX - b.left) / Math.max(1, b.width))) * total();
      };
    trk.addEventListener('pointerdown', (e) => {
      trk.setPointerCapture(e.pointerId);
      setPlay(false);
      seek(at(e));
    });
    trk.addEventListener('pointermove', (e) => {
      if (trk.hasPointerCapture(e.pointerId)) seek(at(e));
    });
    trk.addEventListener('keydown', (e) => {
      const big = total() / 20,
        to = {
          ArrowLeft: -1,
          ArrowDown: -1,
          ArrowRight: 1,
          ArrowUp: 1,
        }[e.key];
      if (to !== undefined) {
        e.preventDefault();
        stepBy(to);
      } else if (e.key === 'PageDown' || e.key === 'PageUp' || e.key === 'Home' || e.key === 'End') {
        e.preventDefault();
        setPlay(false);
        seek(e.key === 'Home' ? 0 : e.key === 'End' ? total() : T.ms + (e.key === 'PageUp' ? big : -big));
      }
    });
  }
  const speedCh = new Choice<string>($('#cl-sp'), (v) => {
    T.sp = Number(v);
  });

  function syncTrack(): void {
    const t = total(),
      u = Math.min(1, T.ms / t),
      pc = `${(u * 100).toFixed(2)}%`;
    $('#tp-fill').style.width = pc;
    $('#tp-th').style.left = pc;
    const trk = $('#tp-trk');
    trk.setAttribute('aria-valuenow', u.toFixed(3));
    const a = $('#tp-a'),
      run = c.run();
    if (c.mode() === 'one' && run) {
      const s = `${frameAt(run, T.ms) + 1} / ${run.frames.length} 手順`;
      if (a.textContent !== s) a.textContent = s;
    } else {
      const s = `${Math.round(u * 100)} %`;
      if (a.textContent !== s) a.textContent = s;
    }
  }
  function syncStatus(): void {
    const t = $('#cl-stT'),
      led = $('#cl-led'),
      wait = c.mode() === 'one' && !c.isDrawing() && !c.run(),
      txt = c.isDrawing()
        ? ''
        : wait
          ? '計算中'
          : T.on
            ? '実行中'
            : T.ms >= total()
              ? '完了'
              : T.ms > 0
                ? '一時停止中'
                : '';
    led.className = `led${T.on ? ' on' : txt === '完了' ? ' cl-ok' : txt ? ' half' : ''}`;
    if (t.textContent !== txt) t.textContent = txt;
    $('#cl-st').hidden = !txt;
  }

  /** 再生の位置の割合（0〜1） */
  const progress = (): number => Math.min(1, T.ms / total());
  return { total, progress, setPlay, autoStart, seek, syncTrack, syncStatus, speedCh };
}
