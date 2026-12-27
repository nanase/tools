/**
 * 放送局から受信機の音までの計算。送信 → 伝搬（直接波・反射波・混信・雑音）→ IF フィルタ → 検波 → ステレオの復調。
 * AudioWorklet・Worker・テストのどこでも動く。1 回に BLOCK（128）点の音を受け取り、同じ数の音を返す。
 * 電波は搬送波を 0 Hz に移した複素数（I・Q）で扱い、標本化周波数は音の UP（10）倍
 */
import { xorshift32Step } from '@lib/num/rng';
import { GAUSS, GAUSS_MASK, lowpass, PilotNotch, TAU } from './dsp';
import { Sparks } from './sparks';
import { BLOCK, DEV_STD, PILOT_HZ, RF_BLOCK, Transmitter, UP } from './tx';

/** 電波の経路 1 本。いちばん強い経路の振幅を 1 とする */
export interface Path {
  /** 経路の番号。強さの順が替わっても同じ経路だと分かるように付ける。省くと並び順 */
  id?: number;
  a: number;
  /** 遅れ [µs] */
  us: number;
  /** 搬送波の位相 [rad] */
  ph: number;
  /** 位相の回る速さ [回/秒]（動く物からの反射） */
  rate: number;
}

/** 混信する局 */
export interface Interferer {
  /** 希望局の搬送波を 1 とした振幅 */
  a: number;
  /** 希望局との周波数の差 [Hz] */
  off: number;
  /** 最大周波数偏移 [Hz]。省くと 75 kHz */
  dev?: number;
  /** 番組の音の倍率。省くと 1 */
  gain?: number;
}

/** 受信の方式。auto は雑音に合わせて左右の差を絞る */
export type RxMode = 'auto' | 'stereo' | 'mono';

/** 変調・電波・受信機の条件 */
export interface LinkParams {
  dev: number;
  stereo: boolean;
  /** プリエンファシスの時定数 [s]。0 は掛けない */
  pre: number;
  gain: number;
  limit: boolean;
  /** 振幅 1 の搬送波と、200 kHz の帯域の雑音の比 [dB] */
  cnr: number;
  /** 経路。8 本まで使う */
  paths: Path[];
  intf: Interferer | null;
  /** 自動車の点火の雑音 [回/秒] */
  impulse: number;
  /** IF フィルタの帯域幅 [Hz] */
  ifbw: number;
  mode: RxMode;
  /** ディエンファシスの時定数 [s]。0 は掛けない */
  de: number;
  /** 受信機が合わせる周波数と、希望局の周波数の差 [Hz] */
  tune: number;
  /** 受信機の振幅制限 */
  limiter: boolean;
}

export const LINK_DEFAULTS: Readonly<LinkParams> = {
  dev: DEV_STD,
  stereo: true,
  pre: 50e-6,
  gain: 1,
  limit: true,
  cnr: 50,
  paths: [{ a: 1, us: 0, ph: 0, rate: 0 }],
  intf: null,
  impulse: 0,
  ifbw: 200000,
  mode: 'auto',
  de: 50e-6,
  tune: 0,
  limiter: true,
};

/** 受信した音の、番組の音からの遅れ [サンプル]。フィルタの遅れの合計 */
export const LATENCY = 60;

const MAX_PATHS = 8;
/** 足している経路のスロットの数。消える経路と現れる経路が、1 まとまりの間だけ重なる */
const VOICES = 2 * MAX_PATHS;
/** 遅れて届く経路のための位相の輪の長さ（2 の累乗）。480 kHz で約 8.5 ms */
const RING = 4096;
/** IF フィルタと音のフィルタの係数の数 */
const IF_TAPS = 48,
  AUDIO_TAPS = 160;
/** 表示用に写しておく点の数。電波と、多重信号 */
export const CAP_RF = 2048,
  CAP_MPX = 4096;
/** CNR を決める帯域 [Hz] */
const NOISE_BW = 200000;
/** 振幅制限を切った受信機が扱える振幅の上限（平均に対する倍率）。点火の雑音のような大きいパルスは、ここで頭打ちになる */
const IF_CLIP = 6;

