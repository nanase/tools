/** カラーの画面に映す写真（public/lcd/）。出典は SOURCES.md */
export const PICS = [
  ['wheel', '観覧車'],
  ['autumn', '紅葉'],
  ['aquarium', '水槽'],
] as const;
export type PicId = (typeof PICS)[number][0];

/** 一度読んだ写真は使い回す。読めなかったときは、次に選んだときに読み直す */
const got = new Map<PicId, Promise<HTMLImageElement>>();
export function load(id: PicId): Promise<HTMLImageElement> {
  const old = got.get(id);
  if (old) return old;
  const img = new Image();
  img.src = `${import.meta.env.BASE_URL}lcd/${id}.jpg`;
  const p = img.decode().then(() => img);
  got.set(id, p);
  p.catch(() => got.delete(id));
  return p;
}
