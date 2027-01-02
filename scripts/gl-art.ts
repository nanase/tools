/**
 * WebGL を使えないときにメッセージの後ろへ敷く線画（public/gl-art/<name>.webp）を、本来の図から作る。
 * 名前ごとの撮り方と線の拾い方は gl-art-list.ts に置く。
 *
 *   bun scripts/gl-art.ts shot [名前…] --url=http://127.0.0.1:4321  開発サーバのページを開き、図だけを撮る（GPU を使う Chrome が要る）
 *   bun scripts/gl-art.ts line [名前…]                              撮った図から線画を作る
 *
 * 広い画面の絵と、狭い画面の絵（<name>-m）の両方を作る。片方だけなら --only=wide か --only=narrow を付ける。
 * 撮った図は --dir（既定は node_modules/.cache/gl-art）へ置く。名前を省くと全部を作る
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { ARTS, type Art, LINE, type Line } from './gl-art-list';
import { chromeBin, launchHeadless } from './headless';
import { cdp, openSocket } from './lib/cdp';

const args = process.argv.slice(2),
  opt = (n: string, d: string): string => args.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3) ?? d,
  ROOT = join(import.meta.dirname, '..'),
  DIR = opt('dir', join(ROOT, 'node_modules/.cache/gl-art')),
  OUT = join(ROOT, 'public/gl-art'),
  [mode, ...names] = args.filter((a) => !a.startsWith('--'));
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** ページの中で動かす。メッセージを図の代わりに出したときの場所を測り、そこにある図のキャンバスだけを残して、ほかをすべて隠す */
function isolate(msgSel: string, sel: string | null): [number, number, number, number] | string {
  const msg = document.querySelector<HTMLElement>(msgSel);
  if (!msg) return 'メッセージの要素がない';
  const kept = msg.hidden;
  msg.hidden = false;
  msg.classList.add('gl-note');
  msg.style.setProperty('display', 'grid', 'important');
  const r = msg.getBoundingClientRect();
  msg.style.removeProperty('display');
  msg.classList.remove('gl-note');
  msg.hidden = kept;
  const all = sel
    ? [...document.querySelectorAll(sel)]
    : ((window as unknown as { glCanvases: HTMLCanvasElement[] }).glCanvases ?? []);
  const on = all.filter((c) => {
    const q = c.getBoundingClientRect();
    return (
      c.isConnected && q.width > 40 && q.right > r.left && q.left < r.right && q.bottom > r.top && q.top < r.bottom
    );
  });
  if (!on.length) return '図のキャンバスがない';
  const keep = new Set<Element>();
  for (const c of on) for (let e: Element | null = c; e; e = e.parentElement) keep.add(e);
  for (const e of document.body.querySelectorAll<HTMLElement>('*'))
    if (!keep.has(e) && !on.some((c) => c.contains(e))) e.style.setProperty('visibility', 'hidden', 'important');
  const st = document.createElement('style');
  st.textContent = '::before,::after{visibility:hidden!important}';
  document.head.append(st);
  return [r.left + scrollX, r.top + scrollY, r.width, r.height];
}
/** ページより先に動かし、WebGL を使うキャンバスを覚える */
function watchCanvases(): void {
  const list: HTMLCanvasElement[] = [],
    proto = HTMLCanvasElement.prototype,
    get = proto.getContext as (this: HTMLCanvasElement, ...a: unknown[]) => unknown;
  (window as unknown as { glCanvases: HTMLCanvasElement[] }).glCanvases = list;
  proto.getContext = function (this: HTMLCanvasElement, ...a: unknown[]) {
    const c = get.apply(this, a);
    if (c && String(a[0]).startsWith('webgl') && !list.includes(this)) list.push(this);
    return c;
  } as typeof proto.getContext;
}

/** 狭い画面の絵の、画面の幅 [px] */
const NARROW = 412;