/** 足している経路。複素振幅 i・q は、次のまとまりの値へ直線でつなぐ */
interface Voice {
  /** 経路の番号。空いているスロットは −1 */
  id: number;
  i: number;
  q: number;
  us: number;
  /** このまとまりでも届いている */
  live: boolean;
}

/** IF フィルタの係数。bw は帯域幅 [Hz]、rate は電波の計算の標本化周波数 [Hz] */
export const ifTaps = (bw: number, rate: number): Float32Array<ArrayBuffer> => lowpass(IF_TAPS, bw / 2 / rate, 45);

/** 作るのに時間のかかる係数。音の流れの外で作って渡せるようにしてある */
export interface Filters {
  ifTaps: Float32Array;
  /** 表示用のフィルタ。off は合わせた局の周波数の差 [Hz] */
  edge: EdgeTaps;
}

/** 表示用のコピー。nRf・nMpx を 0 に戻すと、次の process から取り直す */
export interface Capture {
  I: Float32Array;
  Q: Float32Array;
  /** 検波した多重信号 */
  M: Float32Array;
  /** 送った多重信号 */
  T: Float32Array;
  nRf: number;
  nMpx: number;
}

export class Link {
  readonly p: LinkParams = { ...LINK_DEFAULTS, paths: LINK_DEFAULTS.paths.map((q) => ({ ...q })) };
  readonly cap: Capture = {
    I: new Float32Array(CAP_RF),
    Q: new Float32Array(CAP_RF),
    M: new Float32Array(CAP_MPX),
    T: new Float32Array(CAP_MPX),
    nRf: 0,
    nMpx: 0,
  };
  /** 検波した多重信号（直前の 1 まとまり。1 は 75 kHz の偏移） */
  readonly mpx = new Float32Array(RF_BLOCK);
  /** パイロットに同期している度合い 0〜1 */
  lock = 0;
  /** 左右の差を混ぜている割合 0〜1 */
  blend = 0;
  /** 弁別器の出力が跳んだ数 [回/秒]（ならした値） */
  clicks = 0;
  /** 音より高い所の雑音の電力（ならした値） */
  noise = 0;
  /** パイロットの大きさ（同期しているとき約 0.045） */
  pilot = 0;

  private readonly rate: number;
  private readonly tx: Transmitter;
  private readonly tx2: Transmitter;
  private readonly intfTx = { dev: DEV_STD, stereo: true, gain: 1, limit: true };
  private readonly ring = new Float64Array(RING);
  private ringAt = 0;
  private readonly I = new Float32Array(RF_BLOCK);
  private readonly Q = new Float32Array(RF_BLOCK);
  private readonly intfI = new Float32Array(RF_BLOCK);
  private readonly intfQ = new Float32Array(RF_BLOCK);
  private readonly silence = new Float32Array(BLOCK);
  private readonly voices: Voice[] = Array.from({ length: VOICES }, () => ({ id: -1, i: 0, q: 0, us: 0, live: false }));
  private readonly sparks = new Sparks();
  private seed = 88172645;
  private offPhase = 0;
  private tunePhase = 0;

  private ifbw = Number.NaN;
  private ifTaps: Float32Array = new Float32Array(IF_TAPS);
  private readonly ifI = new Float32Array(2 * IF_TAPS);
  private readonly ifQ = new Float32Array(2 * IF_TAPS);
  private ifAt = 0;
  private prevI = 1;
  private prevQ = 0;
  private ampAvg = 1;

  private readonly audioTaps: Float32Array;
  private readonly mainHist = new Float32Array(2 * AUDIO_TAPS);
  private readonly subHist = new Float32Array(2 * AUDIO_TAPS);
  private audioAt = 0;
  private pll = 0;
  private pllInt = 0;
  private pilotQ = 0;
  private autoBlend = 0;
  private deK = 1;
  private outL = 0;
  private outR = 0;
  private dcL = 0;
  private dcR = 0;
  private readonly notchL: PilotNotch;
  private readonly notchR: PilotNotch;
  private hx1 = 0;
  private hx2 = 0;
  private hy1 = 0;
  private hy2 = 0;
  private readonly edge: EdgeFilter;

