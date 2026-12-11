/**
 * 同梱曲の .mid を FMシンセサイザの音源でオフラインに鳴らし、長さ・同時発音数・大きさを確かめる（残響とコンプレッサーなし）。
 *
 *   bun scripts/fm-songs/check.ts src/tools/fm-synthesizer/songs/fm-groove.mid
 *   bun scripts/fm-songs/check.ts <file.mid> --parts      # パートごとの大きさも（パートの数だけ時間がかかる）
 *   bun scripts/fm-songs/check.ts <file.mid> --wav out.wav
 *
 * 大きさは画面の既定の音量（VOL0）を掛けた K 特性の LUFS。基準は fm-groove.mid（同じ条件で測った値と比べる）
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { DRUM_PART, MAX_VOICES, PARTS, Synth, VOL0 } from '../../src/lib/acoustics/fm/engine';
import { DRUM_DEFAULT, DRUM_TONES, GM_TONES } from '../../src/lib/acoustics/fm/tones';
import { GM_NAMES } from '../../src/lib/music/gm';
import { BEND, CC, OFF, ON, PC, parseSmf } from '../../src/lib/music/smf';
import { TempoMap } from '../../src/lib/music/tempo';
import { dbToAmp } from '../../src/lib/num/db';
import { integrated, kWeight } from '../loudness-meter';

const SR = 48000,
  BL = 128;
const args = process.argv.slice(2),
  file = args.find((a) => !a.startsWith('--') && !args[args.indexOf(a) - 1]?.startsWith('--wav')),
  wantParts = args.includes('--parts'),
  wavAt = args.indexOf('--wav'),
  wav = wavAt >= 0 ? args[wavAt + 1] : undefined;
if (!file) throw new Error('MIDI ファイルを渡してください');

const smf = parseSmf(readFileSync(file)),
  tm = new TempoMap(smf.tempo),
  sec = (b: number) => (tm.tau(b) * 60) / smf.bpm;

interface Out {
  l: Float32Array;
  r: Float32Array;
  maxV: number;
  steals: number;
}
/** only を渡すと、そのチャンネルだけ鳴らす */
function render(only?: number): Out {
  const s = new Synth(SR, GM_TONES[0], DRUM_DEFAULT);
  for (const [n, t] of Object.entries(DRUM_TONES)) s.drums.set(Number(n), t);
  const end = sec(smf.end) + 3,
    n = Math.ceil((end * SR) / BL) * BL,
    l = new Float32Array(n),
    r = new Float32Array(n),
    bl = new Float32Array(BL),
    br = new Float32Array(BL),
    ev = smf.ev.map((e) => ({ ...e, i: Math.round(sec(e.b) * SR) }));
  let qi = 0,
    maxV = 0,
    steals = 0;
  for (let i = 0; i < n; i += BL) {
    while (qi < ev.length && ev[qi].i < i + BL) {
      const e = ev[qi++];
      if (only !== undefined && e.ch !== only && e.k !== PC && e.k !== CC) continue;
      if (e.k === ON) s.noteOn(e.ch, e.a, e.v / 127);
      else if (e.k === OFF) s.noteOff(e.ch, e.a);
      else if (e.k === PC) {
        if (e.ch !== DRUM_PART) s.parts[e.ch].tone = GM_TONES[e.a];
      } else if (e.k === CC) s.cc(e.ch, e.a, e.v);
      else if (e.k === BEND) s.bend(e.ch, e.v);
      if (only !== undefined) for (let k = 0; k < PARTS; k++) s.parts[k].mute = k !== only;
    }
    const live = s.voices.filter((v) => !v.stolen).length;
    maxV = Math.max(maxV, live);
    steals += s.voices.filter((v) => v.stolen).length > 0 && live >= MAX_VOICES ? 1 : 0;
    s.render(bl, br, BL);
    l.set(bl, i);
    r.set(br, i);
  }
  const g = dbToAmp(VOL0);
  for (let i = 0; i < n; i++) {
    l[i] *= g;
    r[i] *= g;
  }
  return { l, r, maxV, steals };
}

function lufs(l: Float32Array, r: Float32Array): { lufs: number; peak: number } {
  const ch = [l, r].map((x) => {
    const [a, b] = kWeight(SR);
    const st = [0, 0, 0, 0],
      y = new Float64Array(x.length);
    for (let i = 0; i < x.length; i++) {
      const v = x[i],
        u = a.b0 * v + st[0];
      st[0] = a.b1 * v - a.a1 * u + st[1];
      st[1] = a.b2 * v - a.a2 * u;
      const w = b.b0 * u + st[2];
      st[2] = b.b1 * u - b.a1 * w + st[3];
      st[3] = b.b2 * u - b.a2 * w;
      y[i] = w;
    }
    return y;
  });
  const sub = SR / 10,
    ms: number[] = [];
  for (let i = 0; i + sub <= l.length; i += sub) {
    let s = 0;
    for (let j = i; j < i + sub; j++) s += ch[0][j] ** 2 + ch[1][j] ** 2;
    ms.push(s / sub);
  }
  let peak = 0;
  for (let i = 0; i < l.length; i++) peak = Math.max(peak, Math.abs(l[i]), Math.abs(r[i]));
  return { lufs: integrated(ms), peak: 20 * Math.log10(peak || 1e-9) };
}

const t0 = performance.now(),
  all = render(),
  m = lufs(all.l, all.r),
  dur = sec(smf.end),
  progs = new Map<number, number>();
for (const e of smf.ev) if (e.k === PC && !progs.has(e.ch)) progs.set(e.ch, e.a);
const notes = smf.ev.filter((e) => e.k === ON).length;
console.log(`${file}`);
console.log(
  `長さ ${Math.floor(dur / 60)}:${String(Math.round(dur % 60)).padStart(2, '0')}（${dur.toFixed(1)} s）・音 ${notes}・最大の同時発音 ${all.maxV}（上限 ${MAX_VOICES}${all.steals ? `、上限に達したブロック ${all.steals}` : ''}）`,
);
console.log(`大きさ ${m.lufs.toFixed(1)} LUFS（残響なし）・ピーク ${m.peak.toFixed(1)} dBFS`);
for (const c of smf.chans) {
  const names = c === DRUM_PART ? 'ドラム' : GM_NAMES[progs.get(c) ?? 0];
  let lv = '';
  if (wantParts) {
    const o = render(c),
      x = lufs(o.l, o.r);
    lv = ` ${x.lufs.toFixed(1)} LUFS（全体との差 ${(x.lufs - m.lufs).toFixed(1)} LU）`;
  }
  const tr = smf.ev.find((e) => e.ch === c && e.k === ON)?.tr ?? -1;
  console.log(`  ch${c + 1} ${smf.names[tr] ?? ''}（${names}）${lv}`);
}
if (wav) {
  const n = all.l.length,
    buf = Buffer.alloc(44 + n * 4);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + n * 4, 4);
  buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(SR, 24);
  buf.writeUInt32LE(SR * 4, 28);
  buf.writeUInt16LE(4, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) {
    buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, all.l[i])) * 32767), 44 + i * 4);
    buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, all.r[i])) * 32767), 46 + i * 4);
  }
  writeFileSync(wav, buf);
}
console.log(`計算 ${((performance.now() - t0) / 1000).toFixed(1)} s`);
