/** 回転のマーク: 白黒に 4 分割した丸を部品と同じ角度で回し、名前と回転数を添える（変速機のページのマークと同じ形） */

import { comma } from '@lib/num/format';
import { svgEl } from '@lib/ui/dom';
import { Afterimage, shots } from './afterimage';
import { num as n } from './geometry';

const R = 13;
/** 4 分割のうち、向かい合う 2 つ */
const QUARTERS = `M0 0V${-R}A${R} ${R} 0 0 1 ${R} 0ZM0 0V${R}A${R} ${R} 0 0 1 ${-R} 0Z`;

export class Rotor {
  private readonly disc: Afterimage<SVGGElement>;
  private readonly rpm: SVGTSpanElement;
  readonly g: SVGGElement;
  /** 丸の中心を (x, y) に置く。turn は回る向き（1 が時計回り） */
  constructor(
    parent: Element,
    x: number,
    y: number,
    name: string,
    private readonly turn: 1 | -1,
  ) {
    this.g = svgEl<SVGGElement>('g', { transform: `translate(${n(x)} ${n(y)})` }, parent);
    this.disc = new Afterimage(this.g, (g) => {
      const face = svgEl<SVGGElement>('g', {}, g);
      svgEl('circle', { class: 'en-disc', r: R }, face);
      svgEl('path', { class: 'en-quad', d: QUARTERS }, face);
      return face;
    });
    svgEl('circle', { class: 'en-rim', r: R }, this.g);
    svgEl('text', { class: 'lb2', x: R + 8, y: -4 }, this.g, name);
    const value = svgEl('text', { x: R + 8, y: 11 }, this.g);
    this.rpm = svgEl<SVGTSpanElement>('tspan', { class: 'en-rpm' }, value, '0');
    svgEl('tspan', { class: 'lb2', dx: 4 }, value, 'rpm');
  }
  /** 角度と、1 コマで回った角度 [°] */
  spin(deg: number, moved: number, clock: number): void {
    this.disc.show(shots(deg, moved, 180, clock), (face, at) =>
      face.setAttribute('transform', `rotate(${n(this.turn * at)})`),
    );
  }
  setRpm(rpm: number): void {
    this.rpm.textContent = comma(Math.round(rpm));
  }
}