  constructor(private readonly fs: number) {
    this.rate = fs * UP;
    this.tx = new Transmitter(fs);
    this.tx2 = new Transmitter(fs);
    this.audioTaps = lowpass(AUDIO_TAPS, 17000 / this.rate, 60);
    this.notchL = new PilotNotch(fs);
    this.notchR = new PilotNotch(fs);
    this.edge = new EdgeFilter(this.rate);
    this.set({});
  }

  /** 条件を替える。渡した鍵だけを替え、途中の状態は保つ。条件に合う係数があれば filters で渡す */
  set(q: Partial<LinkParams>, filters: Partial<Filters> = {}): void {
    const p = Object.assign(this.p, q);
    if (this.tx.tau !== p.pre) {
      this.tx.setPre(p.pre);
      this.tx2.setPre(p.pre);
    }
    if (this.ifbw !== p.ifbw) {
      this.ifbw = p.ifbw;
      this.ifTaps = filters.ifTaps ?? ifTaps(p.ifbw, this.rate);
    }
    if (filters.edge) this.edge.taps = filters.edge;
    this.deK = p.de ? 1 - Math.exp(-1 / (p.de * this.fs)) : 1;
  }

  /** 番組の音 left・right を通し、受信した音を outL・outR に書く。intfL・intfR は混信する局の番組 */
  process(
    left: Float32Array,
    right: Float32Array,
    outL: Float32Array,
    outR: Float32Array,
    intfL: Float32Array = this.silence,
    intfR: Float32Array = intfL,
  ): void {
    this.tx.run(left, right, this.p);
    this.propagate();
    this.interfere(intfL, intfR);
    this.addNoise();
    this.capture();
    this.discriminate();
    this.decode(outL, outR);
  }

  /** 経路ごとに位相を遅らせて足す。遅れの端数は直線補間 */
  private propagate(): void {
    const { I, Q, ring, voices } = this,
      phase = this.tx.phase,
      paths = this.p.paths,
      mask = RING - 1,
      w = this.ringAt,
      dt = BLOCK / this.fs;
    for (let i = 0; i < RF_BLOCK; i++) ring[(w + i) & mask] = phase[i];
    I.fill(0);
    Q.fill(0);
    const n = Math.min(paths.length, MAX_PATHS);
    for (let k = 0; k < n; k++) {
      const c = paths[k];
      c.ph += TAU * c.rate * dt;
      const v = this.voice(c.id ?? k);
      v.live = true;
      v.us = c.us;
      this.mix(v, c.a * Math.cos(c.ph), c.a * Math.sin(c.ph));
    }
    /* 届かなくなった経路は、1 まとまりで 0 へ落とす */
    for (const v of voices) {
      if (v.id >= 0 && !v.live) {
        this.mix(v, 0, 0);
        v.id = -1;
      }
      v.live = false;
    }
    if (this.tx.wrap) for (let i = 0; i < RING; i++) ring[i] -= this.tx.wrap;
    this.ringAt = (w + RF_BLOCK) & mask;
  }

  /** 番号 id の経路のスロット。なければ空いているスロットを、振幅 0 から始める */
  private voice(id: number): Voice {
    const { voices } = this;
    let free: Voice | null = null;
    for (const v of voices) {
      if (v.id === id) return v;
      if (!free && v.id < 0) free = v;
    }
    const v = free ?? voices[0];
    v.id = id;
    v.i = v.q = 0;
    return v;
  }

  /** 経路 v を、振幅を i1・q1 まで動かしながら足す */
  private mix(v: Voice, i1: number, q1: number): void {
    const { I, Q, ring } = this,
      mask = RING - 1,
      w = this.ringAt,
      delay = v.us * 1e-6 * this.rate,
      whole = Math.floor(delay),
      frac = delay - whole;
    let ai = v.i,
      aq = v.q;
    const di = (i1 - ai) / RF_BLOCK,
      dq = (q1 - aq) / RF_BLOCK;
    v.i = i1;
    v.q = q1;
    for (let i = 0; i < RF_BLOCK; i++) {
      const a = ring[(w + i - whole) & mask],
        b = ring[(w + i - whole - 1) & mask],
        f = a + (b - a) * frac,
        co = Math.cos(f),
        si = Math.sin(f);
      ai += di;
      aq += dq;
      I[i] += ai * co - aq * si;
      Q[i] += ai * si + aq * co;
    }
  }

