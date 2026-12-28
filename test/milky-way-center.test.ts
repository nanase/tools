/** 天の川といて座A*: 恒星の軌道、縮尺と画像の層の並び、public の表の形 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { STOPS } from '../src/tools/milky-way-center/controls';
import { angle, angleRange, number, span, yearMonth } from '../src/tools/milky-way-center/format';
import { FIELDS } from '../src/tools/milky-way-center/gl';
import { HOW } from '../src/tools/milky-way-center/how';
import { covers, credits, GLOW, LAYERS, layerAlpha, TONE_ORDER, TONES } from '../src/tools/milky-way-center/layers';
import { NAMES } from '../src/tools/milky-way-center/names';
import {
  drift,
  MASS,
  NORTH,
  nextPeri,
  R0,
  S2,
  STARS,
  speed,
  starOf,
  toScreen,
} from '../src/tools/milky-way-center/orbit';
import { DRIFTS, ORBITS } from '../src/tools/milky-way-center/orbits';
import { BODIES, pickBody } from '../src/tools/milky-way-center/sizes';
import { STEPS } from '../src/tools/milky-way-center/steps';
import {
  DEG,
  fitView,
  fromPos,
  MUAS,
  ringStop,
  SEC,
  toPos,
  V_LIVE,
  V_MAX,
  V_MIN,
  V_ORBIT,
  V_RADIO,
  type View,
  zoomBy,
} from '../src/tools/milky-way-center/view';

const DIR = new URL('../public/milky-way-center/', import.meta.url);
const file = (name: string): URL => new URL(name, DIR);
const view = (v: number, cx = 0, cy = 0): View => ({ v, cx, cy, w: 1146, h: 560 });

describe('恒星の軌道', () => {
  it('S2 から求めた中心の質量は、論文の太陽の 428 万倍に近い', () => {
    expect(MASS / 4.28e6).toBeGreaterThan(0.95);
    expect(MASS / 4.28e6).toBeLessThan(1.05);
  });
  it('S2 は 2018 年に約 120 天文単位まで近づき、秒速 7600 km ほどになる', () => {
    const t = nextPeri(S2, 2010),
      r = starOf('S2').at(t)[2];
    expect(t).toBeGreaterThan(2018);
    expect(t).toBeLessThan(2018.7);
    expect(r * R0).toBeGreaterThan(110);
    expect(r * R0).toBeLessThan(130);
    expect(speed(S2, r)).toBeGreaterThan(7200);
    expect(speed(S2, r)).toBeLessThan(8200);
  });
  it('1 周すると元の位置へ戻る', () => {
    for (const s of STARS) {
      if (s.a < 0) continue;
      const a = s.at(2005),
        b = s.at(2005 + s.period);
      expect(Math.hypot(a[0] - b[0], a[1] - b[1]), s.name).toBeLessThan(1e-6);
    }
  });
  it('どの時刻の位置も、描いた軌道の線の上にある', () => {
    for (const s of STARS)
      for (let t = 1992; s.path.length && t < 2050; t += 3.7) {
        const [x, y] = s.at(t),
          near = Math.min(...s.path.map((p) => Math.hypot(p[0] - x, p[1] - y)));
        expect(near / s.a, `${s.name} ${t}`).toBeLessThan(0.03);
      }
  });
  it('見かけの距離は、実際の距離を超えない', () => {
    for (const s of STARS) {
      const [x, y, r] = s.at(2020);
      expect(Math.hypot(x, y), s.name).toBeLessThanOrEqual(r + 1e-9);
    }
  });
  it('閉じない軌道の星も、近点を通る時刻の前後で遠ざかる', () => {
    const open = STARS.filter((s) => s.a < 0);
    expect(open.length).toBeGreaterThan(0);
    for (const s of open) {
      expect(s.path).toHaveLength(0);
      expect(s.at(s.tp + 20)[2]).toBeGreaterThan(s.at(s.tp)[2]);
      expect(s.at(s.tp - 20)[2]).toBeGreaterThan(s.at(s.tp)[2]);
    }
  });
  it('東と北を銀河の向きに回しても、長さは変わらず、東は北の左側に来る', () => {
    const e = toScreen(1, 0),
      n = toScreen(0, 1);
    expect(Math.hypot(...e)).toBeCloseTo(1, 12);
    expect(e[0] * n[0] + e[1] * n[1]).toBeCloseTo(0, 12);
    expect(n[0] * e[1] - n[1] * e[0]).toBeCloseTo(1, 12);
    /* いて座A*の位置での、銀河の北の位置角は約 301° */
    expect(NORTH / DEG).toBeCloseTo(301.4, 0);
  });
  it('軌道の表と、位置と速度の表は、星が重ならない', () => {
    const names = [...ORBITS.map((o) => o.name), ...DRIFTS.map((d) => String(d[0]))];
    expect(new Set(names).size).toBe(names.length);
    for (let i = 0; i < DRIFTS.length; i++) for (const v of drift(i, 2020)) expect(Number.isFinite(v)).toBe(true);
  });
});

