/** ping と traceroute のページ: パケットの往復と TTL、端末の表示、再生の並び、説明、図 */
import { describe, expect, it } from 'vitest';
import { NARROW, WIDE } from '../src/tools/ping-traceroute/art';
import {
  hint,
  LAST,
  type Line,
  lines,
  MAX_HOPS,
  NODES,
  PINGS,
  type Probe,
  run,
  SCENES,
  type Scene,
  SEA,
  SEA_KM,
  SILENT,
  SLOW,
  TARGET,
  type Tool,
  TRIES,
} from '../src/tools/ping-traceroute/core';
import { mapSvg, packets } from '../src/tools/ping-traceroute/figure';
import { STEPS } from '../src/tools/ping-traceroute/how';
import { plan, progress } from '../src/tools/ping-traceroute/player';
import { story } from '../src/tools/ping-traceroute/story';
import { shown } from '../src/tools/ping-traceroute/term';

const SEED = 7;
const go = (tool: Tool, scene: Scene = 'normal', seed = SEED): Probe[] => run(tool, { scene, km: SEA_KM }, seed);
const TOOLS: Tool[] = ['ping', 'trace'];
const ALL = TOOLS.flatMap((t) => SCENES.map((s): [Tool, Scene] => [t, s.v]));
const texts = (L: Line[]): string[] => L.map((l) => l.parts.map((p) => p.s).join(''));
/** TTL が n の 3 個 */
const hop = (ps: Probe[], n: number): Probe[] => ps.filter((p) => p.ttl0 === n);
const mean = (ps: Probe[]): number => ps.reduce((a, p) => a + (p.rtt ?? Number.NaN), 0) / ps.length;

describe('ping', () => {
  it('5 個を TTL 64 で送り、サーバからエコー応答が返る', () => {
    const ps = go('ping');
    expect(ps).toHaveLength(PINGS);
    for (const p of ps) {
      expect([p.ttl0, p.m, p.at, p.end]).toEqual([64, 'echo', LAST, 'reply']);
      const out = p.steps.filter((s) => s.m === 'req');
      expect(out.map((s) => s.ttl)).toEqual([64, 63, 62, 61, 60, 59, 58, 57]);
    }
  });
  it('応答に残る TTL から、帰りに通ったルータの数が分かる', () => {
    for (const p of go('ping')) expect(64 - p.back).toBe(LAST - 1);
  });
  it('往復の時間は、海底ケーブルを光が往復する 96 ms より長い', () => {
    for (const p of go('ping')) {
      expect(p.rtt).toBeGreaterThan((2 * SEA_KM) / 200);
      expect(p.rtt).toBeLessThan(120);
    }
  });
  it('返事をしない・遅いルータがあっても、中継は変わらない', () => {
    for (const s of ['silent', 'slow'] as const) {
      expect(go('ping', s)).toEqual(go('ping'));
      expect(hint('ping', s)).toContain('結果は変わらない');
    }
  });
  it('堂々めぐりでは TTL が 0 になり、間のルータから時間超過が届く', () => {
    for (const p of go('ping', 'loop')) {
      expect(p.m).toBe('exc');
      expect([5, 6]).toContain(p.at);
      expect(p.steps.filter((s) => s.m === 'req')).toHaveLength(64);
    }
  });
});

describe('traceroute', () => {
  it('TTL を 1 から 3 個ずつ増やし、n 台目のルータが時間超過を返す', () => {
    const ps = go('trace');
    expect(ps).toHaveLength(LAST * TRIES);
    for (let n = 1; n < LAST; n++)
      for (const p of hop(ps, n))
        expect([p.m, p.at, p.steps.filter((s) => s.m === 'req').length]).toEqual(['exc', n, n]);
    for (const p of hop(ps, LAST)) expect([p.m, p.at]).toEqual(['port', LAST]);
  });
  it('海底ケーブルを越えた所で、時間が一気に延びる', () => {
    const ps = go('trace');
    expect(mean(hop(ps, SEA + 1)) - mean(hop(ps, SEA))).toBeGreaterThan(90);
  });
  it('返事の遅いルータの行だけが遅い', () => {
    const ps = go('trace', 'slow');
    expect(mean(hop(ps, SLOW))).toBeGreaterThan(40);
    expect(mean(hop(ps, SLOW + 1))).toBeLessThan(15);
  });
  it('返事をしないルータの行だけが * になり、その先は続く', () => {
    const ps = go('trace', 'silent');
    for (const p of hop(ps, SILENT)) expect([p.rtt, p.end]).toEqual([null, 'silent']);
    expect(ps.at(-1)?.m).toBe('port');
    expect(texts(lines('trace', ps)).filter((l) => l.includes('*'))).toEqual([` ${SILENT}  * * *`]);
  });
  it('堂々めぐりと返事をしないサーバでは、上限で打ち切る', () => {
    for (const s of ['loop', 'down'] as const) expect(go('trace', s)).toHaveLength(MAX_HOPS * TRIES);
    const at = go('trace', 'loop').map((p) => p.at);
    expect(at.slice(4 * TRIES).every((n) => n === 5 || n === 6)).toBe(true);
  });
});

