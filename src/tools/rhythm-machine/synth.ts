/**
 * リズムマシンの音。楽器ごとに 1 打の波形を、シードを固定した乱数と正弦波・指数関数の減衰で 1 度だけ作り（voiceWave）、
 * 打点のたびにその波形を AudioBufferSourceNode で鳴らす。音のファイルは読まない。
 * 出口: 打点 → 強さの音量 → 共通の音量（BUS）→ 重なった所だけのなめらかな頭打ち（shape）→ 音量 → リミッタ（lib/audio/master-out.ts）→ 出力。
 * 閉じたハイハットと開いたハイハットは同じ楽器なので、どちらかを打つと前に鳴らした開いたハイハットを 9 ms で止める
 */
import { MasterOut } from '@lib/audio/master-out';
import { CLOSED_HAT, type InstKey, KIT, OPEN_HAT } from './kit';
import type { Note, Voice } from './sequencer';
import type { Hit, Level } from './song';

/** 強さごとの音量 */
export const VEL: Record<Level, number> = { 0: 0, 1: 0.39, 2: 0.74, 3: 1 };
/** 打点を足し合わせる所の音量。いくつ重なっても頭打ちの手前に収める */
export const BUS = 0.25;
/** 頭打ちの曲線の倍率と、縮め始める所・上限 */
const DRIVE = 2;
const KNEE = 0.6;
const CEIL = 0.97;
/**
 * 頭打ちの曲線（WaveShaperNode の入力 −1〜1）。強いバスドラム 1 打（BUS を掛けて約 0.29）までは DRIVE 倍のまま通し、
 * 打点が重なって KNEE を超えた分だけ tanh でなめらかに縮める。出力は CEIL を超えない
 */
export function shape(x: number): number {
  const u = DRIVE * Math.min(1, Math.max(-1, x)),
    a = Math.abs(u);
  return a <= KNEE ? u : Math.sign(u) * (KNEE + (CEIL - KNEE) * Math.tanh((a - KNEE) / (CEIL - KNEE)));
}
/** 開いたハイハットを止める長さ [s] */
export const CHOKE = 0.009;
/** 音量の既定値 [dB]。演奏したときの大きさを −26 LUFS に合わせた値（design/pages/rhythm-machine.md の「音」） */
export const VOL_DEF = -8;

/** 楽器ごとの 1 打の長さ [s] */
const LEN: Record<InstKey, number> = {
  crash: 1.85,
  ride: 1.6,
  openHat: 0.52,
  closedHat: 0.082,
  tambourine: 0.3,
  cowbell: 0.42,
  clap: 0.36,
  rim: 0.09,
  snare: 0.28,
  highTom: 0.37,
  lowTom: 0.46,
  floorTom: 0.55,
  kick: 0.42,
};
/** 乱数のシード（試作の楽器の並びの番号 × 33 + 379。追加した楽器は続きの番号） */
const SEED: Record<InstKey, number> = {
  crash: 0,
  openHat: 1,
  closedHat: 2,
  rim: 3,
  snare: 4,
  highTom: 5,
  lowTom: 6,
  kick: 7,
  ride: 8,
  tambourine: 9,
  cowbell: 10,
  clap: 11,
  floorTom: 12,
};
/** 金物の 8 本の正弦波 [Hz]。互いに整数倍にならない値で、金属の響きを作る */
const METAL = [3167, 4223, 5041, 6113, 7211, 8191, 9143, 9629];

const sin = (x: number): number => Math.sin(2 * Math.PI * x);

/**
 * 2 次の帯域通過の係数（RBJ の式。中心 f [Hz]・Q）。クラップの雑音に使う
 */
function bandpass(f: number, q: number, rate: number): [number, number, number, number, number] {
  const w = (2 * Math.PI * f) / rate,
    a = Math.sin(w) / (2 * q),
    a0 = 1 + a;
  return [a / a0, 0, -a / a0, (-2 * Math.cos(w)) / a0, (1 - a) / a0];
}

