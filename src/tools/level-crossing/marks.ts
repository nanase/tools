/** 「しくみ」の部品と設備に付けるラベル。位置は毎フレーム、部品の画面上の位置から決める */
import { DIM, END, START } from './dims';
import type { Gfx } from './gfx';
import { clamp, type V3 } from './math';
import type { Sim } from './sim';
import type { Box, Stage } from './stage';

type XY = readonly [number, number];
interface Mark {
  /** ラベルを出す視点。inner は遮断機の中の拡大図 */
  on: 'inner' | 'all' | 'detect' | 'brake';
  name: string;
  /** o は力を伝える部品、b はブレーキとおもり、t は検知と警報、g はそのほか */
  tone: 'o' | 'b' | 't' | 'g';
  at: () => V3;
  /** 部品からラベルまでのずれ [px]。広い画面と狭い画面 */
  off: XY;
  thin: XY;
  /** 狭い画面では出さない */
  wide?: boolean;
}
const listOf = (sim: Sim, st: Stage): readonly Mark[] => {
  const inner = (k: Parameters<Stage['innerAt']>[0]) => (): V3 => st.innerAt(k, sim.th),
    dir = (): number => (sim.trains.find((q) => q.s < -START + 90) ?? sim.trains[0])?.d ?? -1;
  return [
    { on: 'inner', name: 'モータ', tone: 'o', at: inner('motor'), off: [128, 8], thin: [118, 14] },
    { on: 'inner', name: 'クラッチ', tone: 'o', at: inner('clutch'), off: [128, 14], thin: [118, -4], wide: true },
    { on: 'inner', name: '減速歯車', tone: 'o', at: inner('gear'), off: [165, -14], thin: [140, -14] },
    { on: 'inner', name: '扇形歯車', tone: 'o', at: inner('sector'), off: [-120, -84], thin: [-100, -70] },
    { on: 'inner', name: 'ブレーキ', tone: 'b', at: inner('brake'), off: [112, 38], thin: [100, 40] },
    { on: 'inner', name: 'バランスウェイト', tone: 'b', at: inner('weight'), off: [0, 58], thin: [0, 46] },
    { on: 'all', name: '器具箱', tone: 't', at: () => [-9.1, -5.7, 1.45], off: [-10, -60], thin: [10, -90] },
    {
      on: 'all',
      name: '警報終止点',
      tone: 't',
      at: () => (dir() > 0 ? [END, 3.2, 0.1] : [-END, -3.2, 0.1]),
      off: [0, 70],
      thin: [36, 78],
    },
    { on: 'all', name: '警報機', tone: 'g', at: () => [-5.1, -6, 3.1], off: [-90, -20], thin: [-60, -20] },
    {
      on: 'brake',
      name: '特殊信号発光機',
      tone: 'o',
      at: () => [-DIM.flashX, DIM.flashY, 3.5],
      off: [0, 0],
      thin: [0, 0],
    },
    {
      on: 'detect',
      name: '踏切制御子',
      tone: 't',
      at: () => (dir() > 0 ? [-START, 3.4, 0.1] : [START, -3.4, 0.1]),
      off: [0, 76],
      thin: [0, 80],
    },
  ];
};
/** 今出すラベル */
export interface Show {
  key: string;
  /** 設備を選んでいる間と、「しくみ」へ移る途中は出さない */
  on: boolean;
  /** 遮断機の中か発光機の拡大図の位置 */
  inside: Box | null;
  lamp: Box | null;
}
export class Marks {
  private readonly list: readonly (Mark & { el: HTMLElement })[];

  constructor(
    root: HTMLElement,
    private readonly gfx: Gfx,
    sim: Sim,
    st: Stage,
  ) {
    this.list = listOf(sim, st).map((m) => {
      const el = document.createElement('div'),
        s = document.createElement('span');
      el.className = `lxg-mk lxg-${m.tone}`;
      el.hidden = true;
      s.textContent = m.name;
      el.append(document.createElement('i'), s);
      root.append(el);
      return { ...m, el };
    });
  }
  update(o: Show): void {
    for (const m of this.list) {
      const at = o.on ? this.place(m, o) : null;
      m.el.hidden = !at;
      if (!at) continue;
      const [x, y, dx, dy] = at;
      m.el.style.transform = `translate(${x - m.el.offsetWidth / 2}px,${y - 13}px)`;
      m.el.style.setProperty('--l', `${Math.hypot(dx, dy)}px`);
      m.el.style.setProperty('--r', `${Math.atan2(dy, dx)}rad`);
    }
  }
  /** ラベルの中心と、そこから部品までの向き。出さないときは null */
  private place(m: Mark & { el: HTMLElement }, o: Show): readonly [number, number, number, number] | null {
    const { w: W, h: H } = this.gfx,
      thin = W < 600,
      ins = m.on === 'inner' ? o.inside : null;
    if (m.on === 'inner' ? !ins || (thin && m.wide) : !o.key.startsWith(m.on)) return null;
    const p = ins ? this.gfx.project2(m.at()) : this.gfx.project(m.at());
    if (!p || p[0] < 0 || p[0] > W || p[1] < 0 || p[1] > H) return null;
    if (m.on === 'brake') {
      if (!o.lamp) return null;
      const x = o.lamp.x + o.lamp.w / 2,
        y = o.lamp.y + o.lamp.h;
      m.el.hidden = false;
      return [x, y, p[0] - x, p[1] - y];
    }
    m.el.hidden = false;
    const w = m.el.offsetWidth,
      [ox, oy] = thin ? m.thin : m.off,
      x = ins ? clamp(p[0] + ox, ins.x + w / 2 + 3, W - w / 2 - 15) : clamp(p[0] + ox, w / 2 + 6, W - w / 2 - 6),
      y = ins ? clamp(p[1] + oy, ins.y + 16, ins.y + ins.h - 16) : clamp(p[1] + oy, 150, H - (thin ? 134 : 82)),
      b = o.inside;
    /* 拡大図に隠れる部品と、拡大図に重なるラベルは出さない */
    if (!ins && b) {
      if (p[0] > b.x && p[1] > b.y && p[1] < b.y + b.h) return null;
      if (x + w / 2 > b.x - 4 && y > b.y - 18 && y < b.y + b.h + 14) return null;
    }
    return [x, y, p[0] - x, p[1] - y];
  }
}
