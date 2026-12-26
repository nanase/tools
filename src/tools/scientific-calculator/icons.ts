/** ボタンのアイコン。線の太さと丸みはサイトのほかのアイコンにそろえる */
const ic = (d: string, box = 24): string => `<svg viewBox="0 0 ${box} ${box}" aria-hidden="true">${d}</svg>`;
export const ICON = {
  undo: ic('<path d="M8.5 5.5L4 10L8.5 14.5"/><path d="M4 10H15a5 5 0 0 1 0 10H11"/>'),
  redo: ic('<path d="M15.5 5.5L20 10L15.5 14.5"/><path d="M20 10H9a5 5 0 0 0 0 10h4"/>'),
  copy: ic(
    '<rect x="8.5" y="8.5" width="11" height="11" rx="2"/><path d="M15.5 5.5V5A1.5 1.5 0 0 0 14 3.5H5A1.5 1.5 0 0 0 3.5 5v9A1.5 1.5 0 0 0 5 15.5h.5"/>',
  ),
  close: ic('<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>'),
  trash: ic('<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 12.5h9l1-12.5M10.2 10.5v6M13.8 10.5v6"/>'),
  plus: ic('<path d="M12 5.5v13M5.5 12h13"/>'),
  pen: ic('<path d="M4.5 19.5l1-4.2L15.8 5a1.8 1.8 0 0 1 2.6 0l.6.6a1.8 1.8 0 0 1 0 2.6L8.7 18.5zM13.8 7l3.2 3.2"/>'),
  zoomIn: ic('<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5 5M10.5 8v5M8 10.5h5"/>'),
  zoomOut: ic('<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5 5M8 10.5h5"/>'),
  reset: ic('<path d="M5.07 16A8 8 0 1 0 6.34 6.34L4.5 8.18"/><path d="M4.5 3.68V8.18H9"/>'),
  chevron: ic('<path d="M6 9.5l6 6 6-6"/>'),
} as const;
