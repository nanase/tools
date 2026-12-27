import { describe, expect, it } from 'vitest';
import { estimate } from '../src/tools/am-radio/estimate';
import { ifMag } from '../src/tools/am-radio/filters';
import { Link, type LinkInput } from '../src/tools/am-radio/link';
import { measure } from '../src/tools/am-radio/measure';
import { program } from '../src/tools/am-radio/program';
import { sceneSetup } from '../src/tools/am-radio/scenes';
import { type Setup, solve } from '../src/tools/am-radio/setup';
import { BLOCK } from '../src/tools/am-radio/tx';

/* AM ラジオの芯（Link）の混信・AGC・出口。src/tools/am-radio/link.ts */

const near = (got: number | null, want: number, msg: string, tol = 0.2) =>
  expect(Math.abs((got ?? Number.NaN) - want), `${msg}: ${got}（試作 ${want}）`).toBeLessThan(tol);
const db = (x: number) => 20 * Math.log10(x);

interface Run {
  /** every まとまりごとの [時刻 s, snap().carrier, snap().agc, snap().rx] */
  snaps: [number, number, number, number][];
  /** 出口の音の山と、NaN・無限大のサンプルの数 */
  peak: number;
  bad: number;
  /** 1 s より後の音の実効値 [dB] */
  rms: number;
}

/** 番組の雑音を流して Link を sec 秒回す */
function run(q: LinkInput, sec: number, every = 1000, fs = 48000): Run {
  const l = new Link(fs),
    prog = program(fs * 2, 3),
    y = new Float32Array(BLOCK),
    n = Math.round((sec * fs) / BLOCK),
    snaps: Run['snaps'] = [];
  l.set(q);
  let peak = 0,
    bad = 0,
    ss = 0,
    cnt = 0;
  for (let b = 0; b < n; b++) {
    const at = (b * BLOCK) % (prog.length - BLOCK),
      z = prog.subarray(at, at + BLOCK);
    l.process(z, z, y, null);
    for (const v of y) {
      if (!Number.isFinite(v)) bad++;
      peak = Math.max(peak, Math.abs(v));
      if ((b * BLOCK) / fs > 1) {
        ss += v * v;
        cnt++;
      }
    }
    if (b % every === 0) {
      const s = l.snap();
      snaps.push([(b * BLOCK) / fs, s.carrier, s.agc, s.rx]);
    }
  }
  return { snaps, peak, bad, rms: 10 * Math.log10(ss / cnt) };
}

describe('同じ周波数の混信', () => {
  it('わずかな周波数のずれで搬送波がゆっくり揺れ、うなりの周期は 1 / ずれ', () => {
    for (const [off, period] of [
      [0.25, 4],
      [0.5, 2],
    ]) {
      const r = run({ intf: [{ a: 0.5, off }] }, 12, 15),
        c = r.snaps.map((s) => s[1]),
        mins: number[] = [];
      for (let i = 1; i < c.length - 1; i++)
        if (c[i] < c[i - 1] && c[i] <= c[i + 1] && c[i] < -3) mins.push(r.snaps[i][0]);
      /* 振幅 0.5 の局とのうなりで、1 + 0.5 から 1 − 0.5 の間を揺れる（窓の平均で谷は浅く出る） */
      expect(Math.max(...c)).toBeGreaterThan(3);
      expect(Math.min(...c)).toBeLessThan(-3);
      expect(mins.length).toBe(12 / period);
      for (let k = 1; k < mins.length; k++) expect(mins[k] - mins[k - 1], `${off} Hz`).toBeCloseTo(period, 1);
    }
  });

  it('SINAD は D/U より約 3〜5 dB 高い（ずれ 5 Hz、番組つき）', () => {
    for (const [du, want] of [
      [40, 44.83],
      [20, 24.98],
      [0, 2.99],
    ])
      near(measure({ cnr: 60, intf: [{ a: 10 ** (-du / 20), off: 5 }] }).sinad, want, `D/U ${du} dB`);
  });
});