describe('縮尺', () => {
  it('スライダーの位置と縮尺は、行って戻ると同じ', () => {
    expect(toPos(V_MAX)).toBe(0);
    expect(toPos(V_MIN)).toBeCloseTo(1, 12);
    for (const v of [100, 1, V_ORBIT, V_RADIO]) expect(fromPos(toPos(v)) / v).toBeCloseTo(1, 9);
  });
  it('段階のボタンは、広いほうから順に並ぶ', () => {
    const at = STOPS.map((s) => toPos(s.v));
    expect(at).toEqual([...at].sort((a, b) => a - b));
    expect(at[0]).toBeGreaterThanOrEqual(0);
    expect(at[at.length - 1]).toBeLessThanOrEqual(1);
  });
  it('ブラックホールで止まる縮尺では、光の広がり（直径 120 マイクロ秒角）が画面に入る', () => {
    for (const [w, h] of [
      [1146, 560],
      [378, 534],
      [1440, 900],
      [412, 860],
      [860, 412],
    ]) {
      const v = ringStop(w, h) / MUAS;
      expect(v, `${w}×${h}`).toBeGreaterThanOrEqual(120);
      expect((v * h) / w, `${w}×${h}`).toBeGreaterThanOrEqual(120);
      expect(ringStop(w, h)).toBeGreaterThanOrEqual(V_MIN);
    }
  });
  it('ずらしても、いて座A*は画面から出ず、360° の端より外は映らない', () => {
    for (const v of [360, 90, 1, V_ORBIT]) {
      const s = view(v, 1000, -1000);
      fitView(s);
      expect(Math.abs(s.cx)).toBeLessThan(v / 2);
      expect(Math.abs(s.cy)).toBeLessThan((v * s.h) / s.w / 2);
      expect(Math.abs(s.cx) + v / 2).toBeLessThanOrEqual(V_MAX / 2 + 1e-9);
    }
  });
  it('近づき続けると、ずらした分は中心へ寄る', () => {
    const s = view(60, 15, 5);
    for (let i = 0; i < 200; i++) zoomBy(s, 1.05);
    expect(Math.abs(s.cx) / s.v).toBeLessThan(0.05);
    expect(s.v).toBeLessThan(0.02);
  });
});

describe('画像の層', () => {
  it('層のファイルがどれもあり、合計は 4 MB 以下', () => {
    const names = [
      ...LAYERS.map((l) => `${l.name}.avif`),
      `${GLOW.name}.avif`,
      'ring.webp',
      'discs.webp',
      'stars.bin',
      'center.bin',
      'tone.bin',
    ];
    let sum = 0;
    for (const n of names) {
      expect(existsSync(file(n)), n).toBe(true);
      sum += statSync(file(n)).size;
    }
    expect(sum).toBeLessThan(4e6);
  });
  it('どの縮尺でも、画面の幅をおおう層が濃さ 1 で重なっている', () => {
    for (const band of ['v', 'i'] as const)
      for (let v = V_MAX; v > V_LIVE; v /= 1.1)
        expect(
          LAYERS.some((l) => l.band === band && l.w >= v * 0.99 && layerAlpha(l, v) === 1),
          `${band} ${v}`,
        ).toBe(true);
  });
  it('映っている画像には、いつもクレジットがある', () => {
    for (const band of ['v', 'i'] as const)
      for (let v = V_MAX; v > V_MIN; v /= 1.2)
        expect(credits(view(v), [band]).length, `${band} ${v}`).toBeGreaterThan(0);
    expect(credits(view(V_MIN), ['i'])).toEqual(['EHT Collaboration']);
    expect(credits(view(V_MAX), ['v'])).toEqual(['ESO/S. Brunier']);
  });
});

