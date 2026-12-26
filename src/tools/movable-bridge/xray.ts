/** 「しくみ」。橋の外側を透かし、駆動部を線で見せる */
import type { Built, Works } from './bridge';
import type { Gfx, Line, Part, Xray } from './gfx';
import { dist, type V3 } from './math';
import { edges } from './mesh';

const hex = (c: string): V3 => {
  const v = (i: number): number => parseInt(c.slice(i, i + 2), 16) / 255;
  return [v(1), v(3), v(5)];
};
/** 力を出して伝える部品は朱、おもりと軸は青、骨組みは灰（bridge.ts の DRIVE・HOLD・FRAME の順） */
const TONE = ['#d8480f', '#1464ad', '#59636b'].map(hex),
  WIDTH = [2, 2, 1.1],
  ALPHA = [1, 1, 0.75],
  INK = hex('#5f6b75');
/** 流れる綱の、濃い所の周期 [m] と割合 */
const DASH = [2.2, 0.62] as const;

export class XrayParts {
  private readonly works: Works;
  private readonly drive: { k: string; tone: number; fill: Part; line: Line }[];
  private readonly skin: Line;
  private readonly move: { k: string; line: Line }[];
  private readonly ropes: Line[] = [];

  constructor(
    private readonly g: Gfx,
    q: Built,
  ) {
    const w = q.works(),
      ink = (d: Float32Array, o: { alpha: number; late?: boolean; sea?: number }): Line =>
        g.lines(edges(d), { col: INK, width: o.late ? 0.9 : 1, ...o });
    this.works = w;
    this.drive = Object.entries(w.parts).map(([k, { mesh, tone }]) => ({
      k,
      tone,
      fill: g.part(mesh.d),
      line: g.lines(edges(mesh.d), { col: TONE[tone], width: WIDTH[tone], alpha: ALPHA[tone] }),
    }));
    this.skin = ink(q.still.sh, { alpha: 0.62, late: true });
    this.move = Object.entries(q.parts)
      .filter(([k]) => !w.hide?.includes(k) && !w.mute?.includes(k))
      .map(([k, m]) => ({ k, line: ink(m.d, { alpha: 0.7, sea: w.sea }) }));
  }
  private get lines(): Line[] {
    return [this.skin, ...this.move.map((v) => v.line), ...this.drive.map((d) => d.line), ...this.ropes];
  }
  /** 今のコマの見せ方。w は入れ替わりの進み、o は橋の開き具合 */
  frame(w: number, paper: number, o: number, still: Part, parts: Record<string, Part>): Xray {
    const pose = this.works.pose(o),
      hide = this.works.hide ?? [];
    for (const d of this.drive) d.fill.m = d.line.m = pose[d.k] ?? [];
    for (const v of this.move) v.line.m = parts[v.k].m;
    const ropes = this.works.ropes?.(o) ?? [];
    ropes.forEach((r, i) => {
      const d: number[] = [];
      let u = 0;
      for (let j = 1; j < r.p.length; j++) {
        d.push(...r.p[j - 1], ...r.p[j], u);
        u += dist(r.p[j - 1], r.p[j]);
      }
      this.ropes[i] = this.g.lines(
        new Float32Array(d),
        {
          col: TONE[r.tone],
          width: r.tone === 2 ? 1.6 : 2.4,
          alpha: 1,
          dash: r.run === undefined ? undefined : [DASH[0], DASH[1], r.run],
        },
        this.ropes[i],
      );
    });
    this.g.free(this.ropes.splice(ropes.length));
    return {
      w,
      paper,
      a: 0.26,
      shell: [
        still,
        ...Object.keys(parts)
          .filter((k) => !hide.includes(k))
          .map((k) => parts[k]),
      ],
      fade: hide.map((k) => parts[k]),
      fill: this.drive.filter((d) => d.tone < 2).map((d) => ({ ...d.fill, col: TONE[d.tone] })),
      lines: this.lines,
    };
  }
  free(): void {
    this.g.free([...this.lines, ...this.drive.map((d) => d.fill)]);
  }
}
