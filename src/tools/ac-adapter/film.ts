/** ふたを外したアダプタの立体の図: 部品の明るさ・電流の粒・カメラ・部品の名前 */
import { pixelRatio } from '@lib/gfx/canvas';
import { buildBoard } from './board';
import { COLD, dotsOf, type FilmState, type Flow, HOT, type Moment, nowOf } from './dots';
import { drawLabels, stageAt } from './labels';
import type { V3 } from './matrix';
import { NR } from './model';
import type { Kit } from './parts';
import { orbit, Stage } from './stage';
import type { Pose } from './turn';

/** 段ごとに明るくする部品と配線の組（board.ts と circuit.ts の id） */
const LIT: readonly ReadonlySet<string>[] = [
  ['plug', 'fuse', 'w0'],
  ['di', 'w1', 'w2'],
  ['cin', 'w1', 'w2'],
  ['fet', 'ic', 'ic2', 'rg', 'rs', 'w3', 'w6', 'wg'],
  ['tr', 'trc', 'w4'],
  ['d2', 'cout', 'usb', 'w5', 'pc', 'ws', 'r4', 'zd'],
].map((ids) => new Set(ids));
/** いつも同じ明るさの組 */
const PLAIN: ReadonlySet<string> = new Set(['case', 'pcb', 'floor']);

export class Film {
  private readonly stage: Stage;
  private kit: Kit | null = null;
  constructor(
    private readonly box: HTMLElement,
    gl: HTMLCanvasElement,
    private readonly over: HTMLCanvasElement,
  ) {
    this.stage = new Stage(gl);
  }
  async init(): Promise<void> {
    await this.stage.init();
    this.kit = buildBoard(this.stage);
  }
  private readonly project = (p: V3): [number, number] => this.stage.at(p, this.box.clientWidth, this.box.clientHeight);
  /** 図の (x, y) にある部品の段 */
  stageAt(x: number, y: number): number | null {
    return this.kit && stageAt(x, y, this.project);
  }
  /** 選んだ段の部品を明るくし、トランスは、たまっているエネルギーに合わせて光らせる */
  private light(s: FilmState, m: Moment): void {
    const { coil } = nowOf(s.run, m),
      full = s.run.ipk || 1,
      energy = coil.on ? coil.ip / full : coil.is / (full * NR);
    for (const p of this.kit?.items ?? []) {
      const lit = LIT[s.stage].has(p.id);
      p.hide = p.id === 'cin' && !s.cap;
      p.dim = lit || PLAIN.has(p.id) ? 1 : 0.62;
      p.tint = s.stage < 4 ? HOT : COLD;
      p.glow = lit ? 0.1 : 0;
      if (p.id === 'trc') {
        p.tint = coil.on ? HOT : COLD;
        p.glow = 0.02 + 0.3 * energy;
      }
    }
  }
  draw(s: FilmState, m: Moment, flow: Flow, pose: Pose): void {
    const { kit, box, stage } = this,
      w = box.clientWidth,
      h = box.clientHeight;
    if (!kit || !w || !h) return;
    this.light(s, m);
    const asp = w / h,
      /* 縦に近い図では離れて見て、左右がはみ出さない倍率にする */
      tall = asp < 1.3,
      focus = tall ? 3.7 * asp : 6.7 * Math.min(1, asp / 2.5),
      cam = orbit([5, 3, 4], tall ? 322 : 264, pose.yaw, pose.pitch, focus);
    stage.draw(kit.items, dotsOf(s, m, flow), w, h, pixelRatio(2), cam);
    drawLabels(this.over, s, this.project);
  }
}