  /**
   * 混信する局の電波を作って足す。受信機が合わせた周波数から標本化周波数の半分より離れた局は、折り返して
   * 反対側の周波数に現れるので足さない（実際の受信機でも IF フィルタで落ちる）
   */
  private interfere(left: Float32Array, right: Float32Array): void {
    const { I, Q, intfI, intfQ, p } = this,
      it = p.intf;
    if (!it) return;
    const step = (TAU * it.off) / this.rate;
    this.intfTx.dev = it.dev ?? DEV_STD;
    this.intfTx.gain = it.gain ?? 1;
    this.tx2.run(left, right, this.intfTx);
    const phase = this.tx2.phase;
    let o = this.offPhase;
    for (let i = 0; i < RF_BLOCK; i++) {
      o += step;
      const f = phase[i] + o;
      intfI[i] = it.a * Math.cos(f);
      intfQ[i] = it.a * Math.sin(f);
    }
    this.offPhase = o % TAU;
    if (this.inBand(it))
      for (let i = 0; i < RF_BLOCK; i++) {
        I[i] += intfI[i];
        Q[i] += intfQ[i];
      }
  }

  private inBand(it: Interferer): boolean {
    return Math.abs(it.off - this.p.tune) <= this.rate / 2;
  }

  /** 熱雑音と外来雑音（白色）、自動車の点火の雑音（短いパルス）を足す */
  private addNoise(): void {
    const { I, Q, p } = this,
      sigma = Math.sqrt((10 ** (-p.cnr / 10) * (this.rate / NOISE_BW)) / 2);
    let s = this.seed;
    for (let i = 0; i < RF_BLOCK; i++) {
      s = xorshift32Step(s);
      I[i] += sigma * GAUSS[s & GAUSS_MASK];
      Q[i] += sigma * GAUSS[(s >>> 16) & GAUSS_MASK];
    }
    this.seed = s;
    if (p.impulse > 0) this.sparks.add(I, Q, p.impulse, BLOCK / this.fs, 10 ** (-p.cnr / 20));
  }

  /** 表示用に電波を写す。混信する局は、端で折り返した分を落としたものに差し替える（受信機には使わない） */
  private capture(): void {
    const { cap, I, Q, intfI, intfQ } = this,
      it = this.p.intf;
    if (cap.nRf >= CAP_RF) return;
    const n = Math.min(RF_BLOCK, CAP_RF - cap.nRf);
    cap.I.set(I.subarray(0, n), cap.nRf);
    cap.Q.set(Q.subarray(0, n), cap.nRf);
    if (it) {
      this.edge.run(intfI, intfQ, it.off);
      const had = this.inBand(it) ? 1 : 0;
      for (let i = 0; i < n; i++) {
        cap.I[cap.nRf + i] += this.edge.I[i] - had * intfI[i];
        cap.Q[cap.nRf + i] += this.edge.Q[i] - had * intfQ[i];
      }
    }
    cap.nRf += n;
  }

