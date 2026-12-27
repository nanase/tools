/** 「しくみ」のラベル。動く部品に合わせて、名前と引き出し線を置く */
import type { BridgeId } from './catalog';
import { clamp } from './math';
import type { Stage } from './stage';

/** 上と下の、ほかの操作がある所 [px] */
const TOP = 62,
  LOW = 74;

export class Marks {
  private els: HTMLElement[] = [];
  private id: BridgeId | null = null;

  constructor(
    private readonly st: Stage,
    private readonly box: HTMLElement,
  ) {}

  private build(): void {
    const b = this.st.bridge;
    if (this.id === this.st.id || !b) return;
    this.id = this.st.id;
    this.els = b.marks.map((m) => {
      const e = document.createElement('div'),
        t = document.createElement('span');
      e.className = `mvb-mk mvb-mk-${m.c}`;
      e.hidden = true;
      t.textContent = m.t;
      e.append(document.createElement('i'), t);
      return e;
    });
    this.box.replaceChildren(...this.els);
  }
  /** 船がラベルの指す位置を隠すか。細いマストだけの船は隠さないとみなす */
  private cover(): ((x: number, y: number) => boolean) | null {
    const s = this.st.boatBox();
    if (!s || (s.wid < 7 && s.top > 15)) return null;
    const p = [-1, 1].flatMap((x) =>
      [-1, 1].flatMap((y) => [0, s.top].map((z) => this.st.project([s.x + (x * s.wid) / 2, s.y + (y * s.len) / 2, z]))),
    );
    if (p.some((q) => !q)) return null;
    const xs = p.map((q) => q?.[0] ?? 0),
      ys = p.map((q) => q?.[1] ?? 0),
      [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    return (x, y) => x > x0 && x < x1 && y > y0 && y < y1;
  }
  update(): void {
    const { st } = this,
      b = st.bridge,
      sim = st.sim;
    if (!b || !sim) return;
    this.build();
    const on = st.xray && st.clearView && !(st.cam.live === 'deck' && !st.cam.mech && st.cam.pick !== 'free'),
      [W, H] = st.size(),
      hid = on ? this.cover() : null,
      thin = W < 600;
    b.marks.forEach((m, i) => {
      const e = this.els[i],
        p = on ? st.project(m.at(sim.openness)) : null;
      if (!p || p[0] < 8 || p[0] > W - 8 || p[1] < TOP + 8 || p[1] > H - LOW + 4 || hid?.(p[0], p[1])) {
        e.hidden = true;
        return;
      }
      e.hidden = false;
      const w = e.offsetWidth || 90,
        mx = thin ? (m.sx ?? m.x) : m.x,
        my = thin ? (m.sy ?? m.y) : m.y,
        x = clamp(p[0] + mx, w / 2 + 6, W - w / 2 - 6),
        y = clamp(p[1] + my, TOP, H - LOW),
        dx = p[0] - x,
        dy = p[1] - y;
      e.style.transform = `translate(${x - w / 2}px,${y - 13}px)`;
      e.style.setProperty('--l', `${Math.hypot(dx, dy)}px`);
      e.style.setProperty('--r', `${Math.atan2(dy, dx)}rad`);
    });
  }
}
