/** 声のしくみの計算: 文の読み方、発音記号、口の動き、共鳴、声帯の音、文の音 */
import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../src/lib/num/rng';
import { at, C, peaks, RHO, zRad } from '../src/tools/voice/acoustic';
import { pulse } from '../src/tools/voice/glottis';
import { STEPS } from '../src/tools/voice/how';
import { ipaOf } from '../src/tools/voice/ipa';
import { parse } from '../src/tools/voice/kana';
import { cell, formAt, inside } from '../src/tools/voice/map';
import { resonances } from '../src/tools/voice/model';
import { Plan, shapeOf, type Voicing } from '../src/tools/voice/plan';
import { GROUPS, kanaOf, one, ROWS, TEXTS, V5 } from '../src/tools/voice/rows';
import { Speaker } from '../src/tools/voice/speaker';
import { Voice } from '../src/tools/voice/synth';
import { area, reach } from '../src/tools/voice/tract';
import { MEAN, VOWELS, WHO, type Who } from '../src/tools/voice/vowels';
import { readSrc } from './helpers/css';

const VOICE: Voicing = { len: WHO.m.len, f0: WHO.m.f0, rd: WHO.m.rd, rate: 1 };
const high = (s: string, h = ''): string =>
  parse(s, h)
    .list.filter((m) => m.v !== '-')
    .map((m) => (m.hi ? '1' : '0'))
    .join('');
const ipa = (s: string): string => {
  const { list } = parse(s);
  return list
    .map((_, i) => ipaOf(list, i))
    .join(' ')
    .trim();
};
const say = (s: string, o: Voicing = VOICE, h = ''): Float32Array => {
  const v = new Speaker(new Plan(parse(s, h).list, o), 48000, mulberry32(7));
  return v.run(v.length);
};
const rms = (y: ArrayLike<number>): number => Math.sqrt(Array.from(y).reduce((s, v) => s + v * v, 0) / y.length);

describe('文の読み方', () => {
  it('かな・カタカナ・記号を読み、読めない字だけを知らせる', () => {
    expect(parse('カタカナ').list.map((m) => m.kana)).toEqual(['か', 'た', 'か', 'な']);
    expect(parse('きゃっとー').list.map((m) => m.kana)).toEqual(['きゃ', 'っ', 'と', 'ー']);
    expect(parse('漢字です').bad).toBe('漢字');
    expect(parse('').list).toEqual([]);
    for (const s of ['ぁぃぅ', 'ゃゅょ', 'ゎヵヶ', 'が゛', 'ーっー', '、。！？']) expect(parse(s).bad).toBe('');
    expect(parse('う゛').list[0].kana).toBe('ゔ');
  });
  it('「おう」「えい」は伸ばして読み、伸ばした音のあとは伸ばさない', () => {
    expect(ipa('おうさま')).toBe('o ː sa ma');
    expect(ipa('けいえいを')).toBe('ke ː e ː o');
  });
  it('「きのう」は伸ばして読み、「の」のあとの「うち」は切って読む', () => {
    expect(ipa('きのうでした')).toBe('kʲi no ː de ɕi̥ ta');
    expect(ipa('そのうち')).toBe('so no ɯ tɕi');
  });
  it('「う」に小さい母音が付いたら、前の音を伸ばさない', () => {
    expect(ipa('ノルウェー')).toBe('no ɾɯ we ː');
    expect(ipa('んぁ')).toBe('ɰ̃ a');
  });
  it('助詞とあいさつの「は」は「わ」と読む', () => {
    expect(ipa('こんにちは')).toBe('ko ɲ ɲi tɕi wa');
    expect(ipa('はは')).toBe('ha ha');
  });
  it('「ん」は次の音で変わり、声を使わない子音の間の「い」「う」は声が消える', () => {
    expect(ipa('しんぶん')).toBe('ɕi m bɯ ɴ');
    expect(ipa('ばんち')).toBe('ba ɲ tɕi');
    expect(ipa('きて')).toBe('kʲi̥ te');
    expect(ipa('です')).toBe('de sɯ̥');
  });
  it('高低は、指定があればそれに従い、なければ文末の形から決める', () => {
    expect(high('あめ', '10')).toBe('10');
    expect(high('さくら')).toBe('011');
    expect(high('さくらです')).toBe('01110');
  });
});

