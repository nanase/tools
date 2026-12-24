/** TCP のページ: 送れる数の決め方、回線の取り分、待ち行列の長さとの関係、場面の見張り、しくみの図 */
import { describe, expect, it } from 'vitest';
import { type Algo, control } from '../src/tools/tcp/cc';
import { SPAN, totals } from '../src/tools/tcp/graph';
import { STEPS } from '../src/tools/tcp/how';
import { FIRST, nameOf, PARAMS, WHO, type Who } from '../src/tools/tcp/params';
import { NARROW, sceneSvg, WIDE } from '../src/tools/tcp/scene';
import { BITS, D_LINK, D_OUT, RTT0, type Sim, warmed } from '../src/tools/tcp/sim';
import { Watch } from '../src/tools/tcp/watch';

/** 60 秒動かした、送り手ごとの速度 [Mbps]・使用率・消えた割合・往復の時間の平均 [s] */
function long(mbps: number, cap: number, who: readonly Who[]) {
  const s = warmed({ mbps, cap }, who),
    was = s.slots.map((f) => [f?.dlv ?? 0, f?.lost ?? 0]),
    t0 = s.now;
  let q = 0;
  const N = 1200;
  for (let i = 0; i < N; i++) {
    s.run(s.now + 0.05);
    q += s.queue.length;
  }
  const got = s.slots.map((f, i) => (f ? f.dlv - was[i][0] : 0)),
    lost = s.slots.reduce((a, f, i) => a + (f ? f.lost - was[i][1] : 0), 0),
    all = got.reduce((a, b) => a + b, 0),
    rate = got.map((n) => (n * BITS) / (s.now - t0) / 1e6);
  return {
    rate,
    use: (all * BITS) / (s.now - t0) / 1e6 / mbps,
    loss: lost / (lost + all),
    rtt: RTT0 + ((q / N) * BITS) / (mbps * 1e6),
  };
}
const three = (a: Algo): Who[] => [a, a, a, 'off'];
/** 画面の 1 秒に 1/30 秒進めて場面を見張り、止まるまでの画面の秒を返す */
function until(s: Sim, w: Watch, from: number, max = 200): number {
  for (let c = from; c < from + max; c += 0.05) {
    s.run(s.now + (0.05 / 30) * w.factor);
    if (w.follow(s, c)) return c;
  }
  return Number.NaN;
}

describe('送れる数の決め方', () => {
  const host = { inflight: 0, srtt: 0.1, dlv: 0 },
    sent = { sent: 0, dlv: 0, dlvT: 0, first: 0 };
  it('Reno は確認 1 個ごとに 1 個増やし、消えたら半分にし、その後は 1 往復に約 1 個ずつ増やす', () => {
    const c = control('reno', () => 0);
    expect(c.cwnd).toBe(3);
    for (let i = 0; i < 17; i++) c.ack(host, sent, 0);
    expect(c.cwnd).toBe(20);
    c.loss(20);
    expect(c.cwnd).toBe(10);
    for (let i = 0; i < 10; i++) c.ack(host, sent, 0);
    expect(c.cwnd).toBeGreaterThan(10.9);
    expect(c.cwnd).toBeLessThanOrEqual(11);
  });
  it('CUBIC は消えたら 7 割にし、前の数の近くまで戻してからさらに増やす', () => {
    const c = control('cubic', () => 0);
    for (let i = 0; i < 97; i++) c.ack(host, sent, 0);
    expect(c.cwnd).toBe(100);
    c.loss(100);
    expect(c.cwnd).toBeCloseTo(70);
    /* W(t) = 0.4 (t − K)³ + 100、K = ∛(30 / 0.4) = 4.22 s */
    const K = Math.cbrt(30 / 0.4),
      at: number[] = [];
    for (let t = 0; t <= 2 * K; t += 0.002) {
      c.ack(host, sent, t);
      at.push(c.cwnd);
    }
    const n = at.length;
    expect(at[Math.floor(n / 2)]).toBeGreaterThan(98);
    expect(at[Math.floor(n / 2)]).toBeLessThan(102);
    expect(at[n - 1]).toBeGreaterThan(125);
    /* 初めの 1/4 で、残りの半分より多く戻す */
    expect(at[Math.floor(n / 4)] - 70).toBeGreaterThan(15);
  });
  it.each(['reno', 'cubic'] as const)('%s は時間切れで 1 個に戻す', (a) => {
    const c = control(a, () => 0);
    c.timeout(20);
    expect(c.cwnd).toBe(1);
  });
  it('BBR は消えても送れる数を減らさない', () => {
    const s = warmed({ mbps: 1, cap: 100 }, ['bbr', 'off', 'off', 'off']),
      cc = s.slots[0]?.cc,
      was = cc?.cwnd;
    cc?.loss(10);
    expect(cc?.cwnd).toBe(was);
  });
});

