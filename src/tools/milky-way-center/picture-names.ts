/** 想像図の中の名前と、クリックで出る短い説明 */
import { clamp } from '@lib/num/clamp';
import { angleOf, type Bends, type Camera, dot, imageOf, SHADOW, type Turn, UNIT } from './lens';
import type { Passing } from './passing';
import { DEG } from './view';

const TEXTS = {
  shade:
    '光が吸い込まれて届かない所です。光が曲がるので、内側の点線で示したブラックホールの約 2.6 倍の大きさに見えます。',
  hole: '光が曲がらなければ、この大きさに見えます。実際は光が曲がり、影の直径は約 2.6 倍になります。',
  near: '計算では、ガスが光の半分ほどの速さで回っています。こちらへ向かう側は明るく見えます。',
  far: 'ブラックホールの裏にあるガスです。光が曲がるので、影のふちを回り込んで見えます。',
  galaxy:
    '光が両側を回り込むので、1 つの銀河が 2 か所に見えます。真後ろに来ると輪になります。点線は銀河の本来の位置です。見やすいように置いた写真で、実際にここに見える銀河ではありません。',
} as const;
type Id = keyof typeof TEXTS;
/** 指す点と文字の位置は、中心からの向き [マイクロ秒角]。右と上が正 */
interface Mark {
  id: Id;
  name: string;
  at: readonly [x: number, y: number];
  to: readonly [x: number, y: number];
}
export interface NamesFrame {
  w: number;
  h: number;
  uas: number;
  cam: Camera;
  turn: Turn;
  k: number;
  table: Bends;
  passing: Passing;
  names: number;
  calm: boolean;
}

const SVG = 'http://www.w3.org/2000/svg';

export class PictureNames {
  private readonly box: HTMLElement;
  private readonly svg: SVGSVGElement;
  private readonly tip: HTMLElement;
  private readonly info: HTMLElement;
  private readonly ctl: HTMLElement;
  private readonly buttons = new Map<Id, HTMLButtonElement>();
  private open: Id | null = null;
  /** 銀河の像が見える向き。真後ろの近くでは変えない */
  private side = Math.PI;

  constructor(
    fig: HTMLElement,
    private readonly wake: () => void,
  ) {
    const get = (s: string): HTMLElement => fig.querySelector<HTMLElement>(s) as HTMLElement;
    this.box = get('#mw-names');
    this.tip = get('#mw-tip');
    this.info = get('#mw-info');
    this.ctl = get('#mw-ctl');
    this.svg = document.createElementNS(SVG, 'svg');
    this.svg.setAttribute('aria-hidden', 'true');
    this.box.prepend(this.svg);
  }
  /** 銀河の説明を読んでいるか。その間は銀河を遅くする */
  get reading(): boolean {
    return this.open === 'galaxy';
  }
  close(): void {
    this.open = null;
  }
  hide(): void {
    this.open = null;
    this.box.hidden = this.tip.hidden = true;
  }
  private button(id: Id): HTMLButtonElement {
    let b = this.buttons.get(id);
    if (b) return b;
    b = document.createElement('button');
    b.type = 'button';
    b.innerHTML = '<span><b></b><i aria-hidden="true">?</i></span>';
    b.setAttribute('aria-controls', 'mw-tip');
    b.addEventListener('click', () => {
      this.open = this.open === id ? null : id;
      this.wake();
    });
    this.box.append(b);
    this.buttons.set(id, b);
    return b;
  }

  /** 銀河の本来の位置 [画面の幅と高さの半分に対する割合] */
  private origin({ passing, cam }: NamesFrame): [number, number] {
    const z = dot(passing.d, cam.f);
    return [dot(passing.d, cam.r) / z / cam.hx, dot(passing.d, cam.up) / z / cam.hy];
  }
  private galaxy(s: NamesFrame): Mark | null {
    const { passing, uas, w, h, cam, k } = s,
      on = this.reading,
      b = passing.beta(cam);
    if ((passing.lum < 0.9 && !on) || b > 34) return null;
    /* 真後ろを過ぎた直後は、明るい側の像が入れ替わるので名前を休む */
    if (passing.past && b < 7 && !s.calm && !on) return null;
    const bent = k > 0.5,
      px = w / uas,
      [ox, oy] = this.origin(s);
    let x = (ox * uas) / 2,
      y = (oy * uas * h) / w / 2;
    if (bent) {
      if (b > 3.5) this.side = Math.atan2(y, x);
      const r = (Math.tan(angleOf(imageOf(s.table, b * DEG))) / cam.hx) * (uas / 2);
      x = Math.cos(this.side) * r;
      y = Math.sin(this.side) * r;
    }
    if (Math.abs(x) > uas / 2.1) return null;
    /* 左上の説明と、開いている吹き出しに重ねない */
    const narrow = w < 600,
      under = (e: HTMLElement): number => (h / 2 - e.offsetTop - e.offsetHeight - 26) / px,
      top = this.info.hidden ? 0 : under(this.info);
    let to = y + (bent ? 24 : 40);
    if (narrow) to = Math.max(-46, Math.min(to, on && !this.tip.hidden ? under(this.tip) : top));
    else if (x < 0 && x * px + w / 2 < this.info.offsetLeft + this.info.offsetWidth + 80) to = Math.min(to, top);
    return { id: 'galaxy', name: `アンドロメダ銀河${bent ? '' : 'の位置'}`, at: [x, y], to: [x * 0.94, to] };
  }
  private marks(s: NamesFrame): Mark[] {
    const { inc } = s.turn,
      narrow = s.w < 600,
      bent = s.k > 0.5,
      up = inc < Math.PI / 2 ? 1 : -1,
      flat = Math.sin(inc),
      list: Mark[] = [],
      galaxy = this.galaxy(s);
    /* 真横に近いと名前が増えるので、狭い画面では銀河の名前を先にする */
    if (!(narrow && galaxy && (flat > 0.86 || s.w < 350))) {
      /* 幅 320 の画面では、影の名前と並べて置けない */
      if (flat > 0.26 && s.w > 300)
        list.push({
          id: 'near',
          name: 'こちらへ向かうガス',
          at: [bent ? 33 : 30, 0],
          to: narrow ? [46, -74] : [60, -26],
        });
      if (flat > 0.86 && bent)
        list.push({ id: 'far', name: '裏側のガス', at: [0, 31 * up], to: narrow ? [-36, 47 * up] : [-26, 48 * up] });
    }
    if (galaxy) list.push(galaxy);
    list.push({
      id: bent ? 'shade' : 'hole',
      name: bent ? 'ブラックホールの影' : 'ブラックホール',
      at: [-6, bent ? (flat > 0.85 ? 15 * up : -4) : -2],
      to: narrow ? [-46, -90] : [-50, -34],
    });
    return list;
  }

