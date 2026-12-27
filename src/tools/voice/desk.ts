/** 声の設定（話す人・高さ・声道の長さ・話す速さ・ささやき声・音量）と、続けて鳴る声のオン・オフ */
import { outVol, type PlayKey } from '@lib/music/play-params';
import { Choice } from '@lib/ui/choice';
import { $, setText } from '@lib/ui/dom';
import { ParamGroup } from '@lib/ui/param';
import { storeToggle } from '@lib/ui/store';
import { storedFinite } from '@lib/ui/stored';
import { Toggle } from '@lib/ui/toggle';
import { VoiceAudio } from './audio';
import { LENGTH, PITCH, RATE, VOL0, type VoiceKey } from './params';
import type { Voicing } from './plan';
import { Talker } from './talker';
import { WHO, type Who } from './vowels';

/** メッセージの欄に、音を出せたかを出す */
export const heard = (ok: boolean): void => setText('#snd-msg', ok ? '' : '音を出せませんでした。');

export class Desk {
  readonly audio = new VoiceAudio();
  readonly t = new Talker(this.audio);
  private readonly hold: Toggle;
  private readonly rows: ParamGroup<VoiceKey>;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private held = false;
  private trying = false;
  /** 作り置きの音を鳴らす間は、続けて鳴る声を止めておく */
  private gate = false;
  private was = false;
  private ready = false;

  /** @param changed 声の設定（voice が true）か、鳴らすかどうかが変わったとき（作り終えるまでは呼ばない） */
  constructor(private readonly changed: (voice: boolean) => void) {
    const { t } = this;
    this.hold = new Toggle($('#vo-hold'), { onChange: () => this.sync() });
    const wh = $('#vo-wh');
    new Toggle(wh, {
      onChange: (on) => {
        t.voice({ whisper: on });
        this.wake();
      },
    });
    storeToggle(wh);
    /* 高さと長さの既定値は話す人で変わる。保存した値は、話す人を戻したあとに入れ直す */
    const kept = { f0: storedFinite('p:f0'), len: storedFinite('p:len') };
    let fresh = true;
    this.rows = new ParamGroup<VoiceKey>([RATE, PITCH, LENGTH], (v) => {
      t.voice({ f0: v.f0, len: v.len });
      this.wake();
    });
    new ParamGroup<PlayKey>([outVol(VOL0)], (v) => this.audio.vol(v.vol));
    new Choice<Who>($('#vo-who'), (w) => {
      t.person(w);
      for (const k of ['f0', 'len'] as const) {
        this.rows.update(k, { v: WHO[w][k] });
        this.rows.set(k, (fresh ? kept[k] : undefined) ?? WHO[w][k]);
      }
      this.wake();
    });
    /* Choice は、保存した値に戻したことをマイクロタスクで知らせる */
    queueMicrotask(() => {
      fresh = false;
    });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) return;
      this.hold.set(false);
      this.press(false);
    });
    this.ready = true;
  }
  private wake(voice = true): void {
    if (this.ready) this.changed(voice);
  }
  /** 文と 1 拍の声の設定 */
  get voicing(): Voicing {
    const { t } = this;
    return { f0: t.f0, len: t.len, rd: t.rd, rate: this.rows.get('rate') / 6, whisper: t.whisper };
  }
  /** しばらく鳴らす */
  try(ms = 900): void {
    clearTimeout(this.timer);
    this.trying = true;
    this.sync();
    this.timer = setTimeout(() => {
      this.trying = false;
      this.sync();
    }, ms);
  }
  /** 押している間だけ鳴らす */
  press(on: boolean): void {
    this.held = on;
    this.sync();
  }
  /** 押したまま・出し続けるの指定で、声を出したいか */
  get waiting(): boolean {
    return this.held || this.hold.on;
  }
  /** 続けて鳴る声をやめる（「声を出し続ける」も切る） */
  rest(): void {
    clearTimeout(this.timer);
    this.trying = false;
    this.held = false;
    this.hold.set(false);
    this.sync();
  }
  shut(on: boolean): void {
    this.gate = on;
    this.sync();
  }
  /** 続けて鳴る声を出しているか */
  get on(): boolean {
    return !this.gate && (this.waiting || this.trying);
  }
  private sync(): void {
    const { on } = this;
    if (on !== this.was) {
      this.was = on;
      if (on) void this.audio.start().then(heard);
      else this.audio.stop();
    }
    this.wake(false);
  }
}
