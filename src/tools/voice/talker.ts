/** 声を出す人の状態。口の形・高さ・声道の長さから、鳴らす応答・共鳴・管の中の空気の揺れを 1 か所で求める */
import type { Peak, Tube } from './acoustic';
import type { VoiceAudio } from './audio';
import { resonances, response, sway } from './model';
import { area, reach, type Shape } from './tract';
import { type Form, formOf, MEAN, VOWELS, WHO, type Who } from './vowels';

export class Talker {
  form: Form = formOf('a');
  who: Who = 'm';
  f0 = WHO.m.f0;
  len = WHO.m.len;
  rd = WHO.m.rd;
  whisper = false;
  private tube: Tube = { a: [], len: 1 };
  peaks: Peak[] = [];
  /** 場所ごとの、空気の圧力の揺れの強さ */
  air: Float32Array = new Float32Array(0);
  private dirty = true;
  constructor(private readonly audio: VoiceAudio) {
    audio.onReady = () => {
      this.dirty = true;
      this.sound();
    };
  }
  get shape(): Shape {
    return { ...this.form, len: this.len };
  }
  /** 口の形を変える */
  set(f: Form): void {
    this.form = { ...f };
    this.dirty = true;
  }
  person(w: Who): void {
    this.who = w;
    this.voice({ rd: WHO[w].rd });
  }
  voice(o: Partial<Pick<Talker, 'f0' | 'len' | 'rd' | 'whisper'>>): void {
    Object.assign(this, o);
    this.audio.send({ f0: this.f0, rd: this.rd, whisper: this.whisper });
    this.dirty = true;
  }
  private sound(): void {
    if (this.audio.live && this.tube.a.length) this.audio.send({ h: response(this.tube, this.audio.fs) });
  }
  /** 変わった分を求め直す。変わっていれば true */
  step(): boolean {
    if (!this.dirty) return false;
    this.dirty = false;
    const s = this.shape;
    this.tube = { a: area(s), len: reach(s) };
    this.peaks = resonances(this.tube);
    this.air = sway(this.tube, this.f0, this.rd);
    this.sound();
    return true;
  }
  /** いちばん近い母音と、その離れ方（0 なら同じ、1 なら隣の母音ほど離れている） */
  get near(): { kana: string; v: string; far: number } {
    const g = this.peaks,
      k = 16.8 / this.len;
    let b = { kana: '', v: '', far: 9 };
    if (g.length < 2) return b;
    for (const x of VOWELS) {
      const m = MEAN.m[x.v],
        d = Math.hypot(Math.log(g[0].f / m[0] / k) / 0.42, Math.log(g[1].f / m[1] / k) / 0.3);
      if (d < b.far) b = { kana: x.kana, v: x.v, far: d };
    }
    return b;
  }
}
