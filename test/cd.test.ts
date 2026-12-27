import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { Drive, type Settings } from '../src/tools/cd/drive';
import { EFM } from '../src/tools/cd/efm-table';
import { encode, FRAME_BITS, syndromes, toChannel } from '../src/tools/cd/encode';
import { returned, spotTable } from '../src/tools/cd/optics';
import { Pace } from '../src/tools/cd/pace';
import { Reader, type Reading, readAt } from '../src/tools/cd/reader';
import { gear, lathe, move, mul, rotY, STRIDE } from '../src/tools/cd/shapes';
import { BIT, BITS, byteOf, MAIN, matches, SYMBOLS, symbolAt, TRACKS } from '../src/tools/cd/tracks';
import { MINUTES, R_IN, R_OUT, radiusAt, rpmAt, SPEED, speedAt, timeAt } from '../src/tools/cd/travel';

/** 続いている長さの並び */
function runs(bits: Uint8Array): number[] {
  const at = [...bits.keys()].filter((i) => bits[i]);
  return at.slice(1).map((v, i) => v - at[i]);
}
const music = (n: number): Int16Array =>
  Int16Array.from({ length: n * 12 }, (_, i) => Math.round(12000 * Math.sin(i * 0.37) + 5000 * Math.sin(i * 1.9)));

describe('CD の寸法と回転数', () => {
  it('線速度 1.2 m/s で、内側は 458、74 分の所は 198 回/分になる', () => {
    expect(rpmAt(R_IN)).toBeCloseTo(458.4, 1);
    expect(rpmAt(radiusAt(MINUTES * 60))).toBeCloseTo(198.2, 0);
  });
  it('74 分の曲が、記録できる範囲に収まる', () => {
    expect(radiusAt(0)).toBe(R_IN);
    expect(radiusAt(MINUTES * 60)).toBeLessThan(R_OUT);
    expect(timeAt(R_OUT) / 60).toBeLessThan(76);
  });
  it('半径と時間は互いに逆の計算になる', () => {
    for (const t of [0, 600, 2220, 4440]) expect(timeAt(radiusAt(t))).toBeCloseTo(t, 6);
    expect(speedAt(40, rpmAt(40))).toBeCloseTo(SPEED, 12);
  });
});

describe('CD の符号化', () => {
  it('8 ビットを 14 ビットに直す表は、重なりがなく、1 と 1 の間に 0 が 2〜10 個入る', () => {
    expect(EFM).toHaveLength(256);
    expect(new Set(EFM).size).toBe(256);
    for (const v of EFM) expect(v.toString(2)).toMatch(/^1?(0{2,10}1)*0*$/);
    /* 規格の PDF（Annex D）の表と 256 個すべてを照合した後の値 */
    expect(createHash('sha256').update(EFM.join()).digest('hex').slice(0, 16)).toBe('a0c3cd1721d67268');
  });
  it('検査用のバイトを足した符号語は、検査値がすべて 0 になる', () => {
    const n = 120,
      raw = encode(music(n));
    /* 1 バイトおきの遅れと、検査用のバイトの反転を戻すと、内側の符号語になる */
    for (let f = 0; f < n; f++) {
      const u = Uint8Array.from({ length: 32 }, (_, k) => {
        const x = raw[((k & 1 ? f : f + 1) % n) * 32 + k];
        return (k >= 12 && k < 16) || k >= 28 ? x ^ 255 : x;
      });
      expect(syndromes(u)).toEqual([0, 0, 0, 0]);
    }
  });
  it('外側の符号語も、4 フレームずつの遅れを戻すと検査値が 0 になる', () => {
    const n = 120,
      raw = encode(music(n)),
      inner = (f: number, k: number): number => {
        const x = raw[((k & 1 ? f : f + 1) % n) * 32 + k];
        return k >= 12 && k < 16 ? x ^ 255 : x;
      };
    for (let f = 0; f < n; f++)
      expect(syndromes(Uint8Array.from({ length: 28 }, (_, k) => inner((f + 4 * k) % n, k)))).toEqual([0, 0, 0, 0]);
  });
  it('1 か所でも書き換えると、検査値が 0 でなくなる', () => {
    const v = new Uint8Array(32);
    v[7] = 1;
    expect(syndromes(v).every((s) => s !== 0)).toBe(true);
  });
  it('ピットと平らな所の長さは、どちらも 3〜11 ビットになる', () => {
    const r = runs(toChannel(encode(music(60)), 40));
    expect(Math.min(...r)).toBe(3);
    expect(Math.max(...r)).toBe(11);
  });
  it('ピットと平らな所の量がそろう', () => {
    let level = 1,
      sum = 0;
    for (const b of toChannel(encode(music(60)), 40)) {
      if (b) level = -level;
      sum += level;
    }
    expect(Math.abs(sum)).toBeLessThan(40);
  });
  it('1 フレームは 588 ビットで、24 ビットの同期信号で始まる', () => {
    const bits = toChannel(encode(music(20)), 4);
    expect(bits).toHaveLength(4 * FRAME_BITS);
    for (let f = 0; f < 4; f++)
      expect(bits.slice(f * FRAME_BITS + 3, f * FRAME_BITS + 27).join('')).toBe('100000000001000000000010');
  });
});

