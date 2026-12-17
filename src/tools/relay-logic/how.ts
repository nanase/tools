/**
 * しくみの工程: [見出し, 小さな図（SVG）, 一言, 押すと動く図の 1 周の秒数]。橙は電流の流れている道、灰は流れていない道。
 * 押すと動く部品には rl-k-*（何が動くか）と rl-e-*（いつ動くか）を付ける（keyframes は style.css、決まりは styles/how.css）
 */
import { miniRelay } from './svg';

const fig = (s: string, vb = '0 0 160 72'): string =>
  `<svg class="ry-mini" viewBox="${vb}" aria-hidden="true">${s}</svg>`;
/** 押すと動く部品の class（先頭に空白を付ける）。e を省くと 0〜65% で動く */
const kc = (k: string, e = ''): string => ` rl-k-${k}${e ? ` rl-e-${e}` : ''}`;
/** (x, y) を軸に回す・伸ばす部品を包む */
const turn = (k: string, e: string, x: number, y: number, s: string): string =>
  `<g class="${kc(k, e).slice(1)}" style="transform-origin:${x}px ${y}px">${s}</g>`;
/** 接点の刃の動き: 回す g（rot）と刃の色（bk）。ly は名前の線からの高さ（開いた刃と名前を離すときは 16） */
interface Move {
  rot?: [string, string];
  bk?: [string, string];
  ly?: number;
}
/** 接点 1 個（左の端子 x、長さ 36）。closed なら刃を倒す。ov なら名前に上線（動作で開く接点） */
const contact = (x: number, y: number, closed: boolean, lb: string, ov = false, mv: Move = {}, on = closed): string => {
  const blade = `<line x1="${x}" y1="${y}" x2="${x + 37}" y2="${y}" class="blade${on ? ' on' : ''}${mv.bk ? kc(...mv.bk) : ''}" transform="rotate(${closed ? 0 : -24} ${x} ${y})"/>`;
  return `<circle cx="${x}" cy="${y}" r="2.6" class="dot"/><circle cx="${x + 36}" cy="${y}" r="2.6" class="dot"/>${mv.rot ? turn(...mv.rot, x, y, blade) : blade}${lb ? `<text x="${x + 18}" y="${y - (mv.ly ?? 13)}" class="hl${ov ? ' ov' : ''}" text-anchor="middle">${lb}</text>` : ''}`;
};
const lampM = (x: number, y: number, on: boolean, k = ''): string =>
  `<circle cx="${x}" cy="${y}" r="9" class="hlamp${on ? ' on' : ''}${k}"/><path d="M${x - 6} ${y - 6}L${x + 6} ${y + 6}M${x + 6} ${y - 6}L${x - 6} ${y + 6}" class="hlx"/>`;
/** リレーのコイルの記号（左端 x、線の高さ y、幅 30） */
const coilM = (x: number, y: number, on: boolean, lb: string, k = ''): string =>
  `<rect x="${x}" y="${y - 10}" width="30" height="20" rx="2" class="rl-coil${on ? ' on' : ''}${k}"/><text x="${x + 15}" y="${y + 4}" class="hl" text-anchor="middle">${lb}</text>`;
const hw = (on: boolean, d: string, k = ''): string =>
  `<path d="${d}" class="hw${on ? ' on' : ''}${k}"${k.includes('rl-k-draw') ? ' pathLength="1"' : ''}/>`;
/** 線のつながる点 */
const jn = (x: number, y: number): string => `<circle cx="${x}" cy="${y}" r="2.2" class="dot"/>`;
/** 動作した小さなリレー。押すと、コイルに電流が入ってから接極子が引き寄せられる */
const relayOn = (x: number, y: number): string =>
  miniRelay(x, y, '')
    .replace('class="mr"', 'class="mr on"')
    .replace(/class="(mcoil|mw)"/g, `class="$1${kc('coil', 'a')}"`)
    .replace(
      /(<g class="marm" transform=")rotate\(13 50 9\)(">)(.*?)(<\/g>)/,
      `$1rotate(0 50 9)$2${turn('arm', 'b', 50, 9, '$3')}$4`,
    );
