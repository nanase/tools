/**
 * 天文の時刻の小関数（ms→JD・ユリウス世紀・表示の時刻帯の日時）を、集約する前のコピー（このファイルの legacy…・書き下した式）と
 * 引数ごとに比べる。数は toBe（Object.is）で比べ、最下位ビットのずれも通さない。
 */
import { describe, expect, it } from 'vitest';
import {
  centuriesJ2000,
  centuriesUT,
  dateOfJd,
  deltaT,
  J2000,
  jdOfDate,
  jdOfMs,
  jdToCal,
  msOfJd,
} from '../../src/lib/astro/time';
import { setEpochSource } from '../../src/lib/num/clock';
import { nowJd } from '../../src/lib/planet/page/clock';
import { localTime } from '../../src/lib/planet/page/local-time';

/* ---------- 時刻 ---------- */

/** 年の入口・うるう日・日の境・ミリ秒の端数・負の時刻・遠い過去と未来を含む Unix 時刻 [ms] */
const MS: number[] = [0, -1, 1, 0.5, -86400000, 123456789.123, 1795000000000.5];
for (let y = 1500; y <= 2600; y += 37)
  for (const [mo, d, h] of [
    [0, 1, 0],
    [1, 29, 12],
    [5, 21, 3],
    [11, 31, 23],
  ])
    MS.push(Date.UTC(y, mo, d, h, 59, 59, 999));
for (let i = 0; i < 400; i++) MS.push(Date.UTC(2026, 11, 9, 0, 0, 0) + i * 1234567.891);
MS.push(-62135596800000, 8.64e15, -8.64e15);

/** JD。年の区間の境（ΔT の式が切り替わる年）の前後と、日の境の前後を含む */
const JDS: number[] = [J2000, 0, 2440587.5, 2299160.5, 2299161, 2461015.625];
for (const y of [-600, -500, -499, 0, 499, 500, 501, 1599, 1600, 1699, 1700, 1799, 1800, 1859, 1860, 1899, 1900])
  for (const f of [0, 0.25, 0.5, 0.999999]) JDS.push(J2000 + (y - 2000) * 365.25 + f, J2000 + (y - 2000) * 365.25 - f);
for (const y of [1919, 1920, 1940, 1941, 1960, 1961, 1985, 1986, 2004, 2005, 2049, 2050, 2149, 2150, 2200, 3000, -1000])
  JDS.push(J2000 + (y - 2000) * 365.25 + 0.123);
for (let i = 0; i < 600; i++) JDS.push(2461000 + i * 0.37 + (i % 7) * 1e-9);
for (let i = 0; i < 200; i++) JDS.push(Math.floor(2461000 + i) + 0.5 + [-1e-9, 0, 1e-9, 0.5][i % 4]);

describe('ms から JD', () => {
  /* 月・土星・木星・潮・大赤斑の地図は / 86400000、日の出は / 864e5 と書いていた（同じ値） */
  it.each(MS.map((ms) => [ms]))('jdOfMs(%s) は写しと同じ', (ms) => {
    expect(jdOfMs(ms)).toBe(ms / 86400000 + 2440587.5);
    expect(jdOfMs(ms)).toBe(ms / 864e5 + 2440587.5);
  });

  it('msOfJd は潮のページに写されていた逆変換と同じで、dateOfJd はそれを Date にしたもの', () => {
    for (const jd of JDS) {
      expect(msOfJd(jd)).toBe((jd - 2440587.5) * 86400000);
      if (Math.abs(msOfJd(jd)) <= 8.64e15)
        expect(dateOfJd(jd).getTime()).toBe(new Date((jd - 2440587.5) * 86400000).getTime());
    }
  });

  it('jdOfDate は Date の ms を jdOfMs に渡したもの', () => {
    for (const ms of MS)
      if (Math.abs(ms) <= 8.64e15) expect(jdOfDate(new Date(ms))).toBe(jdOfMs(new Date(ms).getTime()));
  });

  it('大赤斑の地図の日付は、Date.parse の値を同じ式で JD にしたもの', () => {
    for (const iso of ['2024-11-20T00:20', '2025-12-11T11:30', '2026-01-01T00:00'])
      expect(jdOfMs(Date.parse(`${iso}Z`))).toBe(Date.parse(`${iso}Z`) / 86400000 + 2440587.5);
  });

  it('nowJd は差し替えた「今」の JD', () => {
    const t = Date.UTC(2026, 11, 9, 12, 34, 56, 789);
    setEpochSource(() => t);
    try {
      expect(nowJd()).toBe(t / 86400000 + 2440587.5);
    } finally {
      setEpochSource(null);
    }
  });
});

