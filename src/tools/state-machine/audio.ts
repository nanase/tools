/**
 * ステートマシンのページの音。場面の動き（scenes-*.ts）から名前で呼ぶ効果音を、Web Audio で合成して鳴らす。
 * 「音」は初めから入で、ページで最初に何か操作した時点（unlockSound）で AudioContext を作って鳴り始める。
 * それまでと、「音」を切っている間は何もしない
 */
import { makeContext } from '@lib/audio/context';
import { random } from '@lib/num/rng';

let ctx: AudioContext | null = null;
let out: GainNode | null = null;
let on = true;
/** ページで最初の操作があったか（ブラウザが音を許すのはユーザーの操作の後） */
let armed = false;
/**
 * 全体の大きさ。13 場面（2026-11-28 にトイレの自動洗浄を外す前は 14 場面）の短い通しを続けて鳴らした積分の大きさが −26 LUFS 前後になる値（2026-11-27 の聴き比べの案 A の倍率）。
 * 場面ごとの大きさの差（エレベータの到着音は大きく、扇風機のボタンは小さい）はそのまま残す
 */
const MASTER = 1.71;

/** 鳴らせるときの AudioContext */
const live = (): AudioContext | null => (on && armed ? ac() : null);
function ac(): AudioContext | null {
  if (!ctx) {
    try {
      const c = makeContext();
      if (!c) return null;
      ctx = c;
      out = c.createGain();
      out.gain.value = MASTER;
      out.connect(c.destination);
    } catch {
      return null;
    }
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

interface ToneOpt {
  type?: OscillatorType;
  vol?: number;
  at?: number;
  f2?: number | null;
  att?: number;
}
function tone(
  f: number,
  dur = 0.12,
  { type = 'sine', vol = 0.18, at = 0, f2 = null, att = 0.004 }: ToneOpt = {},
): void {
  const a = live();
  if (!a || !out) return;
  const t = a.currentTime + at,
    o = a.createOscillator(),
    g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + att);
  g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + dur + 0.02);
}
interface NoiseOpt {
  at?: number;
  vol?: number;
  f?: number;
  q?: number;
  type?: BiquadFilterType;
  att?: number;
}
function noise(
  dur: number,
  { at = 0, vol = 0.2, f = 800, q = 0.7, type = 'lowpass', att = 0.02 }: NoiseOpt = {},
): void {
  const a = live();
  if (!a || !out) return;
  const t = a.currentTime + at,
    b = a.createBuffer(1, Math.floor(a.sampleRate * dur), a.sampleRate),
    d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = random() * 2 - 1;
  const src = a.createBufferSource(),
    fl = a.createBiquadFilter(),
    g = a.createGain();
  src.buffer = b;
  fl.type = type;
  fl.frequency.value = f;
  fl.Q.value = q;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + att);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(fl).connect(g).connect(out);
  src.start(t);
}
function thud(at = 0, vol = 0.35): void {
  const a = live();
  if (!a || !out) return;
  const t = a.currentTime + at,
    len = 0.18,
    b = a.createBuffer(1, Math.floor(a.sampleRate * len), a.sampleRate),
    d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (random() * 2 - 1) * Math.exp(-i / (a.sampleRate * 0.03));
  const src = a.createBufferSource(),
    f = a.createBiquadFilter(),
    g = a.createGain();
  src.buffer = b;
  f.type = 'lowpass';
  f.frequency.value = 320;
  g.gain.value = vol;
  src.connect(f).connect(g).connect(out);
  src.start(t);
  tone(90, 0.16, { at, vol: vol * 0.6, f2: 50 });
}

