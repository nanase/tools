/** 映像の上に重ねる 2 つの印: 発射地点と、地上の視点で点より小さくなった機体 */
import { $, setText } from '@lib/ui/dom';
import type { Cam } from './cams';
import { FOOT_Y, LEN } from './flight';
import { TRIPOD } from './shapes';
import type { State } from './track';
import { add, clamp, dot, len, mul, sub } from './vec';
import type { Frame, View } from './world';

/** この高さ [CSS px] より小さく写る機体には、位置の印を付ける */
const SMALL = 44;

export interface PinShot {
  view: View;
  frame: Frame;
  cam: Cam;
  s: State;
  /** 打ち上げた後か */
  flying: boolean;
}

export class Pins {
  private readonly pin = $('#srk-pin');
  private readonly name = $('span', this.pin);
  private readonly aim = $('#srk-aim');
  private readonly tele = $('#srk-tele');

  constructor(private readonly cv: HTMLCanvasElement) {}

  draw(o: PinShot): void {
    this.site(o);
    const d = len(sub(o.s.pos, TRIPOD)),
      px = (LEN / d / o.view.tan) * this.cv.clientHeight * 0.5,
      show = o.cam === 'ground' && d > 1200 && px < SMALL && o.s.main < 0.5;
    this.aim.hidden = !show;
    if (show) setText('#srk-aim-t', `機体まで ${(d / 1e3).toFixed(d < 9950 ? 1 : 0)} km`);
  }

  /** 発射地点の印。画面に入り、地面の向こうにも機体の陰にもないときだけ出す */
  private site({ view: v, frame: f, cam, s, flying }: PinShot): void {
    /* 打ち上げの前の地上の映像では、発射台の機体を隠さないよう真上を指す */
    const p = add([0, cam === 'ground' && !flying ? 12 : 0, 0], v.eye, -1),
      d = len(p),
      m = f.cam,
      z = m[6] * p[0] + m[7] * p[1] + m[8] * p[2],
      x = (m[0] * p[0] + m[1] * p[1] + m[2] * p[2]) / z / f.tx,
      y = (m[3] * p[0] + m[4] * p[1] + m[5] * p[2]) / z / f.ty,
      /* 地平線までの距離より遠い所は、地面の向こう側 */
      limb = Math.sqrt(Math.max(0, f.h0) * (2 * 6371e3 + f.h0)) + 6e3,
      base = add(s.pos, [0, FOOT_Y, 0]),
      /* 飛び出した直後の地上の映像では、印が機体を隠す */
      near = cam === 'ground' && flying && base[1] < 60,
      { clientWidth: w, clientHeight: h } = this.cv,
      X = ((x + 1) / 2) * w,
      Y = ((1 - y) / 2) * h,
      { tele, pin, name } = this;
    let ok = !near && d > 150 && z > 0 && Math.abs(x) < 0.97 && Math.abs(y) < 0.97 && d < limb;
    if (ok) {
      /* 目から発射地点への線が、機体の胴を通るか */
      const u = mul(p, 1 / d),
        o = sub(base, v.eye),
        b = dot(u, s.ax),
        n = 1 - b * b,
        at = clamp(n > 1e-6 ? (b * dot(o, u) - dot(o, s.ax)) / n : 0, 0, LEN),
        q = add(o, s.ax, at),
        k = dot(q, u);
      if (k > 0 && k < d && len(add(q, u, -k)) < (at < 0.6 ? 0.36 : 0.12)) ok = false;
    }
    /* 計器の下に入ったら出さない */
    if (ok && X < tele.offsetLeft + tele.offsetWidth + 36 && Y < tele.offsetTop + tele.offsetHeight + 40) ok = false;
    pin.hidden = !ok;
    if (!ok) return;
    pin.style.transform = `translate(${X}px,${Y}px)`;
    /* 端では、名前だけを内側へずらす */
    const half = name.offsetWidth / 2 + 8;
    name.style.setProperty('--dx', `${clamp(X, half, Math.max(half, w - half)) - X}px`);
  }
}
