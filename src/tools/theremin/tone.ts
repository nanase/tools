/**
 * 音の出口。高さと大きさを受け取って、途切れずに鳴らし続ける。伴奏の和音もここで鳴らす。
 * 発振 → 高い音を弱めるフィルタ → 大きさ → 残響・音量・リミッタ → 出力。残響と伴奏の入らない音を波形の表示に使う
 */
import { makeContext } from '@lib/audio/context';
import { wakeOnRelease } from '@lib/audio/gesture';
import { IdleSuspend } from '@lib/audio/idle-suspend';
import { MasterOut } from '@lib/audio/master-out';
import { noteHz } from '@lib/music/note';

export interface Voice {
  id: string;
  name: string;
  sub: string;
  /** 波形の 1 周（ph は 0〜1） */
  f: (ph: number) => number;
  /** 高い音を弱めるフィルタの境目 [Hz] */
  lp: number;
}
const TAU = 2 * Math.PI,
  /** 正弦波を増幅して上下を切った波。k が切り方の強さ、duty が山の側の幅の割合 */
  clip =
    (k: number, duty: number) =>
    (ph: number): number =>
      Math.tanh(k * (Math.cos(TAU * ph) - Math.cos(Math.PI * duty)));
/**
 * 音色。どれも同じ 2 つの振動の差から作り、その後の回路で波形を変えたもの。
 * 山の幅は Etherwave の測定の記事（30 % 弱〜60 % 強）を目安にした。特定の機種の音ではない
 */
export const VOICES: readonly Voice[] = [
  {
    id: 'raw',
    name: '素の音',
    sub: '重ねた強弱をそのまま取り出した波',
    f: (ph) => Math.abs(Math.cos(Math.PI * ph)) * 2 - 1,
    lp: 18000,
  },
  {
    id: 'clear',
    name: '澄んだ音',
    sub: '倍音の少ない、正弦波に近い波',
    f: (ph) => Math.cos(TAU * ph) + 0.06 * Math.cos(2 * TAU * ph),
    lp: 18000,
  },
  { id: 'warm', name: '太い音', sub: '山と谷を切った、四角に近い波', f: clip(9, 0.62), lp: 2600 },
  { id: 'reed', name: '明るい音', sub: '山の幅が狭い、倍音の多い波', f: clip(7, 0.28), lp: 9000 },
];
const N = 1024,
  H = 48;
interface Wave {
  re: Float32Array<ArrayBuffer>;
  im: Float32Array<ArrayBuffer>;
}
/** 耳の感度（A 特性）の重み */
const ear = (f: number): number => {
  const q = f * f;
  return (12194 ** 2 * q * q) / ((q + 20.6 ** 2) * Math.sqrt((q + 107.7 ** 2) * (q + 737.9 ** 2)) * (q + 12194 ** 2));
};
let base = 0;
/** 波形を倍音に分け、真ん中あたりの高さ（330 Hz）で聞こえる大きさをそろえる */
export const waves: Record<string, Wave> = Object.fromEntries(
  VOICES.map((v) => {
    const re = new Float32Array(H + 1),
      im = new Float32Array(H + 1);
    let e = 0;
    for (let k = 1; k <= H; k++) {
      let s = 0;
      for (let i = 0; i < N; i++) s += v.f(i / N) * Math.cos((TAU * k * i) / N);
      re[k] = (2 * s) / N;
      const g = (re[k] * ear(330 * k)) / Math.hypot(1, (330 * k) / v.lp);
      e += g * g;
    }
    /* 初めの音色の基音を 1 とし、ほかの音色は聞こえる大きさをそれに合わせる */
    base ||= Math.sqrt(e) / Math.abs(re[1]);
    const a = base / Math.sqrt(e);
    for (let k = 1; k <= H; k++) re[k] *= a;
    return [v.id, { re, im }];
  }),
);

