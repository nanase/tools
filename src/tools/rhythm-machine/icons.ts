/**
 * リズムマシンの絵（SVG の文字列）。ページのマークアップ（rhythm-machine.astro）とブラウザの描き直し（view.ts）の両方で使う。
 * 線の絵は viewBox 0 0 24 24 で、色は currentColor
 */
import { THUMB_ROWS } from './kit';
import type { Level } from './song';

export const svg = (d: string, box = '0 0 24 24', cls = ''): string =>
  `<svg viewBox="${box}"${cls ? ` class="${cls}"` : ''} aria-hidden="true">${d}</svg>`;
const path = (d: string, cls = ''): string => svg(`<path d="${d}"/>`, '0 0 24 24', cls);

/** 太鼓の絵（上の皮の楕円と胴）。h は胴の高さ、r は半径 */
const drum = (h: number, r: number, cy = 7, legs = ''): string =>
  svg(
    `<ellipse cx="12" cy="${cy}" rx="${r}" ry="3"/><path d="M${12 - r} ${cy}v${h}a${r} 3 0 0 0 ${2 * r} 0V${cy}M8 ${cy + 3}v${h}m8-${h}v${h}${legs}"/>`,
  );
const cymbal = svg(
  '<g transform="rotate(-14 12 10)"><ellipse cx="12" cy="10" rx="10" ry="2"/><path d="M9 8q3-4 6 0M12 5v2"/></g><path d="M12 12v9m-4 0 4-3 4 3"/>',
);
const hat = (y: number): string => path(`M2 9q10-6 20 0H2M2 ${y}h20q-10 5-20 0M12 3v3m0 ${y - 3}V22`);

/** 楽器の絵（kit.ts の並び） */
export const INST_ICON: readonly string[] = [
  cymbal,
  svg(
    '<ellipse cx="12" cy="9" rx="10.5" ry="2.2"/><path d="M8.6 8.4q3.4-3.6 6.8 0"/><circle cx="12" cy="6.4" r="1.1" fill="currentColor"/><path d="M12 11.2V21m-4 0 4-3 4 3"/>',
  ),
  hat(15),
  hat(11),
  svg(
    '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="5.2"/><path d="M10.6 2.6h2.8M10.6 21.4h2.8M2.6 10.6v2.8M21.4 10.6v2.8"/>',
  ),
  path('M8.5 3.5h7l3.5 15.5H5ZM5 19h14M10.5 3.5V1.8h3v1.7'),
  svg(
    '<rect x="4.2" y="8" width="6" height="13" rx="3" transform="rotate(-16 7.2 14.5)"/><rect x="13.8" y="8" width="6" height="13" rx="3" transform="rotate(16 16.8 14.5)"/><path d="M12 2.2v3.2M7.8 3.6l1.3 2.4M16.2 3.6l-1.3 2.4"/>',
  ),
  svg('<ellipse cx="12" cy="13" rx="10" ry="4"/><path d="M2 13v3a10 4 0 0 0 20 0v-3M5 13 19 2"/>'),
  drum(7, 10),
  drum(8, 8),
  drum(11, 9),
  drum(9, 9.5, 6, 'M3.6 16.6 2.4 22M20.4 16.6 21.6 22'),
  svg(
    '<circle cx="12" cy="11" r="9"/><circle cx="12" cy="11" r="7"/><path d="m5 17-2 4m16-4 2 4m-9-9v9m-2 0h4"/><circle cx="12" cy="11" r="1"/>',
  ),
];

/**
 * フィルのアイコン: 太鼓と、続けて叩くバチの跡。フィルのパターン・使うフィル・「次の小節にフィル」・「フィルに指定」で同じアイコンを使う
 */
const FILL_D =
  'M5 14.2a7 2.6 0 1 0 14 0a7 2.6 0 1 0 -14 0ZM5 14.2v4.3a7 2.6 0 0 0 14 0v-4.3M7.4 9.6 5.6 6.4M12 8.6V4.6M16.6 9.6l1.8-3.2';
export const FILL = svg(`<path d="${FILL_D}"/>`, '0 0 24 24', 'rm-fi');
/** ブロックの右上に付けるフィルのアイコン */
export const FILL_MARK = svg(`<path d="${FILL_D}"/>`, '0 0 24 24', 'rm-fm');
/** 次の小節にフィル: 小節線へ進む矢印とフィルのアイコン */
export const CUE = svg(
  `<path d="M1.5 12h6.5M5.5 9 8 12l-2.5 3M10 5v14"/><g transform="translate(12.5 1.5) scale(.82)"><path d="${FILL_D}"/></g>`,
  '0 0 32 24',
);
/** 自動のフィルの間隔（繰り返しの矢印） */
export const LOOP = path('M20 11a8 8 0 0 0-14.5-4.5M4 13a8 8 0 0 0 14.5 4.5M5 3v4h4M19 21v-4h-4');
/** 自動のフィルなし */
export const NONE = svg('<circle cx="12" cy="12" r="7"/><path d="M7 17 17 7"/>');

export const speaker = (muted: boolean): string =>
  path(`M3 9h4l5-4v14l-5-4H3Z ${muted ? 'M16 10l5 5m0-5-5 5' : 'M16 9q3 3 0 6M19 6q6 6 0 12'}`);

export const ICON = {
  cymbal,
  chevron: path('m6 9 6 6 6-6', 'rm-cv'),
  /** プリセットのボタンに添える「保存もここでできる」ことを示すアイコン（しおり） */
  saved: path('M7 3.5h10v17l-5-4-5 4z', 'rm-sv'),
  newPat: svg('<rect x="4" y="4" width="16" height="16" rx="2.5"/><path d="M12 8.5v7M8.5 12h7"/>'),
  add: path('M4 6v12M8 6v12M13 12h8M17 8v8'),
  dup: path('M9 9h11v12H9zM5 15H3V3h11v2'),
  clear: path('M4 15.5 13.5 6l6 6-7 7H8zM9.5 10l6 6M12 21h9'),
  remove: path('M3 6h18M9 6V3h6v3m4 0-1 15H6L5 6m5 4v7m4-7v7'),
  undo: path('M9 3 3 9l6 6M4 9h10q7 0 7 6t-7 6'),
  follow: svg(
    '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M12 3.5V21"/><path d="m9.6 2.5 2.4 2.6 2.4-2.6Z" fill="currentColor"/>',
  ),
  remove_x: path('M6 6l12 12M18 6 6 18', 'rm-gx'),
  close: path('M7 7l10 10M17 7 7 17'),
};

/** パターンの小さな絵: 上から金物と小物・スネアの仲間・タム・バスドラムの 4 段。打点の強さを濃さで描く */
export function thumb(grid: readonly (readonly Level[])[], cls = 'rm-th'): string {
  const n = grid[0]?.length ?? 0;
  let d = '';
  THUMB_ROWS.forEach((ks, r) => {
    for (let j = 0; j < n; j++) {
      const v = Math.max(...ks.map((k) => grid[k][j]));
      if (v)
        d += `<rect x="${j * 4 + 0.6}" y="${r * 6 + 0.5}" width="2.8" height="5" rx=".7" opacity="${[0, 0.45, 0.75, 1][v]}"/>`;
    }
  });
  return `<svg class="${cls}" viewBox="0 0 ${n * 4} 24" preserveAspectRatio="none" aria-hidden="true">${d}</svg>`;
}
