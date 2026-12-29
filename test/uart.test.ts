import { describe, expect, it } from 'vitest';
import { layout } from '../src/tools/uart/board';
import { errorText, fmtLimits, fmtPos, fmtT, received, show } from '../src/tools/uart/format';
import { driftLimits, type Fmt, frameBits, frameLen, Line, parityBit, receive, transmit } from '../src/tools/uart/line';
import { type Config, misread, rxAt, simulate, txAt } from '../src/tools/uart/sim';
import { say } from '../src/tools/uart/story';

const F8N1: Fmt = { data: 8, parity: 'n', stop: 1 };
const FORMATS: Fmt[] = ([7, 8] as const).flatMap((data) =>
  (['n', 'e', 'o'] as const).flatMap((parity) => ([1, 2] as const).map((stop) => ({ data, parity, stop }))),
);
const name = (f: Fmt) => `${f.data}${f.parity.toUpperCase()}${f.stop}`;
const run = (c: Partial<Config> = {}) => simulate({ text: 'Hello', baud: 9600, err: 0, noise: false, f: F8N1, ...c });
const bits = (byte: number, f: Fmt) =>
  frameBits(byte, f)
    .map((b) => b.v)
    .join('');

describe('1 文字のビットの並び', () => {
  it('スタートの Low・下のビットからのデータ・ストップの High の順に並ぶ', () => {
    expect(bits(0x41, F8N1)).toBe('0100000101');
  });
  it('7 ビットは上の 1 ビットを送らない', () => {
    expect(bits(0xc1, { data: 7, parity: 'n', stop: 1 })).toBe('010000011');
  });
  it('パリティは、1 の数を偶数か奇数にそろえる', () => {
    for (const byte of [0, 0x41, 0x43, 0x7f, 0xff])
      for (const [parity, odd] of [
        ['e', 0],
        ['o', 1],
      ] as const) {
        const f: Fmt = { data: 8, parity, stop: 1 },
          ones = [...byte.toString(2)].filter((x) => x === '1').length;
        expect((ones + parityBit(byte, f)) % 2).toBe(odd);
      }
  });
  it.each(FORMATS.map((f) => [name(f), f] as const))('%s の長さは、並べたビットの数と同じ', (_, f) => {
    expect(frameBits(0x55, f)).toHaveLength(frameLen(f));
  });
});

describe('受信', () => {
  it.each(FORMATS.map((f) => [name(f), f] as const))('%s: ずれがなければ、どのバイトも正しく読む', (_, f) => {
    const all = Array.from({ length: 1 << f.data }, (_, i) => i),
      line = new Line(),
      end = transmit(line, all, f, 1, 1).at(-1)?.end ?? 0,
      rx = receive(line, f, 1, end + 2);
    expect(rx.map((r) => r.byte)).toEqual(all);
    expect(rx.some((r) => r.fe || r.pe)).toBe(false);
  });
  it('3 回のうち 1 回だけの雑音は、多数決で消える', () => {
    const line = new Line();
    transmit(line, [0x41], F8N1, 1, 1);
    /* 1 ビット目の真ん中 */
    line.noise.push([2.5, 2.56]);
    const [r] = receive(line, F8N1, 1, 13);
    expect(r.reads[1].raw.filter((v) => !v)).toHaveLength(1);
    expect(r.byte).toBe(0x41);
  });
  it('待機中の短い Low は、スタートビットとみなさない', () => {
    const line = new Line();
    line.noise.push([1.2, 1.5]);
    transmit(line, [0x41], F8N1, 1, 4);
    expect(receive(line, F8N1, 1, 16).map((r) => [r.byte, Math.round(r.t0)])).toEqual([[0x41, 4]]);
  });
});

describe('読み取れるずれの範囲', () => {
  /** 時計の刻みの位置と、続けて送るバイトを替えて、どの場合も読めるか */
  const PHASES = 40,
    BYTES = [0x00, 0xff, 0x55, 0xaa, 0x01, 0x80, 0x7f, 0xfe];
  const reads = (f: Fmt, e: number): boolean => {
    const mask = (1 << f.data) - 1,
      bytes = [...BYTES, ...BYTES.toReversed()].map((b) => b & mask),
      line = new Line(),
      T = 1 + e,
      end = transmit(line, bytes, f, T, T).at(-1)?.end ?? 0;
    for (let p = 0; p < PHASES; p++) {
      const rx = receive(line, f, 1, end + 2, p / PHASES);
      if (rx.length !== bytes.length || rx.some((r, i) => r.byte !== bytes[i] || r.fe || r.pe)) return false;
    }
    return true;
  };
  it.each(FORMATS.map((f) => [name(f), f] as const))('%s: 範囲の内側は必ず読め、外側は読めない場合がある', (_, f) => {
    const [lo, hi] = driftLimits(f),
      /* 刻みの位置を 1/40 刻みで試すので、境目の幅は 1/40 刻み分になる */
      d = 0.0006;
    expect([reads(f, lo + 1e-6), reads(f, hi - 1e-6)]).toEqual([true, true]);
    expect([reads(f, lo - d), reads(f, hi + d)]).toEqual([false, false]);
  });
  it('8N1 は −4.4〜+5.6 %。パリティを付けると狭くなる', () => {
    expect(fmtLimits(driftLimits(F8N1))).toBe('−4.4〜+5.6 %');
    expect(fmtLimits(driftLimits({ ...F8N1, parity: 'e' }))).toBe('−4.0〜+5.0 %');
  });
});

