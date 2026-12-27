/** 図の操作: 音源と聞き手はつかんで動かし、ほかの所を引くと視点が回る。2 本指と Ctrl + ホイールで拡大する */
import type { Camera, V3 } from './camera';
import { dragger, type XY } from './drag';
import type { Place } from './layout';
import type { Motion, Who } from './motion';
import type { Viewer } from './viewer';

interface Env {
  cam: Camera;
  viewer: Viewer;
  motion: Motion;
  place: () => Place;
  /** 視点を回した */
  onTurn: () => void;
  /** つかんだものを離した。速さはまだ戻していない */
  onDrop: (who: Who) => void;
}

export function bindPointer(cv: HTMLCanvasElement, { cam, viewer, motion, place, onTurn, onDrop }: Env): void {
  const at = (e: { clientX: number; clientY: number }): XY => {
    const r = cv.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  /** その位置でつかめるもの。両方に届けば近いほう */
  const hit = ([x, y]: XY): Who | null => {
    const { car, carK, man, manK } = place(),
      reach = (p: V3, size: number, min: number): number => {
        const q = cam.project(p);
        return q.scale ? Math.hypot(q.x - x, q.y - y) / Math.max(min, q.scale * size) : Number.POSITIVE_INFINITY;
      },
      /* 聞き手の目で見ている間は、自分をつかめない */
      ear = viewer.inEye > 0.5 ? Number.POSITIVE_INFINITY : reach([man[0], man[1], manK * 0.9], manK, 24),
      src = reach([car[0], 0, 1.3 * carK], carK * 2.4, 28);
    if (Math.min(ear, src) >= 1) return null;
    return ear <= src ? 'ear' : 'src';
  };
  /** つかんだ指と、図の動きを道の上の位置へ直す関数 */
  let grabId = -1,
    toRoad: (to: XY) => XY = (p) => p;
  /** 回す・拡大に使っている指 */
  const fingers = new Map<number, XY>();
  let gap = 0;

  cv.addEventListener('pointerdown', (e) => {
    if (e.button || motion.held) return;
    const p = at(e),
      who = fingers.size ? null : hit(p);
    cv.setPointerCapture(e.pointerId);
    if (who) {
      const { car, man, unit } = place(),
        ear = who === 'ear';
      toRoad = dragger(cam, p, {
        at: ear ? man : car,
        start: ear ? [motion.lx, motion.ly] : [motion.xs, 0],
        unit,
        flat: viewer.el < 6 || viewer.inEye > 0.5,
      });
      grabId = e.pointerId;
      motion.held = who;
      motion.restart();
      cv.style.cursor = 'grabbing';
      e.preventDefault();
      return;
    }
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    gap = 0;
  });
  /* 指で音源や聞き手をつかんだときは、ページをスクロールしない */
  cv.addEventListener(
    'touchstart',
    (e) => {
      if (motion.held || hit(at(e.touches[0]))) e.preventDefault();
    },
    { passive: false },
  );
  cv.addEventListener('pointermove', (e) => {
    const { held } = motion;
    if (held) {
      if (e.pointerId !== grabId) return;
      motion.dragTo(...toRoad(at(e)));
      return;
    }
    const last = fingers.get(e.pointerId);
    if (!last) {
      cv.style.cursor = hit(at(e)) ? 'pointer' : '';
      return;
    }
    const dx = e.clientX - last[0],
      dy = e.clientY - last[1];
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (fingers.size > 1) {
      const [a, b] = [...fingers.values()],
        d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (gap) viewer.zoom(gap / d, true);
      gap = d;
      return;
    }
    if (!dx && !dy) return;
    cv.style.cursor = 'grabbing';
    if (viewer.key === 'eye') viewer.turn(dx * 0.15, dy * 0.15);
    else viewer.turn(dx * 0.32, dy * 0.28);
    onTurn();
  });
  const end = (e: PointerEvent): void => {
    const { held } = motion;
    if (fingers.delete(e.pointerId)) gap = 0;
    else if (held && e.pointerId === grabId) {
      onDrop(held);
      motion.held = null;
      motion.restart();
    } else return;
    cv.style.cursor = '';
  };
  cv.addEventListener('pointerup', end);
  cv.addEventListener('pointercancel', end);
  /* Ctrl キーなしのホイールはページをスクロールする */
  cv.addEventListener(
    'wheel',
    (e) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      viewer.zoom(Math.exp(e.deltaY * 0.01));
    },
    { passive: false },
  );
  const KEYS: Partial<Record<string, XY>> = {
    ArrowLeft: [6, 0],
    ArrowRight: [-6, 0],
    ArrowUp: [0, 5],
    ArrowDown: [0, -5],
  };
  cv.addEventListener('keydown', (e) => {
    const k = KEYS[e.key];
    if (!k) return;
    e.preventDefault();
    viewer.turn(...k);
    onTurn();
  });
}