describe('混み合った海底ケーブル', () => {
  it('ページで使う乱数の種では、届くパケットと消えるパケットの両方が出る', () => {
    for (const t of TOOLS) {
      const ends = new Set(go(t, 'jam').map((p) => p.end));
      expect(ends).toEqual(new Set(['reply', 'lost']));
    }
  });
  it('消える割合は片道 16 % に近い', () => {
    const ps = Array.from({ length: 400 }, (_, i) => go('ping', 'jam', i + 1)).flat();
    const lost = ps.filter((p) => p.end === 'lost').length / ps.length;
    expect(lost).toBeGreaterThan(0.26);
    expect(lost).toBeLessThan(0.33);
  });
});

describe('端末の表示', () => {
  it('ping は応答の行と集計を出す', () => {
    const t = texts(lines('ping', go('ping')));
    expect(t[0]).toBe(`$ ping -c 5 ${TARGET}`);
    expect(t[2]).toMatch(/^64 bytes from 203\.0\.113\.80: icmp_seq=0 ttl=57 time=\d+\.\d{3} ms$/);
    expect(t.at(-2)).toBe('5 packets transmitted, 5 packets received, 0.0% packet loss');
    expect(t.at(-1)).toMatch(/^round-trip min\/avg\/max\/stddev = /);
  });
  it('返事がなければ時間切れの行を出し、最後の 1 個は出さない', () => {
    const t = texts(lines('ping', go('ping', 'down')));
    expect(t.filter((s) => s.startsWith('Request timeout'))).toHaveLength(PINGS - 1);
    expect(t.at(-1)).toContain('100.0% packet loss');
  });
  it('時間超過が届いても時間切れの行が続き、最後の 1 個では出ない', () => {
    const t = texts(lines('ping', go('ping', 'loop')));
    expect(t.filter((s) => s.endsWith('Time to live exceeded'))).toHaveLength(PINGS);
    expect(t.filter((s) => s.startsWith('Request timeout'))).toHaveLength(PINGS - 1);
  });
  it('traceroute は 1 行に、アドレスを 1 度と 3 個の時間を出す', () => {
    const t = texts(lines('trace', go('trace')));
    expect(t).toHaveLength(2 + LAST);
    expect(t[2]).toMatch(/^ 1 {2}192\.168\.1\.1( {2}\d+\.\d{3} ms){3}$/);
  });
  it('文字は、そのパケットの結果が出てから見せる', () => {
    const at = (sent: number, done: number, all = false) => ({ sent, done, all });
    expect(shown(-2, at(0, 0))).toBe(true);
    expect([shown(-1, at(0, 0)), shown(-1, at(1, 0))]).toEqual([false, true]);
    expect([shown(3, at(4, 3)), shown(3, at(4, 4))]).toEqual([false, true]);
    /* traceroute の行の番号は、その組を送り出したときに出す */
    expect([shown(2.5, at(3, 3)), shown(2.5, at(4, 3))]).toEqual([false, true]);
  });
});

describe('再生の並び', () => {
  it.each(ALL)('%s・%s は順に送り、結果が出そろって終わる', (tool, scene) => {
    const shows = plan(tool, go(tool, scene));
    shows.forEach((s, i) => {
      if (i) expect(s.t0).toBeGreaterThan(shows[i - 1].t0);
      expect(s.tr).toBeGreaterThanOrEqual(s.t1);
      /* 区間はすき間なく続く */
      s.spans.forEach((g, k) => {
        expect(g.t0).toBeCloseTo(k ? s.spans[k - 1].t1 : s.t0, 9);
      });
      expect(s.spans.at(-1)?.t1).toBeCloseTo(s.t1, 9);
    });
    const end = Math.max(...shows.map((s) => s.tr));
    expect(progress(shows, 0)).toEqual({ sent: 0, done: 0, all: false });
    expect(progress(shows, end)).toEqual({ sent: shows.length, done: shows.length, all: true });
  });
});

