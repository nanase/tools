/** 球の塗り。明るい所の中心は fx・fy */
const ball = (id: string, a: string, b: string, c: string, fx = 0.36, fy = 0.34) =>
  `<radialGradient id="${id}" cx="${fx}" cy="${fy}" r=".78"><stop offset="0" stop-color="${a}"/><stop offset=".5" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></radialGradient>`;
const VE = (id: string, fx?: number, fy?: number) => ball(id, '#fbf0cf', '#dcbf7e', '#7d6234', fx, fy);
const EA = (id: string, fx?: number, fy?: number) => ball(id, '#8fc6f6', '#2f74bd', '#143a6c', fx, fy);
const MA = (id: string) => ball(id, '#f5a27c', '#c4552f', '#6a2412');
const SUN = (id: string) =>
  `<radialGradient id="${id}"><stop offset="0" stop-color="#fff0c0"/><stop offset=".6" stop-color="#ffc857"/><stop offset="1" stop-color="#ee9526"/></radialGradient>`;
const GLOW = (id: string) =>
  `<radialGradient id="${id}"><stop offset="0" stop-color="#ffb93c" stop-opacity=".85"/><stop offset=".45" stop-color="#ffa52e" stop-opacity=".42"/><stop offset="1" stop-color="#ff9a20" stop-opacity="0"/></radialGradient>`;
/** 半径 r の地球の陸と雲 */
const land = (x: number, y: number, r: number) =>
  `<g transform="translate(${x} ${y}) scale(${r / 10})"><path fill="#7fa765" d="M-6-5q4-3 6 0-1 3-3 3-1 3-3 1zM1 1q4-2 6 1-1 4-4 5-2-2-2-6z"/><path fill="none" stroke="#fff" stroke-opacity=".75" stroke-width="1.3" d="M-7 2q4 2 7 0M0-6q4 1 6 3"/></g>`;

/**
 * しくみの工程（図は viewBox 0 0 200 100 の SVG の中身）。押すと動く部品には ss-k-* を付ける
 * （動きは style.css の keyframes、決まりは styles/how.css）。anim は動きの 1 周の秒数
 */
export const STEPS: readonly { h: string; svg: string; p: string; anim: number }[] = [
  {
    h: '視直径',
    svg: `<defs>${VE('ss-g1v')}${EA('ss-g1e')}<linearGradient id="ss-g1c" x1="0" x2="1"><stop offset="0" stop-color="#ffd98a" stop-opacity=".62"/><stop offset="1" stop-color="#ffd98a" stop-opacity=".12"/></linearGradient></defs>
<path class="ss-k-late" d="M28 50 L158 22 L158 78Z" fill="url(#ss-g1c)"/><path class="a ss-k-ray" pathLength="1" d="M28 50 L158 22"/><path class="a ss-k-ray" pathLength="1" d="M28 50 L158 78"/><path class="a ss-k-late" d="M61.6 42.8 A34.4 34.4 0 0 1 61.6 57.2"/>
<circle cx="160" cy="50" r="28.5" fill="url(#ss-g1v)"/><circle cx="24" cy="50" r="10" fill="url(#ss-g1e)"/>${land(24, 50, 10)}<text class="ss-k-late" style="fill:var(--ink)" x="90" y="54" text-anchor="middle">角度</text>`,
    p: '地球から惑星の両端を見たときの角度を視直径といいます。',
    anim: 3.5,
  },
  {
    h: '近いと大きい',
    svg: `<defs>${VE('ss-g2v')}</defs>
<circle cx="40" cy="46" r="6" fill="url(#ss-g2v)"/><circle class="ss-k-near" cx="130" cy="44" r="36" fill="url(#ss-g2v)"/><text x="40" y="76" text-anchor="middle">遠い</text><text class="ss-k-late" x="130" y="95" text-anchor="middle">近い</text>`,
    p: '金星が地球に最も近いときの視直径は、最も遠いときの約 6 倍です。',
    anim: 4,
  },
  {
    h: '太陽の向きだけ光る',
    svg: `<defs>${SUN('ss-g3s')}${GLOW('ss-g3g')}${EA('ss-g3e', 0.72, 0.5)}<radialGradient id="ss-g3d" cx=".7" cy=".45" r=".8"><stop offset="0" stop-color="#5a5446"/><stop offset="1" stop-color="#2c2a28"/></radialGradient><linearGradient id="ss-g3l" x1="0" x2="1"><stop offset="0" stop-color="#b99657"/><stop offset=".6" stop-color="#f3dfa9"/><stop offset="1" stop-color="#fdf3d4"/></linearGradient></defs>
<circle cx="172" cy="46" r="28" fill="url(#ss-g3g)"/><circle cx="172" cy="46" r="13" fill="url(#ss-g3s)"/><circle cx="106" cy="46" r="21" fill="url(#ss-g3d)"/><path fill="url(#ss-g3l)" d="M106 25A21 21 0 0 1 106 67Z"/>
<path d="M22 72L16 36M32 74L50 42" fill="none" stroke="var(--ink-3)" stroke-width="1"/><circle cx="34" cy="26" r="20" fill="#0a0e16" stroke="var(--ink-3)" stroke-width="1.2"/><circle cx="34" cy="26" r="15" fill="#2b2a2a"/><path class="ss-k-lit" fill="#f6e4b2" d="M34 11A15 15 0 0 1 34 41A11 15 0 0 0 34 11Z"/>
<circle cx="26" cy="80" r="9" fill="url(#ss-g3e)"/>${land(26, 80, 9)}<g class="ss-k-beam"><path class="a" d="M155 46H140"/><path class="ah" d="M133 46l8-4v8z"/></g>`,
    p: '金星が地球に近づくほど、太陽に照らされた部分は細い三日月の形に見えます。',
    anim: 4,
  },
  {
    h: '太陽の近くは見えない',
    svg: `<defs>${SUN('ss-g4s')}${GLOW('ss-g4g')}${VE('ss-g4v')}${MA('ss-g4m')}</defs>
<circle cx="70" cy="46" r="46" fill="url(#ss-g4g)" class="ss-k-glow"/><circle cx="70" cy="46" r="15" fill="url(#ss-g4s)"/><circle cx="97" cy="58" r="6" fill="url(#ss-g4v)" opacity=".62"/><circle cx="168" cy="58" r="9" fill="url(#ss-g4m)"/><path d="M162 54q5 3 11 1M163 62q4-2 8 1" fill="none" stroke="#7c2f18" stroke-opacity=".6" stroke-width="1.6"/><text class="ss-k-late" x="106" y="82" text-anchor="middle">見えない</text><text x="168" y="82" text-anchor="middle">見える</text>`,
    p: '地球から見て太陽に近い惑星は、太陽の光に紛れて見えなくなります。',
    anim: 4,
  },
];