/** 楽器 key の 1 打の波形（標本化周波数 rate）。同じ引数なら同じ波形を返す */
export function voiceWave(key: InstKey, rate: number): Float32Array {
  const len = LEN[key],
    data = new Float32Array(Math.ceil(rate * len)),
    [b0, b1, b2, a1, a2] = bandpass(1150, 1.4, rate);
  let seed = 379 + 33 * SEED[key],
    last = 0,
    prev = 0,
    lp = 0,
    x1 = 0,
    x2 = 0,
    y1 = 0,
    y2 = 0;
  for (let j = 0; j < data.length; j++) {
    const t = j / rate,
      exp = (tau: number) => Math.exp(-t / tau);
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    const noise = seed / 2147483648 - 1,
      hp = (noise - 2 * last + prev) * 0.48;
    prev = last;
    last = noise;
    lp += 0.4 * (noise - lp);
    let y: number;
    switch (key) {
      case 'crash':
      case 'openHat':
      case 'closedHat': {
        /* 金物: 高域の雑音と、少し揺らした 8 本の正弦波 */
        const k = key === 'crash' ? 0 : key === 'openHat' ? 1 : 2,
          tau = [0.34, 0.116, 0.017][k];
        let metal = 0;
        for (const f of METAL) metal += sin(f * t * (k ? 1 : 0.83) + 0.21 * sin(f * 0.337 * t));
        y = (0.72 * hp + 0.041 * metal + 0.16 * (noise - lp)) * exp(tau) * [0.44, 0.36, 0.32][k];
        if (!k) y += 0.118 * (noise - lp) * exp(0.49) * (1 - exp(0.03));
        break;
      }
      case 'ride': {
        /* ライド: 低めの金属の響きを長く残し、打った所に澄んだ芯（カップの音）を足す */
        let metal = 0;
        for (const f of METAL) metal += sin(f * t * 0.62 + 0.12 * sin(f * 0.29 * t));
        y =
          (0.3 * hp * exp(0.09) + 0.05 * metal * exp(0.55) + 0.1 * (sin(3770 * t) + 0.7 * sin(5290 * t)) * exp(0.3)) *
          0.55;
        break;
      }
      case 'tambourine': {
        /* タンバリン: 鈴の高い雑音を 2 度に分けて鳴らし、高い金属の響きを添える */
        let metal = 0;
        for (const f of METAL) metal += sin(f * 1.21 * t + 0.3 * sin(f * 0.41 * t));
        const env = exp(0.028) + 0.55 * (t > 0.018 ? Math.exp(-(t - 0.018) / 0.07) : 0);
        y = (0.62 * hp + 0.035 * metal) * env * 0.42;
        break;
      }
      case 'cowbell': {
        /* カウベル: 562 Hz と 845 Hz の角ばった波を、速く減る成分と遅く減る成分で鳴らす */
        const sq = (f: number) => Math.tanh(2.5 * sin(f * t));
        y = (0.3 * sq(562) + 0.26 * sq(845)) * (0.72 * exp(0.05) + 0.28 * exp(0.3)) * 0.62;
        break;
      }
      case 'clap': {
        /* クラップ: 帯域通過の雑音を、ずらした 3 つの短い打音と残りの響きで鳴らす（何人かの手が少しずれて鳴る） */
        const bp = b0 * noise + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
        x2 = x1;
        x1 = noise;
        y2 = y1;
        y1 = bp;
        let env = 0;
        for (const d of [0, 0.011, 0.023]) if (t >= d) env += Math.exp(-(t - d) / 0.0055);
        if (t >= 0.031) env += 0.85 * Math.exp(-(t - 0.031) / 0.085);
        y = bp * env * 0.95;
        break;
      }
      case 'rim':
        y =
          (0.31 * sin(484 * t) + 0.23 * sin(1733 * t) + 0.15 * sin(2289 * t)) * exp(0.014) + 0.33 * noise * exp(0.005);
        break;
      case 'snare':
        y =
          (0.41 * sin(186 * t + 0.5 * (1 - exp(0.011))) + 0.18 * sin(328 * t)) * exp(0.047) +
          0.52 * (noise - 0.6 * lp) * exp(0.062) +
          0.25 * noise * exp(0.008);
        break;
      default: {
        /* 太鼓（タムとバスドラム）: 打った直後に少し高く、すぐ下がる正弦波と、短い当たりの雑音 */
        const drum = {
            highTom: [157, 0.085, 1.25, 0.65],
            lowTom: [103, 0.098, 1.25, 0.65],
            floorTom: [74, 0.12, 1.2, 0.72],
            kick: [49, 0.094, 2.3, 0.92],
          }[key],
          [f, tau, sweep, amp] = drum,
          phase = f * t + sweep * (1 - exp(0.019));
        y = (amp * sin(phase) + 0.16 * sin(phase * 1.57) * exp(0.035)) * exp(tau) + 0.23 * noise * exp(0.004);
      }
    }
    /* 立ち上がりと終わりの継ぎ目を丸める */
    data[j] = y * Math.min(1, t * 4300, (len - t) * 350);
  }
  return data;
}

