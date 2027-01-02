/** ピアノのアクションの立体図: 整調の行と段階の強調、寸法線、鍵を替えたときの視点と部品 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { look, type M4, mul, type P3, persp } from '../src/lib/gfx/solid';
import type { FigureNotes, Spot } from '../src/lib/ui/figure-notes';
import { PARTS, partOf } from '../src/tools/piano-action/build';
import { Camera, FOV, type Preset } from '../src/tools/piano-action/camera';
import { type Dim, dimOf, dimShown, dimText, placeDim } from '../src/tools/piano-action/dims';
import { emphOf, REG_PARTS, STAGE_PARTS } from '../src/tools/piano-action/focus';
import { REG0, type Reg, rigOf } from '../src/tools/piano-action/model';
import { type NameScene, Names } from '../src/tools/piano-action/names';
import { MAIN, NOTES } from '../src/tools/piano-action/notes';
import { REGS, type RegKey } from '../src/tools/piano-action/params';
import { project } from '../src/tools/piano-action/scene';
import { spotsOf } from '../src/tools/piano-action/spots';
import { NAME, type StageId } from '../src/tools/piano-action/stages';
import { actZ, DAMPERS } from '../src/tools/piano-action/world';
import { placing, world } from './piano-action-helpers';
import { base } from './piano-action-live-helpers';

const KEYS = REGS.map((d) => d.k as RegKey),
  STAGES = Object.keys(NAME) as StageId[];
/** 静止の姿勢 */
const Q0 = base.q0;
beforeAll(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  /* 部品の一覧は、形を作ったときにできる */
  world().w.place(placing(null));
});
afterAll(() => {
  vi.unstubAllGlobals();
});
const idsOf = (keep: Uint32Array): string[] =>
  PARTS.filter((d) => (keep[d.no >> 5] >> (d.no & 31)) & 1).map((d) => d.id);

describe('部品の一覧', () => {
  it('86 種類で、強調に使う 128 ビットに収まる', () => {
    expect(PARTS).toHaveLength(86);
    expect(PARTS.map((d) => d.no)).toEqual(PARTS.map((_, i) => i));
  });
  it('どの部品にも解説が 1 つずつある', () => {
    expect(NOTES.map((n) => n.id).sort()).toEqual(PARTS.map((d) => d.id).sort());
    for (const id of MAIN) expect(partOf(id), id).toBeDefined();
  });
});

describe('目立たせる部品', () => {
  it('整調の 6 行と 14 の段階のすべてに対応があり、どの id も部品の一覧にある', () => {
    expect(Object.keys(REG_PARTS).sort()).toEqual([...KEYS].sort());
    expect(Object.keys(STAGE_PARTS).sort()).toEqual([...STAGES].sort());
    expect(STAGES).toHaveLength(14);
    for (const ids of [...Object.values(REG_PARTS), ...Object.values(STAGE_PARTS)])
      for (const id of ids) expect(partOf(id), id).toBeDefined();
  });
  it('行を指している間は、段階より行を先にみる。静止の段階では何も薄くしない', () => {
    const e = emphOf(39, 'blow', 'acc');
    expect(e?.fade).toBe(1);
    expect(idsOf(e?.keep ?? new Uint32Array(4)).sort()).toEqual([...REG_PARTS.blow].sort());
    expect(emphOf(39, null, 'acc')?.fade).toBe(0.6);
    expect(emphOf(39, null, 'rest')).toBeNull();
    expect(emphOf(39, null, 'rest2')).toBeNull();
    expect(emphOf(39, null, null)).toBeNull();
  });
  it('ダンパーのない高音の鍵では、「戻り」のダンパーを除く', () => {
    const at = (n: number) => idsOf(emphOf(n, null, 'ret')?.keep ?? new Uint32Array(4));
    expect(at(DAMPERS - 1)).toContain('dlever');
    expect(at(DAMPERS)).not.toContain('dlever');
    expect(at(DAMPERS)).not.toContain('dfelt');
    expect(at(DAMPERS)).toContain('key');
  });
});

