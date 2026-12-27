/** Wi-Fi のページ: 電波を譲り合う計算（論文の値との照合）、電波の届き方、「もしも」の結果、図、しくみ */
import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../src/lib/num/rng';
import {
  begin,
  type Cond,
  condOf,
  floorAt,
  I,
  labels,
  mapSvg,
  stat,
  timeSvg,
  type View,
  waves,
  worldOf,
  zonesOf,
} from '../src/tools/wifi/figure';
import { AP, HOME, WALLS } from '../src/tools/wifi/house';
import { STEPS } from '../src/tools/wifi/how';
import { lanes, tall } from '../src/tools/wifi/lanes';
import { allHear, average, G, Mac, type Timing } from '../src/tools/wifi/mac';
import { HEAR, leak, mask, RATES, rateOf, reach, rss } from '../src/tools/wifi/radio';
import { type If, SCENES } from '../src/tools/wifi/scenes';

const sum = (a: number[]): number => a.reduce((x, y) => x + y, 0);
const same = (n: number, rate = 54): number[] => Array(n).fill(rate);
const scene = (v: If): Cond => condOf(SCENES.find((s) => s.v === v) ?? SCENES[0]);
const result = (v: If) => {
  const c = scene(v),
    w = worldOf(c);
  return { w, n: c.n, ...stat(w, c.n, 20) };
};
const view = (v: If, nar = false): View => {
  const c = scene(v),
    w = worldOf(c);
  return { c, w, mac: begin(w), st: stat(w, c.n, 1), zones: zonesOf(c), nar, drag: -1 };
};

describe('時間の決まり', () => {
  it('1,500 バイトの送信と確認応答の長さ', () => {
    expect(RATES.map(([r]) => G.data(r))).toEqual([254, 286, 370, 542, 710, 1054, 1394, 2078]);
    expect([G.ack(54), G.ack(24), G.ack(18), G.ack(9)]).toEqual([34, 34, 38, 50]);
    expect(G.eifs).toBe(88);
  });
  it('1 台だけなら、待ち・送信・確認応答の長さから求めた速さになる', () => {
    const t = G.difs + (G.cwMin / 2) * G.slot + G.data(54) + G.sifs + G.ack(54);
    expect(average(allHear([54]), mulberry32(1), 20).mbps[0]).toBeCloseTo((1500 * 8) / t, 1);
  });
});

