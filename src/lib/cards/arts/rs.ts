import { mod, P, pl, TAU } from '../draw';

export const loop = 3;

/* ローリングシャッター: 正面から見た飛行機。上の行から順に読むので、下の行ほど羽が進んだ角度で写り、
   3 枚の羽が別々の形に曲がる。1 枚を読む間に約 0.3 回転する速さ */
const CX = 60,
  CY = 25,
  W = 0.044;
/** 羽の輪郭: [中心からの距離, 羽の中心線からのずれ] */
const BLADE: [number, number][] = (() => {
  const up: [number, number][] = [],
    dn: [number, number][] = [];
  for (const u of [0, 0.12, 0.24, 0.36, 0.48, 0.6, 0.72, 0.83, 0.92, 0.97, 1]) {
    /* 先を丸める */
    const w = (1.4 + 1.9 * Math.sin(Math.PI * (0.15 + 0.6 * u))) * Math.sqrt(1 - Math.max(0, (u - 0.8) / 0.2) ** 2);
    up.push([2 + 18.5 * u, w]);
    dn.unshift([2 + 18.5 * u, -w]);
  }
  return [...up, ...dn];
})();
/** 角度 a の羽の点が写る位置。行を読む時刻で角度が変わるので、行 y を二分法で求める */
function seen(rho: number, w: number, a: number): [number, number] {
  let lo = -23,
    hi = 23;
  for (let i = 0; i < 16; i++) {
    const m = (lo + hi) / 2,
      q = a + W * m;
    if (m + rho * Math.sin(q) + w * Math.cos(q) < 0) lo = m;
    else hi = m;
  }
  const y = (lo + hi) / 2,
    q = a + W * y;
  return [CX + rho * Math.cos(q) - w * Math.sin(q), CY + y];
}
const PLANE =
  P('fs', 'M50 21L6 17.5Q3.5 19 6 20.5L50 28ZM70 21L114 17.5Q116.5 19 114 20.5L70 28Z') +
  P('c', 'M52 33L44 40M68 33L76 40') +
  P('fc', 'M41 37.5h4.5v8h-4.5ZM74.5 37.5h4.5v8h-4.5Z') +
  P('fb', 'M50 20Q51 8.5 60 8.5Q69 8.5 70 20Z', ' fill-opacity=".55"') +
  `<circle class="fs" cx="${CX}" cy="${CY}" r="11"/>`;

export function art(t: number): string {
  const a = 0.35 + (mod(t, loop) / loop) * (TAU / 3);
  let d = '';
  for (let k = 0; k < 3; k++) d += `${pl(BLADE.map(([r, w]) => seen(r, w, a + (k * TAU) / 3)))}Z`;
  return (
    PLANE +
    P('fa', d) +
    `<circle class="fs" cx="${CX}" cy="${CY}" r="3.2"/>` +
    P('b', 'M4 10V3H13M107 3H116V10M116 38V45H107M13 45H4V38')
  );
}
