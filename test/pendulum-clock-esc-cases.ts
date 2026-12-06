import { describe, expect, it } from 'vitest';
import { D, DEG, ESC_DT, EscSim, makeEsc, PITCH, toothPts } from '../src/tools/pendulum-clock/esc';
import { TABLES } from '../src/tools/pendulum-clock/model';

const insidePoly = (pts: readonly [number, number][], x: number, y: number) => {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i],
      [xj, yj] = pts[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
};

/** 脱進機の種類ごとの、1 秒に 1 歯の進みと爪との噛み合いの確かめ。重いので種類ごとのファイルから呼ぶ */
export function escCases(
  types: readonly ('recoil' | 'graham' | 'brocot')[],
  kinds: readonly ('rate' | 'mesh')[] = ['rate', 'mesh'],
): void {
  describe('脱進機', () => {
    for (const type of kinds.includes('rate') ? types : [])
      it(`${type}: 1 秒に 1 歯（12°）進み、振り角が保たれる`, () => {
        const s = new EscSim(type, { T: TABLES[type].T, A: TABLES[type].A(1) });
        let adv0 = 0;
        while (s.t < 12) {
          s.step(ESC_DT);
          if (!adv0 && s.t >= 2) adv0 = s.adv;
        }
        const run = (s.adv - adv0) / DEG / (s.t - 2);
        expect(run).toBeGreaterThan(11);
        expect(run).toBeLessThan(13);
        expect(Math.abs(s.th) / DEG).toBeLessThan(5);
      });
    for (const type of kinds.includes('mesh') ? types : [])
      it(`${type}: 歯先のほかは爪に食い込まない（歯と爪が噛み合う形）`, () => {
        const s = new EscSim(type, { T: TABLES[type].T, A: TABLES[type].A(1) }),
          e = makeEsc(type);
        let worst = 0;
        while (s.t < 4) {
          s.step(ESC_DT);
          const c = Math.cos(s.th),
            sn = Math.sin(s.th),
            base = Math.round(s.adv / PITCH);
          for (let side = 0; side < 2; side++)
            for (let dk = -2; dk <= 2; dk++) {
              const tp = toothPts(type, e.phi0, (side ? -7 : 0) + base + dk, s.adv);
              /* 歯の先端（1 番目の点）のほかの点が爪の中にないか */
              for (const [vi, [x, y]] of tp.entries()) {
                if (vi === 1) continue;
                const qx = c * x + sn * (y - D),
                  qy = -sn * x + c * (y - D);
                if (insidePoly(e.pal[side].pts, qx, qy)) worst++;
              }
            }
        }
        expect(worst).toBe(0);
      });
  });
}
