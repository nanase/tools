import { describe, expect, it } from 'vitest';
import { parse, type Unit } from '../../src/lib/num/parse';

describe('parse', () => {
  it.each([
    ['4.7k', 'Ω', 4700],
    ['4k7', 'Ω', 4700],
    ['4R7', 'Ω', 4.7],
    ['470', 'Ω', 470],
    ['1meg', 'Ω', 1e6],
    ['1MEG', 'Ω', 1e6],
    ['1M', 'Ω', 1e6],
    ['1e3', 'Ω', 1000],
    ['2.2E-1k', 'Ω', 220],
    ['4.7 kΩ', 'Ω', 4700],
    ['4.7kohm', 'Ω', 4700],
    ['1,000', 'Ω', 1000],
    ['.5k', 'Ω', 500],
    ['0.1u', 'F', 1e-7],
    ['0.1μ', 'F', 1e-7],
    ['0.1µF', 'F', 1e-7],
    ['100n', 'F', 1e-7],
    ['100nF', 'F', 1e-7],
    ['1p', 'F', 1e-12],
    ['3V3', 'V', 3.3],
    ['3.3V', 'V', 3.3],
    ['12', 'V', 12],
  ] as const)('%s (%s) → %d', (raw, unit, v) => {
    expect(parse(raw, unit)).toBe(v);
  });

  it('全角の数字・記号・接頭辞を読む', () => {
    expect(parse('４．７ｋ', 'Ω')).toBe(4700);
    expect(parse('１００ｎ', 'F')).toBe(1e-7);
    expect(parse('３Ｖ３', 'V')).toBe(3.3);
  });

  it.each([
    ['', 'Ω'],
    ['   ', 'Ω'],
    ['abc', 'Ω'],
    ['4.7x', 'Ω'],
    ['1..2', 'Ω'],
    ['-1', 'Ω'],
    ['k', 'Ω'],
    ['4k7k', 'Ω'],
    ['1e', 'Ω'],
    ['3V3', 'Ω'],
  ] as const)('不正値 %j (%s) は NaN', (raw, unit) => {
    expect(parse(raw, unit)).toBeNaN();
  });
});

describe('parse: 符号と単位', () => {
  it.each([
    ['-12.5', 'm', -12.5],
    ['−3', 'm', -3],
    ['–3', 'm', -3],
    ['+3dB', 'dB', 3],
    ['-6 dB', 'dB', -6],
    ['−1e-3', '', -1e-3],
    ['-4.7m', '', -0.0047],
  ] as const)('符号つき %s (%s) → %d', (raw, unit, v) => {
    expect(parse(raw, unit, true)).toBe(v);
  });

  it('符号を読まない既定では負の値は NaN', () => {
    expect(parse('-6', 'dB')).toBeNaN();
    expect(parse('+3', 'dB')).toBeNaN();
    expect(parse('-', 'dB', true)).toBeNaN();
  });

  it.each([
    ['1.5kHz', 'Hz', 1500],
    ['44.1 kHz', 'Hz', 44100],
    ['48k', 'Hz', 48000],
    ['50%', '%', 50],
    ['4.7m', 'm', 4.7],
    ['4.7', 'm', 4.7],
    ['2.5m/s', 'm/s', 2.5],
    ['2.5m', 'm/s', 0.0025],
    ['10uH', 'H', 1e-5],
    ['10 μH', 'H', 1e-5],
    ['10ms', 's', 0.01],
    ['4.7m', '', 0.0047],
    ['1k', '', 1000],
  ] as const)('%s (%s) → %d', (raw, unit, v) => {
    expect(parse(raw, unit)).toBe(v);
  });
});