  /** 同調 → IF フィルタ → 振幅制限と周波数の弁別。mpx に検波した多重信号を書く */
  private discriminate(): void {
    const { I, Q, ifTaps, ifI, ifQ, mpx, p, cap } = this,
      kd = this.rate / (TAU * DEV_STD),
      step = (-TAU * p.tune) / this.rate,
      half = IF_TAPS >> 1,
      clip = p.impulse ? IF_CLIP : Number.POSITIVE_INFINITY;
    let at = this.ifAt,
      pi = this.prevI,
      pq = this.prevQ,
      t = this.tunePhase,
      clicks = 0;
    for (let i = 0; i < RF_BLOCK; i++) {
      let a = I[i],
        b = Q[i];
      if (step !== 0) {
        t += step;
        const c = Math.cos(t),
          d = Math.sin(t),
          x = a * c - b * d;
        b = a * d + b * c;
        a = x;
      }
      ifI[at] = a;
      ifI[at + IF_TAPS] = a;
      ifQ[at] = b;
      ifQ[at + IF_TAPS] = b;
      at++;
      /* 係数は左右対称なので、両端から足して掛け算を半分にする */
      let x = 0,
        y = 0;
      for (let k = 0, u = at, v = at + IF_TAPS - 1; k < half; k++, u++, v--) {
        const h = ifTaps[k];
        x += h * (ifI[u] + ifI[v]);
        y += h * (ifQ[u] + ifQ[v]);
      }
      if (at === IF_TAPS) at = 0;
      /* 隣り合うサンプルの位相の差が周波数の偏移になる。角度だけを使うので、振幅の変動は落ちる（振幅制限） */
      let v = Math.atan2(y * pi - x * pq, x * pi + y * pq) * kd;
      if (!p.limiter) {
        const amp = Math.min(Math.sqrt(x * x + y * y), clip * this.ampAvg);
        this.ampAvg += (amp - this.ampAvg) * 1e-4;
        v *= amp / (this.ampAvg + 1e-9);
      }
      if (v > 2.6 || v < -2.6) clicks++;
      mpx[i] = v;
      pi = x;
      pq = y;
    }
    this.ifAt = at;
    this.prevI = pi;
    this.prevQ = pq;
    this.tunePhase = t % TAU;
    this.clicks += ((clicks * this.fs) / BLOCK - this.clicks) * 0.02;
    if (cap.nMpx < CAP_MPX) {
      const n = Math.min(RF_BLOCK, CAP_MPX - cap.nMpx);
      cap.M.set(mpx.subarray(0, n), cap.nMpx);
      cap.T.set(this.tx.mpx.subarray(0, n), cap.nMpx);
      cap.nMpx += n;
    }
  }

  /** パイロットに同期して 38 kHz を作り、左右の差を取り出して音にする */
  private decode(outL: Float32Array, outR: Float32Array): void {
    const { mpx, audioTaps, mainHist, subHist, p } = this,
      w0 = (TAU * PILOT_HZ) / this.rate,
      target = p.mode === 'mono' || this.lock <= 0.5 ? 0 : p.mode === 'stereo' ? 1 : this.autoBlend;
    let { pll, pllInt, pilot, pilotQ, audioAt: at } = this;
    for (let i = 0, k = 0; i < BLOCK; i++) {
      for (let j = 0; j < UP; j++, k++) {
        const x = mpx[k];
        pll += w0 + pllInt;
        if (pll > TAU) pll -= TAU;
        const sn = Math.sin(pll),
          cs = Math.cos(pll);
        pilotQ += (x * cs - pilotQ) * 2e-4;
        pilot += (x * sn - pilot) * 2e-4;
        pllInt += pilotQ * 2.2e-7;
        pll += pilotQ * 1.5e-3;
        /* sin 2θ = 2 sin θ cos θ。復調の 2 倍と合わせて 4 倍 */
        const sub = 2 * x * 2 * sn * cs;
        mainHist[at] = x;
        mainHist[at + AUDIO_TAPS] = x;
        subHist[at] = sub;
        subHist[at + AUDIO_TAPS] = sub;
        if (++at === AUDIO_TAPS) at = 0;
      }
      let main = 0,
        side = 0;
      for (let c = 0; c < AUDIO_TAPS; c++) {
        main += audioTaps[c] * mainHist[at + c];
        side += audioTaps[c] * subHist[at + c];
      }
      this.blend += (target - this.blend) * 0.0008;
      side *= this.blend;
      this.outL += (main + side - this.outL) * this.deK;
      this.outR += (main - side - this.outR) * this.deK;
      /* 同調のずれで付く直流を落とす（約 4 Hz の高域通過） */
      this.dcL += (this.outL - this.dcL) * 5e-4;
      this.dcR += (this.outR - this.dcR) * 5e-4;
      outL[i] = this.notchL.step(this.outL - this.dcL);
      outR[i] = this.notchR.step(this.outR - this.dcR);
    }
    /* パイロットは 19 kHz ± 2 Hz。雑音で離れすぎないよう ± 6 Hz に収め、同期していない間は 0 へ戻す */
    const lim = (TAU * 6) / this.rate;
    pllInt = Math.max(-lim, Math.min(lim, pllInt));
    if (this.lock < 0.5) pllInt *= 0.98;
    this.audioAt = at;
    this.pll = pll;
    this.pllInt = pllInt;
    this.pilot = pilot;
    this.pilotQ = pilotQ;
    this.lock += ((pilot > 0.02 && Math.abs(pilotQ) < 0.02 ? 1 : 0) - this.lock) * 0.01;
    this.noise += (this.hiss() - this.noise) * 0.02;
    this.autoBlend = Math.min(1, Math.max(0, Math.log10(0.02 / (Math.max(0, this.noise) + 1e-12)) / 1.2));
  }