/** 予約した開いたハイハット */
interface Hat {
  gain: AudioParam;
  level: number;
}

/** Web Audio で鳴らす楽器の一式 */
export class Kit implements Voice {
  private readonly bufs: AudioBuffer[];
  private readonly bus: GainNode;
  readonly out: MasterOut;

  /** ac に楽器の波形を用意する。db は音量 [dB] */
  constructor(
    private readonly ac: AudioContext,
    db: number,
  ) {
    this.bufs = KIT.map(({ key }) => {
      const w = voiceWave(key, ac.sampleRate),
        b = ac.createBuffer(1, w.length, ac.sampleRate);
      b.getChannelData(0).set(w);
      return b;
    });
    this.bus = ac.createGain();
    this.bus.gain.value = BUS;
    const shaper = ac.createWaveShaper();
    shaper.curve = Float32Array.from({ length: 8193 }, (_, i) => shape(i / 4096 - 1));
    this.bus.connect(shaper);
    this.out = new MasterOut(ac, shaper, db);
  }

  emit(hits: readonly Hit[], t: number, prior: unknown): Note {
    const ac = this.ac,
      nodes: AudioBufferSourceNode[] = [],
      before = prior as Hat | null,
      choke = !!before && hits.some(([k]) => k === OPEN_HAT || k === CLOSED_HAT);
    let hat: Hat | null = choke ? null : before;
    if (choke && before) {
      before.gain.setValueAtTime(before.level, t);
      before.gain.linearRampToValueAtTime(0, t + CHOKE);
    }
    for (const [k, v] of hits) {
      const src = ac.createBufferSource(),
        g = ac.createGain();
      src.buffer = this.bufs[k];
      g.gain.value = VEL[v];
      src.connect(g).connect(this.bus);
      src.start(t);
      nodes.push(src);
      if (k === OPEN_HAT) hat = { gain: g.gain, level: VEL[v] };
    }
    return {
      hat,
      cancel: () => {
        for (const n of nodes) n.stop();
        if (choke && before) before.gain.cancelScheduledValues(t);
      },
    };
  }
}

/**
 * 打点の予定 [時刻 s, 打点] を、Kit と同じ足し方で書き出す（試験と音の大きさの確かめに使う。Web Audio を使わない）
 */
export function renderPlan(
  plan: readonly (readonly [number, readonly Hit[]])[],
  seconds: number,
  rate: number,
): Float32Array {
  const waves = KIT.map(({ key }) => voiceWave(key, rate)),
    sum = new Float32Array(Math.ceil(seconds * rate));
  /* 開いたハイハットは、次のハイハットの所（end）から 9 ms かけて止める */
  const opens: { at: number; v: number; end: number }[] = [];
  let open: { at: number; v: number; end: number } | null = null;
  const add = (k: number, at: number, v: number, end: number) => {
    const w = waves[k],
      fade = CHOKE * rate;
    for (let j = 0; j < w.length && at + j < sum.length; j++) {
      const n = at + j,
        g = n < end ? 1 : 1 - (n - end) / fade;
      if (g <= 0) break;
      sum[n] += w[j] * v * g * BUS;
    }
  };
  for (const [t, hits] of plan) {
    const at = Math.round(t * rate);
    if (open && hits.some(([k]) => k === OPEN_HAT || k === CLOSED_HAT)) {
      open.end = at;
      open = null;
    }
    for (const [k, v] of hits) {
      if (k !== OPEN_HAT) add(k, at, VEL[v], Number.POSITIVE_INFINITY);
      else {
        open = { at, v: VEL[v], end: Number.POSITIVE_INFINITY };
        opens.push(open);
      }
    }
  }
  for (const o of opens) add(OPEN_HAT, o.at, o.v, o.end);
  return sum.map(shape);
}