/** 整調の行 k を v [mm] にしたときの寸法線 */
function dimAt(k: RegKey, v: number): Dim | null {
  const reg: Reg = { ...REG0, [k]: v / 1000 };
  return dimOf(k, v, rigOf(reg, Q0), Q0);
}
describe('寸法線', () => {
  it('長さが整調の値と合う。選べる値のすべてで確かめる', () => {
    for (const d of REGS) {
      if (d.k === 'spring') continue;
      for (const v of typeof d.list === 'function' ? d.list() : (d.list ?? [])) {
        const m = dimAt(d.k as RegKey, v);
        expect(m, `${d.k} ${v}`).not.toBeNull();
        expect((m?.hi ?? 0) - (m?.lo ?? 0), `${d.k} ${v}`).toBeCloseTo(Math.abs(v), 6);
        expect(m?.flat, `${d.k} ${v}`).toBe(v === 0);
      }
    }
  });
  it('弦の側は弦の高さから測り、レットオフの負の値では弦より上に出る', () => {
    const str = rigOf(REG0, Q0).str * 1000;
    expect(str).toBeCloseTo(170.4, 1);
    for (const k of ['blow', 'letoff', 'drop', 'check'] as const) expect(dimAt(k, 2)?.x).toBe(-204);
    expect(dimAt('letoff', 2)?.hi).toBeCloseTo(str, 6);
    expect(dimAt('letoff', -1)?.lo).toBeCloseTo(str, 6);
    expect(dimAt('letoff', -1)?.hi).toBeCloseTo(str + 1, 6);
  });
  it('打弦距離の下端は、静止したハンマーの頭の上端。鍵の深さの上端は、鍵の前の上面', () => {
    expect(dimAt('blow', 48)?.lo).toBeCloseTo(122.4, 1);
    expect(dimAt('dip', 10)).toMatchObject({ x: 247 });
    expect(dimAt('dip', 10)?.hi).toBeCloseTo(32.6, 1);
    expect(dimAt('dip', 10)?.lo).toBeCloseTo(22.6, 1);
  });
  it('ばねの行にはない', () => expect(dimAt('spring', 100)).toBeNull());
  it('項目名・小数 1 桁の値・単位を 1 行で書く', () => {
    expect(dimText('blow', 48)).toBe('打弦距離 48.0 mm');
    expect(dimText('letoff', -0.5)).toBe('レットオフ −0.5 mm');
  });

  /* 1 mm が 2 px、弦の側の線が x = 300 px に来る正面の図 */
  const area = { x: 0, y: 0, w: 1000, h: 500 },
    front = (dx: number) => (p: P3) => [(p[0] + 204) * 2 + dx, 450 - p[1] * 2] as const,
    put = (k: RegKey, v: number, dx = 300) => {
      const d = dimAt(k, v);
      return d && placeDim(d, k, dimText(k, v), 0, front(dx), area, 1000, 110);
    };
  it('縦の線が 22 px 以上なら内側に、短ければ外から挟むように矢じりを置く', () => {
    const long = put('blow', 48),
      short = put('letoff', 2);
    expect(long?.lines).toHaveLength(3);
    expect(short?.lines).toHaveLength(4);
    /* 矢じりの先は線の端、根元は 8 px 離れる。長い線では根元が内側、短い線では外側 */
    const base = (h?: readonly (readonly [number, number])[]) => ((h?.[1][1] ?? 0) + (h?.[2][1] ?? 0)) / 2;
    expect(base(long?.heads[0]) - (long?.heads[0][0][1] ?? 0)).toBeCloseTo(8, 6);
    expect(base(short?.heads[0]) - (short?.heads[0][0][1] ?? 0)).toBeCloseTo(-8, 6);
  });
  it('0 mm では水平の線を 1 本だけ引き、上下から挟む', () => {
    for (const k of ['letoff', 'drop'] as const) {
      const z = put(k, 0);
      expect(z?.lines).toHaveLength(3);
      expect(z?.heads.map((h) => h[0])[0]).toEqual(z?.heads.map((h) => h[0])[1]);
    }
  });
  it('左の端では「解説」のボタンの右まで奏者の側へずらし、図の外に出る線は描かない', () => {
    expect(put('blow', 48, 30)?.lines[2][0][0]).toBeCloseTo(100, 6);
    const high = dimAt('blow', 48);
    expect(high && placeDim(high, 'blow', 'x', 0, (p) => [p[0] + 500, 100 - p[1]], area, 1000, 10)).toBeNull();
  });
  it('右の端に近いときは、文字を線の左へ移す', () => {
    const box = put('blow', 48, 920)?.box;
    expect(box?.[2]).toBeCloseTo(914, 6);
  });
});

