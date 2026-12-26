/** 色の透け具合を変える */
export const alphaOf = (c: string, a: number): string => {
  const h = c.trim();
  if (!/^#[0-9a-f]{6}$/i.test(h)) return `color-mix(in srgb, ${h} ${a * 100}%, transparent)`;
  return `rgb(${[1, 3, 5].map((i) => Number.parseInt(h.slice(i, i + 2), 16)).join(' ')} / ${a})`;
};