async function shoot(name: string, a: Art, narrow: boolean): Promise<void> {
  const file = narrow ? `${name}-m` : name;
  const b = launchHeadless(`gl-art-${file}`, ['--use-angle=metal', '--enable-gpu'], chromeBin() as string);
  try {
    await cdp(b.port);
    const s = await openSocket(b.port),
      run = async (expression: string): Promise<unknown> => {
        const r = (await s.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })) as {
          result?: { result?: { value?: unknown }; exceptionDetails?: { exception?: { description?: string } } };
        };
        const bad = r.result?.exceptionDetails;
        if (bad) throw new Error(bad.exception?.description ?? 'ページの中のエラー');
        return r.result?.result?.value;
      };
    await s.send('Page.enable');
    await s.send('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-color-scheme', value: a.theme ?? 'light' }],
    });
    await s.send('Emulation.setDeviceMetricsOverride', {
      width: narrow ? NARROW : 1280,
      height: 1000,
      deviceScaleFactor: 2,
      mobile: narrow,
    });
    await s.send('Page.addScriptToEvaluateOnNewDocument', { source: `(${watchCanvases})()` });
    await s.send('Page.navigate', { url: `${opt('url', 'http://127.0.0.1:4321')}/${a.page ?? name}/` });
    await sleep(a.wait ?? 6000);
    if (a.js) {
      await run(a.js);
      await sleep(a.after ?? 1500);
    }
    const r = (await run(`(${isolate})(${JSON.stringify(a.msg)},${JSON.stringify(a.sel ?? null)})`)) as
      | string
      | number[];
    if (typeof r === 'string') throw new Error(r);
    await sleep(250);
    const [x, y, width, height] = r,
      p = (await s.send('Page.captureScreenshot', {
        format: 'png',
        captureBeyondViewport: false,
        clip: { x, y, width, height, scale: 1 },
      })) as { result: { data: string } };
    await sharp(Buffer.from(p.result.data, 'base64')).toFile(join(DIR, `${file}.png`));
    console.log(`${file} ${Math.round(width)}×${Math.round(height)}`);
  } finally {
    await b.stop();
  }
}

const LIN = Float32Array.from({ length: 256 }, (_, i) => {
  const c = i / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});
/** sRGB の画素を Lab にする */
function toLab(px: Buffer, n: number): Float32Array {
  const f = (t: number): number => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116),
    o = new Float32Array(n * 3);
  for (let i = 0; i < n * 3; i += 3) {
    const r = LIN[px[i]],
      g = LIN[px[i + 1]],
      b = LIN[px[i + 2]],
      X = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505),
      Y = f(0.2126 * r + 0.7152 * g + 0.0722 * b),
      Z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089);
    o[i] = 116 * Y - 16;
    o[i + 1] = 500 * (X - Y);
    o[i + 2] = 200 * (Y - Z);
  }
  return o;
}
/** 輪郭を残すぼかし（バイラテラルフィルタ）。keep は、混ぜる色の差の目安 [Lab] */
function soften(a: Float32Array, w: number, h: number, keep: number): Float32Array {
  const o = new Float32Array(a.length),
    R = 3,
    near = Float32Array.from({ length: 49 }, (_, k) =>
      Math.exp(-(((k % 7) - R) ** 2 + (Math.floor(k / 7) - R) ** 2) / 8),
    );
  for (let y = 0, i = 0; y < h; y++)
    for (let x = 0; x < w; x++, i += 3) {
      let sum = 0,
        A = 0,
        B = 0,
        C = 0,
        k = 0;
      for (let dy = -R; dy <= R; dy++) {
        const row = Math.min(h - 1, Math.max(0, y + dy)) * w;
        for (let dx = -R; dx <= R; dx++, k++) {
          const j = (row + Math.min(w - 1, Math.max(0, x + dx))) * 3,
            d = (a[j] - a[i]) ** 2 + (a[j + 1] - a[i + 1]) ** 2 + (a[j + 2] - a[i + 2]) ** 2;
          if (d > 9 * keep * keep) continue;
          const q = near[k] * Math.exp(-d / (2 * keep * keep));
          sum += q;
          A += q * a[j];
          B += q * a[j + 1];
          C += q * a[j + 2];
        }
      }
      o[i] = A / sum;
      o[i + 1] = B / sum;
      o[i + 2] = C / sum;
    }
  return o;
}
/** 輪郭の線の濃さ（0〜1）。Lab の勾配の山を 1 px の線にし（Canny 法）、短い線を消す */
function edges(a: Float32Array, w: number, h: number, { lo, hi, min }: Line): Float32Array {
  const n = w * h,
    mag = new Float32Array(n),
    dir = new Uint8Array(n),
    mark = new Uint8Array(n),
    out = new Float32Array(n);
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      let xx = 0,
        yy = 0,
        xy = 0;
      for (let c = 0; c < 3; c++) {
        const at = (X: number, Y: number): number => a[(i + Y * w + X) * 3 + c],
          gx = (at(1, -1) + 2 * at(1, 0) + at(1, 1) - at(-1, -1) - 2 * at(-1, 0) - at(-1, 1)) / 4,
          gy = (at(-1, 1) + 2 * at(0, 1) + at(1, 1) - at(-1, -1) - 2 * at(0, -1) - at(1, -1)) / 4;
        xx += gx * gx;
        yy += gy * gy;
        xy += gx * gy;
      }
      mag[i] = Math.sqrt(Math.max(0, (xx + yy) / 2 + Math.hypot((xx - yy) / 2, xy)));
      dir[i] = ((Math.round((2 * Math.atan2(2 * xy, xx - yy)) / Math.PI) % 4) + 4) % 4;
    }
  const side = [1, w + 1, w, w - 1];
  for (let i = w; i < n - w; i++) {
    const g = mag[i],
      o = side[dir[i]];
    if (g >= lo && g >= mag[i - o] && g > mag[i + o]) mark[i] = g >= hi ? 2 : 1;
  }
  const seen = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    if (mark[i] !== 2 || seen[i]) continue;
    const q = [i];
    seen[i] = 1;
    for (let k = 0; k < q.length; k++)
      for (const d of [-1, 1, -w, w, -w - 1, -w + 1, w - 1, w + 1]) {
        const j = q[k] + d;
        if (mark[j] && !seen[j]) {
          seen[j] = 1;
          q.push(j);
        }
      }
    if (q.length >= min) for (const j of q) out[j] = Math.min(1, 0.45 + mag[j] / (4 * hi));
  }
  return out;
}
async function draw(name: string, a: Art, narrow: boolean): Promise<void> {
  const file = narrow ? `${name}-m` : name,
    o = { ...LINE, ...a.line, ...(narrow ? a.narrow : null) },
    { data, info } = await sharp(join(DIR, `${file}.png`))
      .flatten({ background: '#fff' })
      .resize({ width: narrow ? 560 : 1146, withoutEnlargement: true })
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true }),
    { width, height } = info;
  const src = o.blur
    ? await sharp(data, { raw: { width, height, channels: 3 } })
        .blur(narrow ? o.blur / 2 : o.blur)
        .raw()
        .toBuffer()
    : data;
  let lab = toLab(src, width * height);
  for (let k = 0; k < o.pass; k++) lab = soften(lab, width, height, o.keep);
  const line = edges(lab, width, height, o);
  for (const [x0, y0, x1, y1] of narrow ? [] : (a.erase ?? []))
    for (let y = Math.round(y0 * height); y < y1 * height; y++)
      line.fill(0, y * width + Math.round(x0 * width), y * width + Math.round(x1 * width));
  /* 1 px の線を 1.6 px ほどに広げ、縁をなめらかにする */
  const wide = await sharp(Buffer.from(line.map((v) => v * 255)), { raw: { width, height, channels: 1 } })
    .convolve({ width: 3, height: 3, kernel: [0.35, 0.75, 0.35, 0.75, 1, 0.75, 0.35, 0.75, 0.35], scale: 1.7 })
    .toColourspace('b-w')
    .raw()
    .toBuffer();
  const rgba = Buffer.alloc(width * height * 4, 255);
  let ink = 0;
  for (let i = 0; i < wide.length; i++) {
    rgba[i * 4 + 3] = Math.min(255, wide[i] * 1.15);
    ink += rgba[i * 4 + 3];
  }
  const f = await sharp(rgba, { raw: { width, height, channels: 4 } })
    .webp({ quality: 60, alphaQuality: 50, effort: 6 })
    .toFile(join(OUT, `${file}.webp`));
  console.log(
    `${file} ${width}×${height} ${(f.size / 1024).toFixed(1)} KB 線の割合 ${((ink / wide.length / 255) * 100).toFixed(1)}%`,
  );
}

