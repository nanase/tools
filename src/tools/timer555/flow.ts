/**
 * 平面の回路図の動き: 配線と部品を電圧の色で塗り、電流を黄色い粒で流す。
 * 粒は経路の電流を線分ごとに足した値で動き、速さは電流の大きさで決まる（pxPerSec）
 */

import { GAP, segments } from '@lib/circuit/board/segments';
import { DotRun, flowSpeed, NetColors } from '@lib/circuit/flow';
import type { State } from './circuits';
import type { Drawing } from './schematic';

/** 電流 [A] → 粒の速さ [図の単位/秒]。1 μA 未満は止め、動くときは 4 以上 */
export function pxPerSec(i: number): number {
  return flowSpeed(i, 1e-6, 4);
}

interface Run {
  /** [経路の番号, 向き] */
  of: [number, 1 | -1][];
  dots: DotRun;
}

export class FlowView {
  private runs: Run[] = [];
  private nets: Element[] = [];
  private readonly colors: NetColors;

  constructor(private readonly svg: SVGSVGElement) {
    this.colors = new NetColors(svg, '--t5-v0', '--t5-v1', ['#9aa2a8', '#6aa800']);
  }

  /** 図を差し替え、粒を作り直す */
  set(d: Drawing): void {
    this.svg.innerHTML = `${d.svg}<g class="t5-pts"></g>`;
    this.nets = [...this.svg.querySelectorAll('[data-n]')];
    const g = this.svg.querySelector('.t5-pts') as SVGGElement;
    this.runs = segments(d.branches).map((seg) => ({
      of: seg.of,
      dots: new DotRun(g, [seg.a, seg.b], GAP, 't5-pt'),
    }));
    this.colors.reset();
  }

  /** 1 フレーム分。dt は粒を動かす実際の時間（一時停止中は 0） */
  update(st: State, vmax: number, dt: number, branchK: string[]): void {
    this.colors.tick(Math.max(dt, 1 / 60));
    this.colors.paint(this.nets, (n) => st.n[n] ?? 0, vmax);
    for (const r of this.runs) {
      let i = 0;
      for (const [bi, dir] of r.of) i += dir * (st.I[branchK[bi] as string] ?? 0);
      const v = pxPerSec(i);
      if (!v) {
        r.dots.hide();
        continue;
      }
      const gap = r.dots.gap;
      r.dots.show((((r.dots.ph + Math.sign(i) * v * dt) % gap) + gap) % gap);
    }
  }
}