describe('見本の文と五十音', () => {
  it('見本の文はどれも読めて、拍の数だけ高低がある', () => {
    expect(TEXTS).toHaveLength(GROUPS.flatMap((g) => g[1]).length);
    for (const [s, h] of TEXTS) {
      const { list, bad } = parse(s, h);
      expect(bad, s).toBe('');
      expect(list.filter((m) => m.v !== '-').length, s).toBe(h.length);
    }
  });
  it('印は、そのあとで下がる所に付く', () => {
    const of = (s: string): string => TEXTS.find((t) => t[0].startsWith(s))?.[1] ?? '';
    expect(of('なまむぎ').slice(0, 4)).toBe('0100');
    expect(of('こんにちは')).toBe('01111');
  });
  it('五十音のかなは、どれも 1 拍で読める', () => {
    for (const [r] of ROWS)
      for (const v of V5) {
        const k = kanaOf(r, v);
        if (k) expect(one(k).v, k).toBe(v);
      }
  });
});

describe('口の中の響き', () => {
  it('太さが同じで片方が閉じた管は、長さから決まる高さの奇数倍で響く', () => {
    const p = peaks({ a: new Float64Array(44).fill(3), len: 17.5, hard: true }, 4000, 3).map((x) => x.f);
    for (const [i, f] of p.entries()) expect(Math.abs(f / (500 * (2 * i + 1)) - 1)).toBeLessThan(0.07);
  });
  it('5 つの母音は、男性の実測の平均に近い', () => {
    for (const { v, s } of VOWELS) {
      const f = { ...s, len: WHO.m.len },
        r = resonances({ a: area(f), len: reach(f) });
      for (const i of [0, 1]) expect(Math.abs(r[i].f / MEAN.m[v][i] - 1), `${v}${i}`).toBeLessThan(0.02);
    }
  });
  /* 唇の放射の式は原典を読めていないので、Silva ほか (2009) の式 21・22 と比べる */
  it('唇から出る所の抵抗は、別の近似式と 1.5 % 以内で合う', () => {
    const S = Math.PI;
    for (const z of [0.1, 0.3, 0.6, 1, 1.5]) {
      const [r, x] = zRad(S, z * C).map((v) => (v * S) / (RHO * C)),
        d = (r + 1) ** 2 + x * x,
        re = ((r - 1) * (r + 1) + x * x) / d,
        im = (2 * x) / d,
        z2 = z * z,
        mag = (1 + 0.8 * z2) / (1 + 1.3 * z2 + 0.266 * z2 ** 2 + 0.0263 * z2 ** 3),
        l = (0.6133 * (1 + 0.0599 * z2)) / (1 + 0.238 * z2 - 0.0153 * z2 ** 2 + 0.0015 * z2 ** 3);
      expect(Math.abs(Math.hypot(re, im) / mag - 1)).toBeLessThan(0.015);
      expect(Math.abs(Math.atan2(im, -re) / (2 * z) / l - 1)).toBeLessThan(0.015);
    }
  });
  it('地図の点は、いつも形のある所へ寄る', () => {
    for (const [f1, f2] of [
      [100, 100],
      [5000, 9000],
      [300, 2200],
      [900, 700],
    ]) {
      const [x, y] = inside(...cell(f1, f2));
      expect(formAt(x, y)).toBeTruthy();
    }
  });
});

describe('声帯の音', () => {
  it('1 周期の始めと終わりで流れが 0 になり、最大は 1', () => {
    for (const rd of [0.4, 0.85, 1.1, 2.6]) {
      const p = pulse(rd),
        u = Array.from({ length: 200 }, (_, i) => p.u(i / 200));
      expect(p.u(0)).toBeCloseTo(0, 3);
      expect(p.u(0.9999)).toBeLessThan(0.02);
      expect(Math.max(...u)).toBeCloseTo(1, 2);
      expect(p.te).toBeLessThan(1);
    }
  });
  it('Rd が大きいほど、開いている時間が長い', () => {
    expect(pulse(2).te).toBeGreaterThan(pulse(0.6).te);
  });
});