  draw(s: NamesFrame): void {
    const { box, tip } = this,
      show = s.names > 0;
    box.hidden = !show;
    if (!show) {
      tip.hidden = true;
      return;
    }
    box.style.opacity = tip.style.opacity = String(s.names);
    const { w, h } = s,
      px = w / s.uas,
      list = this.marks(s);
    if (!list.some((m) => m.id === this.open)) this.open = null;
    let lines = '';
    const ring = (x: number, y: number, r: number): void => {
      lines += `<circle class="mw-dash" cx="${x}" cy="${y}" r="${r}"/>`;
    };
    if (this.reading || (s.k < 0.5 && list.some((m) => m.id === 'galaxy'))) {
      const [x, y] = this.origin(s);
      ring(((x + 1) * w) / 2, ((1 - y) * h) / 2, 14);
    }
    if (this.open === 'shade') for (const r of [SHADOW, 2]) ring(w / 2, h / 2, r * UNIT * px);
    for (const b of this.buttons.values()) b.hidden = true;
    for (const m of list) lines += this.put(m, s, px);
    this.svg.innerHTML = lines;
    tip.hidden = !this.open;
  }
  /** 名前を 1 つ置き、引き出し線を返す */
  private put(m: Mark, { w, h }: NamesFrame, px: number): string {
    const narrow = w < 600,
      b = this.button(m.id),
      name = b.querySelector('b') as HTMLElement,
      on = this.open === m.id;
    b.hidden = false;
    b.setAttribute('aria-expanded', String(on));
    if (name.textContent !== m.name) name.textContent = m.name;
    const half = b.offsetWidth / 2,
      x0 = w / 2 + m.at[0] * px,
      y0 = h / 2 - m.at[1] * px,
      low = this.ctl.offsetParent ? this.ctl.offsetTop - 24 : h - (narrow ? 60 : 50),
      ty = h / 2 - m.to[1] * px,
      y = clamp(ty, narrow ? 116 : 52, low),
      /* 広い画面の右下には、拡大のボタンがある */
      right = !narrow && ty > h - 260 ? 76 : 8,
      x = clamp(w / 2 + m.to[0] * px, half + 8, w - half - right);
    b.style.left = `${x - half}px`;
    b.style.top = `${y - 22}px`;
    if (on) this.tell(m.id, x, y, y0 > y, w, h);
    return `<line x1="${x0}" y1="${y0}" x2="${x}" y2="${y + (y0 > y ? 14 : -14)}"/><circle cx="${x0}" cy="${y0}" r="3.4"/>`;
  }
  /** 説明の吹き出しを、指す点と点線を隠さない所に置く */
  private tell(id: Id, x: number, y: number, above: boolean, w: number, h: number): void {
    const { tip, info } = this;
    tip.hidden = false;
    if (tip.textContent !== TEXTS[id]) tip.textContent = TEXTS[id];
    const tw = tip.offsetWidth,
      th = tip.offsetHeight;
    let left = clamp(x - tw / 2, 8, w - tw - 8),
      top = (above && y - 20 - th > 8) || y + 20 + th > h - 60 ? y - 20 - th : y + 18;
    if (id === 'galaxy' && w >= 600) {
      left = w - tw - 76;
      top = 12;
    } else if (id === 'galaxy' || id === 'shade') {
      /* 狭い画面では、読んでいる間だけ左上の説明の上に重ねる */
      left = 8;
      top = w < 600 || info.hidden ? 8 : info.offsetTop + info.offsetHeight + 6;
    }
    tip.style.left = `${left}px`;
    tip.style.top = `${top}px`;
  }
}
