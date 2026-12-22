/** 波形の地図: 地形、波形の絵、パートの印、印を動かす操作 */
import { clearedSurface } from '@lib/gfx/wave-canvas';
import { $, $$, svgEl } from '@lib/ui/dom';
import { svgXY } from '@lib/ui/svg-point';
import { cssVars } from '@lib/ui/theme';
import { CORNERS, type Form, NODES, type Place, pickPlace, pos, VH, VW } from './form';
import { type Palette, paintTerrain, type Rgb } from './terrain';
import { shapeOf, wavePath } from './wave';

export interface Pin {
  form: Form;
  color: string;
  /** 今の音が鳴り始めてからの秒数。鳴っていなければ負 */
  age: number;
}
export interface MapHooks {
  select(c: number): void;
  /** 選んだパートの形を p にする */
  move(p: Place): void;
  /** 選んだパートの形を (dx, dy) だけずらす */
  nudge(dx: number, dy: number): void;
  /** 押す・引く操作が終わった */
  done(): void;
}

/** 音の始まりに広がる輪が消えるまで [秒] */
const RING = 0.7;
const KEYS: Record<string, readonly [number, number]> = {
  ArrowLeft: [-0.05, 0],
  ArrowRight: [0.05, 0],
  ArrowUp: [0, 0.05],
  ArrowDown: [0, -0.05],
};
const still = matchMedia('(prefers-reduced-motion: reduce)');
/** 小さな波形の絵 */
export const glyph = (s: Form, w: number, h: number): string => wavePath(shapeOf(s, 512), w, h, 1.5, 0.9);

export class MapView {
  private readonly cv = $<HTMLCanvasElement>('#wf-land');
  private readonly svg = $<SVGSVGElement>('#wf-map');
  private readonly pins = $$<SVGGElement>('#wf-pins>g');
  private readonly nodes: { at: readonly [number, number]; el: SVGGElement; paths: SVGPathElement[] }[];
  private readonly land = document.createElement('canvas');
  /** 描いてある地形の大きさと段の数 */
  private landKey = '';
  private steps = -1;
  private rings: { x: number; y: number; color: string; t: number }[] = [];
  private readonly ages: number[] = [];
  private readonly trails: [number, number][][];

  constructor(private readonly on: MapHooks) {
    this.trails = this.pins.map(() => []);
    this.nodes = NODES.map((n) => {
      const at = pos(n),
        el = svgEl(
          'g',
          { transform: `translate(${(at[0] - 33).toFixed(1)} ${(at[1] - 14).toFixed(1)})` },
          $('#wf-glyphs'),
        );
      /* 下に太い線を重ね、地形の上でも見えるようにする */
      return { at, el, paths: [svgEl('path', { class: 'wf-halo' }, el), svgEl('path', { class: 'wf-gl' }, el)] };
    });
    this.bind();
  }

  /** 配色が変わったら描き直す */
  recolor(): void {
    this.landKey = '';
  }

