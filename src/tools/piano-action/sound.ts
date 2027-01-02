/** 打弦の音。ピアノのページの弦（lib/acoustics/piano）を、ハンマーの速さに合わせて鳴らす */
import { PianoAudio } from '@lib/acoustics/piano/audio';
import type { PianoSpec } from '@lib/acoustics/piano/model';
import { pianoTypeOf } from '@lib/acoustics/piano/strings';
import { ROOMS, reverbSpec } from '@lib/audio/reverb';
import { outVol } from '@lib/music/play-params';
import { perfNow } from '@lib/num/clock';
import { $, setText } from '@lib/ui/dom';
import { ParamGroup } from '@lib/ui/param';
import { VOL0 } from './params';
import type { Strike } from './stages';

const NO_SOUND = '音を出せませんでした。';
/** 弦に押し付けられたハンマーが、弦を止めるまでの時間 [ms] */
const PRESS_MS = 30;

export class Sound {
  on = true;
  private readonly audio = new PianoAudio();
  private readonly btn = $('#sndBtn');
  private vol = VOL0;
  private ready = false;
  private prepared = false;
  /** ダンパーペダルを踏んでいる */
  private down = false;
  /** 音の準備ができるのを待っている打弦。t は打った時刻、off は待つ間にダンパーが触れた時刻 [ms] */
  private readonly waiting = new Map<number, { t: number; off: number | null }>();

  constructor() {
    /* 計算の Worker が壊れたら、打弦の音を切って知らせる */
    this.audio.onBroken = () => {
      this.ready = false;
      if (!this.on) return;
      setText('#snd-msg', NO_SOUND);
      this.show(false);
    };
    this.btn.addEventListener('click', () => {
      this.show(!this.on);
      if (this.on) this.wake();
      else {
        this.cancel();
        this.audio.stop();
      }
    });
    new ParamGroup<string>([outVol(VOL0)], (v) => {
      this.vol = v.vol;
      this.audio.vol(this.vol);
    });
  }
  private show(on: boolean): void {
    this.on = on;
    this.btn.setAttribute('aria-pressed', String(on));
  }
  /** ピアノのページと同じく、AudioContext を作る前にピアノと部屋を渡しておく */
  prepare(): void {
    if (this.prepared) return;
    this.prepared = true;
    const spec: PianoSpec = { type: pianoTypeOf('grand'), a4: 440, stretch: true, unison: 1, hard: 1 };
    this.audio.setSpec(spec);
    const room = ROOMS.find((r) => r.v === 'small') ?? ROOMS[0];
    this.audio.setRoom(reverbSpec(room, 2.5));
    this.audio.vol(this.vol);
  }
  /** 音の準備。押した操作の中で呼ぶと、止まっている AudioContext も動く。鳴らせなければ知らせる */
  private async open(): Promise<boolean> {
    this.prepare();
    const ok = await this.audio.ready();
    /* 打弦の音を切った後に届いた失敗では、メッセージを書き換えない */
    if (ok || this.on) setText('#snd-msg', ok ? '' : NO_SOUND);
    this.ready = ok;
    return ok;
  }
  /** 利用者の操作で打弦の音を用意する。off なら、鳴らせないときに打弦の音を切る */
  wake(off = true): void {
    if (!this.on) return;
    void this.open().then((ok) => {
      if (!ok && off) this.show(false);
    });
  }
  /** 打弦 s の速さで鍵 key の弦を鳴らす。free はダンパーが上がっている弦、soft はソフトペダル */
  strike(s: Strike, key: number, free: Uint8Array<ArrayBuffer>, soft: boolean): void {
    if (!this.on) return;
    /* 鳴らさない間が 1 分続くと AudioContext が止まるので、打つたびに動かし直す */
    const w = { t: perfNow(), off: null as number | null };
    this.waiting.set(key, w);
    void this.open().then((ok) => {
      if (this.waiting.get(key) !== w) return;
      this.waiting.delete(key);
      if (!ok) return;
      /* 音の準備の前に踏んだペダルは届いていない。音を切ったときも離れる */
      this.audio.pedal(this.down);
      void this.audio.strike(key, Math.max(0.1, s.v), soft, 1, free);
      if (s.blocked) setTimeout(() => this.audio.release(key, 0, true), PRESS_MS);
      else if (w.off !== null) setTimeout(() => this.audio.release(key, 0, true), w.off - w.t);
    });
  }
  /** 準備を待っている打弦を取り消す */
  cancel(): void {
    this.waiting.clear();
  }
  /** ダンパーが弦に触れた */
  release(key: number): void {
    const w = this.waiting.get(key);
    if (w) w.off = perfNow();
    else if (this.ready) this.audio.release(key, 0, true);
  }
  /** ダンパーペダルで全部の弦を離した・止めた */
  pedal(on: boolean): void {
    this.down = on;
    if (this.ready) this.audio.pedal(on);
  }
}
