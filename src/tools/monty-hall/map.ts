/** 条件の地図: 2 つの項目を縦横に取り、点を動かして条件を選ぶ */
import { random } from '@lib/num/rng';
import { Choice } from '@lib/ui/choice';
import { $ } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { RM } from '@lib/ui/motion';
import { store } from '@lib/ui/store';
import { storedOneOf } from '@lib/ui/stored';
import { onThemeChange } from '@lib/ui/theme';
import { shift, withValue } from './axis';
import { Grid } from './grid';
import type { Lab } from './lab';
import { drawMap, type MapView, spotOf } from './map-fig';
import { KEYS, type Key, type Values } from './params';
import { areaOf } from './plot';
import { valid } from './rule';
import { drawSlice } from './slice-fig';

/** 扉がこれより多いときは、扉の数の軸を 100 枚まで広げる */
const WIDE = 30;
/** 指でつかめる距離と、動かさずに離したとみなす距離 [px] */
const GRAB_PX = 30,
  TAP_PX = 10;
const ARROWS: Partial<Record<string, readonly [x: number, y: number]>> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, 1],
  ArrowDown: [0, -1],
};

export function mountMap(lab: Lab): void {
  const box = $('#mh-map'),
    cv = $<HTMLCanvasElement>('canvas', box),
    cut = $<HTMLCanvasElement>('#mh-cut'),
    sx = $<HTMLSelectElement>('#mh-x'),
    sy = $<HTMLSelectElement>('#mh-y'),
    grid = new Grid(() => random());
  const x0 = storedOneOf('mh-x', KEYS) ?? 'a',
    y0 = storedOneOf('mh-y', KEYS) ?? 'b';
  if (x0 !== y0) {
    sx.value = x0;
    sy.value = y0;
  }
  /** 地図の点を動かしている間は、軸の範囲を変えない */
  let dragging = false,
    wide = false,
    /** 今の升目を作った条件（軸の 2 項目を除く） */
    made = '';

  const values = (): Values => Object.fromEntries(KEYS.map((k) => [k, lab.get(k)])) as Record<Key, number>,
    view = (): MapView => ({
      kx: sx.value as Key,
      ky: sy.value as Key,
      v: values(),
      exact: mode.value === 'exact',
    });
  const drawCut = (): void => drawSlice(cut, grid, values(), mode.value === 'exact', lab.tally),
    draw = (): void => {
      drawMap(cv, grid, view());
      drawCut();
    };
  const loop = frameLoop(
    () => {
      if (mode.value === 'exact') return false;
      const more = grid.step();
      draw();
      return more;
    },
    { maxDt: 0.1 },
  );
  const mode = new Choice<'trial' | 'exact'>($('#mh-mode'), () => {
      draw();
      loop.resume();
    }),
    dir = new Choice<'x' | 'y'>($('#mh-dir'), () => {
      slice();
      draw();
      loop.resume();
    });

  function slice(): void {
    const { kx, ky, v } = view(),
      [k, other] = dir.value === 'x' ? [kx, ky] : [ky, kx];
    grid.slice(lab.rule, v, k, other, wide);
    dir.set(grid.cut === kx ? 'x' : 'y');
  }
  function renew(): void {
    if (!dragging) wide = lab.rule.n > WIDE;
    const { kx, ky, v } = view(),
      /* 軸の項目だけが動いたときは、数えた結果を残す。軸の長さは扉の数で変わる */
      key = JSON.stringify([kx, ky, wide, lab.rule.lose, KEYS.map((k) => (k === kx || k === ky ? '' : v[k]))]);
    if (key !== made) {
      made = key;
      grid.build(lab.rule, v, kx, ky, wide);
    }
    slice();
    if (RM.matches) grid.rush();
    draw();
    loop.resume();
  }

  /* ---------- 軸 ---------- */
  /** 横と縦に同じ項目を選べないようにする */
  const lock = (): void => {
    for (const o of sx.options) o.disabled = o.value === sy.value;
    for (const o of sy.options) o.disabled = o.value === sx.value;
  };
  for (const s of [sx, sy])
    s.addEventListener('change', () => {
      store(s.id, s.value);
      lock();
      renew();
    });

  /* ---------- 点を動かす ---------- */
  function move(x: number, y: number): void {
    const { kx, ky, v } = view();
    if ((x === v[kx] && y === v[ky]) || !valid(withValue(withValue(lab.rule, kx, x), ky, y))) return;
    dragging = true;
    lab.put({ [kx]: x, [ky]: y });
    dragging = false;
  }
  const area = () => {
    const b = cv.getBoundingClientRect();
    return { b, a: areaOf(b.width, b.height) };
  };
  function pick(e: PointerEvent): void {
    const { b, a } = area(),
      at = (list: readonly number[], t: number): number =>
        list[Math.min(list.length - 1, Math.max(0, Math.floor(t * list.length)))];
    move(at(grid.xs, (e.clientX - b.left - a.x) / a.w), at(grid.ys, 1 - (e.clientY - b.top - a.y) / a.h));
  }
  const onSpot = (e: { clientX: number; clientY: number }): boolean => {
    const { b, a } = area(),
      p = spotOf(a, grid, view());
    return Math.hypot(e.clientX - b.left - p.x, e.clientY - b.top - p.y) < GRAB_PX;
  };
  /** 点から離れた所に触れた指。動かさずに離したら、そこを選ぶ */
  let tap: { id: number; x: number; y: number } | null = null;
  /* 地図の上からも画面を送れるよう、指では点をつかんだときだけ送りを止める */
  box.addEventListener(
    'touchstart',
    (e) => {
      if (e.touches.length === 1 && onSpot(e.touches[0])) e.preventDefault();
    },
    { passive: false },
  );
  box.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    if (e.pointerType === 'touch' && !onSpot(e)) {
      tap = { id: e.pointerId, x: e.clientX, y: e.clientY };
      return;
    }
    box.setPointerCapture(e.pointerId);
    pick(e);
  });
  box.addEventListener('pointermove', (e) => {
    if (box.hasPointerCapture(e.pointerId) && tap?.id !== e.pointerId) pick(e);
  });
  box.addEventListener('pointerup', (e) => {
    if (tap?.id === e.pointerId && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < TAP_PX) pick(e);
    tap = null;
  });
  box.addEventListener('pointercancel', () => {
    tap = null;
  });
  box.addEventListener('keydown', (e) => {
    const d = ARROWS[e.key];
    if (!d || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    const { kx, ky, v } = view();
    move(d[0] ? shift(grid.xs, v[kx], d[0]) : v[kx], d[1] ? shift(grid.ys, v[ky], d[1]) : v[ky]);
  });

  lab.onRenew(renew);
  lab.onCount(drawCut);
  new ResizeObserver(draw).observe(box);
  onThemeChange(draw);
  lock();
}