describe('CD の図に使う並び', () => {
  it('1 ビットは約 0.28 µm で、3 本のトラックは並びが違う', () => {
    expect(BIT).toBeCloseTo(0.2777, 4);
    expect(new Set(TRACKS.map((t) => t.bits.join(''))).size).toBe(3);
  });
  it('輪にした継ぎ目でも、ピットと平らな所が交互に続く', () => {
    for (const { pits, bits } of TRACKS) {
      const ends = [...bits.keys()].filter((i) => bits[i]);
      expect(pits.flat()).toEqual(ends);
      for (const v of runs(Uint8Array.from([...bits, ...bits]))) {
        expect(v).toBeGreaterThanOrEqual(3);
        expect(v).toBeLessThanOrEqual(11);
      }
    }
  });
  it('どのまとまりも 8 ビットに戻せて、並びの中に収まる', () => {
    for (let i = 0; i < SYMBOLS; i++) expect(byteOf(MAIN.bits, i)).toBeTypeOf('number');
    expect(symbolAt(SYMBOLS - 1) + 14).toBe(BITS);
  });
});

describe('CD の光', () => {
  const contrast = (depth: number, off = 0, focus = 0): Reading => readAt(depth, off, focus);
  it('ピットの高さが 0 なら、どこでも同じ強さで戻る', () => {
    for (const v of returned({ depth: 0, focus: 0, off: 0 })) expect(v).toBeCloseTo(1, 6);
  });
  it('高さが樹脂の中の波長の 1/4 に近いと差が大きく、1/2 では差がほとんど出ない', () => {
    expect(contrast(0.126).contrast).toBeGreaterThan(0.85);
    expect(contrast(0.06).contrast).toBeLessThan(contrast(0.12).contrast);
    expect(contrast(0.252).contrast).toBeLessThan(0.1);
  });
  it('ピントとトラックが合えば、すべて正しく読める', () => {
    expect(contrast(0.12).rate).toBe(1);
  });
  it('ピントが大きくずれるか、隣のトラックとの中央に来ると読めない', () => {
    expect(contrast(0.12, 0, 6).rate).toBeLessThan(0.3);
    expect(contrast(0.12, 0.8).rate).toBeLessThan(0.3);
  });
  it('ピントのずれは、前後とも 2 µm までなら読め、3.5 µm では読めない', () => {
    for (const s of [-1, 1]) {
      expect(contrast(0.12, 0, 2 * s).rate).toBeGreaterThan(0.97);
      expect(contrast(0.12, 0, 3.5 * s).rate).toBeLessThan(0.6);
    }
  });
  it('光の点は中心が最も明るく、ピントがずれると中心が暗くなる', () => {
    const sharp = spotTable(0),
      blurred = spotTable(8);
    expect(sharp[0]).toBeCloseTo(1, 6);
    expect(Math.max(...sharp)).toBe(sharp[0]);
    expect(blurred[0]).toBeLessThan(0.3);
    /* 半分の明るさになる直径は約 0.9 µm */
    const half = sharp.findIndex((v) => v < 0.5) * 0.05 * 2;
    expect(half).toBeGreaterThan(0.8);
    expect(half).toBeLessThan(1.1);
  });
});

