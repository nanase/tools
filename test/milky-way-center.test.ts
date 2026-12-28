/** 天の川といて座A*: 恒星の軌道、縮尺と画像の層の並び、public の表の形 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { STOPS } from '../src/tools/milky-way-center/controls';
import { angle, angleRange, number, span, yearMonth } from '../src/tools/milky-way-center/format';
import { FIELDS } from '../src/tools/milky-way-center/gl';
import { HOW } from '../src/tools/milky-way-center/how';
import { covers, credits, GLOW, LAYERS, layerAlpha, TONE_ORDER, TONES } from '../src/tools/milky-way-center/layers';
import {
  angleOf,
  bend,
  bends,
  camera,
  dot,
  EYE,
  edgeOf,
  fitTurn,
  imageOf,
  SHADOW,
  UNIT,
} from '../src/tools/milky-way-center/lens';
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
import { Passing } from '../src/tools/milky-way-center/passing';
import { BODIES, pickBody } from '../src/tools/milky-way-center/sizes';
import { STEPS } from '../src/tools/milky-way-center/steps';
import {
  DEG,
  DEPTH_MAX,
  fitView,
  fromPos,
  MUAS,
  pictureWidth,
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
    expect(toPos(V_MIN, DEPTH_MAX)).toBe(1);
    const ring = ringStop(1146, 560);
    for (const v of [100, 1, V_ORBIT, V_RADIO]) {
      const [w, d] = fromPos(toPos(v), ring);
      expect(w / v).toBeCloseTo(1, 9);
      expect(d).toBe(0);
    }
    for (const depth of [0.1, 0.5, 1, 1.4, 2]) {
      const [w, d] = fromPos(toPos(ring, depth), ring);
      expect(w).toBe(ring);
      expect(d).toBeCloseTo(depth, 9);
    }
  });
  it('段階のボタンは、広いほうから順に並ぶ', () => {
    const at = STOPS.map((s) => toPos(s.v, s.depth));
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
      'field.webp',
      'andromeda.webp',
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
  it('想像図では、移る途中は撮影された画像と銀河、着いたら銀河だけのクレジットになる', () => {
    const at = (d: number): string[] => credits(view(V_MIN), ['i'], d);
    expect(at(1)).toHaveLength(1);
    expect(at(1)[0]).toContain('NASA/JPL-Caltech');
    expect(at(1)[0]).toContain('HUDF Team');
    for (let d = 0; d <= DEPTH_MAX; d += 0.05) expect(at(d).length, `${d}`).toBeGreaterThan(0);
  });
});

describe('想像図の光の道筋', () => {
  it('ブラックホールから離れた光が曲がる角度は、弱い重力の近似と 2 次の項まで合う', () => {
    /* 見る位置を遠くに置いたときの式 4/b + 15π/(4b²) から、手前の区間の分だけ小さくなる */
    for (const b of [15, 20, 25]) {
      const far = 4 / b + (15 * Math.PI) / (4 * b * b),
        cos = Math.cos(angleOf(b)),
        near = (2 / b) * (1 + cos) + (15 * Math.PI) / (4 * b * b),
        turned = angleOf(b) - bend(b);
      expect(Math.abs(turned), `${b}`).toBeLessThan(far);
      expect(Math.abs(turned) / near, `${b}`).toBeGreaterThan(0.85);
      expect(Math.abs(turned) / near, `${b}`).toBeLessThan(1.15);
    }
  });
  it('影のふちの半径は √27 で、光はその外側だけで抜け、ふちに近いほど大きく曲がる', () => {
    expect(edgeOf(1)).toBeCloseTo(Math.sqrt(27), 12);
    expect(SHADOW / 2).toBeCloseTo(2.6, 1);
    expect(Math.abs(bend(SHADOW + 1e-4) - bend(SHADOW + 1e-2))).toBeGreaterThan(2);
    expect(Math.abs(bend(SHADOW + 1e-2))).toBeGreaterThan(Math.PI);
  });
  it('曲がりがなければ、光は初めの向きのまま進む', () => {
    for (const b of [4, 10, 25]) expect(bend(b, 0)).toBeCloseTo(angleOf(b, 0), 6);
  });
  it('真後ろの天体は、影より大きい輪に見える', () => {
    const table = bends(1),
      ring = imageOf(table, 0);
    expect(ring).toBeGreaterThan(SHADOW * 1.5);
    expect(ring).toBeLessThan(EYE / 2);
    expect(imageOf(table, 10 * DEG)).toBeGreaterThan(ring);
  });
  it('影の直径は、質量と距離から求めた約 53 マイクロ秒角', () => {
    /* GM/c² = 1.4766 km × 太陽の質量を 1 とした値。距離は 8320 パーセク */
    const unit = ((1.4766 * 4.28e6) / (R0 * 1.495979e8)) * 1e6;
    expect(unit / UNIT).toBeCloseTo(1, 1);
    expect(2 * SHADOW * UNIT).toBeCloseTo(53, 0);
  });
  it('カメラの向きは直交し、画面の幅は影の大きさと合う', () => {
    for (const inc of [0, 0.5, Math.PI / 2, 3, Math.PI].map(fitTurn)) {
      const c = camera({ inc, az: 0.7 }, 1146, 560, 2 * SHADOW * UNIT);
      expect(dot(c.r, c.up)).toBeCloseTo(0, 12);
      expect(dot(c.f, c.up)).toBeCloseTo(0, 12);
      expect(Math.hypot(...c.up)).toBeCloseTo(1, 12);
      expect(c.hx).toBeCloseTo(Math.tan(angleOf(SHADOW)), 12);
    }
  });
  it('進むほど深くなり、途中で少し広がってから拡大する', () => {
    const ring = ringStop(1146, 560);
    expect(pictureWidth(ring, 0)).toBe(ring);
    expect(pictureWidth(ring, 1)).toBeGreaterThan(ring);
    expect(pictureWidth(ring, DEPTH_MAX)).toBeLessThan(ring);
  });
});