/* 続く音（電子レンジのうなり）。音を切っている間も鳴らしたい状態は覚えておき、入れたときに鳴らし始める */
let hum: { o: OscillatorNode[]; g: GainNode } | null = null;
let humWant: [number, number] | null = null;
function humOn(f = 110, vol = 0.05): void {
  humWant = [f, vol];
  if (hum) return;
  const a = live();
  if (!a || !out) return;
  const o = a.createOscillator(),
    o2 = a.createOscillator(),
    g = a.createGain(),
    lp = a.createBiquadFilter();
  o.type = 'sawtooth';
  o.frequency.value = f;
  o2.type = 'sine';
  o2.frequency.value = f * 2;
  lp.type = 'lowpass';
  lp.frequency.value = 500;
  g.gain.setValueAtTime(0, a.currentTime);
  g.gain.linearRampToValueAtTime(vol, a.currentTime + 0.1);
  o.connect(lp);
  o2.connect(lp);
  lp.connect(g).connect(out);
  o.start();
  o2.start();
  hum = { o: [o, o2], g };
}
function humOff(): void {
  humWant = null;
  humStop();
}
function humStop(): void {
  if (!hum || !ctx) return;
  const t = ctx.currentTime;
  /* 鳴らし始めの上がり（0.1 秒）の途中で止めても、予定した上がりが残らないように消してから下げる */
  hum.g.gain.cancelScheduledValues(t);
  hum.g.gain.setValueAtTime(hum.g.gain.value, t);
  hum.g.gain.setTargetAtTime(0, t + 0.005, 0.03);
  for (const o of hum.o) o.stop(t + 0.2);
  hum = null;
}

/** 場面が鳴らす音 */
export const sfx = {
  coin: (at = 0) => {
    tone(3950, 0.09, { at, vol: 0.07, type: 'triangle' });
    tone(5200, 0.18, { at: at + 0.01, vol: 0.05 });
    tone(2600, 0.12, { at: at + 0.04, vol: 0.05 });
  },
  drop: (at = 0) => thud(at),
  beep: (at = 0) => {
    tone(2400, 0.07, { at, vol: 0.12, type: 'square' });
    tone(2400, 0.09, { at: at + 0.11, vol: 0.12, type: 'square' });
  },
  chime: (at = 0) => {
    tone(659, 0.55, { at, vol: 0.2, type: 'triangle' });
    tone(523, 0.8, { at: at + 0.42, vol: 0.2, type: 'triangle' });
  },
  piyo: (at = 0) => {
    tone(2700, 0.07, { at, vol: 0.06, f2: 1900 });
    tone(2700, 0.07, { at: at + 0.16, vol: 0.06, f2: 1900 });
  },
  click: (at = 0) => tone(1800, 0.025, { at, vol: 0.05, type: 'square' }),
  kan: () => tone(740, 0.22, { type: 'square', vol: 0.05 }),
  whir: (up: boolean) => tone(up ? 160 : 220, 0.9, { type: 'triangle', vol: 0.06, f2: up ? 230 : 150, att: 0.08 }),
  pon: () => {
    tone(988, 0.9, { vol: 0.14 });
    tone(784, 1.1, { at: 0.35, vol: 0.12 });
  },
  chin: () => {
    tone(2093, 1.2, { vol: 0.12 });
    tone(4186, 0.5, { vol: 0.03 });
  },
  tick: (hi: boolean) => tone(hi ? 2600 : 1900, 0.03, { type: 'square', vol: 0.05 }),
  shutter: () => {
    noise(0.05, { vol: 0.3, f: 4000, type: 'highpass' });
    noise(0.06, { at: 0.09, vol: 0.25, f: 2500, type: 'highpass' });
  },
  pipi: () => {
    tone(3000, 0.05, { vol: 0.08 });
    tone(3000, 0.05, { at: 0.09, vol: 0.08 });
  },
  end3: () => {
    for (const t of [0, 0.3, 0.6]) tone(1568, 0.2, { at: t, vol: 0.12, type: 'triangle' });
  },
  print: () => noise(0.5, { vol: 0.07, f: 2200, type: 'bandpass', q: 3 }),
  humOn,
  humOff,
};
export type Sfx = typeof sfx;

/** 音を入れる・切る。入れるのは押したときだけ（ブラウザが音を許すのはユーザーの操作の中） */
export function setSound(v: boolean): void {
  on = v;
  if (!v) humStop();
  else if (live() && humWant) humOn(...humWant);
}
/** ページで最初の操作を受けたときに呼ぶ（操作の中で AudioContext を作り、続く音を鳴らし始める） */
export function unlockSound(): void {
  if (armed) return;
  armed = true;
  if (live() && humWant) humOn(...humWant);
}
export const soundOn = (): boolean => on;
/** 画面が隠れたときに続く音を止める（戻ったら今の状態のまま鳴らし直す） */
export function soundHidden(hidden: boolean): void {
  if (hidden) humStop();
  else if (on && humWant) humOn(...humWant);
}
