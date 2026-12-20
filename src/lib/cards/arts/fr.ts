import { hn, mod, P, pl, r1, TAU } from '../draw';

export const loop = 6;

/* FM ラジオ: 送信塔の電波が山を越えて届く。塔を見通せる山頂ではラジオがきれいに鳴り、山の裏へ下りて陰に入ると
     音が雑音に埋もれて乱れる。波面は 1 秒に 1 つずつ出て、山の陰では薄くなる（6 秒で 1 周） */
const TX: [number, number] = [15, 9],
  PK: [number, number] = [62, 20],
  GY = 43;
const land = (x: number): number => {
  const u = Math.abs(x - PK[0]) / 28;
  return u >= 1 ? GY : GY - ((GY - PK[1]) * (1 + Math.cos(Math.PI * u))) / 2;
};
/** 塔の先と山頂を結ぶ線より下で、山より右なら陰 */
const shade = (x: number, y: number): boolean =>
  x > PK[0] && y > PK[1] + ((PK[1] - TX[1]) / (PK[0] - TX[0])) * (x - PK[0]);
export function art(t: number): string {
  /* ラジオは山頂から右のふもとへ下り、また登る */
  const u = (1 - Math.cos((TAU * t) / 6)) / 2,
    rx = PK[0] + 36 * u,
    ry = land(rx),
    /* アンテナの先が陰に入っているか */
    off = shade(rx - 8, ry - 14);
  let lit = '',
    dim = '';
  for (let k = 0; k < 9; k++) {
    const r = 7 + (k + mod(t + 0.35, 1)) * 12;
    let run: [number, number][] = [],
      was = false;
    const flush = (): void => {
      if (run.length > 3) {
        if (was) dim += pl(run);
        else lit += pl(run);
      }
      run = [];
    };
    for (let i = 0; i <= 90; i++) {
      const th = -1.35 + (2.85 * i) / 90,
        x = TX[0] + r * Math.cos(th),
        y = TX[1] + r * Math.sin(th);
      if (
        x > 117 ||
        y < 3 ||
        y > land(x) - 1.5 ||
        (y > TX[1] && x < TX[0] + 2 + (y - TX[1]) * 0.15) ||
        (x > rx - 11 && x < rx + 18 && y > (ry < 30 ? 0 : ry - 17))
      ) {
        flush();
        continue;
      }
      const s = shade(x, y);
      if (s !== was) flush();
      was = s;
      run.push([x, y]);
    }
    flush();
  }
  let s = P('b', lit) + P('b t', dim, ' opacity=".5"');
  s += P(
    'c',
    `M3 ${GY}H34${pl(Array.from({ length: 29 }, (_, i) => [34 + i * 2, land(34 + i * 2)])).replace('M', 'L')}H117`,
  );
  s +=
    P('c', `M10 ${GY}L15 ${TX[1]}L20 ${GY}`) +
    P('c t', 'M13.2 20H16.8M12 28H18M11 35H19M13.2 20L18 28L11 35M16.8 20L12 28L19 35');
  s += P('hd', `M${r1(rx - 7.5)} ${r1(ry - 9.5)}h15v9h-15Z`);
  s += P('c', `M${r1(rx - 6.5)} ${r1(ry - 8.5)}h13v8h-13ZM${r1(rx - 4.5)} ${r1(ry - 8.5)}l-3 -5.5`);
  s += `<circle class="${off ? 'fc' : 'ka'}" cx="${r1(rx + 2.5)}" cy="${r1(ry - 4.5)}" r="2.2"/>`;
  /* ラジオから出る音の弧。陰では雑音でぎざぎざになる（12 コマ/秒） */
  const f = mod(Math.floor(t * 12 + 1e-9), 72);
  for (const j of [0, 1]) {
    const h = 3 + j * 2,
      p: [number, number][] = [];
    for (let i = 0; i <= 8; i++) {
      const v = i / 4 - 1;
      p.push([
        rx + 10 + j * 3.4 + 1.6 * (1 - v * v) + (off ? 3 * (hn(i + j * 17 + f * 31) - 0.5) : 0),
        ry - 5.5 + h * v,
      ]);
    }
    s += P('a', pl(p));
  }
  return s;
}