describe('論文の値との照合', () => {
  /* どちらの論文も、信号の延長なし・確認応答 54 Mbps・伝搬 1 µs の条件 */
  const T: Timing = { ...G, data: () => 245, ack: () => 25, eifs: 82 };
  /** 54 Mbps に対する、中身（1,472 バイト）の速さの割合 */
  const share = (n: number): number => (sum(average(allHear(same(n)), mulberry32(3), 20, T).mbps) * 1472) / 1500 / 54;

  /** Bianchi・Tinnirello (2005) の式 (7)・(9)〜(11)。送信 1 回の長さ ts、ぶつかったときの長さ tc */
  const theory = (n: number, ts: number, tc: number): { p: number; share: number } => {
    const R = 7,
      tau = (p: number): number => {
        let s = 0;
        for (let i = 0; i <= R; i++) s += p ** i * (1 + (Math.min(1024, 16 * 2 ** i) - 1) / 2);
        return (1 - p ** (R + 1)) / (1 - p) / s;
      };
    let lo = 0,
      hi = 1;
    for (let k = 0; k < 60; k++) {
      const p = (lo + hi) / 2;
      if (1 - (1 - tau(p)) ** (n - 1) > p) lo = p;
      else hi = p;
    }
    const t = tau(lo),
      tr = 1 - (1 - t) ** n,
      ok = (n * t * (1 - t) ** (n - 1)) / tr,
      b = 1 / 16,
      len = (1 - tr) * 9 + tr * ok * (ts / (1 - b) + 9) + tr * (1 - ok) * (tc + 9);
    return { p: lo, share: ((tr * ok) / (1 - b) / len) * ((1472 * 8) / 54) };
  };
  it.each([1, 2, 3, 5, 10, 20, 40])('%i 台の速さは、Bianchi・Tinnirello の式と 2 % 以内で合う', (n) => {
    const m = theory(n, 245 + 10 + 25 + 28, 245 + 82);
    expect(Math.abs(share(n) / m.share - 1)).toBeLessThan(0.02);
  });
  /* 式の p は、送り終えた端末だけが使える直後の 1 スロットを数えない。そこで届く分（届いた数の 1/15）を足して比べる */
  it.each([2, 3, 5, 10, 20, 40])('%i 台でぶつかる割合も、式と 1.5 ポイント以内で合う', (n) => {
    const { loss } = average(allHear(same(n)), mulberry32(3), 20, T),
      { p } = theory(n, 308, 327);
    expect(Math.abs(sum(loss) / n - p / (p + ((1 - p) * 16) / 15))).toBeLessThan(0.015);
  });
  /* 表は台数が増えるほど計算より高い。理由は SOURCES.md の「計算の確認」 */
  it.each([
    [1, 0.5808],
    [2, 0.5949],
    [3, 0.5896],
    [5, 0.5738],
    [10, 0.5422],
    [20, 0.5021],
    [40, 0.4544],
  ])('%i 台の速さは、Szczypiorski・Lubacz の表と 7 % 以内で合う', (n, s) => {
    expect(Math.abs(share(n) / s - 1)).toBeLessThan(0.07);
  });
  it('遅い端末が 1 台いると、どの端末も同じくらい遅くなる（Heusse ら）', () => {
    const fast = average(allHear(same(4)), mulberry32(3), 20).mbps,
      mix = average(allHear([54, 54, 54, 6]), mulberry32(3), 20).mbps;
    expect(Math.max(...mix) / Math.min(...mix)).toBeLessThan(1.1);
    expect(Math.max(...mix)).toBeLessThan(Math.min(...fast) / 2);
  });
});

