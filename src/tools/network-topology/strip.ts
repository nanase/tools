/** グラフの一覧。縮小図のボタンを並べ、マウスのドラッグでも左右に動かせる。指はブラウザのスクロールに任せる */
import { fitContext } from '@lib/gfx/canvas';
import { perfNow } from '@lib/num/clock';
import { $$ } from '@lib/ui/dom';
import { RM } from '@lib/ui/motion';
import type { Net, XY } from './net';

/** これより動いたら、押したのではなくドラッグとみなす [px] */
const SLOP = 5;
/** 放す直前の速さを測る時間 [ms] */
const FLING_MS = 100;

/** 縮小図 */
export function drawThumb(cv: HTMLCanvasElement, net: Net, edge: string, node: string): void {
  const w = cv.width / 2,
    h = cv.height / 2,
    g = fitContext(cv, w, h, 2);
  if (!g) return;
  g.clearRect(0, 0, w, h);
  const X = net.pos.map((p) => p[0]),
    Y = net.pos.map((p) => p[1]),
    [x0, x1, y0, y1] = [Math.min(...X), Math.max(...X), Math.min(...Y), Math.max(...Y)],
    s = Math.min((w - 10) / (x1 - x0), (h - 10) / (y1 - y0)),
    at = ([x, y]: XY): XY => [w / 2 + (x - (x0 + x1) / 2) * s, h / 2 + (y - (y0 + y1) / 2) * s],
    dense = net.edges.length > 60;
  g.strokeStyle = edge;
  g.lineWidth = dense ? 0.35 : 0.8;
  g.globalAlpha = dense ? 0.55 : 0.9;
  g.beginPath();
  for (const e of net.edges) {
    g.moveTo(...at(net.pos[e.a]));
    g.lineTo(...at(net.pos[e.b]));
  }
  g.stroke();
  g.globalAlpha = 1;
  g.fillStyle = node;
  for (const p of net.pos) {
    g.beginPath();
    g.arc(...at(p), net.n > 30 ? 1 : 1.7, 0, 2 * Math.PI);
    g.fill();
  }
}

/** 選んだボタンの表示を合わせ、見えていなければ一覧をスクロールする。edited なら、編集の元にしたグラフの表示にする */
export function markStrip(el: HTMLElement, id: string, edited: boolean): void {
  for (const b of $$<HTMLButtonElement>('button[data-id]', el)) {
    const on = b.dataset.id === id;
    b.setAttribute('aria-pressed', String(on && !edited));
    b.classList.toggle('nt-from', on && edited);
    const over = b.offsetLeft < el.scrollLeft || b.offsetLeft + b.offsetWidth > el.scrollLeft + el.clientWidth;
    if (on && over) el.scrollLeft = b.offsetLeft - (el.clientWidth - b.offsetWidth) / 2;
  }
}

/** ドラッグで左右に動かす。放した後は少し滑って止まる */
export function dragScroll(el: HTMLElement): void {
  let moved = false,
    raf = 0;
  const slide = (v: number): void => {
    let last = perfNow();
    const tick = (now: number): void => {
      const dt = now - last;
      last = now;
      el.scrollLeft += v * dt;
      v *= Math.exp(-dt / 230);
      raf = Math.abs(v) > 0.02 ? requestAnimationFrame(tick) : 0;
    };
    raf = requestAnimationFrame(tick);
  };
  el.addEventListener('dragstart', (e) => e.preventDefault());
  el.addEventListener('wheel', () => cancelAnimationFrame(raf), { passive: true });
  el.addEventListener('pointerdown', (e) => {
    moved = false;
    cancelAnimationFrame(raf);
    if (e.pointerType !== 'mouse' || e.button) return;
    const x0 = e.clientX,
      s0 = el.scrollLeft;
    let hist: [t: number, x: number][] = [[e.timeStamp, x0]];
    const move = (ev: PointerEvent): void => {
      if (ev.pointerId !== e.pointerId) return;
      const dx = ev.clientX - x0;
      if (!moved && Math.abs(dx) < SLOP) return;
      moved = true;
      el.classList.add('nt-grab');
      el.scrollLeft = s0 - dx;
      hist.push([ev.timeStamp, ev.clientX]);
      hist = hist.filter(([t]) => ev.timeStamp - t < FLING_MS);
    };
    const end = (ev: PointerEvent): void => {
      if (ev.pointerId !== e.pointerId) return;
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', end);
      removeEventListener('pointercancel', end);
      el.classList.remove('nt-grab');
      if (!moved) return;
      /* 放した直後の click だけを止める。click が来なくても次の操作に残さない */
      setTimeout(() => {
        moved = false;
      });
      const [t, x] = hist.find(([u]) => ev.timeStamp - u < FLING_MS) ?? [ev.timeStamp, ev.clientX],
        dt = ev.timeStamp - t;
      if (dt > 0 && !RM.matches) slide((x - ev.clientX) / dt);
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', end);
    addEventListener('pointercancel', end);
  });
  el.addEventListener(
    'click',
    (e) => {
      if (!moved) return;
      e.stopPropagation();
      e.preventDefault();
    },
    true,
  );
}