describe('口の動き', () => {
  const plan = (s: string): Plan => new Plan(parse(s).list, VOICE);
  const during = <T>(p: Plan, i: number, f: (t: number) => T): T[] =>
    Array.from({ length: 60 }, (_, k) => f(p.at[i] + ((p.at[i + 1] - p.at[i]) * k) / 60));
  const least = (s: string): number => {
    const p = plan(s);
    return Math.min(...during(p, 1, (t) => Math.min(...shapeOf(p.pose(t), 16.8).a.slice(24))));
  };
  it('た・ぱ・か は閉じ切り、さ はすき間を残し、あ は開いたまま', () => {
    for (const k of ['た', 'ぱ', 'か']) expect(least(`あ${k}`), k).toBeLessThan(0.01);
    expect(least('あさ')).toBeGreaterThan(0.02);
    expect(least('あさ')).toBeLessThan(0.2);
    expect(least('ああ')).toBeGreaterThan(0.3);
  });
  it('ま・な・ん では鼻への道が開き、ば では閉じている', () => {
    const nose = (s: string): number => {
      const p = plan(s);
      return Math.max(...during(p, 1, (t) => p.pose(t).nose));
    };
    for (const k of ['ま', 'な', 'ん']) expect(nose(`あ${k}`), k).toBeGreaterThan(0.6);
    expect(nose('あば')).toBeLessThan(0.1);
  });
  it('話す速さが変わっても、同じ拍の同じ所の時刻が分かる', () => {
    const { list } = parse('こんにちは'),
      slow = new Plan(list, { ...VOICE, rate: 1 / 6 }),
      fast = new Plan(list, { ...VOICE, rate: 1.5 });
    for (const i of [0, 2, 4]) {
      const t = fast.like(slow, (slow.at[i] + slow.at[i + 1]) / 2);
      expect(t).toBeCloseTo((fast.at[i] + fast.at[i + 1]) / 2, 6);
    }
    expect(fast.like(slow, slow.end)).toBeLessThanOrEqual(fast.end);
    expect(fast.like(slow, 0)).toBeGreaterThanOrEqual(0);
  });
  it('高い拍は低い拍より声が高く、「？」の前では上がる', () => {
    const mid = (p: Plan, i: number): number => p.pose((p.at[i] + 2 * p.at[i + 1]) / 3).f0;
    const rain = new Plan(parse('あめ', '10').list, VOICE),
      candy = new Plan(parse('あめ', '01').list, VOICE);
    expect(mid(rain, 0)).toBeGreaterThan(mid(rain, 1));
    expect(mid(candy, 1)).toBeGreaterThan(mid(candy, 0));
    const ask = plan('そうですか？'),
      tell = plan('そうですか。');
    expect(ask.pose(ask.at[5] - 0.02).f0).toBeGreaterThan(1.2 * tell.pose(tell.at[5] - 0.02).f0);
  });
});

describe('文の音', () => {
  it('話す人が替わっても、ささやき声でも、大きさはおおよそそろう', () => {
    const all = (['m', 'f', 'c'] as Who[]).map((w) => rms(say('こんにちは', { ...VOICE, ...WHO[w], rate: 1 })));
    for (const v of all) expect(Math.abs(20 * Math.log10(v / all[0]))).toBeLessThan(3);
  });
  it('止まらず、値が発散しない', () => {
    for (const s of ['っあ', 'んんん', 'ーあー', 'あ、い。う？', 'ぱぴぷぺぽ', 'あ'.repeat(60)]) {
      const y = say(s);
      expect(y.every(Number.isFinite), s).toBe(true);
      expect(
        y.reduce((m, v) => Math.max(m, Math.abs(v)), 0),
        s,
      ).toBeLessThan(6);
      expect(rms(y), s).toBeGreaterThan(1e-3);
    }
  }, 30000);
  it('続けて鳴る声は、止めると消える', () => {
    const v = new Voice(48000, mulberry32(3)),
      f = { ...VOWELS[0].s, len: 16.8 },
      t = { a: area(f), len: reach(f) },
      h = new Float32Array(800);
    for (let k = 1; k < 400; k++) h.set(at(t, (k * 48000) / 2048).h, 2 * k);
    v.set(h);
    v.on = true;
    const a = Array.from({ length: 24000 }, () => v.step());
    v.on = false;
    const b = Array.from({ length: 48000 }, () => v.step());
    expect(rms(a.slice(12000))).toBeGreaterThan(0.01);
    expect(rms(b.slice(-4800))).toBeLessThan(1e-3 * rms(a.slice(12000)));
  });
});

describe('画面', () => {
  it('しくみの図の id は重ならない', () => {
    const ids = STEPS.flatMap((s) => [...(s.fig ?? '').matchAll(/ id="([^"]+)"/g)].map((m) => m[1]));
    expect(ids.length).toBeGreaterThan(0);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it('時間の図の高さは、描く側と CSS でそろっている', () => {
    const css = readSrc('tools/voice/style.css'),
      ts = readSrc('tools/voice/strip.ts'),
      num = (k: string): number => Number(new RegExp(`${k} = (\\d+)`).exec(ts)?.[1]),
      [hi, gap, sp, ipaRow] = ['HI', 'GAP', 'SP', 'IPA'].map(num);
    expect(css).toContain(`.vo-inn{position:relative;height:${hi + gap + sp + ipaRow}px}`);
    expect(css).toContain(`.vo-noipa .vo-inn{height:${hi + gap + sp}px}`);
  });
});
