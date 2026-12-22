/** データ構造の小さな絵（選択のボタンと、操作と計算量の表） */
import type { Def } from './model';

const box = (x: number, y: number, w: number, h: number): string =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" class="ls-icf"/>`;
/** 右（d > 0）か左（d < 0）を向いた三角 */
const tri = (x: number, y: number, d: number): string =>
  `<path d="M${x - 2 * d} ${y - 2.2}L${x + 1.6 * d} ${y}L${x - 2 * d} ${y + 2.2}z" class="ls-icf"/>`;

const BELT = `<path d="M8 4H28M8 18H28"/>${box(13, 8, 2.6, 8)}${box(17.5, 8, 2.6, 8)}${box(22, 8, 2.6, 8)}`;

const ICONS: Record<string, string> = {
  stack: `<path d="M10 2.5V19H26V2.5"/>${box(12.5, 14.6, 11, 2.2)}${box(12.5, 11, 11, 2.2)}${box(12.5, 7.4, 11, 2.2)}`,
  queue: `${BELT}${tri(4, 11, 1)}${tri(32, 11, 1)}`,
  deque: `${BELT}${tri(4, 8, 1)}${tri(4, 14, -1)}${tri(32, 8, -1)}${tri(32, 14, 1)}`,
  array: `<path d="M4 5H32V17H4zM11 5V17M18 5V17M25 5V17"/>${box(6.2, 11, 2.6, 4)}${box(13.2, 8, 2.6, 7)}${box(20.2, 9.5, 2.6, 5.5)}`,
  sll: `<path d="M3 7H10V15H3zM15 7H22V15H15zM27 7H34V15H27zM10 11H13M22 11H25"/>${tri(13.4, 11, 0.8)}${tri(25.4, 11, 0.8)}`,
  dll: `<path d="M3 5H10V17H3zM15 5H22V17H15zM27 5H34V17H27zM10 8.5H13M22 8.5H25M15 13.5H12M27 13.5H24"/>${tri(13.4, 8.5, 0.8)}${tri(25.4, 8.5, 0.8)}${tri(11.6, 13.5, -0.8)}${tri(23.6, 13.5, -0.8)}`,
  ring: '<circle cx="18" cy="11" r="8.5"/><circle cx="18" cy="11" r="4"/><path d="M18 2.5V7M18 15V19.5M9.5 11H14M22 11H26.5M12 5L15.2 8.2M24 5L20.8 8.2M12 17L15.2 13.8M24 17L20.8 13.8"/>',
};

export const iconOf = (d: Def): string =>
  `<svg class="ls-ic" viewBox="0 0 36 22" aria-hidden="true">${ICONS[d.id] ?? ''}</svg>`;