describe('回線を分け合う計算', () => {
  it('同じ条件なら同じ結果になる', () => {
    const run = () => warmed({ mbps: 2, cap: 20 }, ['reno', 'cubic', 'bbr', 'off']).hist;
    expect(run()).toEqual(run());
  });
  it('待ち行列は決めた長さを超えず、回線の速さを超えて届かない', () => {
    const s = warmed({ mbps: 1, cap: 10 }, three('cubic'));
    for (let i = 0; i < 400; i++) {
      s.run(s.now + 0.02);
      expect(s.queue.length).toBeLessThanOrEqual(10);
    }
    const r = long(1, 10, three('cubic'));
    expect(r.use).toBeLessThanOrEqual(1.01);
  });
  it('並ばずに通るパケットは、往復 100 ms に送り出す時間を足した時間で確認が戻る', () => {
    const s = warmed({ mbps: 10, cap: 100 }, ['bbr', 'off', 'off', 'off']),
      p = s.live.find((x) => x.got);
    expect(p).toBeDefined();
    if (!p) return;
    expect(p.t1 - p.t0).toBeCloseTo(BITS / 10e6);
    expect(p.got - p.t1).toBeCloseTo(D_LINK + D_OUT);
  });
  it('Reno の 3 人は等しく分け合い、回線を使い切る', () => {
    const r = long(1, 10, three('reno'));
    for (const v of r.rate.slice(0, 3)) expect(v).toBeCloseTo(1 / 3, 1);
    expect(r.use).toBeGreaterThan(0.98);
  });
  it('待ち行列を 10 個から 100 個に延ばすと、消える割合は 1/10 以下、往復の時間は約 0.2 秒から約 1 秒になる', () => {
    const a = long(1, 10, three('reno')),
      b = long(1, 100, three('reno'));
    expect(b.loss).toBeLessThan(a.loss / 10);
    expect(a.rtt).toBeGreaterThan(0.15);
    expect(a.rtt).toBeLessThan(0.23);
    expect(b.rtt).toBeGreaterThan(0.9);
    expect(b.rtt).toBeLessThan(1.15);
  });
  it('速い回線で待ち行列が短いと、使用率が 8 割ほどに落ちる', () => {
    const { use } = long(10, 5, three('reno'));
    expect(use).toBeGreaterThan(0.75);
    expect(use).toBeLessThan(0.85);
    expect(long(10, 100, three('reno')).use).toBeGreaterThan(0.98);
  });
  it('BBR は短い待ち行列で Reno から大半を取り、長い待ち行列では差が縮む', () => {
    const who: Who[] = ['bbr', 'reno', 'reno', 'off'],
      a = long(1, 10, who),
      b = long(1, 100, who);
    expect(a.rate[0]).toBeGreaterThan(0.7);
    expect(b.rate[0]).toBeLessThan(0.5);
  });
  it('BBR だけの短い待ち行列では、Reno だけより多く消える', () => {
    expect(long(1, 10, three('bbr')).loss).toBeGreaterThan(2 * long(1, 10, three('reno')).loss);
  });
  it('送り手を止めると送らなくなり、残りが回線を使い切る', () => {
    const s = warmed({ mbps: 1, cap: 10 }, three('reno'));
    s.set(0, null);
    s.set(1, null);
    s.run(s.now + 8);
    const t = totals(s);
    expect(t.rates.slice(0, 2)).toEqual([null, null]);
    expect(t.rates[2]).toBeGreaterThan(0.9);
    expect(new Set(s.live.map((p) => s.flow(p).slot))).toEqual(new Set([2]));
  });
  it('決め方を替えた直後の速度に、前の送り手の分が混ざらない', () => {
    const s = warmed({ mbps: 1, cap: 10 }, three('reno'));
    s.set(0, 'bbr');
    s.run(s.now + 0.1);
    const t = totals(s);
    expect(t.rates[0]).toBe(0);
    expect(t.rates[1]).toBeGreaterThan(0.2);
    expect(t.use).toBeGreaterThan(0.95);
  });
  it('再送タイマは、決めた時間から遅れずに切れる', () => {
    const s = warmed({ mbps: 1, cap: 5 }, ['bbr', 'reno', 'reno', 'reno']);
    let n = 0;
    for (let i = 0; i < 60000; i++) {
      s.run(s.now + 0.001);
      for (const f of s.slots) {
        if (!f) continue;
        if (f.cutK === 'rto') n++;
        if (f.inflight) expect(s.now - f.timer).toBeLessThan(f.rto + 0.002);
      }
    }
    expect(n).toBeGreaterThan(0);
  });
  it('後から送った 3 個の確認が届くか、時間切れになるまでは、消えたとみなさない', () => {
    const s = warmed({ mbps: 1, cap: 5 }, three('bbr')),
      seen = new Set<object>(s.live.filter((p) => p.done));
    let quick = 0;
    for (let i = 0; i < 20000; i++) {
      s.run(s.now + 0.001);
      for (const p of s.live) {
        if (!p.drop || !p.done || seen.has(p)) continue;
        seen.add(p);
        /* 時間切れの後にルータで消えた分は、もう見なし終えている */
        if (p.drop > s.flow(p).cutT) continue;
        if (p.dup >= 3) quick++;
        else expect([s.flow(p).cutK, s.now - s.flow(p).cutT < 0.002]).toEqual(['rto', true]);
      }
    }
    expect(quick).toBeGreaterThan(0);
  });
  it('消えた数は、グラフの範囲の分だけ数える', () => {
    const s = warmed({ mbps: 1, cap: 10 }, three('reno')),
      n = s.hist.filter((h) => h.t > s.now - SPAN).flatMap((h) => h.drops);
    expect(totals(s).lost).toBe(n.reduce((a, b) => a + b, 0));
    expect(totals(s).lost).toBeGreaterThan(0);
  });
});

