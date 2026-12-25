const TAU = 2 * Math.PI;
const r = (v: number): number => Math.round(v * 100) / 100;
const P = (c: string, d: string, ex = ''): string => `<path class="${c}" d="${d}"${ex}/>`;
const skin = (d: string): string => P('hd', d) + P('ka', d, ' fill-opacity=".45"');

export const loop = 3.2;

/** 右手の甲。親指、人差し指、中指、薬指、小指の順に描く。ページのしくみの図でも使う */
export const hand = `M24 28
  C28.5 23.8 28 19.2 31 15
  L36.3 6.8 C39 3.2 43 5.7 41 9.7
  L38.6 14.8 Q37.7 16.6 40 15.5
  L45 12.8 Q46.5 12 48.4 11.5
  L54 10 Q55.6 9.6 57.3 10.1
  L62.6 12 C65.8 13.3 64.8 16.9 61.4 16.2
  L55.6 14.6 L49.6 16.6 Q48.4 17.1 49.8 17.2
  L56.8 17.6 Q58.3 17.6 59.8 18.3
  L65.3 21 C68.6 22.7 66.3 26.1 63.5 25
  L56.8 22.4 L49.6 22.4 Q48.3 22.4 49.6 22.9
  L54.2 24.5 Q55.5 24.9 56.7 25.8
  L60.5 28.7 C63 30.8 60.6 33.8 58 32.2
  L52.6 28.9 L46.4 27.2 Q45.3 27 46.2 27.8
  L52 33 C54.3 35.1 51.9 37.8 49.5 36.3
  L44 32.5 Q40.5 30.6 37.5 32.9
  L30 37 Z`;

const sleeve = 'M13 34L24 26L32 37L21 45Z';
const arm = P('c', hand) + skin(hand) + P('hd', sleeve) + P('fc', sleeve, ' fill-opacity=".55"') + P('c', sleeve);

const box = 'M70 34H105V45H70Z';
const theremin =
  P('c', 'M105 37C111 32.5 117.5 34.6 117.5 38.6S111 45 105 41.4') +
  P('hd', box) +
  P('fa', box, ' fill-opacity=".4"') +
  P('c', box) +
  P('c w', 'M78 34V4') +
  P('fs t', 'M75 34v-2.5h6V34Z') +
  '<circle class="fs t" cx="90" cy="39.5" r="2"/>' +
  '<circle class="fs t" cx="98" cy="39.5" r="2"/>';

export function art(t: number): string {
  const phase = TAU * ((t % loop) / loop);
  const u = (1 - Math.cos(phase + TAU / 3)) / 2;
  const dx = r(18 * (u - 0.75));
  const x = 63 + dx;

  /* 指先に集まる電気の力線 */
  let field = '';
  for (let i = -1; i <= 1; i++) {
    const y = 18 + 10 * i;
    field += P('b t', `M78 ${y} Q${r((78 + x) / 2)} ${y} ${r(x)} ${20 + 5 * i}`, ` opacity="${r(0.45 + 0.55 * u)}"`);
  }

  /* 手が近づくほど波を細かくする */
  const cycles = 1.4 + 2.3 * u * u;
  const wave = Array.from({ length: 97 }, (_, i) => {
    const f = i / 96;
    const y = 17 - 7 * Math.min(1, 8 * f) * Math.sin(TAU * cycles * f - 3 * phase);
    return `${i ? 'L' : 'M'}${r(85 + 32 * f)} ${r(y)}`;
  }).join('');

  return `${field}${P('a', wave)}${theremin}<g transform="translate(${dx} 0)" stroke-linejoin="round">${arm}</g>`;
}
