/** 立体図に重ねる文字。階の数字（押せる）・箱の名前・長く待っている人数・1 階の列の行き先 */
import { FRONT, H, shaftX, W } from './building';
import { cssRgb, type Palette } from './colors';
import type { Lift } from './lift';
import { floorName, LETTER } from './names';
import { lanesAt, laneWidth } from './people';
import { LONG } from './world';

/** 図の座標から、図の中の位置 [px] へ */
export type Project = (x: number, y: number, z: number) => { x: number; y: number };

function put(el: HTMLElement, p: { x: number; y: number }, ax: number, ay: number): void {
  el.style.transform = `translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px) translate(${ax}%,${ay}%)`;
}
function write(el: HTMLElement, text: string): void {
  if (el.textContent !== text) el.textContent = text;
}

export class Labels {
  private floors: HTMLButtonElement[] = [];
  private cars: HTMLElement[] = [];
  private late: HTMLElement[] = [];
  private lanes: HTMLElement[] = [];
  private chosen = -1;

  constructor(
    private readonly root: HTMLElement,
    /** 階を押した */
    private readonly press: (floor: number) => void,
  ) {}

  build(floors: number, cars: number, pal: Palette): void {
    const span = (cls: string, text = ''): HTMLElement => {
      const s = document.createElement('span');
      s.className = cls;
      s.textContent = text;
      return s;
    };
    this.floors = pal.floor.map((c, f) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'ev-f';
      b.textContent = floorName(f);
      b.setAttribute('aria-label', `${floorName(f)} 階`);
      b.setAttribute('aria-pressed', 'false');
      b.style.setProperty('--ev-fc', cssRgb(c));
      b.addEventListener('click', () => this.press(f));
      return b;
    });
    this.cars = Array.from({ length: cars }, (_, i) => span('ev-car', LETTER[i]));
    this.late = Array.from({ length: floors + 1 }, () => span('ev-late'));
    this.lanes = Array.from({ length: cars }, () => span('ev-lane'));
    this.root.replaceChildren(...this.floors, ...this.cars, ...this.late, ...this.lanes);
    this.choose(this.chosen);
  }

  /** 乗る階に選んだ階。選んでいなければ −1 */
  choose(floor: number): void {
    this.chosen = floor;
    this.floors.forEach((b, f) => {
      b.setAttribute('aria-pressed', String(f === floor));
    });
  }

  update(l: Lift, wait: number, at: Project): void {
    this.floors.forEach((el, f) => {
      put(el, at(-wait - 0.5, FRONT, f * H + 1.5), -100, -50);
    });
    this.cars.forEach((el, i) => {
      put(el, at(shaftX(i) + W / 2, -0.4, (l.b.floors + 1) * H + 1.1), -50, -50);
    });
    this.late.forEach((el, f) => {
      let n = 0;
      for (const q of l.calls) if (q.floor === f) for (const p of q.people) if (l.t - p.t >= LONG) n++;
      el.hidden = !n;
      if (!n) return;
      write(el, `${n} 人`);
      put(el, at(-0.5, FRONT, f * H + 2.75), -100, -50);
    });
    const lanes = lanesAt(l, 0),
      w = laneWidth(wait, lanes);
    this.lanes.forEach((el, i) => {
      el.hidden = lanes < 2 || i >= lanes;
      if (el.hidden) return;
      write(el, l.method === 'dest' ? LETTER[i] : i ? `${floorName(l.split + 1)} 階〜` : `〜${floorName(l.split)} 階`);
      put(el, at(-1.1 - w * (lanes - 0.5 - i), FRONT, -0.35), -50, 0);
    });
  }
}