describe('画面の端', () => {
  const tall = (v: number): View => ({ v, cx: 0, cy: 0, w: 378, h: 534 });
  it('画面をおおうとみなす層は、ふちの透明な部分が画面に入らない', () => {
    for (const l of LAYERS)
      for (let v = 360; v > V_LIVE; v /= 1.02)
        for (const s of [view(v), tall(v)])
          if (covers(l, s)) {
            expect(s.v / 2, l.name).toBeLessThanOrEqual(l.w * 0.4501);
            expect((s.v * s.h) / s.w / 2, l.name).toBeLessThanOrEqual(l.h * 0.4501);
          }
  });
  it('縦長の画面では、上下に見える外側の画像のクレジットも出す', () => {
    expect(credits(tall(11.9), ['i'])).toEqual([
      '2MASS/J. Carpenter, T. H. Jarrett, & R. Hurt',
      'ESO/VVV Survey/D. Minniti',
    ]);
    expect(credits(view(17.5), ['v'])).toEqual(['ESO/S. Brunier', 'ESO/S. Guisard (www.eso.org/~sguisard)']);
    expect(credits(tall(4), ['i'])).toEqual(['ESO/VVV Survey/D. Minniti']);
    expect(credits(tall(V_ORBIT), ['i'])).toEqual(['ESO/S. Gillessen et al.', '恒星の位置: Gillessen et al. 2017']);
  });
  it('大きさが分かる前に縮尺を変えても、位置が壊れない', () => {
    const s: View = { v: V_MAX, cx: 0, cy: 0, w: 0, h: 0 };
    zoomBy(s, 3);
    expect([s.v, s.cx, s.cy]).toEqual([120, 0, 0]);
  });
});

describe('public の表', () => {
  it('調子の表は、マスの数と長さが合う', () => {
    const cells = TONE_ORDER.reduce((n, k) => n + TONES[k].nx * TONES[k].ny, 0);
    expect(statSync(file('tone.bin')).size).toBe(cells * 6 * 2);
  });
  it('星の表は、範囲ごとの星の数と長さが合う', () => {
    expect(statSync(file('stars.bin')).size).toBe(FIELDS.reduce((n, f) => n + f[1], 0) * 6);
    const b = readFileSync(file('center.bin'));
    expect(b.length % 8).toBe(0);
    /* 中心の 1.25″ には動く星だけを描くので、動かない星は入れない */
    for (let i = 0; i < b.length; i += 8)
      expect(Math.hypot(b.readInt16LE(i), b.readInt16LE(i + 2))).toBeGreaterThan(1249);
  });
});

describe('名前と見かけの大きさ', () => {
  it('名前は、出す縮尺のどれかで画面に入る', () => {
    for (const n of NAMES) {
      expect(n.from, n.name).toBeGreaterThan(n.to);
      expect(Math.abs(n.x), n.name).toBeLessThan(n.from / 2);
    }
  });
  it('見かけの大きさの目安は、近づくほど小さい天体に替わる', () => {
    const side = 560;
    let last = Infinity;
    const seen = new Set<string>();
    for (let v = V_MAX; v > V_MIN; v /= 1.03) {
      const b = pickBody(side, (1146 * SEC) / v);
      if (!b) continue;
      expect(b.max).toBeLessThanOrEqual(last);
      expect(b.max * ((1146 * SEC) / v)).toBeLessThan(side);
      last = b.max;
      seen.add(b.name);
    }
    expect(seen.size).toBeGreaterThanOrEqual(7);
    for (const b of BODIES) expect(b.min).toBeLessThanOrEqual(b.max);
  });
  it('ブラックホールに着いたときの目安は、月面のドーナツ', () => {
    for (const [w, h] of [
      [1146, 560],
      [378, 534],
    ])
      expect(pickBody(Math.min(w, h), (w * SEC) / ringStop(w, h))?.name).toBe('月面のドーナツ（10 cm）');
  });
});

describe('数の書き方', () => {
  it('角度は、読みやすい単位に替わる', () => {
    expect(angle(360 * 3600)).toBe('360°');
    expect(angle(1.9 * 3600)).toBe('1.9°');
    expect(angle(30 * 60)).toBe('30 分角');
    expect(angle(0.62)).toBe('0.62 秒角');
    expect(angle(0.005)).toBe('5 ミリ秒角');
    expect(angle(150e-6)).toBe('150 マイクロ秒角');
    expect(angleRange(1764, 2010)).toBe('29〜34 分角');
    expect(angleRange(54e-6, 54e-6)).toBe('約 54 マイクロ秒角');
  });
  it('長さと年月', () => {
    expect(number(12345)).toBe('1 万 2000');
    expect(span(V_ORBIT)).toBe('約 5,200 天文単位');
    expect(span(200)).toBe('');
    expect(yearMonth(2018.38)).toBe('2018年 5月');
    expect(yearMonth(2018.9999)).toBe('2018年 12月');
  });
});

it('しくみの図と文は同じ数', () => {
  expect(HOW).toHaveLength(STEPS.length);
});
