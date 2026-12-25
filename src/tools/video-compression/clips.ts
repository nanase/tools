/** 場面の映像と、手元の動画を読んでコマに分ける */
import { fromRgba, type Pic } from './codec';
import { CLIP_N, type ClipId, compose, FPS, H, N, PER_ROW, type SceneId, sceneOf, W } from './scenes';

const URLS = import.meta.glob<string>('./clip/*.webp', { query: '?url', import: 'default', eager: true });
/** 覚えておく素材の数。1 本で約 8 MB になるので、古いものから捨てる */
const KEEP = 3;
const cache = new Map<ClipId, Promise<Pic[]>>();

const rest = (): Promise<void> => new Promise((ok) => setTimeout(ok));
/** 1 コマ分の canvas に draw で描き、画素を読む */
function reader(): (draw: (g: CanvasRenderingContext2D) => void) => Pic {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
  return (draw) => {
    draw(g);
    return fromRgba(g.getImageData(0, 0, W, H).data, W, H);
  };
}
async function read(id: ClipId): Promise<Pic[]> {
  const im = new Image();
  im.src = URLS[`./clip/${id}.webp`];
  await im.decode();
  const grab = reader(),
    out: Pic[] = [];
  for (let i = 0; i < CLIP_N[id]; i++) {
    out.push(grab((g) => g.drawImage(im, (i % PER_ROW) * W, Math.floor(i / PER_ROW) * H, W, H, 0, 0, W, H)));
    if (i % 8 === 7) await rest();
  }
  return out;
}
function clip(id: ClipId): Promise<Pic[]> {
  const p = cache.get(id) ?? read(id);
  /* 使ったものを末尾へ移し、失敗したものは次に読み直す */
  cache.delete(id);
  cache.set(id, p);
  p.catch(() => cache.delete(id));
  for (const k of [...cache.keys()].slice(0, -KEEP)) cache.delete(k);
  return p;
}
/** 場面のコマ。その場面で使う素材だけを読む */
export async function loadScene(v: SceneId): Promise<readonly Pic[]> {
  return compose(v, await Promise.all((sceneOf(v)?.clips ?? []).map(clip)));
}

export class FileError extends Error {}
/** 手元の動画の初めの部分を読む。1 コマ読むたびに onStep を呼び、false を返したらやめて null を返す */
export async function loadFile(f: File, onStep: (n: number) => boolean): Promise<Pic[] | null> {
  const url = URL.createObjectURL(f),
    v = document.createElement('video'),
    bad = 'この動画は読めません。MP4 か WebM の動画を選んでください。',
    /** 動画の知らせを 1 つ待つ */
    wait = (type: string): Promise<void> =>
      new Promise((ok, ng) => {
        v.addEventListener(type, () => ok(), { once: true });
        v.addEventListener('error', () => ng(new FileError(bad)), { once: true });
      });
  try {
    Object.assign(v, { muted: true, playsInline: true, preload: 'auto' });
    const meta = wait('loadedmetadata');
    v.src = url;
    await meta;
    if (!v.videoWidth) throw new FileError(bad);
    const grab = reader(),
      s = Math.max(W / v.videoWidth, H / v.videoHeight),
      dw = v.videoWidth * s,
      dh = v.videoHeight * s,
      out: Pic[] = [];
    for (let i = 0; i < N; i++) {
      const t = i / FPS + 0.001;
      if (Number.isFinite(v.duration) && t >= v.duration) break;
      const seeked = wait('seeked');
      v.currentTime = t;
      await seeked;
      out.push(grab((g) => g.drawImage(v, (W - dw) / 2, (H - dh) / 2, dw, dh)));
      if (!onStep(i + 1)) return null;
    }
    if (out.length < 2) throw new FileError('動画が短すぎます。もう少し長い動画を選んでください。');
    return out;
  } finally {
    v.removeAttribute('src');
    v.load();
    URL.revokeObjectURL(url);
  }
}
