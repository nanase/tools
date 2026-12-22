/** 使い捨てカイロの図。不織布の袋の下側を切り開き、鉄の粉・活性炭・保水材を見せる。鉄はさびるほど茶色になる */
import { parkMiller } from '@lib/num/rng';
import { $ } from '@lib/ui/dom';
import { f1, mix } from './paint';
import { Scene } from './scene';
import type { Iron } from './sim';

const TEAR =
  'M30 176L41 168L52 172L66 160L80 166L95 157L112 165L127 158L143 167L158 159L171 168L187 163L193 178L188 196L195 214L189 233L194 252L186 268L190 280L172 284L155 279L138 286L118 281L100 285L82 279L63 285L46 280L31 283L26 266L32 249L25 230L31 211L26 194Z';

function markup(): string {
  const r = parkMiller(5);
  let iron = '',
    wet = '',
    carbon = '',
    pin = '',
    seal = '';
  for (let i = 0; i < 1150; i++) {
    const x = 17 + r() * 186,
      y = 160 + r() * 132,
      s = 0.9 + r() * 1.7;
    iron += `M${f1(x - s)} ${f1(y)}l${f1(s)} ${f1(-s)}l${f1(s)} ${f1(s * 0.8)}l${f1(-s * 0.9)} ${f1(s)}Z`;
  }
  for (let i = 0; i < 60; i++) {
    const x = 20 + r() * 178,
      y = 164 + r() * 124;
    wet += `<rect x="-3.2" y="-1.9" width="6.4" height="3.8" rx=".6" transform="translate(${f1(x)} ${f1(y)}) rotate(${f1(r() * 180)})"/>`;
  }
  for (let i = 0; i < 150; i++)
    carbon += `<circle cx="${f1(18 + r() * 184)}" cy="${f1(162 + r() * 128)}" r="${f1(0.8 + r() * 1.1)}"/>`;
  /* 空気を通す細かい孔と、縁の圧着の線 */
  for (let row = 0; row < 14; row++)
    for (let x = row % 2 ? 24 : 28.5; x < 200; x += 9) pin += `M${x} ${46 + row * 9}h.01`;
  for (let x = 9; x < 213; x += 5) seal += `M${x} 20v9M${x} 298v9`;
  for (let y = 34; y < 296; y += 5) seal += `M5 ${y}h8M207 ${y}h8`;
  return `<defs><clipPath id="cw-tear"><path d="${TEAR}"/></clipPath><radialGradient id="cw-cloth" cx=".45" cy=".5" r=".75"><stop offset="0" stop-color="var(--cw-nw0)"/><stop offset="1" stop-color="var(--cw-nw1)"/></radialGradient></defs>
<g data-k="back"></g><g data-k="bag"></g><g transform="translate(0 14)">
<rect x="2" y="16" width="216" height="295" rx="5" fill="var(--cw-nw1)" stroke="var(--cw-crl)" stroke-width="1.4"/><path d="${seal}" stroke="var(--cw-crl)" stroke-opacity=".5" stroke-width="1"/><rect x="16" y="33" width="188" height="261" rx="12" fill="url(#cw-cloth)" stroke="var(--cw-crl)" stroke-opacity=".6" stroke-width="1"/><path d="${pin}" stroke="var(--ink-3)" stroke-width="1.5" stroke-linecap="round" opacity=".6"/>
<g clip-path="url(#cw-tear)"><rect data-k="bed" x="14" y="150" width="192" height="150"/><path data-k="iron" d="${iron}"/><g fill="var(--cw-verm)">${wet}</g><g fill="#15181a">${carbon}</g></g>
<path d="${TEAR}" fill="none" stroke="var(--cw-nw0)" stroke-width="5" stroke-linejoin="round"/><path d="${TEAR}" fill="none" stroke="var(--cw-crl)" stroke-width="1.2" stroke-linejoin="round"/></g>`;
}

export class IronFig {
  private readonly scene: Scene;
  private readonly iron: SVGElement;
  private readonly bed: SVGElement;

  constructor(root: SVGGElement) {
    root.innerHTML = markup();
    const q = (k: string) => $<SVGElement>(`[data-k="${k}"]`, root);
    this.scene = new Scene(q('back'), q('bag'), true);
    this.iron = q('iron');
    this.bed = q('bed');
  }

  draw(w: Iron): void {
    this.scene.draw(w.place, w.bag);
    const c = mix('#6d747a', '#a4532a', 1 - w.left);
    this.iron.setAttribute('fill', c);
    this.bed.setAttribute('fill', mix(c, '#0d0f10', 0.45));
  }
}
