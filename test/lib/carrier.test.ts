import { afterEach, expect, it, vi } from 'vitest';
import { electron, type G } from '../../src/lib/circuit/carrier';

afterEach(() => vi.unstubAllGlobals());

/** 何をしても落ちない 2D の描画先。drawImage に渡された絵を記録する */
const pen = (drawn: unknown[] = []): G =>
  new Proxy({} as G, {
    get: (_, k) => (k === 'drawImage' ? (cv: unknown) => drawn.push(cv) : () => ({ addColorStop: () => {} })),
    set: () => true,
  });

it('粒の絵は使い回し、GPU の描画が止まって消えたときだけ描き直す', () => {
  const made: EventTarget[] = [];
  vi.stubGlobal('document', {
    createElement: () => {
      const cv = Object.assign(new EventTarget(), { width: 0, height: 0, getContext: () => pen() });
      made.push(cv);
      return cv;
    },
  });
  const drawn: unknown[] = [],
    g = pen(drawn);
  electron(g, 0, 0, 5);
  electron(g, 9, 9, 5);
  expect(made).toHaveLength(1);
  made[0].dispatchEvent(new Event('contextlost'));
  electron(g, 0, 0, 5);
  electron(g, 9, 9, 5);
  expect(made).toHaveLength(2);
  expect(drawn).toEqual([made[0], made[0], made[1], made[1]]);
});