  private bind(): void {
    const { svg, on } = this;
    let drag = false,
      /* 印を押した位置。少し動かすまでは、選ぶだけにする */
      held: PointerEvent | null = null;
    const move = (e: PointerEvent): void => {
      const p = svgXY(svg, e);
      if (p) on.move(pickPlace(p[0], p[1]));
    };
    svg.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      const g = (e.target as Element).closest<SVGGElement>('#wf-pins>g');
      drag = true;
      held = g ? e : null;
      svg.setPointerCapture(e.pointerId);
      if (g) on.select(this.pins.indexOf(g));
      else move(e);
    });
    svg.addEventListener('pointermove', (e) => {
      if (!drag || (held && Math.hypot(e.clientX - held.clientX, e.clientY - held.clientY) < 4)) return;
      held = null;
      move(e);
    });
    svg.addEventListener('pointerup', () => {
      if (drag) on.done();
      drag = false;
    });
    svg.addEventListener('pointercancel', () => {
      drag = false;
    });
    svg.addEventListener('keydown', (e) => {
      const d = KEYS[e.key];
      if (!d) return;
      e.preventDefault();
      on.nudge(...d);
    });
  }

  /** 印と波形の絵を、今の形に合わせる */
  place(forms: readonly Form[], sel: number): void {
    const { steps } = forms[sel],
      at = forms.map(pos);
    if (steps !== this.steps) {
      this.steps = steps;
      NODES.forEach((n, i) => {
        const d = glyph({ ...n, steps }, 66, 28);
        for (const p of this.nodes[i].paths) p.setAttribute('d', d);
      });
    }
    this.pins.forEach((p, c) => {
      const [x, y] = at[c],
        /* 同じ場所に重なる印は、横に並べる */
        near = at.flatMap((q, i) => (Math.hypot(q[0] - x, q[1] - y) < 18 ? [i] : [])),
        dx = (near.indexOf(c) - (near.length - 1) / 2) * 30;
      p.setAttribute('transform', `translate(${(x + dx).toFixed(1)} ${y.toFixed(1)})`);
      p.classList.toggle('on', c === sel);
      $('.wf-pw', p).setAttribute('d', glyph(forms[c], 34, 17));
    });
    /* 印の下になる絵は薄くする */
    for (const n of this.nodes) {
      const gap = Math.min(
        ...at.map(([x, y]) =>
          Math.hypot(Math.max(0, Math.abs(x - n.at[0]) - 33), Math.max(0, Math.abs(y - n.at[1]) - 14)),
        ),
      );
      n.el.style.opacity = String(Math.min(1, Math.max(0, (gap - 14) / 14)));
    }
  }

  /** 地形・動いた跡・音の始まりの輪を描く */
  draw(pins: readonly Pin[], dt: number): void {
    const s = clearedSurface(this.cv);
    if (!s) return;
    const { g, w, h } = s,
      k = w / VW;
    this.paint(g);
    g.drawImage(this.land, 0, 0, w, h);
    g.save();
    g.scale(k, k);
    for (const [c, p] of pins.entries()) this.follow(p, c);
    this.drawRings(g, dt);
    this.drawTrails(g, pins);
    g.restore();
  }

  /** 段の数・大きさ・配色が変わったときだけ、地形を描き直す */
  private paint(g: CanvasRenderingContext2D): void {
    const { width, height } = this.cv,
      key = `${width}/${height}/${this.steps}`;
    if (key === this.landKey) return;
    this.landKey = key;
    this.land.width = width;
    this.land.height = height;
    const l = this.land.getContext('2d'),
      c = document.createElement('canvas');
    if (!l) return;
    /* 陸の形。輪郭の線を太く引いて、端に置いた波形の絵まで陸に入れる */
    l.scale(width / VW, width / VW);
    l.lineJoin = 'round';
    l.lineWidth = 108;
    l.beginPath();
    for (const p of CORNERS) l.lineTo(...pos(p));
    l.closePath();
    l.fill();
    l.stroke();
    /* 色はなめらかなので、半分の細かさで計算して広げる */
    c.width = VW / 2;
    c.height = VH / 2;
    c.getContext('2d')?.putImageData(paintTerrain(this.steps, c.width, c.height, palette(g, this.cv)), 0, 0);
    l.globalCompositeOperation = 'source-in';
    l.drawImage(c, 0, 0, VW, VH);
  }

  /** 音の始まりで輪を足し、動いた跡を伸ばす */
  private follow({ form, color, age }: Pin, c: number): void {
    const [x, y] = pos(form),
      last = this.ages[c] ?? -1,
      trail = this.trails[c],
      end = trail[trail.length - 1];
    if (age >= 0 && (last < 0 || age < last - 1e-4) && !still.matches) this.rings.push({ x, y, color, t: 0 });
    this.ages[c] = age;
    if (!end || Math.hypot(end[0] - x, end[1] - y) > 0.5) trail.push([x, y]);
    else if (trail.length > 1) trail.shift();
    if (trail.length > 26) trail.shift();
  }

  private drawRings(g: CanvasRenderingContext2D, dt: number): void {
    for (const r of this.rings) r.t += dt / RING;
    this.rings = this.rings.filter((r) => r.t < 1).slice(-24);
    for (const { x, y, color, t } of this.rings) {
      g.strokeStyle = color;
      g.globalAlpha = (1 - t) ** 2 * 0.9;
      g.lineWidth = 3 * (1 - t) + 0.5;
      g.beginPath();
      g.arc(x, y, 26 + t * 34, 0, 7);
      g.stroke();
    }
  }

  private drawTrails(g: CanvasRenderingContext2D, pins: readonly Pin[]): void {
    g.lineCap = 'round';
    this.trails.forEach((t, c) => {
      g.strokeStyle = pins[c].color;
      for (let i = 1; i < t.length; i++) {
        g.globalAlpha = (i / t.length) * 0.6;
        g.lineWidth = 2 + (i / t.length) * 7;
        g.beginPath();
        g.moveTo(...t[i - 1]);
        g.lineTo(...t[i]);
        g.stroke();
      }
    });
  }
}

/** 地形の色を CSS の変数から読む */
function palette(g: CanvasRenderingContext2D, el: Element): Palette {
  const v = cssVars(el),
    rgb = (c: string): Rgb => {
      g.fillStyle = c;
      const n = Number.parseInt(String(g.fillStyle).slice(1), 16);
      return [n >> 16, (n >> 8) & 255, n & 255];
    };
  return {
    ramp: [0, 1, 2, 3, 4, 5].map((i) => rgb(v(`--wf-l${i}`))),
    relief: Number(v('--wf-relief')),
  };
}
