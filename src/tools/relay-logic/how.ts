/**
 * しくみの工程: [見出し, 小さな図（SVG）, 一言, 押すと動く図の 1 周の秒数]。
 * 押すと動く部品には rl-k-*（何が動くか）と rl-e-*（いつ動くか）を付ける（keyframes は style.css、決まりは styles/how.css）
 */
import { miniRelay } from './svg';

const fig = (s: string, vb = '0 0 160 72'): string =>
  `<svg class="ry-mini" viewBox="${vb}" aria-hidden="true">${s}</svg>`;
/** 押すと動く部品の class（先頭に空白を付ける）。e を省くと 0〜65% で動く */
const kc = (k: string, e = ''): string => ` rl-k-${k}${e ? ` rl-e-${e}` : ''}`;
/** (x, y) を軸に回す部品を包む */
const turn = (k: string, e: string, x: number, y: number, s: string): string =>
  `<g class="${kc(k, e).slice(1)}" style="transform-origin:${x}px ${y}px">${s}</g>`;
/** 接点の刃の動き: 回す g（rot）と刃の色（bk） */
interface Move {
  rot?: [string, string];
  bk?: [string, string];
}
/** 接点 1 個（左の端子 x、長さ 36）。closed なら刃を倒す。ov なら名前に上線（動作で開く接点） */
const contact = (x: number, y: number, closed: boolean, lb: string, ov = false, mv: Move = {}): string => {
  const blade = `<line x1="${x}" y1="${y}" x2="${x + 37}" y2="${y}" class="blade${closed ? ' on' : ''}${mv.bk ? kc(...mv.bk) : ''}" transform="rotate(${closed ? 0 : -24} ${x} ${y})"/>`;
  return `<circle cx="${x}" cy="${y}" r="2.6" class="dot"/><circle cx="${x + 36}" cy="${y}" r="2.6" class="dot"/>${mv.rot ? turn(...mv.rot, x, y, blade) : blade}${lb ? `<text x="${x + 18}" y="${y - 13}" class="hl${ov ? ' ov' : ''}" text-anchor="middle">${lb}</text>` : ''}`;
};
const lampM = (x: number, y: number, on: boolean, k = ''): string =>
  `<circle cx="${x}" cy="${y}" r="9" class="hlamp${on ? ' on' : ''}${k}"/><path d="M${x - 6} ${y - 6}L${x + 6} ${y + 6}M${x + 6} ${y - 6}L${x - 6} ${y + 6}" class="hlx"/>`;
const hw = (on: boolean, d: string, k = ''): string =>
  `<path d="${d}" class="hw${on ? ' on' : ''}${k}"${k.includes('rl-k-draw') ? ' pathLength="1"' : ''}/>`;
/** 動作した小さなリレー。押すと、コイルに電流が入ってから接極子が引き寄せられる */
const relayOn = (x: number, y: number): string =>
  miniRelay(x, y, '')
    .replace('class="mr"', 'class="mr on"')
    .replace(/class="(mcoil|mw)"/g, `class="$1${kc('coil', 'a')}"`)
    .replace(
      /(<g class="marm" transform=")rotate\(13 50 9\)(">)(.*?)(<\/g>)/,
      `$1rotate(0 50 9)$2${turn('arm', 'b', 50, 9, '$3')}$4`,
    );