describe('parse: mm と µm（接頭辞を読まない）', () => {
  it.each([
    ['0.5', 'mm', 0.5],
    ['0.5mm', 'mm', 0.5],
    ['0.5 MM', 'mm', 0.5],
    ['8mil', 'mm', 0.2032],
    ['10 mils', 'mm', 0.254],
    ['35', 'µm', 35],
    ['35um', 'µm', 35],
    ['35µm', 'µm', 35],
    ['35μm', 'µm', 35],
    ['１２', 'µm', 12],
  ] as const)('%s (%s) → %d', (raw, unit, v) => {
    expect(parse(raw, unit)).toBe(v);
  });

  it.each([
    ['0.5m', 'mm'],
    ['1k', 'mm'],
    ['8mil', 'µm'],
    ['35n', 'µm'],
    ['-1', 'mm'],
  ] as const)('不正値 %s (%s) は NaN', (raw, unit) => {
    expect(parse(raw, unit)).toBeNaN();
  });
});

describe('parse: kHz と MHz（接頭辞を読まない）', () => {
  it.each([
    ['25', 'kHz', 25],
    ['25kHz', 'kHz', 25],
    ['0.5 khz', 'kHz', 0.5],
    ['500 Hz', 'kHz', 0.5],
    ['20hz', 'kHz', 0.02],
    ['80.4', 'MHz', 80.4],
    ['80.4 MHz', 'MHz', 80.4],
  ] as const)('%s (%s) → %d', (raw, unit, v) => {
    expect(parse(raw, unit)).toBe(v);
  });

  it.each([
    ['1k', 'kHz'],
    ['80.4M', 'MHz'],
    ['80400kHz', 'MHz'],
  ] as const)('不正値 %s (%s) は NaN', (raw, unit) => {
    expect(parse(raw, unit)).toBeNaN();
  });
});

describe('parse: Mbps（接頭辞を読まない）', () => {
  it.each([
    ['10', 10],
    ['10Mbps', 10],
    ['10 mbps', 10],
    ['2.5 Mbps', 2.5],
    ['１０Ｍｂｐｓ', 10],
  ] as const)('%s → %d', (raw, v) => {
    expect(parse(raw, 'Mbps')).toBe(v);
  });
  it.each(['10M', '10k', '10kbps', '10Gbps', 'Mbps'])('%s は読まない', (raw) => {
    expect(parse(raw, 'Mbps')).toBeNaN();
  });
});

describe('parse: kPa と °C（接頭辞を読まない）', () => {
  it.each([
    ['3.5', 'kPa', 3.5],
    ['3.5kPa', 'kPa', 3.5],
    ['3.5 KPA', 'kPa', 3.5],
    ['27', '°C', 27],
    ['27°C', '°C', 27],
    ['27 ℃', '°C', 27],
    ['27度', '°C', 27],
  ] as const)('%s (%s) → %d', (raw, unit, v) => {
    expect(parse(raw, unit)).toBe(v);
  });

  it.each([
    ['3.5k', 'kPa'],
    ['500m', 'kPa'],
    ['1k', '°C'],
    ['1k', '枚'],
  ] as const)('不正値 %s (%s) は NaN', (raw, unit) => {
    expect(parse(raw, unit)).toBeNaN();
  });
});

describe('parse: 1 秒あたりの回数と、振れ幅の ±', () => {
  it.each([
    ['50 回/秒', '回/秒', 50],
    ['１００ 枚', '枚', 100],
    ['3', '枚', 3],
    ['50回', '回/秒', 50],
    ['50', '回/秒', 50],
    ['５０ 回／秒', '回/秒', 50],
    ['1e9 /秒', '/秒', 1e9],
    ['1G', '/秒', 1e9],
    ['±75 kHz', 'kHz', 75],
    ['±75', 'kHz', 75],
  ] as const)('%s（単位 %s）は %d', (raw, unit, v) => {
    expect(parse(raw, unit)).toBe(v);
  });
  it('± だけ、途中の ± は読まない', () => {
    for (const raw of ['±', '7±5', '±-5']) expect(parse(raw, 'kHz')).toBeNaN();
  });
});