describe('場面の見張り', () => {
  const open = (who: readonly Who[] = FIRST) => {
    const s = warmed({ mbps: 1, cap: 10 }, who),
      w = new Watch();
    w.follow(s, 0);
    return { s, w };
  };
  it('開いた直後は「増やす」で、消えたパケットの置き場は空', () => {
    const { w } = open();
    expect(w.acts.act.k).toBe('grow');
    expect(w.lost.size).toBe(0);
  });
  it.each(['queue', 'drop', 'cut', 'grow'] as const)('場面 %s を選ぶと、10 秒以内に着いて止まる', (k) => {
    const { s, w } = open();
    w.go(k);
    const c = until(s, w, 0.05);
    if (k !== 'grow') expect(c).toBeLessThan(10);
    expect(w.acts.act.k).toBe(k);
    if (k === 'drop') expect(w.lost.size).toBeGreaterThan(0);
    if (k === 'cut') expect([...w.cuts.values()].some((x) => x.at > 0 && x.from > 0)).toBe(true);
  });
  it('「次の場面」は、増やす・並ぶ・あふれる・減らすの順に進む', () => {
    const { s, w } = open(),
      seen: string[] = [w.acts.act.k];
    let c = 0.05;
    for (let i = 0; i < 3; i++) {
      w.go('');
      c = until(s, w, c) + 0.05;
      seen.push(w.acts.act.k);
    }
    expect(seen).toEqual(['grow', 'queue', 'drop', 'cut']);
  });
  it('気づかれたパケットは置き場から外れる', () => {
    const { s, w } = open();
    w.go('drop');
    const c = until(s, w, 0.05),
      p = [...w.lost.keys()][0];
    until(s, w, c + 0.05, 60);
    expect(w.lost.has(p)).toBe(false);
  });
  it.each([
    ['BBR 1 人', 100, ['bbr', 'off', 'off', 'off']],
    ['Reno 1 人', 100, ['reno', 'off', 'off', 'off']],
    ['Reno 3 人', 100, ['reno', 'reno', 'reno', 'off']],
    ['CUBIC 4 人', 5, ['cubic', 'cubic', 'cubic', 'cubic']],
    ['休みだけ', 10, ['off', 'off', 'off', 'off']],
  ] as [string, number, Who[]][])('%s・待ち行列 %d 個でも、選んだ場面に着くか、あきらめて止まる', (_, cap, who) => {
    for (const k of ['grow', 'queue', 'drop', 'cut', ''] as const) {
      const s = warmed({ mbps: 1, cap }, who),
        w = new Watch();
      w.follow(s, 0);
      const was = w.acts.act.k;
      if (k === was) continue;
      w.go(k);
      expect(until(s, w, 0.05)).toBeLessThan(30);
      if (was === 'none') expect(w.missed).toBe(false);
      else expect(w.missed).toBe(k ? w.acts.act.k !== k : w.acts.act.k === was);
    }
  });
  it('Reno なら、長い待ち行列でも 4 つの場面に着く', () => {
    const s = warmed({ mbps: 1, cap: 100 }, three('reno')),
      w = new Watch();
    let c = 0.05;
    w.follow(s, 0);
    expect(w.acts.act.k).toBe('queue');
    for (const k of ['drop', 'cut', 'grow', 'queue'] as const) {
      w.go(k);
      c = until(s, w, c) + 0.05;
      expect(w.acts.act.k).toBe(k);
      expect(w.missed).toBe(false);
    }
  });
  it('減らした送り手を止めると、別の場面に替わる', () => {
    const { s, w } = open();
    w.go('cut');
    const c = until(s, w, 0.05),
      { h } = w.acts.act;
    const [one, ...rest] = [...w.acts.who.keys()];
    s.set(one, 'bbr');
    w.follow(s, c);
    if (rest.length) expect(w.acts.act.h).toBe(h);
    for (const i of rest) s.set(i, null);
    w.follow(s, c);
    expect(['grow', 'queue']).toContain(w.acts.act.k);
  });
  it('CUBIC が減らすときの文は、数字の前を空ける', () => {
    const { s, w } = open(three('cubic'));
    w.go('cut');
    until(s, w, 0.05);
    expect(w.acts.act.say).toContain('を 7 割に');
  });
  it('送り手がいなければ、選び方を知らせる', () => {
    expect(open(['off', 'off', 'off', 'off']).w.acts.act.k).toBe('none');
  });
});

describe('条件と図', () => {
  it('条件の初めの値と、よく使う値は範囲に入る', () => {
    for (const p of PARAMS)
      for (const v of [p.v, ...(p.pre ?? []).map((x) => Number(x[0]))]) {
        expect(v).toBeGreaterThanOrEqual(p.min);
        expect(v).toBeLessThanOrEqual(p.max);
      }
    for (const w of FIRST) expect(nameOf(w)).not.toBe('');
    expect(WHO.map((w) => w.v)).toEqual(['reno', 'cubic', 'bbr', 'off']);
  });
  it.each([
    ['広い画面', WIDE],
    ['狭い画面', NARROW],
  ])('%s の図に家が 4 軒あり、数が壊れていない', (_, l) => {
    const svg = sceneSvg(l, '#tcp-svg');
    expect(svg.match(/class="tcp-hm"/g)).toHaveLength(4);
    expect(svg).not.toMatch(/NaN|undefined|Infinity/);
  });
  it('しくみの図には説明があり、数が壊れていない', () => {
    expect(STEPS).toHaveLength(7);
    for (const s of STEPS) {
      expect(s.fig).toMatch(/aria-label="[^"]+"/);
      expect(s.fig).not.toMatch(/NaN|undefined/);
    }
  });
});
