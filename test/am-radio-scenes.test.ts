import { describe, expect, it } from 'vitest';
import { pattern } from '../src/tools/am-radio/antenna';
import { coverage, distScale } from '../src/tools/am-radio/coverage';
import { IF_SNAP } from '../src/tools/am-radio/link';
import { still } from '../src/tools/am-radio/measure';
import { readout } from '../src/tools/am-radio/readout';
import { SCENES, sceneSetup } from '../src/tools/am-radio/scenes';
import { fixAshore, groundAt, groundSpans, MAX_KM, type Setup, solve } from '../src/tools/am-radio/setup';
import { fdRange, strength } from '../src/tools/am-radio/strength';
import { DAY_STEPS, skyState, TIME_POINTS, timeLine } from '../src/tools/am-radio/time-line';
import { verifyRow } from './helpers/am-verify';

/* AM ラジオのページの計算（場面・景色・数値の並び）。src/tools/am-radio/setup.ts・scenes.ts ほか */

/** 試作を Chrome の ?verify で開いた値 */
const VERIFY = [
  { scene: '近くの局', hour: 12, E: 87.9, cnr: 65.3, sky: false, intf: 0, sinad: 61.5 },
  { scene: '昼の遠くの局', hour: 12, E: 23.5, cnr: 0.8, sky: false, intf: 0, sinad: 0.6 },
  { scene: '夜の遠くの局', hour: 22, E: 66.3, cnr: 43.5, sky: true, intf: 0, sinad: 24.8 },
  { scene: '夕方のフェージング', hour: 16.25, E: 51.6, cnr: 29, sky: true, intf: 0, sinad: 13.2 },
  { scene: '夜の同じ周波数の局', hour: 22, E: 80.4, cnr: 57.7, sky: true, intf: 1, sinad: 17.3 },
  { scene: '隣の局のピー音', hour: 12, E: 56.8, cnr: 31.9, sky: false, intf: 1, sinad: 15.5 },
  { scene: '家電の雑音とバーアンテナ', hour: 12, E: 61.3, cnr: 14.6, sky: false, intf: 0, sinad: 12 },
  { scene: '鉄筋の建物の奥', hour: 12, E: 66.9, cnr: 16.6, sky: false, intf: 0, sinad: 13 },
  { scene: '夏の雷', hour: 15, E: 56.8, cnr: 30.4, sky: false, intf: 0, sinad: 28.6 },
  { scene: '海を越える電波', hour: 12, E: 64.3, cnr: 41.7, sky: false, intf: 0, sinad: 37.9 },
  { scene: '変調度 130 %', hour: 12, E: 87.9, cnr: 65.3, sky: false, intf: 0, sinad: 35.2 },
];

describe('場面', () => {
  it('11 場面の確かめの値が、試作（Chrome の ?verify）と合う', () => {
    expect(SCENES.length).toBe(VERIFY.length);
    VERIFY.forEach((want, i) => {
      const { sinad, ...rest } = verifyRow(i),
        { sinad: ws, ...wr } = want;
      expect(rest, want.scene).toEqual(wr);
      expect(Math.abs((sinad ?? Number.NaN) - ws), `${want.scene}: ${sinad}`).toBeLessThanOrEqual(0.2);
    });
  });

  it('「海を越える電波」は A 局と人の間を海にし、両側に陸を置く', () => {
    const st = sceneSetup(9),
      spans = groundSpans(st);
    expect(spans.map((s) => s[2])).toEqual(['land', 'sea', 'land']);
    expect(groundAt(st, (st.pa + st.pl) / 2)).toBe('sea');
    st.pa = (spans[1][0] + spans[1][1]) / 2;
    fixAshore(st);
    expect(groundAt(st, st.pa)).toBe('land');
  });
});

