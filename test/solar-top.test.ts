import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Vec3 } from '../src/lib/astro/vec';
import type { Ball } from '../src/tools/solar/ball';
import { helio, IDS, type Id } from '../src/tools/solar/model';
import { drawTop } from '../src/tools/solar/top';
import type { TopScene } from '../src/tools/solar/top-parts';

/**
 * 上から見た図を偽の Canvas に描き、呼び出しから線・矢じり・影・名前の位置を取り出して、日心位置から求めた値と比べる。
 * 斜め上からの透視の式は、ここにも別に書く（描く側の式が変わったら気づけるようにする）
 */
interface Call {
  k: string;
  a: number[];
  s: string;
  fill: unknown;
  stroke: unknown;
}
function fakeCtx(log: Call[]): CanvasRenderingContext2D {
  const o: Record<string, unknown> = { font: '' };
  return new Proxy(o, {
    get(t, k: string) {
      if (k in t) return t[k];
      if (k === 'canvas') return { width: W, height: H };
      if (k === 'measureText')
        return (s: string) => {
          const px = Number(/(\d+)px/.exec(String(t.font))?.[1] ?? 13);
          /* かな・漢字は 1 字分、数字などは 0.6 字分とみなす */
          return { width: [...s].reduce((w, c) => w + (c.charCodeAt(0) > 255 ? px : px * 0.6), 0) };
        };
      if (k.startsWith('create'))
        return (n: number, m: number) => ({
          addColorStop() {},
          data: k === 'createImageData' ? new Array(n * m * 4) : [],
        });
      return (...a: unknown[]) => {
        log.push({
          k,
          a: a.filter((x) => typeof x === 'number'),
          s: typeof a[0] === 'string' ? a[0] : '',
          fill: t.fillStyle,
          stroke: t.strokeStyle,
        });
      };
    },
    set(t, k: string, v) {
      t[k] = v;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
}

const lights: { id: Ball; light: Vec3 }[] = [];
vi.mock('../src/tools/solar/ball', () => ({
  ball: (id: Ball, _rad: number, light: Vec3) => {
    lights.push({ id, light });
    return { width: 10, height: 10 };
  },
}));

const RANGE = { mars: 1.75, saturn: 10.3, neptune: 31.5 } as const;
type Key = keyof typeof RANGE;
let W = 484;
let H = 440;
const jdOf = (iso: string) => Date.parse(iso) / 86400000 + 2440587.5;
const DAYS = ['2026-12-23', '2027-08-12', '2031-03-05', '2044-06-30', '1987-10-01'].map(jdOf);

function draw(jd: number, key: Key, sel: Id): { log: Call[]; pos: Record<Ball, Vec3> } {
  const log: Call[] = [];
  lights.length = 0;
  const pos = { ea: helio('ea', jd) } as Record<Ball, Vec3>;
  for (const id of IDS) pos[id] = helio(id, jd);
  drawTop({
    c: fakeCtx(log),
    W,
    H,
    dpr: 1,
    key,
    range: RANGE[key],
    sel,
    pos,
    orbit: () => [],
    dist: '29.41 億 km',
    font: (w, px) => `${w} ${px}px sans`,
  } satisfies TopScene);
  return { log, pos };
}
/** 円盤の上の点の画面の位置 */
function screen(p: Vec3, range: number): [number, number] {
  const e = (53 * Math.PI) / 180;
  const near = (1.09 * Math.sin(e) * 4.2) / (4.2 - 1.09 * Math.cos(e));
  const k = Math.min((W / 2 - 14) / 1.09, (H * 0.522 - 16) / near) / range;
  const D = 4.2 * range;
  const q = D / (D + p[1] * Math.cos(e) - p[2] * Math.sin(e));
  return [W / 2 + k * q * p[0], H * 0.478 - k * q * (p[1] * Math.sin(e) + p[2] * Math.cos(e))];
}
const LINE = 'rgba(255,255,255,.92)';
/** 名前の置かれた四角 */
const names = (log: Call[]) =>
  log
    .filter((c) => c.k === 'fillText')
    .map(({ s, a }) => {
      const px = s.includes('km') ? 15 : 13;
      return {
        s,
        x: a[0],
        y: a[1] - px / 2,
        w: [...s].reduce((w, c) => w + (c.charCodeAt(0) > 255 ? px : px * 0.6), 0),
        h: px,
      };
    });

describe('太陽系の上から見た図', () => {
  beforeAll(() => {
    vi.stubGlobal('document', {
      createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx([]) }),
    });
  });
  afterAll(() => vi.unstubAllGlobals());

  it('線は、地球と選んだ惑星の位置を結ぶ', () => {
    for (const jd of DAYS)
      for (const [key, sel] of [
        ['mars', 've'],
        ['mars', 'ma'],
        ['saturn', 'sa'],
        ['neptune', 'ne'],
      ] as [Key, Id][]) {
        const { log, pos } = draw(jd, key, sel);
        const i = log.findIndex((c) => c.k === 'stroke' && c.stroke === LINE);
        const [a, b] = [log[i - 2].a, log[i - 1].a];
        const [E, T] = [screen(pos.ea, RANGE[key]), screen(pos[sel], RANGE[key])];
        expect(Math.hypot(a[0] - E[0], a[1] - E[1]), `${jd} ${sel} 地球`).toBeLessThan(1e-9);
        expect(Math.hypot(b[0] - T[0], b[1] - T[1]), `${jd} ${sel}`).toBeLessThan(1e-9);
      }
  });

  it('範囲の外の惑星の矢じりは、太陽から見たその惑星の向きを指す', () => {
    const TINT: Partial<Record<Id, string>> = { ju: '#dcaa78', sa: '#e5c35e', ur: '#6ad4d4', ne: '#8b9dff' };
    for (const jd of DAYS)
      for (const [key, out] of [
        ['mars', ['ju', 'sa', 'ur', 'ne']],
        ['saturn', ['ur', 'ne']],
      ] as [Key, Id[]][]) {
        const { log, pos } = draw(jd, key, 've');
        for (const id of out) {
          const i = log.findIndex((c) => c.k === 'fill' && c.fill === TINT[id]);
          const [tip, , back] = log.slice(i - 4, i).map((c) => c.a);
          const a = Math.atan2(pos[id][1], pos[id][0]);
          const at = (r: number) => screen([r * Math.cos(a), r * Math.sin(a), 0], RANGE[key]);
          const [p, q] = [at(RANGE[key]), at(RANGE[key] * 1.05)];
          const want = Math.atan2(q[1] - p[1], q[0] - p[0]);
          const got = Math.atan2(tip[1] - back[1], tip[0] - back[0]);
          expect(Math.cos(got - want), `${jd} ${key} ${id}`).toBeGreaterThan(0.9999);
          expect(Math.hypot(tip[0] - q[0], tip[1] - q[1]), `${jd} ${key} ${id}`).toBeLessThan(6);
        }
      }
  });

  it('惑星の球と縁の矢じりが、図の外へはみ出さない', () => {
    for (const [w, h] of [
      [640, 440],
      [484, 440],
      [350, 350],
    ]) {
      [W, H] = [w, h];
      for (const key of Object.keys(RANGE) as Key[])
        for (let jd = jdOf('1901-01-01'); jd < jdOf('2099-12-31'); jd += 251) {
          const { log, pos } = draw(jd, key, 've');
          const tips = log.filter((c) => c.k === 'moveTo').map((c) => c.a);
          const balls = lights.map(({ id }) => screen(pos[id], RANGE[key]));
          for (const [m, ps] of [
            [0, tips],
            [13, balls],
          ] as const)
            for (const [x, y] of ps)
              expect(x >= m && x <= W - m && y >= m && y <= H - m, `${w} ${key} ${jd} (${x}, ${y})`).toBe(true);
        }
    }
    [W, H] = [484, 440];
  });

  it('影は太陽の反対へ伸び、球は太陽の側が明るい', () => {
    for (const jd of DAYS)
      for (const key of Object.keys(RANGE) as Key[]) {
        const { log, pos } = draw(jd, key, 've');
        const inside = (['me', 've', 'ea', 'ma', 'ju', 'sa', 'ur', 'ne'] as Ball[]).filter(
          (id) => Math.hypot(pos[id][0], pos[id][1]) <= RANGE[key] * 1.02,
        );
        const dark = log.flatMap((c, i) =>
          c.k === 'fill' && typeof c.fill === 'object' && log[i - 1].k === 'lineTo'
            ? [log.slice(i - 4, i).map((q) => q.a)]
            : [],
        );
        expect(dark.length).toBe(inside.length);
        const sun = screen([0, 0, 0], RANGE[key]);
        inside.forEach((id, i) => {
          const [a, b, c, d] = dark[i];
          const from = [(a[0] + d[0]) / 2, (a[1] + d[1]) / 2];
          const to = [(b[0] + c[0]) / 2, (b[1] + c[1]) / 2];
          const away = Math.atan2(from[1] - sun[1], from[0] - sun[0]);
          expect(
            Math.cos(Math.atan2(to[1] - from[1], to[0] - from[0]) - away),
            `${jd} ${key} ${id} 影`,
          ).toBeGreaterThan(0.99);
          const L = lights.find((l) => l.id === id) as { light: Vec3 };
          const P = screen(pos[id], RANGE[key]);
          const lit = Math.atan2(-L.light[1], L.light[0]);
          expect(Math.cos(lit - Math.atan2(sun[1] - P[1], sun[0] - P[0])), `${jd} ${key} ${id} 光`).toBeGreaterThan(
            0.99,
          );
        });
      }
  });

  it('名前どうしがほぼ重ならず（3 px まで）、惑星の球を隠さない', () => {
    for (const [w, h] of [
      [640, 440],
      [484, 440],
      [350, 350],
    ]) {
      [W, H] = [w, h];
      for (const [key, sel] of [
        ['mars', 've'],
        ['mars', 'ma'],
        ['saturn', 'sa'],
        ['neptune', 've'],
        ['neptune', 'ne'],
      ] as [Key, Id][])
        for (let jd = jdOf('1901-01-01'); jd < jdOf('2099-12-31'); jd += 167) {
          const { log, pos } = draw(jd, key, sel);
          const at = `${w} ${key} ${sel} ${jd}`;
          const q = names(log);
          for (const [i, a] of q.entries()) {
            for (const b of q.slice(0, i)) {
              const x = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
              const y = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
              expect(x > 3 && y > 3, `${at} ${a.s}と${b.s}`).toBe(false);
            }
            for (const { id } of lights) {
              const [x, y] = screen(pos[id], RANGE[key]);
              expect(x > a.x && x < a.x + a.w && y > a.y && y < a.y + a.h, `${at} ${a.s}の下の ${id}`).toBe(false);
            }
          }
        }
    }
    [W, H] = [484, 440];
  });
});