describe('隣の局（9 kHz）', () => {
  it('IF の帯域幅が広いほどピーが入り、SINAD が落ちる', () => {
    const want: [number, number, number, number][] = [
      /* ifbw、同じ強さ、10 dB 強い、20 dB 強い */
      [2400, 46.85, 39.2, 29.55],
      [6000, 35.18, 25.37, 15.49],
      [10000, 20.58, 10.89, 3.01],
      [15000, 7.86, 1.36, 0.06],
    ];
    let prev = Infinity;
    for (const [ifbw, ...row] of want) {
      const got = [1, 10 ** 0.5, 10].map(
        (a) => measure({ cnr: 50, ifbw, intf: [{ a, off: 9000 }] }).sinad ?? Number.NaN,
      );
      got.forEach((v, i) => {
        near(v, row[i], `${ifbw} Hz ×${10 ** (i / 2)}`);
      });
      /* 測った値で、広いほど落ちることと、強いほど落ちることを見る */
      expect(got[0], `${ifbw} Hz`).toBeLessThan(prev);
      expect(got[1]).toBeLessThan(got[0]);
      expect(got[2]).toBeLessThan(got[1]);
      prev = got[0];
    }
    /* estimate は IF の特性から同じ傾きを出す */
    expect(Math.abs(estimate({ cnr: 50, ifbw: 6000, intf: [{ a: 1, off: 9000 }] }).total - 35.18)).toBeLessThan(1);
  });

  it('IF の特性（6 kHz）は ±3 kHz で −6 dB', () => {
    expect(db(ifMag(6000, 3000))).toBeCloseTo(-6, 0);
    expect(db(ifMag(6000, 9000))).toBeLessThan(-40);
  });
});

describe('AGC', () => {
  it('強い局と 20 dB 弱い局で、音の大きさがそろう', () => {
    const strong = run({ paths: [{ a: 1 }] }, 3, 50),
      weak = run({ paths: [{ a: 0.1 }] }, 3, 50);
    expect(Math.abs(strong.rms - weak.rms)).toBeLessThan(1);
    expect(weak.snaps.at(-1)?.[2]).toBeCloseTo(20, 0);
  });

  it('agc 0 では利得を動かさないので、弱い局はそのぶん小さく聞こえる', () => {
    const strong = run({ paths: [{ a: 1 }], agc: 0 }, 3, 50),
      weak = run({ paths: [{ a: 0.1 }], agc: 0 }, 3, 50);
    expect(strong.rms - weak.rms).toBeCloseTo(20, 0);
    for (const s of weak.snaps) expect(s[2]).toBe(strong.snaps[0][2]);
  });

  it('途中で止めると、その時の利得を保つ', () => {
    const l = new Link(48000),
      prog = program(48000 * 2, 3),
      y = new Float32Array(BLOCK),
      blocks = (sec: number) => {
        for (let b = 0; b < Math.round((sec * 48000) / BLOCK); b++) {
          const at = (b * BLOCK) % (prog.length - BLOCK);
          l.process(prog.subarray(at, at + BLOCK), prog.subarray(at, at + BLOCK), y, null);
        }
      };
    l.set({ paths: [{ a: 0.3 }] });
    blocks(1.5);
    const held = l.snap().agc;
    l.set({ agc: 0, paths: [{ a: 0.6 }] });
    blocks(0.5);
    const after = l.snap().agc;
    blocks(0.5);
    /* 止めた時点の利得へ 5 ms でならして移り、その後は動かない */
    expect(Math.abs(after - held)).toBeLessThan(0.01);
    expect(l.snap().agc).toBe(after);
    expect(held).toBeCloseTo(db(1 / 0.3), 0);
  });

  it('AGC「なし」で solve から電力や距離を変えると、利得を保ち、音の大きさが電界強度に従って変わる', () => {
    const l = new Link(48000),
      prog = program(48000 * 2, 3),
      y = new Float32Array(BLOCK);
    let at = 0;
    /* sec 秒回し、後ろ半分の音の実効値 [dB] と、終わりの AGC の利得 [dB] を返す */
    const play = (sec: number) => {
      const n = Math.round((sec * 48000) / BLOCK);
      let ss = 0;
      for (let b = 0; b < n; b++, at += BLOCK) {
        const k = at % (prog.length - BLOCK),
          z = prog.subarray(k, k + BLOCK);
        l.process(z, z, y, null);
        if (b >= n / 2) for (const v of y) ss += v * v;
      }
      return { rms: 10 * Math.log10(ss / ((n / 2) * BLOCK)), agc: l.snap().agc };
    };
    const st = sceneSetup(0);
    l.set(solve(st).params);
    play(1);
    /* 再生の途中で AGC を止める（ページと同じく、条件はまるごと送り直す） */
    st.agc = 0;
    const r0 = solve(st);
    l.set(r0.params);
    const a = play(1);
    for (const edit of [(s: Setup) => (s.pkW = 10), (s: Setup) => (s.pl = 60), (s: Setup) => (s.pkW = 1)]) {
      edit(st);
      const r1 = solve(st);
      l.set(r1.params);
      const b = play(1);
      expect(b.agc, `pkW ${st.pkW}・${st.pl} km`).toBeCloseTo(a.agc, 6);
      near(a.rms - b.rms, r0.info.E - r1.info.E, `pkW ${st.pkW}・${st.pl} km の音の下がり`, 0.5);
    }
    expect(r0.info.E - solve(st).info.E).toBeGreaterThan(25);
  });
});

