/**
 * ブロックプログラムの音。曲の音（三角波に 4 倍の倍音を短く重ねる）、休符の「ドン」、分かれ目の「カチ」、流れが途切れた音、
 * 達成の和音、箱に入る・出るの合図、編集の手ごたえ（持ち上げる・置く・向きを変えるなど）。最初の操作の中で ready() を呼んでから鳴らす（自動再生の制限）。
 * 鳴らす時刻は「今から何秒後」で受け、まだ鳴り始めていない音だけを取り消せるようにする
 */
import { audioCtor } from '@lib/audio/context';

const AC = audioCtor();

/** ド・レ・ミ・ソ・ラ（0 は休符で使わない） */
const FREQ = [0, 261.63, 293.66, 329.63, 392, 440];

export type EditSound = 'lift' | 'put' | 'box' | 'sw' | 'back' | 'turn' | 'plus' | 'minus' | 'erase';

interface Voice {
  src: AudioScheduledSourceNode;
  /** 鳴り始める時刻（AudioContext の時計） [s] */
  at: number;
  cue: boolean;
}

export class BlockAudio {
  /** ブラウザや OS に止められたとき（lib/music/auto-pause.ts の autoPause が設定する） */
  onLost: (() => void) | null = null;
  /** 音を鳴らすか（音の切り替え） */
  on = true;
  private ac: AudioContext | null = null;
  private out: GainNode | null = null;
  private own = false;
  private readonly voices = new Set<Voice>();
  private noise: AudioBuffer | null = null;

  /** 押した操作の中で呼ぶ（自動再生の制限） */
  ready(): void {
    if (!AC || !this.on) return;
    try {
      if (!this.ac) {
        const ac = new AC(),
          g = ac.createGain();
        g.connect(ac.destination);
        ac.onstatechange = () => {
          if (ac.state !== 'running' && !this.own) this.onLost?.();
          this.own = false;
        };
        this.ac = ac;
        this.out = g;
      }
      if (this.ac.state !== 'running') void this.ac.resume().catch(() => {});
    } catch {
      this.ac = null;
    }
  }

  suspend(): void {
    if (this.ac?.state === 'running') {
      this.own = true;
      void this.ac.suspend();
    }
  }

  private live(): { ac: AudioContext; out: GainNode } | null {
    return this.on && this.ac && this.out && this.ac.state !== 'closed' ? { ac: this.ac, out: this.out } : null;
  }

  private keep(src: AudioScheduledSourceNode, at: number, nodes: AudioNode[], cue = false): void {
    const v: Voice = { src, at, cue };
    this.voices.add(v);
    src.onended = () => {
      this.voices.delete(v);
      src.disconnect();
      for (const n of nodes) n.disconnect();
    };
  }

  /** 鳴っている音とこれから鳴る音をすべて止める */
  hush(): void {
    for (const v of this.voices)
      try {
        v.src.stop();
      } catch {
        /* 止まっている */
      }
    this.voices.clear();
  }

  /** まだ鳴り始めていない音を取り消す（鳴っている音はそのまま）。cueOnly なら箱の合図だけ */
  cancelPending(cueOnly = false): void {
    const now = this.ac?.currentTime ?? 0;
    for (const v of this.voices) {
      if (cueOnly && !v.cue) continue;
      if (v.at > now + 0.002)
        try {
          v.src.stop();
        } catch {
          /* 止まっている */
        }
    }
  }

  private voice(type: OscillatorType, f: number, t: number, peak: number, len: number, out: AudioNode): void {
    const ac = out.context;
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    g.connect(out);
    const o = ac.createOscillator();
    o.type = type;
    o.frequency.value = f;
    o.connect(g);
    o.start(t);
    o.stop(t + len + 0.05);
    this.keep(o, t, [g]);
  }

  /** 弦をはじいたような音。duration は 1 拍 [ms]、delay は今からの秒 */
  private pluck(f: number, duration: number, delay: number, vol = 1): void {
    const L = this.live();
    if (!L) return;
    const t = L.ac.currentTime + 0.01 + delay;
    const out = L.ac.createGain();
    out.gain.value = 0.45 * vol;
    out.connect(L.out);
    const len = Math.min(0.9, Math.max(0.3, (duration / 1000) * 1.6));
    this.voice('triangle', f, t, 0.5, len, out);
    this.voice('sine', f * 4, t, 0.18, 0.2, out);
  }

  /** 休符の「ドン」。本体は 190 Hz から 70 Hz へ下げ、先頭に 1.8 kHz 付近のノイズを短く重ねる */
  private thump(delay: number): void {
    const L = this.live();
    if (!L) return;
    const { ac } = L;
    const t = ac.currentTime + 0.01 + delay;
    const out = ac.createGain();
    out.connect(L.out);
    for (const [type, mul, peak] of [
      ['sine', 1, 0.3],
      ['triangle', 2, 0.09],
    ] as const) {
      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(peak, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      g.connect(out);
      const o = ac.createOscillator();
      o.type = type;
      o.frequency.setValueAtTime(190 * mul, t);
      o.frequency.exponentialRampToValueAtTime(70 * mul, t + 0.11);
      o.connect(g);
      o.start(t);
      o.stop(t + 0.27);
      this.keep(o, t, [g]);
    }
    if (!this.noise) {
      const b = ac.createBuffer(1, Math.ceil(ac.sampleRate * 0.012), ac.sampleRate);
      const d = b.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      this.noise = b;
    }
    const n = ac.createBufferSource();
    n.buffer = this.noise;
    const bp = ac.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1800;
    bp.Q.value = 0.8;
    const ng = ac.createGain();
    ng.gain.setValueAtTime(0.12, t);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.012);
    n.connect(bp).connect(ng).connect(out);
    n.start(t);
    n.stop(t + 0.015);
    this.keep(n, t, [bp, ng]);
  }