describe('景色と図の数', () => {
  const st = sceneSetup(3),
    r = solve(st);

  it('届く範囲は、横 3 px ごとの地上波と空間波の強さを返す', () => {
    const sc = distScale(64, 1250),
      cov = coverage(st, sc);
    expect(sc.X(0)).toBe(64);
    expect(sc.X(MAX_KM)).toBeCloseTo(1250, 9);
    expect(sc.Dof(sc.X(150))).toBeCloseTo(150, 9);
    expect(cov.g.length).toBe(Math.ceil((1250 - 64) / 3) + 1);
    expect(cov.s.length).toBe(cov.g.length);
    /* 局の近くほど地上波が強い */
    expect(cov.g[10]).toBeGreaterThan(cov.g[100]);
    /* 局から人までの地上波は人の所で終わり、その値は solve の地上波と同じ */
    const last = cov.gwA.at(-1);
    expect(last?.[0]).toBe(sc.X(st.pl));
    expect(last?.[1]).toBeCloseTo(r.info.Eg, 9);
  });

  it('地上波の線は、狭い画面・逆向きの経路・海を越える経路でも、受信する人の位置と強さで終わる', () => {
    const cases: [string, (s: Setup) => void][] = [
      ['海を越える電波', () => {}],
      ['海を越える電波（逆向き）', (s) => Object.assign(s, { pa: 600, coast: [320, 580] })],
      ['近くの局（人が局の左）', (s) => Object.assign(s, { pa: 300, pl: 40 })],
    ];
    for (const sc of [distScale(14, 376), distScale(64, 1250)])
      for (const [name, edit] of cases) {
        const s = sceneSetup(name.startsWith('近く') ? 0 : 9);
        edit(s);
        s.b.on = s.c.on = true;
        fixAshore(s);
        const q = solve(s),
          cov = coverage(s, sc),
          xe = sc.X(s.pl);
        const ends: [[number, number][], number][] = [
          [cov.gwA, q.info.Eg],
          [cov.gwB, q.info.intf[0].Eg],
          [cov.gwC, q.info.intf[1].Eg],
        ];
        for (const [pts, Eg] of ends) {
          const at = `${name}・幅 ${sc.x1 - sc.x0} px`;
          expect(pts.at(-1)?.[0], at).toBe(xe);
          expect(pts.at(-1)?.[1], at).toBeCloseTo(Eg, 9);
          /* 横の位置は局から人へ一方向に進み、人を越えない */
          const dir = Math.sign(xe - pts[0][0]);
          for (let i = 1; i < pts.length; i++) expect(Math.sign(pts[i][0] - pts[i - 1][0]), at).toBe(dir);
        }
      }
  });

  it('時刻のグラフは 97 点の強さと 49 点の昼の濃さで、夜に空間波が強い', () => {
    const tl = timeLine(st, r);
    expect(tl.a.length).toBe(TIME_POINTS);
    expect(tl.nz.length).toBe(TIME_POINTS);
    expect(tl.b.every((v) => v === null)).toBe(true);
    expect(tl.day.length).toBe(DAY_STEPS + 1);
    expect(tl.day[24]).toBeCloseTo(1, 2);
    expect(tl.day[0]).toBe(0);
    expect(tl.a[0] - tl.a[48]).toBeGreaterThan(30);
    expect(tl.gA).toBe(r.info.Eg);
  });

  it('空のようすは、正午に昼で、夜中に夜', () => {
    const noon = skyState(solve(sceneSetup(0))),
      night = skyState(solve(sceneSetup(2)));
    expect(noon.dayF).toBe(1);
    expect(noon.D).toBeCloseTo(1, 2);
    expect(night.dayF).toBe(0);
    expect(night.D).toBe(0);
    expect(night.E).toBeCloseTo(0.4, 9);
  });

  it('受ける電波の強さは揺らぎで動き、図の縦の範囲は 10 dB 刻みで 30 dB 以上', () => {
    const v = [0, 5, 10, 15, 20].map((t) => strength(r, t).tot);
    expect(Math.max(...v) - Math.min(...v)).toBeGreaterThan(1);
    const f = fdRange(r, 0);
    expect(f.lo % 10).toBe(0);
    expect(f.hi % 10).toBe(0);
    expect(f.hi - f.lo).toBeGreaterThanOrEqual(30);
  });

  it('数値の並びは、空間波の語・混信の差・SINAD の段階を返す', () => {
    const a = readout(r, 13.2);
    expect(a.sky).toBe('フェージング');
    expect(a.grade).toBe('聞きにくい');
    expect(a.du).toBe(Infinity);
    const b = readout(solve(sceneSetup(4)), null);
    expect(b.duKind).toBe('同じ周波数');
    expect(b.grade).toBeNull();
    expect(readout(solve(sceneSetup(1)), 0.6).sky).toBe('D 層で吸収');
  });

  it('混信との差は、どの局も電力で足した電界強度とその向きのアンテナの利得で比べる', () => {
    /* 「昼の遠くの局」に B 局を出す。A 局だけ経路の振幅を同位相で足すと +2.72 dB になり、優勢な局が逆転していた */
    const s = sceneSetup(1);
    s.b.on = true;
    const q = solve(s),
      { du, duKind } = readout(q, null),
      g = (deg: number) => 20 * Math.log10(pattern(q.params.ant, deg));
    expect(du).toBeCloseTo(q.info.E + g(q.params.deg) - (q.info.intf[0].E + g(q.params.intf[0].deg)), 9);
    expect(du).toBeCloseTo(-0.71, 1);
    expect(duKind).toBe('同じ周波数');
  });

  it('音の SINAD の数と語は、同じ 8 dB（聴取困難）で目立たせる', () => {
    for (const [v, warn] of [
      [7.9, true],
      [8, false],
      [9.5, false],
    ] as const) {
      const a = readout(r, v);
      expect(a.sinadWarn, `${v} dB`).toBe(warn);
      expect(a.gradeWarn, `${v} dB`).toBe(warn);
      expect(a.grade === '聴取困難').toBe(warn);
    }
  });

  it('雑音の物差しは、数値の CNR・届く範囲・受ける電波の強さ・時刻のグラフで同じ', () => {
    const hourAt = (s: Setup) => Math.round((s.hour / 24) * (TIME_POINTS - 1));
    for (let i = 0; i < SCENES.length; i++) {
      const s = sceneSetup(i),
        q = solve(s);
      /* 揺らぎのない成分だけの場面では、電界強度との差がそのまま CNR になる */
      if (q.params.paths.every((c) => c.fade === 0))
        expect(q.info.E - q.nEff, SCENES[i].name).toBeCloseTo(q.est.cnAll, 6);
      expect(fdRange(q, 0).nz, SCENES[i].name).toBe(q.nEff);
      expect(timeLine(s, q).nz[hourAt(s)], SCENES[i].name).toBeCloseTo(q.nEff, 6);
    }
    /* アンテナの向き・同調のずれも雑音の側に入る（家電の雑音とバーアンテナで向きを 0° に、近くの局で同調を 4.5 kHz に） */
    const a = sceneSetup(6),
      before = solve(a);
    a.antDeg = 0;
    const after = solve(a);
    expect(after.nEff - before.nEff).toBeCloseTo(before.est.cnAll - after.est.cnAll, 6);
    expect(timeLine(a, after).nz[hourAt(a)]).toBeCloseTo(after.nEff, 6);
    const b = sceneSetup(0);
    b.ifbw = 2400;
    const b0 = solve(b);
    b.tune = 4500;
    const b1 = solve(b);
    expect(b1.info.E - b1.nEff).toBeCloseTo(b1.est.cnAll, 6);
    expect(b0.est.cnAll - b1.est.cnAll).toBeGreaterThan(40);
  });

  it('止めている間の断片は、再生と同じ長さの並びを返す', () => {
    const s = still({ params: r.params, pcm: null, t0: 10 });
    expect(s.out.length).toBe(IF_SNAP);
    expect(s.out.every(Number.isFinite)).toBe(true);
    expect(s.t).toBeCloseTo(10, 1);
  });
});