describe('建物とアンテナ（芯）', () => {
  it('建物の弱まりの分だけ、受ける搬送波が弱まる', () => {
    for (const wall of [0, 5, 15, 28]) expect(run({ wall }, 0.3).snaps.at(-1)?.[3], `${wall} dB`).toBeCloseTo(-wall, 3);
  });

  it('バーアンテナの向きで受け方が変わり、軸を局へ向けると −25 dB', () => {
    const rx = (deg: number) => run({ ant: { kind: 'bar', deg }, deg: 0 }, 0.3).snaps.at(-1)?.[3] ?? NaN;
    expect(rx(90)).toBeCloseTo(0, 3);
    expect(rx(30)).toBeCloseTo(-6.02, 2);
    expect(rx(0)).toBeCloseTo(-25, 3);
    expect(rx(180)).toBeCloseTo(-25, 3);
  });
});

describe('画面で選べる範囲の強さ', () => {
  it('いちばん強い混信・家電・雷でも、芯は条件を頭打ちにしない（見積もりと同じ条件で鳴らす）', () => {
    /* A 局 0.1 kW を 1240 km 離した昼に、C 局 500 kW を人の所に置き、家電 70 dBµV/m、人は雷雲の真下にいる */
    const st = sceneSetup(0);
    Object.assign(st, { pkW: 0.1, pa: 0, pl: 260, hour: 12, buzz: true, buzzDbuv: 70, storm: true });
    st.pa = 260 + 1240;
    st.c.on = true;
    st.c.pkW = 500;
    st.c.p = st.pl;
    const q = solve(st),
      l = new Link(48000);
    l.set(q.params);
    expect(20 * Math.log10(q.params.intf[1].a)).toBeGreaterThan(150);
    expect(q.params.buzz?.db).toBeGreaterThan(80);
    expect(q.params.sferics.db).toBeGreaterThan(120);
    expect(l.p.intf[1]?.a).toBe(q.params.intf[1].a);
    expect(l.p.buzz?.db).toBe(q.params.buzz?.db);
    expect(l.p.sferics.db).toBe(q.params.sferics.db);
    expect(l.p.cnr).toBe(q.params.cnr);
    expect(l.p.e0).toBe(q.params.e0);
    /* 音は NaN にならず、聴きたい局は聞こえない（見積もりも 0 dB） */
    const r = run(q.params, 1);
    expect(r.bad).toBe(0);
    expect(measure(q.params).sinad).toBeLessThan(0.1);
    expect(q.est.totalAll).toBeLessThan(0.1);
  });
});

describe('出口', () => {
  const wild: LinkInput = {
    m: 1.5,
    limit: false,
    compTarget: 1,
    drive: 20,
    cnr: 0,
    buzz: { db: 10, deg: 30 },
    sferics: { rate: 120, db: 40 },
    intf: [
      { a: 3, off: 9000 },
      { a: 2, off: 3 },
    ],
    agc: 0,
    e0: 100,
  };

  it('暴れる条件でも 1 を超えず、48 kHz 以外のサンプリング周波数でも NaN が出ない', () => {
    for (const fs of [48000, 44100, 32000, 96000]) {
      const r = run(wild, 2, 1000, fs);
      expect(r.peak, `${fs} Hz`).toBeLessThanOrEqual(1);
      expect(r.bad, `${fs} Hz`).toBe(0);
    }
  });

  it('44.1 kHz でも 48 kHz と同じ強さで受ける', () => {
    const a = run({ cnr: 40 }, 2, 1000, 48000),
      b = run({ cnr: 40 }, 2, 1000, 44100);
    expect(Math.abs(a.rms - b.rms)).toBeLessThan(0.5);
    expect(b.bad).toBe(0);
  });
});