describe('ユリウス世紀', () => {
  const legacyUt = (jd: number) => (jd + deltaT(jd) / 86400 - 2451545) / 36525;
  const legacyTt = (jdTT: number) => (jdTT - 2451545) / 36525;
  it('J2000 は 2451545', () => {
    expect(J2000).toBe(2451545);
  });
  it.each(JDS.map((jd) => [jd]))('jd = %s', (jd) => {
    expect(centuriesUT(jd)).toBe(legacyUt(jd));
    /* 月・惑星の計算は、先に jdTT を作ってから世紀数にする */
    const jdTT = jd + deltaT(jd) / 86400;
    expect(centuriesJ2000(jdTT)).toBe(legacyTt(jdTT));
    /* 地球の自転・太陽の低精度の式は、UT の JD をそのまま世紀数にする */
    expect(centuriesJ2000(jd)).toBe(legacyTt(jd));
  });
});

describe('表示の時刻帯の日時', () => {
  const WD = ['日', '月', '火', '水', '木', '金', '土'];
  const p2 = (n: number) => String(n).padStart(2, '0');
  /* 月・土星・木星のページに写されていた関数（土星の ymd と nightStart を含む） */
  const legacy = (tzh: () => number) => {
    const local = (jd: number) => jdToCal(jd + tzh() / 24);
    const dateStr = (jd: number) => {
      const c = local(jd);
      return `${c.year}-${p2(c.month)}-${p2(c.day)}（${WD[((Math.floor(jd + 1.5 + tzh() / 24) % 7) + 7) % 7]}）`;
    };
    const hm = (jd: number) => {
      const c = local(jd);
      const m = Math.round(c.hour * 60) % 1440;
      return `${Math.floor(m / 60)}:${p2(m % 60)}`;
    };
    const md = (jd: number) => {
      const c = local(jd);
      return `${c.month}/${c.day}`;
    };
    const ymd = (jd: number) => {
      const c = local(jd);
      return `${c.year}-${p2(c.month)}-${p2(c.day)}`;
    };
    const dayStart = (jd: number) => Math.floor(jd + 0.5 + tzh() / 24) - 0.5 - tzh() / 24;
    const nightStart = (jd: number) => {
      const d = dayStart(jd);
      return jd - d < 0.5 ? d - 0.5 : d + 0.5;
    };
    return { local, dateStr, hm, md, ymd, dayStart, nightStart };
  };

  it.each([
    ['UT', 0],
    ['JST', 9],
  ])('%s: すべての JD で写しと同じ', (_, z) => {
    const tzh = () => z;
    const t = localTime(tzh);
    const o = legacy(tzh);
    expect(t.tzh()).toBe(z);
    for (const jd of JDS) {
      expect(t.local(jd)).toEqual(o.local(jd));
      expect(t.dateStr(jd)).toBe(o.dateStr(jd));
      expect(t.hm(jd)).toBe(o.hm(jd));
      expect(t.md(jd)).toBe(o.md(jd));
      expect(t.ymd(jd)).toBe(o.ymd(jd));
      expect(t.dayStart(jd)).toBe(o.dayStart(jd));
      expect(t.nightStart(jd)).toBe(o.nightStart(jd));
    }
  });

  it('時刻帯を切り替えると、次の呼び出しから変わる', () => {
    let z = 9;
    const t = localTime(() => z);
    const jd = 2461019.9;
    const jst = t.hm(jd);
    z = 0;
    expect(t.hm(jd)).not.toBe(jst);
    expect(t.hm(jd)).toBe(legacy(() => 0).hm(jd));
  });

  it('形（JST の 2026-12-10 3:00）', () => {
    const t = localTime(() => 9);
    const jd = Date.UTC(2026, 11, 9, 18, 0) / 86400000 + 2440587.5;
    expect(t.dateStr(jd)).toBe('2026-12-10（木）');
    expect(t.hm(jd)).toBe('3:00');
    expect(t.md(jd)).toBe('12/10');
  });
});
