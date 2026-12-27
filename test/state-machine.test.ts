import { describe, expect, it } from 'vitest';
import { diagramSvg } from '../src/tools/state-machine/diagram';
import { DEF_ID, GROUPS, onInput, onTime, SCENE, SCENES } from '../src/tools/state-machine/scenes';
import { LONGEST_EVENT, LONGEST_STATE, menuHtml } from '../src/tools/state-machine/view';

describe('場面の定義', () => {
  it('13 場面で id が重ならず、どのグループにも場面がある', () => {
    expect(SCENES).toHaveLength(13);
    expect(new Set(SCENES.map((s) => s.id)).size).toBe(SCENES.length);
    for (const [g] of GROUPS)
      expect(
        SCENES.some((s) => s.g === g),
        g,
      ).toBe(true);
    expect(SCENE[DEF_ID]).toBeDefined();
  });

  for (const sc of SCENES)
    describe(sc.name, () => {
      const ids = new Set(sc.states.map((s) => s.id)),
        evs = new Set(sc.evs.map((e) => e.id));

      it('遷移の元と先は状態、入力は入力のボタンにある', () => {
        expect(ids.size).toBe(sc.states.length);
        for (const t of sc.tr) {
          expect(ids.has(t[0]), `${t[0]}`).toBe(true);
          expect(ids.has(t[2]), `${t[2]}`).toBe(true);
          if (t[1].ev != null) expect(evs.has(t[1].ev), t[1].ev).toBe(true);
          else expect(t[1].after).toBeGreaterThan(0);
        }
      });

      it('1 つの状態で同じ入力の矢印は 1 本、時間の矢印は 1 本まで', () => {
        for (const s of ids) {
          const out = sc.tr.filter((t) => t[0] === s);
          const keys = out.map((t) => t[1].ev ?? '@time');
          expect(new Set(keys).size, s).toBe(keys.length);
        }
      });

      it('どの入力も、どこかの状態で受け付ける', () => {
        for (const e of evs)
          expect(
            sc.tr.some((t) => t[1].ev === e),
            e,
          ).toBe(true);
        for (const [e] of sc.auto) expect(evs.has(e), e).toBe(true);
      });

      it('初めの状態からどの状態にも行け、どの状態からも出られる', () => {
        const seen = new Set([sc.states[0].id]),
          stack = [sc.states[0].id];
        while (stack.length) {
          const s = stack.pop() as string;
          for (const t of sc.tr)
            if (t[0] === s && !seen.has(t[2])) {
              seen.add(t[2]);
              stack.push(t[2]);
            }
        }
        expect([...seen].sort()).toEqual([...ids].sort());
        for (const s of ids)
          expect(
            sc.tr.some((t) => t[0] === s && t[2] !== s),
            s,
          ).toBe(true);
      });

      it('描かない矢印は、描く矢印を代わりに光らせる', () => {
        for (const t of sc.tr) {
          if (!t[3].hide) continue;
          const a = t[3].as ?? -1;
          expect(sc.tr[a]?.[3].hide).toBeUndefined();
          expect([sc.tr[a][0], sc.tr[a][2]]).toEqual([t[0], t[2]]);
        }
      });

      it('自動の操作で、どの状態も通る', () => {
        /* 入力を自動の順に押し、待つ間に時間の矢印が来れば先に移る */
        let s = sc.states[0].id,
          since = 0;
        const seen = new Set([s]);
        for (let lap = 0; lap < 3; lap++)
          for (const [ev, wait] of sc.auto) {
            let left = wait;
            for (;;) {
              const k = onTime(sc, s);
              const due = k >= 0 ? (sc.tr[k][1].after ?? 0) - since : Number.POSITIVE_INFINITY;
              if (due > left) break;
              left -= due;
              s = sc.tr[k][2];
              since = 0;
              seen.add(s);
            }
            since += left;
            const k = onInput(sc, s, ev);
            if (k >= 0) {
              s = sc.tr[k][2];
              since = 0;
              seen.add(s);
            }
          }
        expect([...seen].sort()).toEqual([...ids].sort());
      });

      it('状態遷移図に数でない座標がなく、描く矢印の数だけ線がある', () => {
        const svg = diagramSvg(sc);
        expect(svg).not.toMatch(/NaN|undefined|Infinity/);
        expect(svg.match(/<path class="se/g)?.length).toBe(sc.tr.filter((t) => !t[3].hide).length);
        expect(svg.match(/data-st="/g)?.length).toBe(sc.states.length);
      });

      it('絵の中の押せる部品は入力のボタンにある', () => {
        for (const m of sc.svg().matchAll(/class="hit" data-ev="([^"]+)"/g)) expect(evs.has(m[1]), m[1]).toBe(true);
      });
    });
});

describe('表示', () => {
  it('メニューに 13 場面のカードがあり、今の場面を押した状態にする', () => {
    const h = menuHtml(SCENE.vend);
    expect(h.match(/class="sm-card"/g)).toHaveLength(13);
    expect(h).toContain('data-sc="vend" aria-pressed="true"');
    expect(h.match(/aria-pressed="true"/g)).toHaveLength(1);
  });

  it('表示の行の幅は、最も長い状態名と入力のラベルで取る', () => {
    for (const sc of SCENES) {
      for (const s of sc.states) expect(s.nm.replace(/\n/g, '').length).toBeLessThanOrEqual(LONGEST_STATE.length);
      for (const e of sc.evs) expect(e.lb.length).toBeLessThanOrEqual(LONGEST_EVENT.length);
    }
  });
});

describe('動作原理と式のストップウォッチの回路', () => {
  /* 状態の番号: ゼロ = 00、計る = 01、止めた = 10。S はスタート・ストップ、R はリセット（同時には押さない） */
  const code: Record<string, number> = { z0: 0, run: 1, st: 2 };
  const name = Object.fromEntries(Object.entries(code).map(([k, v]) => [v, k]));
  it('Q0⁺ = Q0 ⊕ S、Q1⁺ = Q0·S + Q1·S̄·R̄ が状態遷移図と合う', () => {
    const sc = SCENE.sw;
    for (const s of ['z0', 'run', 'st'])
      for (const [S, R] of [
        [0, 0],
        [1, 0],
        [0, 1],
      ]) {
        const c = code[s],
          q0 = c & 1,
          q1 = (c >> 1) & 1;
        const n0 = q0 ^ S,
          n1 = (q0 & S) | (q1 & (1 - S) & (1 - R));
        const ev = S ? 'ss' : R ? 'reset' : '';
        const k = ev ? onInput(sc, s, ev) : -1;
        const want = k >= 0 ? sc.tr[k][2] : s;
        expect(name[(n1 << 1) | n0], `${s} S=${S} R=${R}`).toBe(want);
      }
  });
});
