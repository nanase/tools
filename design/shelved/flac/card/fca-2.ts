import { fx, P } from '../draw';

export const loop = 5;

/* FLAC: 波が真ん中の小さな箱で細かく縮み、右へ同じ形のまま出てくる */
const TAU = 2 * Math.PI,
  gate = (x: number): number => 1 / (1 + Math.exp((Math.abs(x - 60) - 15) / 1.6)),
  /** 箱の中ほど詰まった目盛り */
  U: number[] = [0];
for (let i = 1; i <= 480; i++) U.push(U[i - 1] + (0.25 * (1 + 3.2 * gate(i / 4))) / 36);
const shape = (p: number): number => 0.72 * Math.sin(p) + 0.42 * Math.sin(2 * p + 0.9);
export function art(t: number): string {
  const y = (x: number): number => 24 - 17 * (1 - 0.62 * gate(x)) * shape(TAU * (U[Math.round(x * 4)] - (t / loop) * 2 + 0.1));
  return (
    P('b w', fx(y, 3, 43, 80)) +
    P('b w', fx(y, 77, 117, 80)) +
    P('hd', 'M47 12.500H73V35.500H47Z') +
    P('fa', 'M47 12.500H73V35.500H47Z', ' fill-opacity=".16"') +
    P('a', fx(y, 47.5, 72.5, 100)) +
    P('a w', 'M49 11.500H71A3 3 0 0 1 74 14.500V33.500A3 3 0 0 1 71 36.500H49A3 3 0 0 1 46 33.500V14.500A3 3 0 0 1 49 11.500Z')
  );
}