export const HOW: readonly (readonly [string, string, string, number?])[] = [
  [
    'リレー',
    fig(
      `${hw(true, 'M8 60H40V52M96 30V60H152', kc('draw', 'a'))}${relayOn(40, 14)}${turn('shut', 'b', 100, 24, `<path d="M100 24L130 24" class="blade on${kc('blade', 'on')}"/>`)}<circle cx="100" cy="24" r="2.6" class="dot"/><circle cx="132" cy="24" r="2.6" class="dot"/><text x="64" y="12" class="hl" text-anchor="middle">コイル</text><text x="132" y="14" class="hl" text-anchor="middle">接点</text>`,
    ),
    'リレーはコイルの電流で接極子を引き寄せて接点を動かす部品です。',
    4,
  ],
  [
    '閉じる接点と開く接点',
    fig(
      `${hw(false, 'M6 22H40M76 22H96')}${contact(40, 22, true, 'A', false, { rot: ['shut', 'b'], bk: ['blade', 'on'] })}${lampM(108, 22, true, kc('lit', 'on'))}${hw(false, 'M6 56H40M76 56H96')}${contact(40, 56, false, 'A', true, { rot: ['open', 'b'], bk: ['cut', 'off'] })}${lampM(108, 56, false, kc('dim', 'off'))}<text x="150" y="26" class="hl" text-anchor="end">閉</text><text x="150" y="60" class="hl" text-anchor="end">開</text>`,
    ),
    '上線のない接点は動作で閉じ、名前に上線が付いた接点は動作で開きます。',
    4,
  ],
  [
    '直列',
    fig(
      `${hw(true, 'M8 40H10M46 40H70M106 40H128', kc('wire', 'on'))}${contact(10, 40, true, 'A', false, { rot: ['shut', 'a'], bk: ['blade', 'on'] })}${contact(70, 40, true, 'B', false, { rot: ['shut', 'b'], bk: ['blade', 'on'] })}${lampM(140, 40, true, kc('lit', 'on'))}`,
    ),
    '接点を直列につなぐと両方閉じたときだけ点灯する AND になります。',
    4.5,
  ],
  [
    '並列',
    fig(
      `${hw(true, 'M8 40H26V22H40M76 22H96V40H128', kc('wire', 'on'))}${hw(false, 'M26 40V58H40M76 58H96V40')}${contact(40, 22, true, 'A', false, { rot: ['shut', 'b'], bk: ['blade', 'on'] })}${contact(40, 58, false, '')}<text x="58" y="70" class="hl" text-anchor="middle">B</text>${lampM(140, 40, true, kc('lit', 'on'))}`,
    ),
    '接点を並列につなぐと、どちらかが閉じれば点灯する OR になります。',
    4,
  ],
  [
    '切り替えの接点',
    fig(
      `${hw(true, 'M8 38H40')}<circle cx="40" cy="38" r="3" class="dot"/>${turn('flip', 'b', 40, 38, '<line x1="40" y1="38" x2="100" y2="22" class="blade on"/>')}${hw(true, 'M104 20H150', kc('wire', 'on'))}${hw(false, 'M104 56H150', kc('cut', 'off'))}<circle cx="104" cy="20" r="3" class="dot"/><circle cx="104" cy="56" r="3" class="dot"/><text x="112" y="14" class="hl">A</text><text x="112" y="70" class="hl ov">A</text>`,
    ),
    'リレーが動作すると切り替えの接点で電流の行き先が下から上へ変わります。',
    4,
  ],
  [
    '線の入れ替え',
    fig(
      `${hw(false, 'M10 20H50L90 54H150', kc('draw'))}${hw(true, 'M10 54H50L90 20H150', kc('draw'))}<text x="70" y="70" class="hl" text-anchor="middle">B</text>`,
    ),
    'B が動作するたびに切り替えの接点 2 組で上下の線を入れ替えると XOR になります。',
    3.5,
  ],
  [
    '自己保持',
    fig(
      `${hw(true, 'M6 26H22M22 26H44M54 26H66M66 26H118M138 26H154')}${hw(true, 'M22 26V56H44M54 56H66V26', kc('draw', 'b'))}<path d="M44 17V35M54 17V35M44 47V65M54 47V65" class="hw"/><rect x="44" y="48" width="10" height="16" class="hfill${kc('fade', 'a')}"/><text x="49" y="12" class="hl" text-anchor="middle">セット</text><text x="49" y="44" class="hl" text-anchor="middle">R1</text>${lampM(128, 26, true)}<text x="128" y="12" class="hl" text-anchor="middle">R1</text>`,
    ),
    'セットを離した後も自分の接点を通る電流でリレーが入ったままになります。',
    4.5,
  ],
  [
    'インターロック',
    fig(
      `${hw(true, 'M10 22H40M60 22H150')}${hw(false, 'M10 52H40M60 52H150')}<path d="M44 12V32M56 12V32M44 42V62M56 42V62M38 62L62 42" class="hw"/><text x="50" y="9" class="hl" text-anchor="middle">R2</text><text x="50" y="72" class="hl" text-anchor="middle">R1</text><text x="146" y="16" class="hl" text-anchor="end">R1</text><text x="146" y="46" class="hl" text-anchor="end">R2</text>`,
    ),
    '相手の動作で開く接点を入れておくと、2 つのリレーは同時に入りません。',
  ],
  [
    'チャタリング',
    fig(
      `<path d="M22 20H152M22 56H152" class="hg"/><path d="M22 56H64V20H72V56H80V20H87V56H91V20H152" class="hw on${kc('draw')}" pathLength="1"/><text x="6" y="24" class="hl">閉</text><text x="6" y="60" class="hl">開</text>`,
    ),
    '閉じた直後の接点が跳ねて数回開いたり閉じたりします。',
    4,
  ],
];