const settings = (o: Partial<Settings> = {}): Settings => ({
  minute: 12,
  steady: true,
  warp: 0.3,
  servo: true,
  aim: 0,
  depth: 0.12,
  off: 0,
  ...o,
});
/** 読み取りの計算を終わりまで進める */
function settled(o: Partial<Settings> = {}): Drive {
  const d = new Drive(settings(o));
  while (d.reader.work());
  d.review();
  return d;
}
describe('CD の読み取り', () => {
  it('計算が終わるまでは、読めたことにしない', () => {
    const d = new Drive(settings());
    d.reader.work();
    d.review();
    expect(d.reader.ready).toBe(false);
    expect(d.reader.audible).toBe(false);
    expect(settled().reader.audible).toBe(true);
  });
  it('高さを変え続けても、どのずれの信号も順に新しくなる', () => {
    const r = new Reader(0.12, 0);
    while (r.work());
    for (let i = 0; i < 14; i++) {
      r.set(0.001 * (i % 2), 0);
      r.work();
    }
    for (const err of [0, 2, 4, 6]) {
      r.survey(() => err);
      expect(r.contrast).toBeLessThan(0.05);
    }
  });
  it('進めながら読んだビットは、記録と同じになる', () => {
    const d = settled();
    d.reread();
    for (let i = 0; i < 1200; i++) d.turn(1 / 60, 1 / 20);
    const wrong = Array.from({ length: SYMBOLS }, (_, i) => matches(d.reader.bits, i)).filter((ok) => !ok);
    /* 今読んでいるまとまりは途中なので除く */
    expect(wrong.length).toBeLessThan(3);
    expect(d.reader.rate).toBeGreaterThan(0.999);
    expect(d.reader.audible).toBe(true);
  });
  it('ピント合わせがないと、反りのあるディスクは読めない', () => {
    const d = settled({ servo: false });
    expect(d.reader.audible).toBe(false);
    expect(settled({ servo: false, warp: 0 }).reader.audible).toBe(true);
  });
  it('回転数を一定にすると、外側ほど速く読む', () => {
    const d = new Drive(settings({ minute: MINUTES, steady: false }));
    expect(d.pace).toBeCloseTo(2.31, 1);
    expect(new Drive(settings({ minute: MINUTES })).pace).toBeCloseTo(1, 9);
  });
  it('高さを変えると、求め直しが終わったあとの割合に反映する', () => {
    const r = new Reader(0.12, 0);
    while (r.work());
    r.survey(() => 0);
    expect(r.audible).toBe(true);
    r.set(0, 0);
    let steps = 0;
    while (r.work()) steps++;
    r.survey(() => 0);
    expect(steps).toBeGreaterThan(1);
    expect(r.audible).toBe(false);
    r.set(0, 0);
    expect(r.work()).toBe(false);
  });
  it('読み取り部は再生位置まで動いて止まる', () => {
    const d = new Drive(settings());
    d.set.minute = 60;
    let n = 0;
    while (d.seek(1 / 60, false) && n < 2000) n++;
    expect(d.r).toBeCloseTo(radiusAt(3600), 2);
    expect(n).toBeLessThan(400);
  });
});

describe('CD の部品の形', () => {
  it('回転体の法線は、軸から外を向く', () => {
    const { data } = lathe([
      [2, 0],
      [2, 1],
    ]);
    for (let i = 0; i < data.length; i += STRIDE)
      expect(data[i] * data[i + 3] + data[i + 2] * data[i + 5]).toBeGreaterThan(0);
  });
  it('歯車の先の半径は、歯の数とモジュールで決まる', () => {
    const { data } = gear(14, 0.9, 0, 1);
    let r = 0;
    for (let i = 0; i < data.length; i += STRIDE) r = Math.max(r, Math.hypot(data[i], data[i + 2]));
    expect(r).toBeCloseTo((14 / 2 + 0.9) * 0.9, 6);
  });
  it('行列の積は、右から順に当てる', () => {
    const m = mul(move(5, 0, 0), rotY(Math.PI / 2));
    expect([m[12], m[13], m[14]]).toEqual([5, 0, 0]);
    expect(m[2]).toBeCloseTo(-1, 6);
  });
});

describe('CD の図の画素を減らす判定', () => {
  /** gap [ms] おきのコマを n 回送る */
  const run = (p: Pace, gap: number, n: number, from = 0): number => {
    for (let i = 0; i < n; i++) p.tick(from + i * gap);
    return from + n * gap;
  };
  it('60 コマ／秒なら減らさない', () => {
    const p = new Pace();
    run(p, 1000 / 60, 600);
    expect(p.scale).toBe(1);
  });
  it('遅い間が続けば、下限まで減らす', () => {
    for (const gap of [40, 800]) {
      const p = new Pace();
      run(p, gap, 400);
      expect(p.scale).toBe(0.5);
    }
  });
  it('1 度だけの大きな遅れと、止まっていた間は数えない', () => {
    const p = new Pace();
    let t = run(p, 1000 / 60, 100);
    t = run(p, 80, 8, t);
    t = run(p, 1000 / 60, 100, t);
    p.skip();
    run(p, 1000 / 60, 100, t + 1500);
    expect(p.scale).toBe(1);
  });
});