describe('parse: 質量・組立単位・回転の単位', () => {
  it.each([
    ['0.23kg', 'kg', 0.23],
    ['0.23 kg', 'kg', 0.23],
    ['0.23', 'kg', 0.23],
    ['1.5kg', 'g', 1500],
    ['230 g', 'g', 230],
    ['5.4 N·s/m', 'N·s/m', 5.4],
    ['5.4N*s/m', 'N·s/m', 5.4],
    ['5.4 N s/m', 'N·s/m', 5.4],
    ['5.4 N⋅s/m', 'N·s/m', 5.4],
    ['5.4 N・s/m', 'N·s/m', 5.4],
    ['0.2 g/m³', 'g/m³', 0.2],
    ['0.2g/m^3', 'g/m³', 0.2],
    ['0.2 g/m3', 'g/m³', 0.2],
    ['78.8 kg·cm²', 'kg·cm²', 78.8],
    ['78.8kg*cm^2', 'kg·cm²', 78.8],
    ['78.8 kg cm2', 'kg·cm²', 78.8],
    ['3.9 g·cm²', 'g·cm²', 3.9],
    ['7.67 mN·m/A', 'mN·m/A', 7.67],
    ['7.67mN*m/A', 'mN·m/A', 7.67],
    ['23.4m N·m/A', 'N·m/A', 0.0234],
    ['0.0024 N·m·s', 'N·m·s', 0.0024],
    ['2.4m N·m·s', 'N·m·s', 0.0024],
    ['2.4m', 'N·m·s', 0.0024],
    ['10 mN·m', 'N·m', 0.01],
    ['0.05 N·s', 'N·s', 0.05],
    ['450 台/時', '台/時', 450],
    ['30人/時', '人/時', 30],
    ['40 秒', '秒', 40],
    ['6 m/s²', 'm/s²', 6],
    ['6m/s^2', 'm/s²', 6],
    ['3 rad/s', 'rad/s', 3],
    ['180 V/rad', 'V/rad', 180],
    ['27 V·s/rad', 'V·s/rad', 27],
    ['1.5 V/(rad·s)', 'V/(rad·s)', 1.5],
    ['1.5 V/rad*s', 'V/(rad·s)', 1.5],
    ['0.22 rad/m', 'rad/m', 0.22],
    ['0.27 rad·s/m', 'rad·s/m', 0.27],
    ['3000rpm', 'rpm', 3000],
    ['3k rpm', 'rpm', 3000],
    ['120BPM', 'BPM', 120],
    ['120bpm', 'BPM', 120],
    ['120 bpm', 'BPM', 120],
    ['1k BPM', 'BPM', Number.NaN],
    ['0.25 rev', 'rev', 0.25],
    ['500 P/R', 'P/R', 500],
    ['１．５ｋｇ', 'kg', 1.5],
  ] as const)('%s (%s) → %d', (raw, unit, v) => {
    expect(parse(raw, unit)).toBe(v);
  });

  it('符号つき', () => {
    expect(parse('−3 rad/s', 'rad/s', true)).toBe(-3);
  });

  it.each([
    /* 接頭辞を含む単位では接頭辞を読まない */
    ['1m', 'kg'],
    ['230g', 'kg'],
    ['10k', 'g·cm²'],
    ['1k', 'mN·m/A'],
    /* n はナノで、N（ニュートン）ではない */
    ['5.4 n·s/m', 'N·s/m'],
    /* 違う単位 */
    ['5.4 N·s', 'N·s/m'],
    ['6 m/s', 'm/s²'],
  ] as const)('不正値 %s (%s) は NaN', (raw, unit) => {
    expect(parse(raw, unit)).toBeNaN();
  });
});

