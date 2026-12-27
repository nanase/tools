/** テスタ・2 本の棒・棒を置ける所の輪の絵 */
import { f1, type Pt } from '@lib/gfx/iso';
import type { Terminal } from './circuit';
import type { Sheet } from './sheet';

/** 広い画面でのテスタの左上の位置と、棒のコードを差す所 */
const METER: Pt = [998, 26];
export const JACK = { red: [METER[0] + 32, METER[1] + 125], black: [METER[0] + 68, METER[1] + 125] } as const;

/** テスタの本体。狭い画面には置く場所がないので、値は図の下に出す */
export function meterArt(sh: Sheet): string {
  const [x, y] = METER,
    ticks = Array.from({ length: 9 }, (_, i) => {
      const a = -2.6 + i * 0.52,
        [u, v] = [Math.sin(a), -Math.cos(a)];
      return `M${f1(50 + 24 * u)} ${f1(84 + 24 * v)}l${f1(3 * u)} ${f1(3 * v)}`;
    }).join('');
  return (
    `<g transform="translate(${x} ${y})"><rect x="4" y="5" width="104" height="150" rx="13" class="shg"/><rect width="104" height="150" rx="13" class="yl ft"/><path class="yl fx" d="M94 1.5Q104 3 104 13V137Q104 150 91 150H88Q94 146 94 137z"/><rect x="8" y="8" width="84" height="134" rx="7" class="dk fx"/>` +
    '<rect x="13" y="15" width="74" height="34" rx="3" class="lcd"/><g font-weight="700" text-anchor="end" fill="var(--lcdt)"><text data-meter x="74" y="39" font-size="20"></text><text x="84" y="39" font-size="10">V</text></g>' +
    `<circle cx="50" cy="84" r="20" class="mt fx"/><circle cx="50" cy="84" r="14" class="mt ft"/><path class="ov-ln" d="M50 84L41 73" stroke="var(--ho)" stroke-width="4"/><path class="ov-ln" d="${ticks}" stroke="var(--po-t)" stroke-width="1.6"/>` +
    '<circle cx="32" cy="125" r="6" class="b1"/><circle cx="32" cy="125" r="2.5" class="ho"/><circle cx="68" cy="125" r="6" class="ho"/><circle cx="68" cy="125" r="6" fill="none" stroke="var(--po-t)" stroke-width="1.4"/></g>' +
    sh.label([x - 12, y + 22], 'テスタ', { anchor: 'end', bold: true, halo: 'var(--gr)' }) +
    sh.label([x - 12, y + 40], 'テスト棒をドラッグ', { anchor: 'end', halo: 'var(--gr)' })
  );
}

export type ProbeKey = 'red' | 'black';
export const PROBES: readonly ProbeKey[] = ['red', 'black'];
/** 棒を傾ける向き。赤は右、黒は左 */
export const sideOf = (k: ProbeKey): 1 | -1 => (k === 'red' ? 1 : -1);

/** 2 本の棒とコード。位置は probes.ts が決める */
export function probesArt(narrow: boolean, hint: boolean): string {
  const cable = (k: ProbeKey) =>
      `<path class="ov-cable-edge" data-cable="${k}"/><path class="ov-cable" data-cable="${k}" stroke="${k === 'red' ? 'var(--rd1-x)' : 'var(--ov-cord)'}"/>`,
    probe = (k: ProbeKey) => {
      const q = sideOf(k),
        c = k === 'red' ? 'rd1' : 'dk';
      return (
        `<g class="ov-probe" data-probe="${k}" tabindex="0" role="slider" aria-valuemin="1" aria-label="テスタの${k === 'red' ? '赤' : '黒'}のテスト棒"><circle r="${narrow ? 17 : 19}" cx="${q * 5}" cy="8" fill="transparent"/>` +
        (hint ? `<circle class="ov-grab" r="${narrow ? 13 : 17}" cx="${q * 6}" cy="${narrow ? 12 : 16}"/>` : '') +
        `<g transform="rotate(${-q * 24}) scale(${narrow ? 0.8 : 1})"><path class="ov-ln" d="M0 0v11" stroke="var(--ho)" stroke-width="4.2"/><path class="ov-ln" d="M0 0v11" stroke="#e6ecee" stroke-width="2.4"/><path class="${c} ft" d="M-5.5 11H0V35H-3L-4 15H-5.5z"/><path class="${c} fy" d="M0 11H5.5V15H4L3 35H0z"/></g></g>`
      );
    };
  return (narrow ? '' : cable('black') + cable('red')) + PROBES.map(probe).join('');
}

/** 棒を動かす間だけ見せる、置ける所の輪。まわりを暗くして、置ける所のまわりだけを明るく残す */
export function spotsArt(spots: ReadonlyMap<Terminal, Pt>, W: number, H: number, narrow: boolean): string {
  const list = [...spots],
    /* 隣の輪と重ならない大きさにする */
    radius = (k: Terminal, [x, y]: Pt) =>
      Math.max(
        4.5,
        Math.min(
          narrow ? 8 : 9,
          ...list.filter(([o]) => o !== k).map(([, q]) => Math.hypot(q[0] - x, q[1] - y) / 2 - 1.6),
        ),
      ),
    holes = list.map(([, p]) => `<circle cx="${f1(p[0])}" cy="${f1(p[1])}" r="${narrow ? 17 : 22}"/>`).join(''),
    rings = list
      .map(([k, p]) => {
        const r = f1(radius(k, p));
        return `<g data-spot="${k}" transform="translate(${f1(p[0])} ${f1(p[1])})"><circle class="ov-spot-edge" r="${r}"/><circle class="ov-spot" r="${r}"/></g>`;
      })
      .join('');
  return (
    `<g class="ov-spots" aria-hidden="true"><mask id="ov-veil" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#fff"/>${holes}</mask><rect class="ov-veil" width="${W}" height="${H}" mask="url(#ov-veil)"/>${rings}` +
    '<g class="ov-spot-name"><rect rx="5" height="24" y="-17"/><text text-anchor="middle" font-size="13" font-weight="700"></text></g></g>'
  );
}
