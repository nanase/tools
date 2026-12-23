/** 平面の絵: 砲弾型の LED と、電池・抵抗器の回路。色と明るさは CSS の変数（--c 光・--c0 樹脂・--b 明るさ）で受ける */
import { COLORS, type ColorKey } from '@lib/num/colorcode';

/** 絵の表示範囲。上に光の出る余白を取る */
export const VIEW = { x: 0, y: -130, w: 400, h: 710 };
const BODY = 'M122 300V128A88 88 0 0 1 298 128V300Z';
const LOOP = 'M118 536H62V404H176V320M244 320V404H338V536H282';
const RED = '#c9493d',
  BLACK = '#3c444b';

const stops = (list: readonly (readonly [at: number, color: string, opacity?: number])[]): string =>
  list
    .map(([at, c, o]) => `<stop offset="${at}" stop-color="${c}"${o === undefined ? '' : ` stop-opacity="${o}"`}/>`)
    .join('');
const DEFS = `<defs>
<radialGradient id="ld-gl">${stops([
  [0, 'var(--c)', 0.95],
  [0.22, 'var(--c)', 0.5],
  [0.55, 'var(--c)', 0.14],
  [1, 'var(--c)', 0],
])}</radialGradient>
<radialGradient id="ld-hot">${stops([
  [0, '#fff'],
  [0.35, '#fff', 0.85],
  [1, 'var(--c)', 0],
])}</radialGradient>
<linearGradient id="ld-ep">${stops([
  [0, '#dfeaf2', 0.34],
  [0.14, '#b9cbd8', 0.12],
  [0.6, '#a9bccb', 0.07],
  [0.88, '#8ea3b3', 0.2],
  [1, '#d5e2ec', 0.36],
])}</linearGradient>
<linearGradient id="ld-mt">${stops([
  [0, '#8e989f'],
  [0.4, '#dfe5e8'],
  [1, '#7d878e'],
])}</linearGradient>
<clipPath id="ld-bd"><path d="${BODY}"/></clipPath>
</defs>`;

/** 抵抗器。色の並びは 4 本線 */
const resistor = (bands: readonly ColorKey[]): string =>
  `<g transform="translate(62 470)"><path d="M0 -44V44" stroke="#b9c1c6" stroke-width="3"/><path d="M-11 -28Q-14 -34 0 -34T11 -28L11 -20Q8 -16 8 -10V10Q8 16 11 20V28Q14 34 0 34T-11 28V20Q-8 16 -8 10V-10Q-8 -16 -11 -20Z" fill="#d9bd8d"/><path d="M4 -33Q14 -33 11 -20Q8 -16 8 -10V10Q8 16 11 20Q14 33 4 33Z" fill="#b89968"/>${[
    -24, -8, 3, 23,
  ]
    .map((y, i) => {
      const w = i % 3 ? 16 : 22;
      return `<rect x="${-w / 2}" y="${y - 3}" width="${w}" height="6" fill="${COLORS[bands[i]].fill}"/>`;
    })
    .join('')}</g>`;
/** 電池。順方向では + の端子が左を向く */
const battery = (forward: boolean): string =>
  `<g transform="translate(200 536)${forward ? '' : ' scale(-1 1)'}"><rect x="-82" y="-9" width="8" height="18" rx="2" fill="#c9ced2"/><rect x="-75" y="-26" width="150" height="52" rx="5" fill="#33393f"/><rect x="-75" y="-26" width="46" height="52" rx="5" fill="#d9893f"/><rect x="-40" y="-26" width="11" height="52" fill="#d9893f"/><rect x="-75" y="-26" width="150" height="14" rx="5" fill="#fff" opacity=".16"/><rect x="-75" y="10" width="150" height="16" rx="5" fill="#000" opacity=".28"/><rect x="75" y="-14" width="4" height="28" fill="#aeb5ba"/></g><g text-anchor="middle"><text x="${forward ? 144 : 256}" y="543">+</text><text x="${forward ? 254 : 146}" y="543">−</text></g>`;

export interface LampArt {
  bands: readonly ColorKey[] | null;
  forward: boolean;
  /** 透明な樹脂か */
  clear: boolean;
}
export function lampArt({ bands, forward, clear }: LampArt): string {
  const [a, b] = forward ? [RED, BLACK] : [BLACK, RED];
  return `<svg viewBox="${VIEW.x} ${VIEW.y} ${VIEW.w} ${VIEW.h}" aria-hidden="true">${DEFS}
<ellipse cx="210" cy="130" rx="205" ry="190" fill="url(#ld-gl)" style="opacity:calc(var(--b)*.4)"/>
<g fill="none" stroke-width="5" stroke-linejoin="round"><path d="${LOOP}" stroke="#5b656d"/><path d="M118 536H62V404H176" stroke="${a}"/><path d="M244 404H338V536H282" stroke="${b}"/></g>
<g class="ld-flow" fill="none" stroke="#ffe27a" stroke-linecap="round" stroke-linejoin="round"><path class="ld-run" d="${LOOP}" stroke-width="2.6" stroke-dasharray="1 15"/><path d="M92 421H134M127 415L135 421L127 427" stroke-width="2"/><text x="113" y="446" text-anchor="middle" stroke="none" style="fill:#ffe27a;font-size:16px;font-weight:500">電流</text></g>
${bands ? resistor(bands) : ''}${battery(forward)}
<path d="M168 400V262Q168 250 160 240L152 226V206H186V232L184 250V400Z" fill="url(#ld-mt)"/>
<path d="M236 400V270L200 236L182 206V178H238V206L252 240V400Z" fill="url(#ld-mt)"/>
<path d="M182 178H238L230 198H190Z" fill="#59636a"/><path d="M182 178L190 198H230L238 178" fill="none" stroke="#f1f5f7" stroke-width="1.6"/>
<rect x="200" y="186" width="20" height="11" fill="#8f9aa2"/><rect x="200" y="186" width="20" height="5" fill="var(--c)" style="opacity:calc(.25 + var(--b)*.75)"/>
<path d="M210 186C206 160 178 164 170 206" fill="none" stroke="#f0cf6a" stroke-width="1.8"/>
<g clip-path="url(#ld-bd)"><circle cx="210" cy="180" r="150" fill="url(#ld-gl)" style="opacity:calc(var(--b)*.6)"/></g>
<path d="${BODY}" fill="url(#ld-ep)"/>${clear ? '' : `<path d="${BODY}" fill="var(--c0)" opacity=".16"/>`}
<path d="M106 300H298V322H106Z" fill="var(--c0)" opacity=".18"/><path d="M106 300H298V322H106Z" fill="url(#ld-ep)"/><path d="M106 300H298" stroke="#e6eff5" stroke-opacity=".4"/>
<path d="M136 292V132A76 76 0 0 1 164 73" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="5" stroke-linecap="round"/>
<circle cx="210" cy="186" r="34" fill="url(#ld-hot)" style="opacity:var(--b)"/>
<g class="ld-smoke" fill="none" stroke="#aab2b7" stroke-width="4" stroke-linecap="round" opacity=".7">${[-22, 0, 22].map((d) => `<path d="M${210 + d} 30c-12 -11 12 -21 0 -36"/>`).join('')}</g>
<g class="ld-zoom" fill="none" stroke="#d6dde1" stroke-opacity=".8" stroke-width="1.3"><circle cx="210" cy="190" r="17"/><path d="M216 174L445 -130M216 206L445 580" stroke-dasharray="4 4" stroke-opacity=".45"/></g>
<text x="152" y="392" text-anchor="end">+</text><text x="262" y="392">−</text>
</svg>`;
}
