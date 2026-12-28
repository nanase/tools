/** 「外観と断面」の図: マイクを切り開き、音の波が膜を動かして電圧になる様子を種類ごとに見る */
import { Choice } from '@lib/ui/choice';
import { $, setText } from '@lib/ui/dom';
import { RM } from '@lib/ui/motion';
import { Turn } from '@lib/ui/turn';
import { KINDS, kind, type MicId } from './kinds';
import { drawCurves, drawWaves } from './mic-plots';
import { MicView } from './mic-view';
import { BEAT, MicWave, SLOW } from './mic-wave';
import type { Sound } from './sound';
import type { Scene, Stage } from './stage';

/** 切り開く時間と閉じる時間 [s] */
const OPEN = 1.5,
  CLOSE = 1.2;

export function micScene(stage: Stage, sound: Sound, hz: () => number): Scene {
  const wv = $<HTMLCanvasElement>('#mph-wv'),
    fr = $<HTMLCanvasElement>('#mph-fr'),
    wave = new MicWave(sound, hz, 'dyn'),
    view = new MicView(stage, wave);
  let id: MicId = 'dyn',
    /** 切り開いた割合と、その行き先 */
    open = 0,
    want = 0,
    dirty = true,
    /** 最後に特性のグラフを描いたときに、曲を見せていたか */
    was = false,
    /** 動きを減らす設定で、最後に描いた波形 */
    drawn: object | null = null;
  const say = (): void => {
      setText($('#mph-say'), kind(id).say);
      /* カーボン型の音は、電圧ではなく電流の変化になる */
      const out = id === 'car' ? '電流' : '電圧';
      setText($('#mph-wt'), `音と${out}`);
      setText($('#mph-wk'), `マイクの${out}`);
    },
    turn = new Turn(
      $('#mph-s-mic'),
      { yaw: -0.62, pitch: 0.17 },
      { yaw: 1.3, low: -0.3, high: 0.85 },
      {
        prefix: 'mph',
        perPx: 0.008,
        perKey: 0.1,
        changed: () => {
          dirty = true;
        },
      },
    );
  new Choice<MicId>($('#mph-kind'), (v) => {
    id = v;
    sound.setMic(v);
    wave.setMic(v);
    say();
    dirty = true;
  });
  new Choice<'out' | 'cut'>($('#mph-cut'), (v) => {
    want = v === 'cut' ? 1 : 0;
    /* 外観では音の波を描かないので、凡例も隠す */
    $('#mph-air').hidden = !want;
    if (RM.matches) open = want;
    dirty = true;
  });
  say();
  /** 図の速さ */
  const rate = (): string => {
    if (wave.live) return `図の速さ 1/${1 / SLOW}・膜の動きは拡大`;
    const f = hz();
    return `正弦波 ${f >= 1000 ? `${f / 1000} k` : `${f} `}Hz・図の速さ 1/${Math.round((f * BEAT) / 100) * 100}・膜の動きは拡大`;
  };
  /* ほかの種類の形は、待っている間に 1 つずつ作っておく */
  let next = 0;
  const ready = (): void => {
    if (next >= KINDS.length) return;
    view.get(KINDS[next++].id);
    setTimeout(ready, 30);
  };
  setTimeout(ready, 400);
  return {
    frame(dt) {
      wave.step(dt, RM.matches);
      if (RM.matches && wave.piece !== drawn) {
        drawn = wave.piece;
        dirty = true;
      }
      if (open !== want) {
        open = want > open ? Math.min(want, open + dt / OPEN) : Math.max(want, open - dt / CLOSE);
        dirty = true;
      }
      /* 動きを減らす設定では、何かを変えたときだけ描く */
      if (RM.matches && !dirty) return;
      view.draw(id, open, turn.pose);
      drawWaves(wv, wave, hz());
      if (dirty || was !== wave.live) {
        was = wave.live;
        drawCurves(fr, stage.sans, id, was ? null : hz());
        setText($('#mph-rate'), rate());
      }
      dirty = false;
    },
    redraw() {
      wave.reset();
      dirty = true;
    },
  };
}