describe('奥を通る銀河', () => {
  const cam = camera({ inc: 30 * DEG, az: 0 }, 1146, 560, 260);
  it('どの回も真後ろの近くを通り、見る向きを変えても通る', () => {
    const p = new Passing();
    p.reset(cam, false);
    let near = 99,
      times = 0,
      last = p.beta(cam),
      turned = false;
    for (let t = 0; t < 90; t += 1 / 60) {
      const at = camera({ inc: 30 * DEG, az: t < 30 ? 0 : 1.2 }, 1146, 560, 260);
      p.flow(1 / 60, at, 1);
      const b = p.beta(at);
      near = Math.min(near, b);
      /* 次の銀河に替わるたびに数える。向きを変えたときに通り過ぎていた銀河は除く */
      if (b - last > 5 || last - b > 5) {
        if (t < 30 || turned) expect(near, `${times} 回目`).toBeLessThan(1);
        turned = t > 31;
        near = 99;
        times++;
      }
      last = b;
      expect(p.lum).toBeGreaterThanOrEqual(0);
      expect(p.lum).toBeLessThanOrEqual(1);
    }
    expect(times).toBeGreaterThanOrEqual(3);
  });
  it('動きを減らす設定では、ボタンで 3 か所を順に替える', () => {
    const p = new Passing();
    p.reset(cam, true);
    const at = [0, 1, 2, 3].map(() => {
      p.rest(cam);
      const b = p.beta(cam);
      p.pass(true);
      return Math.round(b);
    });
    expect(at).toEqual([9, 0, 9, 9]);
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
    /* 縦長の画面で、想像図をいちばん拡大したとき */
    expect(span(pictureWidth(V_MIN, DEPTH_MAX))).toBe('約 0.76 天文単位');
    expect(yearMonth(2018.38)).toBe('2018年 5月');
    expect(yearMonth(2018.9999)).toBe('2018年 12月');
  });
});

it('しくみの図と文は同じ数', () => {
  expect(HOW).toHaveLength(STEPS.length);
});