describe('1 回の通信', () => {
  it('ずれがなければ、送った文字をそのまま受信する', () => {
    const s = run();
    expect([s.ok, received(s.rx), errorText(s)]).toEqual([true, 'Hello', 'なし']);
  });
  it('日本語は UTF-8 の 3 バイトずつで送り、受信したバイトから文字に戻す', () => {
    const s = run({ text: 'あa' });
    expect(s.tx.map((x) => x.byte)).toEqual([0xe3, 0x81, 0x82, 0x61]);
    expect(received(s.rx)).toBe('あa');
  });
  it('7 ビットでは日本語を送れない', () => {
    const s = run({ text: 'あ', f: { ...F8N1, data: 7 } });
    expect([s.ok, received(s.rx), errorText(s)]).toEqual([false, 'c 01 02', '送れないビット 3']);
  });
  it('範囲の内側のずれは読め、大きなずれは誤りになる', () => {
    for (const err of [-4, 5]) expect(run({ err }).ok).toBe(true);
    for (const err of [-8, 8]) expect(run({ err }).ok).toBe(false);
  });
  it('大きなずれでは、フレーミングエラーが出る', () => {
    expect(errorText(run({ err: 7 }))).toBe('フレーミング 5');
  });
  it('雑音は 1 文字おきに読み違いを起こし、パリティがあればその数だけ見つかる', () => {
    expect(errorText(run({ noise: true }))).toBe('見逃し 3');
    expect(errorText(run({ noise: true, f: { ...F8N1, parity: 'e' } }))).toBe('パリティ 3');
  });
  it('雑音で反転したビットだけを読み違いとする', () => {
    const s = run({ noise: true });
    expect(s.rx.map((r) => r.reads.filter((q) => misread(r, q)).length)).toEqual([1, 0, 1, 0, 1]);
  });
  it('文字がなければ、何も受信しない', () => {
    const s = run({ text: '' });
    expect([s.tx.length, s.rx.length, s.dur > 0]).toEqual([0, 0, true]);
    expect(fmtPos(s, s.dur)).toBe('0 µs');
  });
  it('どの設定でも、受信は送信の後を追い、全長の中に収まる', () => {
    for (const f of FORMATS)
      for (let err = -12; err <= 12; err++)
        for (const noise of [false, true]) {
          const s = run({ text: 'a~U ', f, err, noise });
          for (const r of s.rx) {
            expect(r.end).toBeGreaterThan(r.t0);
            expect(r.end).toBeLessThan(s.dur);
          }
          for (const [i, r] of s.rx.entries()) if (i) expect(r.t0).toBeGreaterThan(s.rx[i - 1].t0);
        }
  });
  it('待機中と、送受信の最中・後の文字を引ける', () => {
    const s = run();
    expect([txAt(s, 0), rxAt(s, 0)]).toEqual([undefined, undefined]);
    expect(txAt(s, s.tx[1].t0)?.byte).toBe(0x65);
    expect(rxAt(s, s.dur)?.byte).toBe(0x6f);
  });
});

describe('表記', () => {
  it('空白と、文字で表せないバイト', () => {
    expect([0x41, 0x20, 0x0a, 0xe3].map(show)).toEqual(['A', '␣', '0A', 'E3']);
  });
  it('時間は 3 桁で、µs・ms・s を使い分ける', () => {
    expect([0, 86.8e-6, 1.0417e-3, 1.5].map(fmtT)).toEqual(['0 µs', '86.8 µs', '1.04 ms', '1.5 s']);
  });
  it('再生位置は最初のスタートビットを 0 とし、送り終わりで止まる', () => {
    const s = run();
    expect([0, s.T, s.tx[0].end, s.dur].map((t) => fmtPos(s, t))).toEqual(['0 µs', '0 µs', '1.04 ms', '5.21 ms']);
  });
});

describe('一言', () => {
  /** 読み取りごとの一言 */
  const says = (c: Partial<Config>, n: number) => {
    const s = run(c);
    return s.rx[n].reads.map((q) => say(s, q.t).t);
  };
  it('待機から受信まで、起きたことの順に出る', () => {
    const s = run(),
      r = s.rx[0];
    expect(say(s, 0).t).toBe('待機中の線は High');
    expect(say(s, r.t0).t).toContain('Low への変化を検出');
    const t = says({}, 0);
    expect(t[0]).toBe('スタートビットの真ん中で Low を確認');
    expect(t[4]).toBe('4 ビット目の真ん中で読み取り → 1');
    expect(t.at(-1)).toBe('「H」を受信');
  });
  it('誤りの種類で文が変わる', () => {
    expect(says({ err: 7 }, 0).at(-1)).toContain('フレーミングエラー');
    expect(says({ noise: true }, 0).at(-1)).toBe('「H」を「I」と読み違い');
    expect(says({ noise: true, f: { ...F8N1, parity: 'e' } }, 0).slice(-2)).toEqual([
      'パリティが合わない → パリティエラー',
      'パリティエラーのまま「I」を受信',
    ]);
  });
});

describe('配線図の配置', () => {
  it('どの幅でも基板は図の中に収まり、間に線を渡す', () => {
    for (let w = 280; w <= 900; w += 20) {
      const o = layout(w);
      expect(o.l).toBeGreaterThan(0);
      expect(o.r + o.w).toBeLessThan(w);
      expect(o.r - (o.l + o.w)).toBeGreaterThan(20);
    }
  });
});
