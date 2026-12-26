/** 音の操作（再生・音源・音声ファイル・音の高さ・音量）と、音の出口をつなぐ */
import { onPick } from '@lib/audio/gesture';
import { autoPause } from '@lib/music/auto-pause';
import { Choice } from '@lib/ui/choice';
import { $, setText } from '@lib/ui/dom';
import { ParamGroup } from '@lib/ui/param';
import { Toggle } from '@lib/ui/toggle';
import type { Box } from './model';
import { HZ, VOL } from './params';
import { Sound, type SourceId } from './sound';
import { vacate } from './vacate';

/** ファイルのボタンに出す名前の長さ */
const NAME = 16;

export class Desk {
  readonly sound: Sound;
  private readonly toggle: Toggle;
  private readonly src: Choice<SourceId | ''>;
  private readonly group: ParamGroup<'hz' | 'vol'>;
  private readonly fileBtn = $('#spk-fb');
  private readonly row = $('#spk-pitch');

  /** changed は、再生・音源・音の高さが変わったときに呼ぶ */
  constructor(
    box: Box,
    private readonly changed: () => void,
  ) {
    this.sound = new Sound(box, 'bass', HZ.v, import.meta.env.BASE_URL, (s) => setText($('#snd-msg'), s));
    this.toggle = new Toggle($('#spk-on'), { onChange: (on) => this.play(on) });
    this.src = new Choice<SourceId | ''>($('#spk-src'), (v) => {
      if (!v) return;
      this.use(v);
      if (this.sound.on) this.play(true);
      else this.changed();
    });
    onPick(this.src.root, () => {
      /* ファイルの音から、前と同じ音源へ戻すときも鳴らす */
      if (!this.sound.on) this.play(true);
    });
    this.group = new ParamGroup<'hz' | 'vol'>([HZ, VOL], (v) => {
      this.sound.tone(v.hz);
      this.sound.volume(v.vol);
      this.changed();
    });
    this.sound.tone(this.hz);
    this.sound.volume(this.group.get('vol'));
    this.pickFile();
    autoPause(this.sound, { pause: () => this.play(false), hidden: () => undefined });
  }
  get hz(): number {
    return this.group.get('hz');
  }
  /** 図を、鳴っている曲に合わせて動かすか */
  get live(): boolean {
    return this.sound.on && this.sound.id !== 'tone';
  }
  play(on: boolean): void {
    this.toggle.set(on);
    if (on)
      void this.sound.start().then((ok) => {
        if (ok) return;
        this.toggle.set(false);
        this.changed();
      });
    else this.sound.stop();
    this.changed();
  }
  /** 音の高さの行を出すか。行の場所は空けておき、下の行を動かさない */
  pitch(show: boolean): void {
    vacate(this.row, !show);
  }
  private use(id: SourceId): void {
    this.sound.id = id;
    this.fileBtn.setAttribute('aria-pressed', String(id === 'file'));
  }
  private pickFile(): void {
    const input = $<HTMLInputElement>('#spk-fi');
    this.fileBtn.addEventListener('click', () => {
      this.sound.ask();
      input.click();
    });
    input.addEventListener('change', async () => {
      const f = input.files?.[0],
        was = this.sound.id;
      input.value = '';
      if (!f || !(await this.sound.file(f)) || this.sound.id !== was) return;
      this.fileBtn.textContent = f.name.length > NAME ? `${f.name.slice(0, NAME - 1)}…` : f.name;
      this.src.set('');
      this.use('file');
      this.play(true);
    });
  }
}