  /** 音のブロックの音（0 は休符の「ドン」）。duration は 1 拍 [ms]、delay は今からの秒 */
  tone(c: string, duration = 320, delay = 0): void {
    if (c === '0') this.thump(delay);
    else if (/^[1-5]$/.test(c)) this.pluck(FREQ[Number(c)], duration, delay);
  }

  /** 分かれ目を通った「カチ」 */
  clack(delay = 0): void {
    const L = this.live();
    if (!L) return;
    const t = L.ac.currentTime + 0.005 + delay;
    const out = L.ac.createGain();
    out.gain.value = 0.4;
    out.connect(L.out);
    this.voice('square', 1250, t, 0.05, 0.035, out);
    this.voice('triangle', 160, t, 0.18, 0.06, out);
  }

  /** 高さを f0 から f1 [Hz] へ滑らせる短い音。t は AudioContext の時刻、len は秒 */
  private slide(
    type: OscillatorType,
    f0: number,
    f1: number,
    t: number,
    peak: number,
    len: number,
    out: AudioNode,
  ): void {
    const ac = out.context;
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    g.connect(out);
    const o = ac.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + len * 0.8);
    o.connect(g);
    o.start(t);
    o.stop(t + len + 0.03);
    this.keep(o, t, [g]);
  }

  /**
   * 編集の手ごたえ。曲の音（ド4〜ラ4 の長い音）と紛れないよう、どれも 0.2 秒以内で音程を感じにくい音にする。
   * lift 持ち上げる、put 置く、box 箱を置く、sw 分かれ目を置く、back 置けずに戻る、turn 向き（d は 0 右・1 下・2 左・3 上）、
   * plus・minus 分かれ目の矢印の増減、erase 消去
   */
  edit(kind: EditSound, d = 0): void {
    const L = this.live();
    if (!L) return;
    const t = L.ac.currentTime + 0.005;
    const out = L.ac.createGain();
    out.gain.value = 0.45;
    out.connect(L.out);
    switch (kind) {
      case 'lift':
        this.slide('sine', 430, 820, t, 0.2, 0.08, out);
        break;
      case 'put':
        this.slide('triangle', 360, 170, t, 0.42, 0.09, out);
        this.voice('square', 1500, t, 0.03, 0.02, out);
        break;
      case 'box':
        /* 空の木箱をたたいたような、低く少し長い音 */
        this.slide('triangle', 300, 205, t, 0.45, 0.17, out);
        this.slide('sine', 760, 620, t, 0.14, 0.08, out);
        break;
      case 'sw':
        /* 切り替えの「カチャ」 */
        this.slide('triangle', 360, 170, t, 0.36, 0.07, out);
        this.voice('square', 1250, t, 0.05, 0.03, out);
        this.voice('square', 1700, t + 0.055, 0.05, 0.03, out);
        break;
      case 'back':
        this.slide('sine', 520, 260, t, 0.2, 0.11, out);
        break;
      case 'turn': {
        /* 上は高く、下は低く。左右は中ほど */
        const f = [1000, 840, 940, 1190][d];
        this.voice('square', f, t, 0.05, 0.03, out);
        this.voice('triangle', f / 3, t, 0.22, 0.05, out);
        break;
      }
      case 'plus':
      case 'minus': {
        const [a, b] = kind === 'plus' ? [900, 1250] : [1250, 900];
        for (const [f, at] of [
          [a, t],
          [b, t + 0.055],
        ]) {
          this.voice('square', f, at, 0.05, 0.03, out);
          this.voice('triangle', f / 3, at, 0.18, 0.045, out);
        }
        break;
      }
      case 'erase':
        this.slide('triangle', 620, 130, t, 0.34, 0.16, out);
        break;
    }
  }

  /** 流れが途切れた */
  buzz(): void {
    const L = this.live();
    if (!L) return;
    const t = L.ac.currentTime + 0.005;
    const out = L.ac.createGain();
    out.gain.value = 0.32;
    out.connect(L.out);
    this.voice('square', 185, t, 0.09, 0.12, out);
    this.voice('square', 139, t + 0.12, 0.09, 0.2, out);
  }

  /** 達成の和音 */
  fanfare(delay = 0): void {
    [523.25, 659.26, 783.99, 1046.5].forEach((f, i) => {
      this.pluck(f, 600, delay + 0.18 + i * 0.09, 0.9);
    });
  }

  /**
   * 箱に入る・出るの合図。fs の高さを sp 秒おきに len 秒ずつ鳴らす。start は今からの秒。
   * 少し下（出るときは上）から滑らせて、音のブロックの音と聞き分けやすくする
   */
  cue(fs: number[], start: number, sp: number, len: number, dir: number): void {
    const L = this.live();
    if (!L) return;
    const { ac } = L;
    const t0 = ac.currentTime + 0.01 + start;
    const out = ac.createGain();
    out.gain.value = 0.16;
    out.connect(L.out);
    fs.forEach((f, i) => {
      const t = t0 + i * sp;
      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.5, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      g.connect(out);
      const o = ac.createOscillator();
      o.type = 'sine';
      const up = i === 0 ? (dir > 0 ? 0.86 : 1.12) : f > fs[i - 1] ? 0.86 : 1.12;
      o.frequency.setValueAtTime(f * up, t);
      o.frequency.exponentialRampToValueAtTime(f, t + Math.min(0.04, len * 0.4));
      o.connect(g);
      o.start(t);
      o.stop(t + len + 0.05);
      this.keep(o, t, [g], true);
    });
  }
}