describe('進み方', () => {
  it('同じ種なら同じ結果になり、刻み方を変えても変わらない', () => {
    const go = (step: number): unknown => {
      const m = new Mac(allHear(same(4)), mulberry32(9), undefined, 1e9);
      for (let t = step; t <= 60000; t += step) m.run(t);
      return m.frames;
    };
    expect(go(100)).toEqual(go(60000));
  });
  it('互いに聞こえる端末は、同時に始めたときだけぶつかる', () => {
    const m = new Mac(allHear(same(5)), mulberry32(2), undefined, 1e9);
    m.run(3e5);
    const data = m.frames.filter((f) => !f.ack);
    for (const f of data) {
      const over = data.filter((g) => g !== f && g.t0 < f.t1 && f.t0 < g.t1);
      expect(f.bad >= 0).toBe(over.length > 0);
      for (const g of over) expect(g.t0).toBe(f.t0);
    }
    expect(data.some((f) => f.bad >= 0)).toBe(true);
  });
  it('無事に届いた送信の 10 µs 後に、確認応答が 1 つずつ出る', () => {
    const m = new Mac(allHear(same(3)), mulberry32(2), undefined, 1e9);
    m.run(1e5);
    const ok = m.frames.filter((f) => !f.ack && f.bad < 0 && f.t1 + 60 < m.t),
      ack = m.frames.filter((f) => f.ack);
    expect(ack.slice(0, ok.length).map((f) => [f.src, f.t0])).toEqual(ok.map((f) => [f.src, f.t1 + 10]));
  });
  it('中断した数は減らず、次の待ちに引き継ぐ', () => {
    const m = new Mac(allHear(same(3)), mulberry32(4), undefined, 1e9);
    m.run(5e4);
    let kept = 0;
    m.waits.forEach((q, i) => {
      for (let k = 1; k < q.length; k++) {
        const a = q[k - 1],
          n = Math.max(0, Math.min(a.b, Math.floor((a.t1 - a.t0 - a.ifs) / 9)));
        if (m.frames.some((f) => f.src === i && !f.ack && f.t0 === a.t1)) continue;
        expect(q[k].b).toBe(a.b - n);
        kept++;
      }
    });
    expect(kept).toBeGreaterThan(20);
  });
  it('ぶつかった後も相手の送信が続くなら、引いた数を中断として記録する', () => {
    const v = view('slow');
    let n = 0;
    for (let k = 0; k < 4000 && n < 3; k++) {
      v.mac.run(v.mac.t + 50);
      v.mac.st.forEach((s, i) => {
        const last = v.mac.waits[i].at(-1);
        if (!s.busy || s.tx || s.hold || !s.tries || !last || last.t1 !== last.t0) return;
        expect(last.b).toBe(s.b);
        n++;
      });
    }
    expect(n).toBeGreaterThanOrEqual(3);
  });
  it('捨てた後も相手の電波が続くなら、次の待ちは 88 µs になる', () => {
    const w = allHear([54, 9]),
      m = new Mac(w, mulberry32(1), undefined, 1e9);
    /* 2 台が同時に送り、速い方は送り直しの上限に達している */
    for (const s of m.st) s.b = 0;
    m.st[0].tries = G.retry;
    m.run(28 + G.data(54) + 1);
    expect(m.st[0]).toMatchObject({ tries: 0, cw: G.cwMin, busy: 1, dirty: true });
    m.run(28 + G.data(9) + 1);
    expect(m.st[0]).toMatchObject({ busy: 0, ifs: G.eifs });
  });
  it('送信が終わってから確認応答が始まるまでも、待つ端末の中断が途切れない', () => {
    const v = view('normal');
    let n = 0;
    for (let k = 0; k < 4000; k++) {
      v.mac.run(v.mac.t + 2);
      const { mac } = v,
        gap = mac.st.findIndex((s) => s.hold);
      if (gap < 0 || mac.live.length) continue;
      mac.st.forEach((s, i) => {
        if (i === gap || s.tx) return;
        expect(mac.count(i, mac.t)).toEqual({ b: s.b, idle: false });
        n++;
      });
      /* 待つ 2 台の行に、「現在」の線まで届く斜線がある */
      const row = { name: '', hue: '' },
        svg = lanes(mac, [row, row, row], { x: 0, w: 1000, y: 0, h: 30, gap: 0, span: 1000, now: 1, head: 0 }),
        ends = [...svg.matchAll(/url\(#wi-l-hp\)" x="([\d.]+)" y="[\d.]+" width="([\d.]+)"/g)];
      expect(ends.filter((e) => Math.abs(+e[1] + +e[2] - 1000) < 0.2)).toHaveLength(2);
    }
    expect(n).toBeGreaterThan(20);
  });
  it('途中で条件を替えても、聞こえている電波の数がいつも合う', () => {
    const c = scene('normal'),
      m = begin(worldOf(c)),
      rnd = mulberry32(6);
    let acks = 0;
    for (let k = 0; k < 20000; k++) {
      c.pos = c.pos.map((p, i) => (i === k % 3 ? { x: 0.75 + rnd() * 6.6, y: 0.75 + rnd() * 12.6 } : p));
      m.setWorld(worldOf(c));
      m.run(m.t + 23);
      m.st.forEach((s, i) => {
        const now = m.live.filter((f) => (f.ack ? m.w.hearAp[i][m.w.ap[f.src]] : f.src !== i && m.w.hear[i][f.src]));
        if (now.some((f) => f.ack && f.src === i) && now.length > 1) acks++;
        expect(s.busy).toBe(now.length);
      });
    }
    expect(acks).toBeGreaterThan(0);
  });
  it('途中で条件を替えても、電波の数え違いが残らない', () => {
    const c = scene('normal'),
      m = begin(worldOf(c)),
      rnd = mulberry32(6);
    for (let k = 0; k < 200; k++) {
      c.pos = c.pos.map((p, i) => (i === k % 3 ? { x: 0.75 + rnd() * 6.6, y: 0.75 + rnd() * 12.6 } : p));
      m.setWorld(worldOf(c));
      m.run(m.t + 700);
    }
    m.setWorld(allHear(same(3)));
    const ok = m.st.map((x) => x.ok);
    m.run(m.t + 1e5);
    /* 3 台なら、0.1 秒に 1 台あたり 80 個ほど届く */
    m.st.forEach((x, k) => {
      expect(x.ok - ok[k]).toBeGreaterThan(50);
    });
  });
});

describe('電波の届き方', () => {
  it('弱いほど遅い送り方になり、−82 dBm より弱いと圏外になる', () => {
    expect([-60, -65, -65.1, -70, -82, -82.1].map(rateOf)).toEqual([54, 54, 48, 36, 6, 0]);
  });
  it('1 m で 39.7 dB、10 倍遠いと 28 dB、壁 1 枚で 15 dB 弱まる', () => {
    const o = { x: 1, y: 6 };
    expect(rss(o, { x: 2, y: 6 }, WALLS)).toBeCloseTo(15 - 39.7, 5);
    expect(rss({ x: 0, y: 0 }, { x: 10, y: 0 }, [])).toBeCloseTo(15 - 39.7 - 28, 5);
    expect(rss({ x: 2, y: 5.6 }, { x: 2, y: 3.6 }, []) - rss({ x: 2, y: 5.6 }, { x: 2, y: 3.6 }, WALLS)).toBeCloseTo(
      15,
      5,
    );
  });
  it('ずれたチャンネルほど漏れが小さい', () => {
    expect([0, 9, 11, 20, 30].map(mask)).toEqual([0, 0, -20, -28, -40]);
    const a = [0, 1, 2, 3, 4, 5].map(leak);
    for (let i = 1; i < a.length; i++) expect(a[i]).toBeLessThan(a[i - 1]);
    expect(a[5]).toBeLessThan(-25);
  });
  it('範囲の形の縁は、ちょうど聞こえる強さになる', () => {
    /* 壁の先で切れる向きでは強さが 15 dB 飛ぶので、縁のすぐ内と外で見る。家の外へ抜ける向きは 60 m で打ち切る */
    const o = HOME[1];
    let edge = 0;
    for (const p of reach(o, WALLS)) {
      const at = (k: number): number => rss(o, { x: o.x + (p.x - o.x) * k, y: o.y + (p.y - o.y) * k }, WALLS);
      expect(at(0.99)).toBeGreaterThanOrEqual(HEAR);
      if (Math.hypot(p.x - o.x, p.y - o.y) > 59) continue;
      expect(at(1.01)).toBeLessThan(HEAR);
      edge++;
    }
    expect(edge).toBeGreaterThan(60);
  });
});

/* 図の中の説明（scenes.ts の say）が、計算の結果と合うこと */
describe('もしも', () => {
  const base = result('normal');
  it('ふだんは 3 台がほぼ同じ速さで送る', () => {
    expect(base.w.rate).toEqual([54, 54, 54]);
    for (const v of base.mbps) expect(Math.abs(v - 10)).toBeLessThan(0.5);
  });
  it('6 台では、1 台の速さが 3 台のときの半分より遅く、ぶつかる割合も増える', () => {
    const r = result('many');
    expect(r.w.rate).toEqual(same(6));
    expect(r.sum / 6).toBeLessThan(base.sum / 3 / 2);
    expect(r.loss).toBeGreaterThan(base.loss + 0.05);
  });
  it('遠くの遅い端末がいると、近くの 2 台も遅くなる', () => {
    const r = result('slow');
    expect(r.w.rate).toEqual([54, 54, 9]);
    for (const v of r.mbps) expect(v).toBeLessThan(base.sum / 3 / 2);
  });
  it('互いに届かない 2 台は、届く 2 台より遅く、よくぶつかる', () => {
    const r = result('hide'),
      near = average(allHear(same(2)), mulberry32(11), 20);
    expect(r.w.hear[0][1] || r.w.hear[1][0]).toBe(false);
    expect(r.w.rate).toEqual([54, 54]);
    expect(near.mbps[0]).toBeCloseTo(15, 0);
    expect(r.sum / 2).toBeLessThan(12.5);
    expect(r.loss).toBeGreaterThan(2 * near.loss[0]);
  });
  it('隣と同じチャンネルでは、隣の端末とも時間を分け合う', () => {
    const r = result('same');
    expect(r.w.hear.flat().every(Boolean)).toBe(true);
    for (const v of r.mbps) expect(Math.abs(v - 7.4)).toBeLessThan(0.5);
  });
  it('2 つ違いでは譲り合わず、雑音で速さが落ちる', () => {
    const r = result('near');
    expect(r.w.hear[0][3] || r.w.hear[3][0]).toBe(false);
    expect(Math.min(...r.w.rate.slice(0, 3))).toBeLessThan(54);
    expect(r.sum).toBeLessThan(result('same').sum);
  });
  it('5 つ違いなら、隣がいないときと変わらない', () => {
    const c: Cond = { ...scene('normal'), next: 'far' },
      r = stat(worldOf(c), 3, 20);
    expect(Math.abs(r.sum / base.sum - 1)).toBeLessThan(0.02);
  });
});

describe('図', () => {
  it('床の上の場所と図の上の点が行き来できる', () => {
    const [x, y] = I.pt(3.1, 8.4),
      p = floorAt(x, y);
    expect(p.x).toBeCloseTo(3.1, 6);
    expect(p.y).toBeCloseTo(8.4, 6);
  });
  it.each(SCENES.map((s) => s.v))('%s の図は、広い幅と狭い幅のどの時刻でも座標が決まる', (k) => {
    for (const nar of [false, true]) {
      const v = view(k, nar);
      for (let i = 0; i < 60; i++) {
        v.mac.run(v.mac.t + 97);
        for (const s of [waves(v), labels(v), timeSvg(v, nar ? 360 : 1000)])
          expect(s).not.toMatch(/NaN|undefined|Infinity/);
      }
    }
    expect(mapSvg('#x')).not.toMatch(/NaN|undefined/);
  });
  it('初めの画面に、待ちと送信の両方が出る', () => {
    const v = view('normal'),
      s = timeSvg(v, 1000);
    expect(s).toContain('送信');
    expect(s).toContain('url(#wi-l-hp)');
    expect(labels(v)).toMatch(/wi-num|送信中/);
  });
  it('親機が届かない端末には、圏外と出す', () => {
    const c: Cond = { ...scene('normal') },
      w = worldOf(c);
    w.rate[1] = 0;
    const v: View = { c, w, mac: begin(w), st: stat(w, 3, 1), zones: zonesOf(c), nar: false, drag: -1 };
    v.mac.run(v.mac.t + 5000);
    expect(labels(v)).toContain('圏外');
    expect(timeSvg(v, 1000)).toContain('電波が親機に届かない');
    expect(v.st.mbps[1]).toBe(0);
  });
  it('時間の図の「現在」は、どの幅でも図の中に収まる', () => {
    for (const cw of [340, 641, 642, 760, 946, 948, 1200]) {
      const m = timeSvg(view('normal', cw < 642), cw).match(/y="(-?[\d.]+)"[^>]*>現在</);
      expect(Number(m?.[1])).toBeGreaterThanOrEqual(14);
    }
  });
  it('残りの数が多いほど、時間の図で高くなる', () => {
    for (let n = 1; n < 1024; n++) expect(tall(n)).toBeGreaterThan(tall(n - 1));
    expect(tall(1023)).toBeLessThan(1);
  });
  it('端末と親機は、壁の線の上に無い', () => {
    for (const p of [AP, ...HOME, ...SCENES.flatMap((s) => Object.values(s.pos ?? {}))])
      for (const w of WALLS)
        if (w.x0 === w.x1 ? p.y > w.y0 && p.y < w.y1 : p.x > w.x0 && p.x < w.x1)
          expect(Math.abs(w.x0 === w.x1 ? p.x - w.x0 : p.y - w.y0)).toBeGreaterThan(0.6);
  });
});

describe('しくみ', () => {
  it('8 段で、どれも図と文がある', () => {
    expect(STEPS).toHaveLength(8);
    for (const s of STEPS) {
      expect(s.fig).not.toMatch(/NaN|undefined/);
      expect(s.p).toMatch(/。$/);
    }
  });
});