/** 幅 w、高さ h の図の視点。解説は閉じている */
function camera(w: number, h: number, n = 39): Camera {
  const c = new Camera(() => ({ x: 0, y: 0, w, h }));
  c.w = w;
  c.h = h;
  c.n = n;
  return c;
}
describe('寸法線を出す視点', () => {
  const shown = (w: number, h: number, p: Preset, set: Partial<Camera> = {}) => {
    const c = Object.assign(camera(w, h), set);
    c.go(p, true);
    return dimShown(c);
  };
  it.each([
    [1146, 540],
    [1146, 560],
    [378, 340],
    [328, 340],
  ])('%i × %i では、真横・斜め・拡大と、「1 鍵だけ」の全体で出す', (w, h) => {
    for (const p of ['side', 'ob', 'near'] as const) expect(shown(w, h, p), p).toBe(true);
    expect(shown(w, h, 'all', { one: true })).toBe(true);
    expect(shown(w, h, 'all')).toBe(false);
  });
  it('分解している間は出さない', () => {
    expect(shown(1146, 540, 'side', { boom: 0.04 })).toBe(true);
    for (const p of ['side', 'ob', 'near', 'all'] as const)
      expect(shown(1146, 540, p, { one: true, boom: 0.05 }), p).toBe(false);
  });
  it('真上や後ろから見ているときは出さない', () => {
    const c = camera(1146, 540);
    c.go('side', true);
    c.rotate(0, 50);
    expect(dimShown(c)).toBe(false);
    c.go('side', true);
    c.rotate(150, 0);
    expect(dimShown(c)).toBe(false);
  });
});

