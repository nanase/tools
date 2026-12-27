/** 場面ごとの見る向き。立体を作る側（build.ts）と焼く側（art.ts）の両方が使う */
import { HELI } from '../motion';
import type { Eye } from './gl';

/**
 * 目の高さから見る場面（電車・ゴルフ・モトクロス）は、題材を平行投影で描き、背景だけに遠近を付ける。
 * 斜め上から見る場面（プロペラ・自動車・ヘリコプター）は、背景も平行に写す
 */
const level = (height: number, dist: number): { body: Eye; far: Eye } => {
  const o = [0, -height / dist] as const;
  return { body: { o }, far: { o, k: 1 / dist } };
};
const above = (x: number, y: number): { body: Eye; far: Eye } => {
  const o = [x, y] as const;
  return { body: { o }, far: { o } };
};
export const EYES = {
  prop: above(0.2, -0.16),
  train: level(4.1, 24),
  car: above(-0.3, -0.42),
  golf: level(1.3, 7),
  moto: level(2.1, 15),
  heli: above(-0.26, -HELI.squash),
} as const;