const job = { shot: shoot, line: draw }[mode];
if (!job) throw new Error('shot か line を指定してください');
for (const n of names) if (!ARTS[n]) throw new Error(`${n} は gl-art-list.ts にない`);
mkdirSync(DIR, { recursive: true });
mkdirSync(OUT, { recursive: true });
const only = opt('only', ''),
  rest = (names.length ? names : Object.keys(ARTS)).flatMap((n) =>
    [false, true].filter((m) => !only || m === (only === 'narrow')).map((m) => [n, m] as const),
  );
await Promise.all(
  Array.from({ length: mode === 'shot' ? +opt('jobs', '5') : 1 }, async () => {
    for (let r = rest.shift(); r; r = rest.shift()) {
      const [n, narrow] = r;
      await job(n, ARTS[n], narrow).catch((e: unknown) => {
        process.exitCode = 1;
        console.error(`${n}${narrow ? '-m' : ''}: ${e instanceof Error ? e.message : e}`);
      });
    }
  }),
);
if (mode === 'line') {
  /* 縦横比の表。図の形が合わない幅で、線画が切れすぎないようにするのに使う */
  const ratio = async (f: string): Promise<number> => {
    const { width, height } = await sharp(join(OUT, `${f}.webp`)).metadata();
    return +(width / height).toFixed(3);
  };
  const all = await Promise.all(
    Object.keys(ARTS).map(async (n) => [n, [await ratio(n), await ratio(`${n}-m`)]] as const),
  );
  writeFileSync(
    join(ROOT, 'src/lib/gfx/gl-art-size.json'),
    `{\n${all.map(([n, r]) => `  "${n}": [${r.join(', ')}]`).join(',\n')}\n}\n`,
  );
}
