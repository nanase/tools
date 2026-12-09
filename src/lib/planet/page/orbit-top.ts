/**
 * 北から見た軌道（#top）: 地球の向きを下にした、惑星の赤道面の座標
 */
import { dot, sub, unit, type Vec3 } from '../../astro/vec';
import { $ } from '../../ui/dom';
import type { Geo } from '../ephem';
import { toEarth } from '../events';

/**
 * 図の SVG を作る。p2d は惑星中心の位置 [km] を図の座標 [km] へ移し、sun は太陽の向き（長さ 1）
 */
export type TopRender = (g: Geo, p2d: (v: Vec3) => [number, number], sun: [number, number]) => string;

export class OrbitTop {
  private key = '';

  constructor(
    private readonly jd: () => number,
    private readonly render: TopRender,
  ) {}

  /** 次に描くときに作り直す */
  reset(): void {
    this.key = '';
  }

  /** 1 分ごとに作り直す */
  draw(g: Geo): void {
    const key = `${Math.round(this.jd() * 1440)}`;
    if (key === this.key) return;
    this.key = key;
    const z = g.z;
    const te = toEarth(g);
    const ee = unit(sub(te, [dot(te, z) * z[0], dot(te, z) * z[1], dot(te, z) * z[2]]));
    const ex: Vec3 = [z[1] * ee[2] - z[2] * ee[1], z[2] * ee[0] - z[0] * ee[2], z[0] * ee[1] - z[1] * ee[0]];
    const p2d = (v: Vec3): [number, number] => [dot(v, ex), dot(v, ee)];
    const s = p2d(g.s);
    const sl = Math.hypot(...s);
    $('#top').innerHTML = this.render(g, p2d, [s[0] / sl, s[1] / sl]);
  }
}