describe('途中で消えるパケット', () => {
  it('海の途中で止まり、対岸まで進まない', () => {
    const lost = go('ping', 'jam').filter((p) => p.end === 'lost');
    for (const p of lost) {
      expect(p.steps.at(-1)?.cut).toBeGreaterThan(0);
      expect(p.steps.at(-1)?.cut).toBeLessThan(1);
      expect(p.steps.slice(0, -1).every((s) => s.cut === undefined)).toBe(true);
    }
    const shows = plan('ping', go('ping', 'jam')),
      s = shows.find((x) => x.p.end === 'lost'),
      at = (t: number): number[] =>
        (
          packets(WIDE, 'ping', s ? [s] : [], t)
            .svg.match(/translate\(([\d.]+) ([\d.]+)\)/)
            ?.slice(1) ?? []
        ).map(Number);
    /* 消える直前の封筒と、消えた位置の × が同じ所にある（× は 4 px 上に描く） */
    const [x0, y0] = at((s?.t1 ?? 0) - 1e-6),
      [x1, y1] = at((s?.t1 ?? 0) + 1e-6);
    expect(Math.abs(x0 - x1)).toBeLessThan(1);
    expect(Math.abs(y0 - y1 - 4)).toBeLessThan(1);
  });
});

describe('今のパケットの説明', () => {
  it.each(ALL)('%s・%s は、いつも送信元と宛先が PC かサーバかルータで、時間が戻らない', (tool, scene) => {
    const addr = new Set(NODES.map((n) => n.addr));
    for (const s of plan(tool, go(tool, scene))) {
      let ms = -1;
      for (let t = s.t0 - 0.2; t < s.tr + 0.2; t += 0.05) {
        const v = story(tool, s, t);
        expect(addr.has(v.from) && addr.has(v.to)).toBe(true);
        expect(v.m === 'req' ? v.from : v.to).toBe(NODES[0].addr);
        expect(v.say).not.toMatch(/undefined|NaN/);
        if (v.ms === null) continue;
        expect(v.ms).toBeGreaterThanOrEqual(Math.max(0, ms - 1e-9));
        ms = v.ms;
      }
    }
  });
  it('届いた後は往復の時間を出す', () => {
    const [s] = plan('ping', go('ping'));
    const v = story('ping', s, s.t1 + 0.01);
    expect(v).toMatchObject({ m: 'echo', ttl: 57, from: TARGET, arrived: true, ms: s.p.rtt });
  });
  it('返事をあきらめたら、経過時間を出さない', () => {
    const [s] = plan('trace', go('trace', 'down')).filter((x) => x.p.end === 'dead');
    expect(story('trace', s, s.tr - 0.01).ms).toBeGreaterThan(50);
    expect(story('trace', s, s.tr)).toMatchObject({ ms: null, say: expect.stringContaining('5 秒') });
  });
  it('消えたパケットは、進んでいた向きのまま止まる', () => {
    const lost = plan('ping', go('ping', 'jam')).filter((s) => s.p.end === 'lost');
    expect(lost.length).toBeGreaterThan(0);
    for (const s of lost) {
      const v = story('ping', s, s.t1 + 0.01);
      expect(v.m).toBe(s.p.steps.at(-1)?.m);
      expect(v.say).toContain('失われた');
    }
  });
});

describe('図', () => {
  it('広い形と狭い形のどちらにも、7 台のルータと名前がある', () => {
    for (const L of [WIDE, NARROW]) {
      const svg = mapSvg(L, '#x');
      expect(svg.match(/class="pg-rt"/g)).toHaveLength(LAST - 1);
      expect(svg).toContain('9,600 km');
      expect(svg).not.toMatch(/NaN|undefined/);
      expect(L.at).toHaveLength(NODES.length);
      expect(L.tag).toHaveLength(NODES.length);
    }
  });
  it.each(ALL)('%s・%s のどの時刻でも、パケットの座標が決まる', (tool, scene) => {
    const shows = plan(tool, go(tool, scene)),
      end = Math.max(...shows.map((s) => s.tr));
    let drawn = 0;
    for (let t = 0; t < end; t += 0.11) {
      const live = shows.filter((s) => t >= s.t0 && t < s.tr),
        { svg } = packets(WIDE, tool, live, t);
      expect(svg).not.toMatch(/NaN|undefined/);
      if (svg) drawn++;
    }
    expect(drawn).toBeGreaterThan(20);
  });
});

describe('しくみ', () => {
  it('7 段で、どれも図と文がある', () => {
    expect(STEPS).toHaveLength(7);
    for (const s of STEPS) {
      expect(s.fig).not.toMatch(/NaN|undefined/);
      expect(s.p).toMatch(/。$/);
    }
  });
});