/** 線の入れ替えの切り替えの接点（共通の端子 (40, y)、端子は右の上下 9）。up なら刃が上の端子へ */
const swap = (y: number, up: boolean, on: boolean): string =>
  `${turn(up ? 'swup' : 'swdn', 'b', 40, y, `<line x1="40" y1="${y}" x2="90" y2="${y + (up ? -9 : 9)}" class="blade${on ? ' on' : ''}"/>`)}<circle cx="40" cy="${y}" r="2.6" class="dot"/><circle cx="90" cy="${y - 9}" r="2.6" class="dot"/><circle cx="90" cy="${y + 9}" r="2.6" class="dot"/>`;

export const HOW: readonly (readonly [string, string, string, number?])[] = [
  [
    'リレー',
    fig(
      `${hw(true, 'M8 36H46M46 46H8', kc('draw', 'a'))}${hw(true, 'M100 24V60H152M132 24H152', kc('wire', 's65'))}${relayOn(40, 14)}${turn('shut', 'b', 100, 24, `<path d="M100 24L130 24" class="blade on${kc('blade', 's65')}"/>`)}<circle cx="100" cy="24" r="2.6" class="dot"/><circle cx="132" cy="24" r="2.6" class="dot"/><text x="26" y="27" class="hl" text-anchor="middle">コイル</text><text x="78" y="10" class="hl" text-anchor="middle">接極子</text><text x="126" y="45" class="hl" text-anchor="middle">接点</text>`,
    ),
    'リレーはコイルの電流で接極子を引き寄せて接点を動かす部品です。',
    4,
  ],
  [
    '閉じる接点と開く接点',
    fig(
      `${hw(true, 'M6 25H40M76 25H96', kc('wire', 's65'))}${contact(40, 25, true, 'A', false, { rot: ['shut', 'b'], bk: ['blade', 's65'], ly: 16 })}${lampM(108, 25, true, kc('lit', 's65'))}${hw(false, 'M6 59H40M76 59H96', kc('cut', 's30'))}${contact(40, 59, false, 'A', true, { rot: ['open', 'b'], bk: ['cut', 's30'], ly: 16 })}${lampM(108, 59, false, kc('dim', 's30'))}<text x="157" y="21" class="hl" text-anchor="end">動作で</text><text x="157" y="34" class="hl" text-anchor="end">閉じる</text><text x="157" y="55" class="hl" text-anchor="end">動作で</text><text x="157" y="68" class="hl" text-anchor="end">開く</text>`,
    ),
    '上線のない接点は動作で閉じ、名前に上線が付いた接点は動作で開きます。',
    4,
  ],
  [
    '直列',
    fig(
      `${hw(true, 'M8 40H10M46 40H70M106 40H128', kc('wire', 's65'))}${contact(10, 40, true, 'A', false, { rot: ['shut', 'a'], bk: ['blade', 's65'] })}${contact(70, 40, true, 'B', false, { rot: ['shut', 'b'], bk: ['blade', 's65'] })}${lampM(140, 40, true, kc('lit', 's65'))}`,
    ),
    '接点を直列につなぐと両方閉じたときだけ点灯する AND になります。',
    4.5,
  ],
  [
    '並列',
    fig(
      `${hw(true, 'M8 40H26V22H40M76 22H96V40H128', kc('wire', 's65'))}${hw(false, 'M26 40V58H40M76 58H96V40')}${contact(40, 22, true, 'A', false, { rot: ['shut', 'b'], bk: ['blade', 's65'] })}${contact(40, 58, false, '')}<text x="58" y="69" class="hl" text-anchor="middle">B</text>${lampM(140, 40, true, kc('lit', 's65'))}`,
    ),
    '接点を並列につなぐと、どちらかが閉じれば点灯する OR になります。',
    4,
  ],
  [
    '切り替えの接点',
    fig(
      `${hw(true, 'M8 38H40')}<circle cx="40" cy="38" r="3" class="dot"/>${turn('flip', 'b', 40, 38, '<line x1="40" y1="38" x2="100" y2="22" class="blade on"/>')}${hw(true, 'M104 20H150', kc('wire', 's65'))}${hw(false, 'M104 56H150', kc('cut', 's30'))}<circle cx="104" cy="20" r="3" class="dot"/><circle cx="104" cy="56" r="3" class="dot"/><text x="112" y="14" class="hl">A</text><text x="112" y="69" class="hl ov">A</text>`,
    ),
    'リレーが動作すると切り替えの接点で電流の行き先が下から上へ変わります。',
    4,
  ],
  [
    '線の入れ替え',
    fig(
      /* 入力は A の切り替えの接点の 2 本（A が 0 なので下の線に電流）。B が動作すると上下の線が入れ替わり、下の線の電流が上の出力へ出る */
      `${hw(false, 'M14 20H40')}${hw(true, 'M14 52H40')}${hw(false, 'M90 11H104M90 29H116V61')}${hw(true, 'M90 43H104V11H128', kc('wire', 's65'))}${hw(false, 'M90 61H116', kc('cut', 's30'))}${swap(20, false, false)}${swap(52, true, true)}${jn(104, 11)}${jn(116, 61)}${turn('link', 'b', 65, 36, '<path d="M65 24.5V47.5" class="rl-lk"/>')}<text x="4" y="24" class="hl">A</text><text x="4" y="56" class="hl ov">A</text><text x="60" y="40" class="hl" text-anchor="end">B</text><text x="131" y="15" class="hl">出力</text>`,
    ),
    'B が動作すると切り替えの接点 2 組が上下の線を入れ替え、出力は A と B の XOR になります。',
    4,
  ],
  [
    '自己保持',
    fig(
      /* 始まりはセットを押して閉じた姿。R1 の接点が閉じて回り道に電流が流れ、セットが離れて開いても R1 は入ったまま */
      `${hw(true, 'M6 26H22M94 26H108M138 26H154')}${hw(false, 'M22 26H40M76 26H94', kc('cut', 's40'))}${hw(true, 'M22 26V56H40M76 56H94V26', kc('wire', 's30'))}${contact(40, 26, false, '', false, { rot: ['open', 'c'], bk: ['cut', 's40'] })}${contact(40, 56, true, 'R1', false, { rot: ['shut', 'a'], bk: ['blade', 's30'], ly: 16 })}${jn(22, 26)}${jn(94, 26)}<text x="42" y="11" class="hl" text-anchor="middle">セット</text>${coilM(108, 26, true, 'R1')}`,
    ),
    'セットを離した後も自分の接点を通る電流でリレーが入ったままになります。',
    4.5,
  ],
  [
    'インターロック',
    fig(
      /* R1 が入ると、R2 の段にある R1 の動作で開く接点が開き、R2 は入れない */
      `${hw(true, 'M10 27H40M76 27H108M138 27H152', kc('wire', 's15'))}${contact(40, 27, true, 'R2', true, { bk: ['blade', 's15'], ly: 16 })}${coilM(108, 27, true, 'R1', kc('coil', 's15'))}${hw(false, 'M10 59H40M76 59H108M138 59H152')}${contact(40, 59, false, 'R1', true, { rot: ['open', 'b'], ly: 16 })}${coilM(108, 59, false, 'R2')}`,
    ),
    '相手の動作で開く接点を入れておくと、2 つのリレーは同時に入りません。',
    4,
  ],
  [
    'チャタリング',
    fig(
      `<path d="M22 20H152M22 56H152" class="rl-hg"/><path d="M22 56H64V20H72V56H80V20H87V56H91V20H152" class="hw on${kc('draw', 'wave')}" pathLength="1"/><text x="6" y="24" class="hl">閉</text><text x="6" y="60" class="hl">開</text>`,
    ),
    '閉じた直後の接点が跳ねて数回開いたり閉じたりします。',
    4,
  ],
];
