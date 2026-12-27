/** 図の上の操作。横に引くと回り、2 本の指か Ctrl を押したままのホイールで寄る。矢印キーと + − でも動く */
export interface DragTo {
  turn(a: number, e: number): void;
  zoom(k: number): void;
}
type P = readonly [number, number];
const gap = ([a, b]: readonly P[]): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function listen(cv: HTMLCanvasElement, to: DragTo): void {
  const at = new Map<number, P>();
  let go = false;
  cv.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    cv.setPointerCapture(e.pointerId);
    at.set(e.pointerId, [e.clientX, e.clientY]);
    go = e.pointerType !== 'touch';
  });
  cv.addEventListener('pointermove', (e) => {
    const p = at.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p[0],
      dy = e.clientY - p[1];
    /* 指では、ページのスクロールと区別するために少し待つ */
    if (at.size === 1 && !go && Math.abs(dx) < 8) return;
    if (Math.abs(dx) + Math.abs(dy) < 1) return;
    const was = at.size === 2 ? gap([...at.values()]) : 0;
    go = true;
    at.set(e.pointerId, [e.clientX, e.clientY]);
    if (at.size === 1) to.turn(-dx * 0.006, dy * 0.005);
    else if (was) to.zoom(was / Math.max(1, gap([...at.values()])));
  });
  for (const t of ['pointerup', 'pointercancel'] as const)
    cv.addEventListener(t, (e) => {
      at.delete(e.pointerId);
    });
  cv.addEventListener(
    'wheel',
    (e) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      to.zoom(Math.exp(e.deltaY * 0.004));
    },
    { passive: false },
  );
  const keys: Readonly<Record<string, () => void>> = {
    ArrowLeft: () => to.turn(-0.1, 0),
    ArrowRight: () => to.turn(0.1, 0),
    ArrowUp: () => to.turn(0, 0.06),
    ArrowDown: () => to.turn(0, -0.06),
    '+': () => to.zoom(0.85),
    '-': () => to.zoom(1.18),
  };
  cv.addEventListener('keydown', (e) => {
    const f = keys[e.key];
    if (!f || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    f();
  });
}