export class Tone {
  /** いまの音色 */
  voice: Voice = VOICES[0];
  private osc: OscillatorNode | null = null;
  private lp: BiquadFilterNode | null = null;
  private g: GainNode | null = null;
  private pad: AudioNode | null = null;
  private bank: { key: string; g: GainNode; os: OscillatorNode[] } | null = null;
  private an: AnalyserNode | null = null;
  private out: MasterOut | null = null;
  private ac: AudioContext | null = null;
  private buf: Float32Array<ArrayBuffer> = new Float32Array(0);
  private loud = false;
  private readonly idle = new IdleSuspend({ ac: () => this.ac, busy: () => this.loud || !!this.bank || this.held() });
  /** 弾いている間か（いちばん下で音が消えていても、休ませない） */
  held = (): boolean => false;
  /** 端末の都合で音が止まったとき */
  onLost: (() => void) | null = null;
  private db = -18;
  private swap = 0;
  vol(db: number): void {
    this.db = db;
    this.out?.vol(db);
  }
  /** 鳴らせる状態にする。押した操作の中で呼ぶ。音を出せなければ false */
  open(): boolean {
    const ac = this.ac ?? this.make();
    if (!ac) return false;
    if (ac.state !== 'running') void ac.resume().catch(() => undefined);
    wakeOnRelease(ac);
    this.idle.keep();
    return true;
  }
  private make(): AudioContext | null {
    try {
      const ac = makeContext();
      if (!ac) return null;
      this.ac = ac;
      const sum = ac.createGain(),
        wet = ac.createGain(),
        rev = ac.createConvolver(),
        soft = ac.createBiquadFilter();
      this.osc = ac.createOscillator();
      this.lp = ac.createBiquadFilter();
      this.lp.Q.value = -3;
      this.g = ac.createGain();
      this.g.gain.value = 0;
      this.wave();
      this.osc.frequency.value = 200;
      rev.normalize = false;
      rev.buffer = room(ac);
      /* 低い音で残響が直接の音に並ぶと、打ち消し合って高さごとに大きさが変わる */
      wet.gain.value = 0.1;
      this.osc.connect(this.lp).connect(this.g);
      this.g.connect(sum);
      this.g.connect(rev).connect(wet).connect(sum);
      soft.frequency.value = 1100;
      soft.connect(sum);
      this.pad = soft;
      /* 波形の表示は末尾の 0.08 秒を見るので、それより長く取る */
      this.an = ac.createAnalyser();
      this.an.fftSize = 2 ** Math.ceil(Math.log2(0.082 * ac.sampleRate));
      this.buf = new Float32Array(this.an.fftSize);
      this.g.connect(this.an);
      this.osc.start();
      this.out = new MasterOut(ac, sum, this.db, -1);
      ac.addEventListener('statechange', () => {
        if (ac.state !== 'running' && this.loud) this.onLost?.();
      });
      return ac;
    } catch {
      void this.ac?.close().catch(() => undefined);
      this.ac = null;
      return null;
    }
  }
  /** 直前の 0.08 秒あまりのテルミンの音の波形（残響と伴奏を除く）。音が動いていなければ null */
  shape(): { x: Float32Array; fs: number } | null {
    const { an, ac, buf } = this;
    if (!an || ac?.state !== 'running') return null;
    an.getFloatTimeDomainData(buf);
    return { x: buf, fs: ac.sampleRate };
  }
  /** すぐに黙らせる。画面が隠れると set が呼ばれなくなるので、音を残さないために使う */
  mute(): void {
    const { ac, g } = this;
    this.chord(null);
    if (ac && g) g.gain.setTargetAtTime(0, ac.currentTime, 0.02);
    this.loud = false;
  }
  private wave(): void {
    const { ac, osc, lp, voice } = this,
      w = waves[voice.id];
    if (!ac || !osc || !lp) return;
    osc.setPeriodicWave(ac.createPeriodicWave(w.re, w.im, { disableNormalization: true }));
    lp.frequency.value = Math.min(voice.lp, ac.sampleRate * 0.45);
  }
  /** 音色を替える。鳴っている間は、いったん音を絞ってから替える */
  pick(id: string): void {
    this.voice = VOICES.find((v) => v.id === id) ?? VOICES[0];
    if (this.ac) this.swap = this.ac.currentTime + 0.07;
  }
  /** 高さ [Hz] と大きさ（0〜1）。1 コマごとに呼ぶ */
  set(hz: number, level: number): void {
    const { ac, osc, g } = this;
    if (!ac || !osc || !g) return;
    this.loud = level > 0.001;
    const t = ac.currentTime;
    if (this.swap && t > this.swap) {
      this.swap = 0;
      this.wave();
    }
    osc.frequency.setTargetAtTime(Math.max(1, hz), t, 0.012);
    /* 20 Hz より下は耳に聞こえないので消す */
    g.gain.setTargetAtTime(this.swap ? 0 : 0.8 * level * Math.min(1, Math.max(0, (hz - 18) / 30)), t, 0.018);
  }
  /** 伴奏。鳴らす音の並びが変わったときだけ、前の和音と入れ替える。null で止める */
  chord(n: number[] | null): void {
    const { ac, pad, bank } = this,
      key = n ? n.join(' ') : '';
    if (!ac || !pad || key === (bank?.key ?? '')) return;
    const t = ac.currentTime;
    if (bank) {
      bank.g.gain.cancelScheduledValues(t);
      bank.g.gain.setTargetAtTime(0, t, n ? 0.14 : 0.3);
      for (const o of bank.os) o.stop(t + 2.5);
      bank.os[0].onended = () => bank.g.disconnect();
    }
    this.bank = null;
    if (!n) return;
    const g = ac.createGain(),
      os: OscillatorNode[] = [];
    g.gain.value = 0;
    g.gain.setTargetAtTime(1, t, 0.09);
    g.connect(pad);
    n.forEach((m, i) => {
      for (const d of [-4, 4]) {
        const o = ac.createOscillator(),
          a = ac.createGain();
        o.type = 'triangle';
        o.frequency.value = noteHz(m);
        o.detune.value = d;
        a.gain.value = i ? 0.042 : 0.075;
        o.connect(a).connect(g);
        o.start(t);
        os.push(o);
      }
    });
    this.bank = { key, g, os };
  }
}
/** 小さな部屋の残響。乱数を時間とともに弱めて作る */
function room(ac: AudioContext): AudioBuffer {
  const fs = ac.sampleRate,
    n = Math.round(fs * 1.6),
    b = ac.createBuffer(2, n, fs);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    let lp = 0;
    for (let i = 0; i < n; i++) {
      const t = i / fs;
      lp += 0.3 * (Math.random() * 2 - 1 - lp);
      d[i] = t < 0.012 ? 0 : lp * 0.05 * Math.exp(-t / 0.32);
    }
  }
  return b;
}