  /** 検波出力の、音より高い所（88 kHz 付近）の電力。弱い電波ほど増えるので、自動のときに左右の差を絞る目安にする */
  private hiss(): number {
    const { mpx } = this,
      r = 0.93,
      w = (TAU * 88000) / this.rate,
      c = 2 * r * Math.cos(w),
      d = r * r;
    let { hx1, hx2, hy1, hy2 } = this,
      sum = 0;
    for (let i = 0; i < RF_BLOCK; i++) {
      const x = mpx[i],
        y = (x - hx2) * 0.035 + c * hy1 - d * hy2;
      hy2 = hy1;
      hy1 = y;
      hx2 = hx1;
      hx1 = x;
      sum += y * y;
    }
    this.hx1 = hx1;
    this.hx2 = hx2;
    this.hy1 = hy1;
    this.hy2 = hy2;
    return sum / RF_BLOCK;
  }
}

/** 表示用のフィルタの係数（複素数） */
export interface EdgeTaps {
  /** 合わせた局の、中心からの周波数の差 [Hz] */
  off: number;
  re: Float32Array;
  im: Float32Array;
}
const EDGE_TAPS = 96;
/** 周波数の差がこれより小さい局は、端まで届かないので通さない [Hz] */
export const EDGE_FROM = 60000;

/** 通す帯域を、局の側の端までの片側へずらした低域通過。rate は電波の計算の標本化周波数 [Hz] */
export function edgeTaps(off: number, rate: number): EdgeTaps {
  const n = EDGE_TAPS,
    h = lowpass(n, Math.min(0.49, (rate / 2 - Math.abs(off) / 2) / rate), 60),
    w = (TAU * off) / 2 / rate,
    mid = (n - 1) / 2;
  return { off, re: h.map((v, i) => v * Math.cos(w * (i - mid))), im: h.map((v, i) => v * Math.sin(w * (i - mid))) };
}

/** 表示用のフィルタ。混信する局のうち、標本化周波数の半分（± 240 kHz）を超えて反対側へ折り返した分を落とす */
class EdgeFilter {
  readonly I = new Float32Array(RF_BLOCK);
  readonly Q = new Float32Array(RF_BLOCK);
  /** 今の係数。局の周波数と合わなければ作り直す */
  taps: EdgeTaps | null = null;
  private readonly histI = new Float32Array(EDGE_TAPS + RF_BLOCK);
  private readonly histQ = new Float32Array(EDGE_TAPS + RF_BLOCK);

  constructor(private readonly rate: number) {}

  run(inI: Float32Array, inQ: Float32Array, off: number): void {
    const { histI, histQ, I, Q } = this,
      n = EDGE_TAPS;
    histI.copyWithin(0, RF_BLOCK);
    histI.set(inI, n);
    histQ.copyWithin(0, RF_BLOCK);
    histQ.set(inQ, n);
    if (Math.abs(off) < EDGE_FROM) {
      I.set(inI);
      Q.set(inQ);
      return;
    }
    if (this.taps?.off !== off) this.taps = edgeTaps(off, this.rate);
    const { re, im } = this.taps;
    for (let i = 0; i < RF_BLOCK; i++) {
      let a = 0,
        b = 0;
      for (let k = 0; k < n; k++) {
        const u = histI[i + n - k],
          v = histQ[i + n - k];
        a += u * re[k] - v * im[k];
        b += u * im[k] + v * re[k];
      }
      I[i] = a;
      Q[i] = b;
    }
  }
}