describe('parse: 個・bit・ms・bps などの単位', () => {
  it.each([
    ['60ms', 'ms', 60],
    ['60 MS', 'ms', 60],
    ['128kbps', 'kbps', 128],
    ['9600 bps', 'bps', 9600],
    ['115.2 kbps', 'bps', 115200],
    ['9.6k', 'bps', 9600],
    ['1 Mbps', 'bps', 1e6],
    ['1mbps', 'bps', 1e6],
    ['1m', 'bps', 1e6],
    ['20個', '個', 20],
    ['10k', '個', 10000],
    ['16bit', 'bit', 16],
    ['16 bits', 'bit', 16],
    ['16 ビット', 'bit', 16],
    ['2オクターブ', 'オクターブ', 2],
    ['10klx', 'lx', 10000],
    ['100 lux', 'lx', 100],
    ['4 ビット/秒', 'ビット/秒', 4],
    ['４ビット／秒', 'ビット/秒', 4],
    ['4ビット', 'ビット/秒', 4],
    ['4', 'ビット/秒', 4],
    ['2 クロック/秒', 'クロック/秒', 2],
    ['2クロック', 'クロック/秒', 2],
    ['3 半音/秒', '半音/秒', 3],
    ['3半音', '半音/秒', 3],
  ] as const)('%s (%s) → %d', (raw, unit, v) => {
    expect(parse(raw, unit)).toBe(v);
  });

  it.each([
    /* 接頭辞を含む単位では接頭辞を読まない */
    ['1k', 'ms'],
    ['60m', 'ms'],
    ['128k', 'kbps'],
    /* 1 秒あたりの値は、もとの量の欄では読まない */
    ['3 半音/秒', '半音'],
    ['4 ビット/秒', 'ビット'],
    ['1/秒', 'ビット/秒'],
    ['2 ビット/秒', 'クロック/秒'],
  ] as const)('不正値 %s (%s) は NaN', (raw, unit) => {
    expect(parse(raw, unit)).toBeNaN();
  });
});

describe('parse: 欄の単位をそのまま付けた値', () => {
  /** すべての単位。Unit に足した単位をここに書き忘れると、型検査で分かる */
  const UNITS: Record<Exclude<Unit, ''>, 1> = {
    Ω: 1,
    F: 1,
    H: 1,
    V: 1,
    A: 1,
    W: 1,
    Hz: 1,
    kHz: 1,
    MHz: 1,
    s: 1,
    dB: 1,
    '%': 1,
    m: 1,
    'm/s': 1,
    Pa: 1,
    kPa: 1,
    mm: 1,
    µm: 1,
    FS: 1,
    N: 1,
    L: 1,
    '°': 1,
    '°C': 1,
    セント: 1,
    '× L': 1,
    km: 1,
    EV: 1,
    日: 1,
    秒: 1,
    分: 1,
    点: 1,
    K: 1,
    '″': 1,
    '′': 1,
    等: 1,
    '等/″²': 1,
    λ: 1,
    画素: 1,
    回: 1,
    '回/秒': 1,
    '/秒': 1,
    個: 1,
    枚: 1,
    bit: 1,
    ms: 1,
    bps: 1,
    kbps: 1,
    Mbps: 1,
    半音: 1,
    '半音/秒': 1,
    'クロック/秒': 1,
    オクターブ: 1,
    ビット: 1,
    'ビット/秒': 1,
    'km/s': 1,
    倍: 1,
    cm: 1,
    'mL/s': 1,
    'L/s': 1,
    'm³/s': 1,
    lx: 1,
    nm: 1,
    kg: 1,
    g: 1,
    'kg·cm²': 1,
    'g·cm²': 1,
    N·s: 1,
    N·m: 1,
    'N·s/m': 1,
    N·m·s: 1,
    'N·m/A': 1,
    'mN·m/A': 1,
    'm/s²': 1,
    'rad/s': 1,
    '1/s': 1,
    'rad/m': 1,
    'rad·s/m': 1,
    'rad/(m·s)': 1,
    'V/rad': 1,
    'V·s/rad': 1,
    'V/(rad·s)': 1,
    'N/rad': 1,
    'N·s/rad': 1,
    'N/(rad·s)': 1,
    rpm: 1,
    rev: 1,
    'P/R': 1,
    'km/h': 1,
    BPM: 1,
    'g/m³': 1,
    '台/時': 1,
    '人/時': 1,
  };
  it.each(Object.keys(UNITS) as Unit[])('%s', (unit) => {
    expect([`12${unit}`, `12 ${unit}`, `1.5${unit}`].map((raw) => parse(raw, unit))).toEqual([12, 12, 1.5]);
  });
});
