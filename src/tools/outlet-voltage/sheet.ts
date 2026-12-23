/** 図を組み立てる紙。重ねる順の層に SVG をため、電流の点の道筋と棒を置ける所を集める */
import { type Iso, isoAt, type Pt, type Vec3 } from '@lib/gfx/iso';
import type { Circuit, Terminal } from './circuit';
import { joint, type TextStyle, text, wire } from './draw';
import type { Layout, Net } from './layout';
import type { Phasor } from './phasor';

/** 重ねる順（下から上へ） */
const LAYERS = [
  'outdoor',
  'shell',
  /** 狭い画面の幹線。部屋の後ろを通る */
  'riser',
  'rooms',
  'earthing',
  /** 広い画面の幹線。部屋の壁の上を通る */
  'bus',
  'service',
  'flow',
  'joints',
  'board',
  'lens',
  'labels',
  'controls',
] as const;
type Layer = (typeof LAYERS)[number];

/** 電流の点の道筋。current は、道筋の向きに流れる電流 */
export interface Flow {
  d: string;
  net: Net;
  current: () => Phasor;
}
/** 幹線から部屋へ分かれる線 */
export interface Branch {
  room: number;
  slot: number;
  current: () => Phasor;
}

export class Sheet {
  private readonly layers = new Map<Layer, string[]>(LAYERS.map((l) => [l, []]));
  readonly defs: string[] = [];
  readonly flows: Flow[] = [];
  readonly spots = new Map<Terminal, Pt>();
  readonly branches = new Map<Net, Branch[]>();

  constructor(
    readonly L: Layout,
    readonly c: Circuit,
  ) {}

  put(l: Layer, ...art: string[]): void {
    this.layers.get(l)?.push(...art);
  }
  render(): string {
    return LAYERS.map((l) => this.layers.get(l)?.join('')).join('');
  }

  flow(net: Net, d: string, current: () => Phasor): void {
    if (!this.c.tripped) this.flows.push({ d, net, current });
  }
  /** 電圧が出ていてはいけない家の中の線を、赤くふちどる太さ。中性線が切れたときの中性線と、それにつながるアースの線 */
  private glow(n: Net): number {
    const { c, L } = this,
      live = c.fault === 'cut' && !c.tripped && (n === 'N' || (n === 'E' && !c.supply.toGround));
    return live ? (L.narrow ? 5 : 7) : 0;
  }
  /** 家の中の線。k は拡大図での太さの倍率 */
  indoor(n: Net, d: string, k = 1): string {
    return wire(n, d, this.width(n) * k, this.glow(n));
  }
  outdoor(n: Net, d: string): string {
    return wire(n, d, this.width(n));
  }
  /** アースの線は少し細くする */
  private width(n: Net): number {
    return this.L.wireW - (n === 'E' ? 0.6 : 0);
  }
  joint(p: Pt, n: Net, r = this.L.narrow ? 2.8 : 4): string {
    return joint(p, n, r);
  }
  label(p: Pt, s: string, o: Partial<TextStyle> = {}): string {
    return text(p, s, { size: this.L.font, ...o, halo: o.halo ?? 'var(--sw-t)' });
  }
  pt(p: Vec3): Pt {
    return this.L.I.pt(...p);
  }
}

/** 同じ向きに見た拡大図の投影。at を画面の center に置く */
export function zoomed(I: Iso, k: number, at: Vec3, center: Pt): Iso {
  const s = I.s * k,
    [x, y] = isoAt(0, 0, s, I.dir).pt(...at);
  return isoAt(center[0] - x, center[1] - y, s, I.dir);
}