/** 図の点を画面の位置にする */
function screen(c: Camera): (p: P3) => [number, number] {
  const m: M4 = mul(persp(FOV, c.w / c.h, 60, 9000), look(c.eye, c.now.t));
  return (p) => project(m, p, c.w, c.h);
}
/** 弦の本数の境目・ダンパーの有無の境目・両端（MIDI の番号 − 21） */
const EDGES: [number, number][] = [
  [9, 10],
  [25, 26],
  [69, 70],
  [0, 87],
  [87, 0],
  [51, 0],
];
describe('鍵を替えたとき', () => {
  it.each(EDGES)('「1 鍵だけ」で %i → %i に替えた直後のコマで、機構の位置が変わらない', (a, b) => {
    for (const p of ['side', 'ob', 'near', 'all'] as const) {
      const c = camera(1146, 540, a);
      c.one = true;
      c.go(p, true);
      c.rotate(7, 3);
      const at = (n: number) => spotsOf(n, Q0, 0).map((s) => [s.id, ...screen(c)([s.p[0], s.p[1], actZ(n)])] as const);
      const before = at(a);
      c.follow(b);
      expect(c.moving).toBe(false);
      for (const [i, [id, x, y]] of at(b).entries()) {
        /* フロントキーピンは、白鍵と黒鍵で位置が違う */
        if (id === 'fpin' || id === 'fpunch') continue;
        expect(Math.hypot(x - before[i][1], y - before[i][2]), `${p} ${id}`).toBeLessThan(0.01);
      }
    }
  });
  it('「1 鍵だけ」では、視点のボタンで移っている途中でも、鍵だけをその場で替える', () => {
    const c = camera(1146, 540, 20);
    c.one = true;
    c.go('side', true);
    c.go('near');
    c.step(0.2, () => undefined);
    const { t, az, r } = c.now;
    c.follow(60);
    expect(c.moving).toBe(true);
    expect(c.now).toMatchObject({ az, r });
    expect(c.now.t[2] - t[2]).toBeCloseTo(actZ(60) - actZ(20), 9);
    for (let i = 0; i < 40; i++) c.step(0.02, () => undefined);
    const d = camera(1146, 540, 60);
    d.go('near', true);
    for (const i of [0, 1, 2]) expect(c.now.t[i]).toBeCloseTo(d.now.t[i], 9);
  });
  it('「1 鍵だけ」でなければ、近くでは視点を動かし、離れて見ているときは動かさない', () => {
    const c = camera(1146, 540, 30);
    c.go('side', true);
    c.follow(31);
    expect(c.moving).toBe(true);
    c.go('all', true);
    c.follow(60);
    expect(c.moving).toBe(false);
  });
  it.each([0, 9, 10, 25, 26, 69, 70, 87])('鍵 %i の「1 鍵だけ」では、その鍵の部品だけが出る', (n) => {
    const { w, sc } = world();
    /* 前に弾いた鍵のばねが残っていないことも見る */
    const was = n === 40 ? 41 : 40;
    w.place(placing(was, { move: new Map([[was, Q0]]) }));
    w.place(placing(n, { move: new Map([[was, Q0]]) }));
    expect([...sc.keys()]).toEqual([n]);
    for (const [id, s] of sc.items) expect(s.at.length, id).toBeLessThanOrEqual(1);
    const parts = sc.parts();
    for (const id of ['dlever', 'dblock', 'dfelt', 'drail', 'srod']) expect(parts.has(id), id).toBe(n < DAMPERS);
    for (const id of ['key', 'whip', 'jack', 'rep', 'hfelt', 'string']) expect(parts, id).toContain(id);
    /* 名前を添える点も、出ている部品にだけある。白鍵と黒鍵の表面は、片方しか出ない */
    const tops = new Set(['keytop', 'keyfront', 'keyblack', 'bracket']);
    for (const s of spotsOf(n, Q0, 0)) if (!s.none && !tops.has(s.id)) expect(parts, s.id).toContain(s.id);
  });
});

describe('部品の名前の配置', () => {
  it('部品が動いている間に置いても、名前どうしが重ならない', () => {
    let spots: Spot[] = [];
    const notes = { now: 'key', width: () => 90, place: (l: Spot[]) => (spots = l) } as unknown as FigureNotes,
      rest = new Map(
        MAIN.slice(0, 9).map((id, i): [string, [number, number]] => [id, [300 + i * 45, 250 + (i % 3) * 40]]),
      ),
      /* 1 つおきに大きく動いた姿勢 */
      now = new Map([...rest].map(([id, [x, y]], i): [string, [number, number]] => [id, [x, y - (i % 2) * 40]])),
      s: NameScene = {
        w: 1100,
        h: 500,
        area: { x: 0, y: 0, w: 1100, h: 500 },
        boom: 0,
        mm: 1,
        now,
        rest,
        bulk: () => [],
        dim: null,
        key: '',
      };
    new Names(notes).place(s);
    expect(spots.length).toBeGreaterThan(5);
    const at = spots.map((p) => p.at ?? [0, 0]);
    for (const [i, a] of at.entries())
      for (const b of at.slice(i + 1)) expect(Math.abs(a[0] - b[0]) >= 90 || Math.abs(a[1] - b[1]) >= 30).toBe(true);
  });
});
