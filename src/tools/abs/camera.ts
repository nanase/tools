/** 試験コースの視点と、その操作 */
import { clamp } from '@lib/num/clamp';
import type { V3 } from '@lib/street/car-geo';

export interface Cam {
  /** 向きと、見下ろす角度 [rad] */
  turn: number;
  tilt: number;
  /** 注目点と、そこまでの距離 */
  dist: number;
  at: V3;
}

/** ドラッグ・矢印キーで回り、2 本指・Ctrl とホイールで拡大する */
export function orbit(
  cv: HTMLCanvasElement,
  cam: Cam,
  lim: { tilt: readonly [number, number]; dist: readonly [number, number] },
  on: () => void,
): void {
  const at = new Map<number, { x: number; y: number }>();
  let go = false;
  const apart = (): number => {
      const [a, b] = [...at.values()];
      return Math.hypot(a.x - b.x, a.y - b.y);
    },
    rot = (a: number, b: number): void => {
      cam.turn += a;
      cam.tilt = clamp(cam.tilt + b, ...lim.tilt);
      on();
    },
    zoom = (k: number): void => {
      cam.dist = clamp(cam.dist * k, ...lim.dist);
      on();
    };
  cv.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    cv.setPointerCapture(e.pointerId);
    at.set(e.pointerId, { x: e.clientX, y: e.clientY });
    go = e.pointerType !== 'touch';
  });
  cv.addEventListener('pointermove', (e) => {
    const p = at.get(e.pointerId);
    if (!p) return;
    const was = at.size === 2 ? apart() : 0,
      dx = e.clientX - p.x,
      dy = e.clientY - p.y;
    if (at.size === 1 && !go && Math.abs(dx) < 8) return;
    go = true;
    p.x = e.clientX;
    p.y = e.clientY;
    if (at.size === 1) rot(-dx * 0.006, dy * 0.005);
    else if (was) zoom(was / apart());
  });
  for (const t of ['pointerup', 'pointercancel'] as const) cv.addEventListener(t, (e) => void at.delete(e.pointerId));
  cv.addEventListener(
    'wheel',
    (e) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      zoom(Math.exp(e.deltaY * 0.004));
    },
    { passive: false },
  );
  cv.addEventListener('keydown', (e) => {
    const k: Record<string, () => void> = {
      ArrowLeft: () => rot(-0.1, 0),
      ArrowRight: () => rot(0.1, 0),
      ArrowUp: () => rot(0, 0.06),
      ArrowDown: () => rot(0, -0.06),
      '+': () => zoom(0.87),
      ';': () => zoom(0.87),
      '-': () => zoom(1.15),
    };
    if (k[e.key] && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      k[e.key]();
    }
  });
}
