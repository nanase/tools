import { describe, expect, it } from 'vitest';
import { absorption } from '../src/lib/audio/air';
import { CH0, makeChannel } from '../src/tools/thunder/channel';
import type { Elements } from '../src/tools/thunder/path';
import { elements, firstArrival, SCENE0 } from '../src/tools/thunder/path';
import { render, spectrum } from '../src/tools/thunder/synth';
import { FREE, FS, line } from './thunder-helpers';

describe('波形', () => {
  it('区間の指向性: 横から聞くと鋭い山、端の向きから聞くとなまって低い（Wright・Medendorp 1968）', () => {
    const seg = [line([-50, 0, 1000], [50, 0, 1000], 5e5, 1)],
      side = render(elements(seg, { ...FREE, dist: 0, ear: 0 }), FREE.air, FS),
      end = render(elements([line([-50, 0, 0], [50, 0, 0], 5e5, 1)], { ...FREE, dist: 1000, ear: 0 }), FREE.air, FS);
    expect(side.peak / end.peak).toBeGreaterThan(5);
  });
  it('並んだ要素の分け方に音が依らない（点の列が出す 1/Δt の音がない）', () => {
    /* 届く時刻が Δt ずつずれる要素の列を、n 個と 4n 個（山は 1/4）で作って比べる */
    const T = 0.003,
      span = 0.04,
      make = (n: number): Elements => {
        const t = Float64Array.from({ length: n }, (_, i) => 1 + ((i + 0.5) / n) * span);
        return {
          n,
          t,
          r: new Float64Array(n).fill(300),
          p: new Float64Array(n).fill(40 / n),
          dl: new Float64Array(n).fill(1),
          xyz: new Float64Array(3 * n),
          via: new Uint8Array(n),
          br: new Uint16Array(n),
          nSeg: 1,
          segStart: Uint32Array.of(0),
          segEnd: Uint32Array.of(n),
          segT: Float64Array.of(T),
          segR: Float64Array.of(300),
          segVia: Uint8Array.of(0),
        };
      },
      /* 4 個ずつで Δt = 10 ms（100 Hz の列）。点のままだと 100 Hz とその倍音が立つ */
      a = render(make(4), FREE.air, FS),
      b = render(make(16), FREE.air, FS),
      /* 波形の先頭は最初の要素の時刻で決まるので、そろえて比べる */
      k = Math.round((a.t0 - b.t0) * FS);
    let e = 0,
      d = 0;
    for (let i = 0; i < b.y.length; i++) {
      const u = i - k < 0 || i - k >= a.y.length ? 0 : a.y[i - k];
      e += b.y[i] ** 2;
      d += (u - b.y[i]) ** 2;
    }
    expect(d / e).toBeLessThan(0.01);
  });
  it('遠いほど高い音が減る（空気の吸収）', () => {
    const ch = [line([0, 0, 0], [0, 0, 2000], 5e5, 40)],
      /* 300 Hz より上のエネルギーの割合 [dB] */
      high = (d: number) => {
        const w = render(elements(ch, { ...FREE, dist: d }), FREE.air, FS),
          s = spectrum(w.y, FS);
        let a = 0,
          b = 0;
        for (let k = 1; k < s.f.length; k++) {
          const p = 10 ** (s.db[k] / 10);
          if (s.f[k] > 300) a += p;
          b += p;
        }
        return 10 * Math.log10(a / b);
      };
    expect(high(8000)).toBeLessThan(high(500) - 10);
    /* 8 km で 1 kHz は 30 dB 以上減る */
    expect(absorption(1000) * 8000).toBeGreaterThan(30);
  });
  it('落雷（既定の放電路）を 2〜5 km で聞くと、スペクトルのピークは 20〜120 Hz（Holmes ほか 1971 の落雷の平均 50 Hz）', () => {
    const pk: number[] = [];
    for (let seed = 1; seed <= 4; seed++)
      for (const d of [2000, 5000]) {
        const s = { ...SCENE0, dist: d },
          w = render(elements(makeChannel({ ...CH0, seed }), s), s.air, FS),
          sp = spectrum(w.y, FS);
        let b = 1;
        for (let k = 1; k < sp.f.length; k++) if (sp.db[k] > sp.db[b]) b = k;
        pk.push(sp.f[b]);
      }
    const mean = pk.reduce((x, y) => x + y, 0) / pk.length;
    expect(mean).toBeGreaterThan(20);
    expect(mean).toBeLessThan(120);
    /* 8 本の波形を作るので、ほかのテストと並ぶと 5 秒を超える。bun run coverage では 30 秒も超える */
  }, 120000);
  it('波形は光ってから最初に届く時刻の少し前から始まる', () => {
    const el = elements(makeChannel(CH0), SCENE0),
      w = render(el, SCENE0.air, FS);
    expect(w.t0).toBeLessThan(firstArrival(el));
    expect(firstArrival(el) - w.t0).toBeLessThan(0.1);
    expect(w.peak).toBeGreaterThan(0);
  });
});
