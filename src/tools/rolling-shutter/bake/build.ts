/** 場面の立体をまとめて作る。計算が重いので Worker（worker.ts）で動かす */
import type { Subject } from '../motion';
import { course, golfer } from './golf';
import { helicopter, pad } from './heli';
import { cells, MOTO_LABELS, STREET_LABELS, TRAIN_LABELS } from './labels';
import { ghost, type Mesh, mat, type Part, TEX } from './mesh';
import { motorcycle, motoWheel, track } from './moto';
import { apron, lightPlane, spinner } from './plane';
import { BIKE_Y, bicycle, bikeWheel, car, carWheel, street } from './street';
import { bogies, trainCar, trainFront, trainGround, trainWheel } from './train';
import { EYES } from './views';

/** 影だけを受ける地面 */
const catcher = (M: Mesh, x0: number, x1: number, y: number, z0: number, z1: number): Mesh => {
  M.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], mat('#000', 1, 0, TEX.shadow));
  return M;
};

const MAKE = {
  prop: () => ({ bg: lightPlane().add(apron()), spinner: spinner() }),
  train: () => {
    const at = cells(TRAIN_LABELS);
    return {
      bg: trainGround(),
      front: trainFront(at[1]),
      body: trainCar(at[0]),
      bogies: bogies(),
      wheel: trainWheel(),
    };
  },
  car: () => {
    const [cafe, drug, speed, park, time, menu] = cells(STREET_LABELS);
    return {
      bg: street({ cafe, drug, speed, park, time, menu }),
      body: catcher(car(), -4, 5, 0, -4, 2),
      wheel: carWheel(),
      bike: catcher(bicycle(), -2, 2.5, BIKE_Y, -2.4, 1.2),
      bikeWheel: bikeWheel(),
    };
  },
  golf: () => {
    const body = golfer(EYES.golf.body.o[1]);
    return { bg: course().add(ghost(body)), body };
  },
  moto: () => {
    const [num, ad] = cells(MOTO_LABELS);
    return { bg: track(ad), body: motorcycle(num), wheel: motoWheel() };
  },
  heli: () => {
    const body = helicopter();
    return { bg: pad().add(ghost(body)), body };
  },
} satisfies Record<Subject, () => Record<string, Mesh>>;

export type Parts<S extends Subject = Subject> = Record<keyof ReturnType<(typeof MAKE)[S]>, Part>;

export function build<S extends Subject>(s: S): Parts<S> {
  const m: Record<string, Mesh> = MAKE[s]();
  return Object.fromEntries(Object.entries(m).map(([k, v]) => [k, v.pack()])) as Parts<S>;
}
