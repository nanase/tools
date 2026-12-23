/**
 * バンドの楽器の絵（src/tools/chord-progression/bake/*.webp）を作る。GPU のあるブラウザで描く。
 * 名前を省くと 14 種すべて、--size を省くと 2 つの大きさ（s は狭い画面、l は広い画面）を書き出す
 *
 *   bun src/tools/chord-progression/bake/bake.ts [--out DIR] [--n 回数] [--size s|l] [--fit 幅x高さ] 名前…
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { launchHeadless } from '../../../../scripts/headless';
// biome-ignore lint/style/noRestrictedImports: scripts/lib は @lib/ で読めない
import { cdp, openSocket } from '../../../../scripts/lib/cdp';
import { MODELS, pitchOf, source } from './models';
import { COMMON, SHOW, trace, VERT } from './tracer';

const arg = (n: string, d: string) => {
  const i = process.argv.indexOf(`--${n}`);
  return i > 0 ? process.argv[i + 1] : d;
};
const out = arg('out', fileURLToPath(new URL('.', import.meta.url))),
  n = Number(arg('n', '240')),
  sizes = arg('size', 's,l').split(','),
  fit = arg('fit', ''),
  picked = process.argv.slice(2).filter((a) => a in MODELS),
  names = picked.length ? picked : Object.keys(MODELS);
mkdirSync(out, { recursive: true });

/** ページの中で描く: n 回足し込んで PNG の data URL を返す */
const PAGE = `async (vs,fs,sh,w,h,cx,cy,s,n)=>{
const c=document.createElement('canvas');c.width=w;c.height=h;const g=c.getContext('webgl2',{premultipliedAlpha:false,preserveDrawingBuffer:true});
if(!g.getExtension('EXT_color_buffer_float'))throw new Error('float');
const prog=(f)=>{const p=g.createProgram();for(const [t,x] of [[g.VERTEX_SHADER,vs],[g.FRAGMENT_SHADER,f]]){const o=g.createShader(t);g.shaderSource(o,x);g.compileShader(o);if(!g.getShaderParameter(o,g.COMPILE_STATUS))throw new Error(g.getShaderInfoLog(o));g.attachShader(p,o)}g.bindAttribLocation(p,0,'a');g.linkProgram(p);if(!g.getProgramParameter(p,g.LINK_STATUS))throw new Error(g.getProgramInfoLog(p));return p};
const P=prog(fs),S=prog(sh);g.bindBuffer(g.ARRAY_BUFFER,g.createBuffer());g.bufferData(g.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),g.STATIC_DRAW);g.enableVertexAttribArray(0);g.vertexAttribPointer(0,2,g.FLOAT,false,0,0);
const T=[0,1].map(()=>{const t=g.createTexture();g.bindTexture(g.TEXTURE_2D,t);g.texStorage2D(g.TEXTURE_2D,1,g.RGBA32F,w,h);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER,g.NEAREST);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MAG_FILTER,g.NEAREST);const f=g.createFramebuffer();g.bindFramebuffer(g.FRAMEBUFFER,f);g.framebufferTexture2D(g.FRAMEBUFFER,g.COLOR_ATTACHMENT0,g.TEXTURE_2D,t,0);return{t,f}});
g.viewport(0,0,w,h);g.useProgram(P);const U=(q)=>g.getUniformLocation(P,q);g.uniform2f(U('uRes'),w,h);g.uniform2f(U('uC'),cx,cy);g.uniform1f(U('uS'),s);
for(let i=0;i<n;i++){g.bindFramebuffer(g.FRAMEBUFFER,T[i&1].f);g.bindTexture(g.TEXTURE_2D,T[1-(i&1)].t);g.uniform1i(U('uN'),i);g.drawArrays(g.TRIANGLES,0,3);if(i%4===3){g.readPixels(0,0,1,1,g.RGBA,g.FLOAT,new Float32Array(4));await new Promise(r=>setTimeout(r))}}
g.bindFramebuffer(g.FRAMEBUFFER,null);g.useProgram(S);g.bindTexture(g.TEXTURE_2D,T[(n-1)&1].t);g.uniform1f(g.getUniformLocation(S,'uK'),1/n);g.drawArrays(g.TRIANGLES,0,3);
const u=c.toDataURL('image/png');g.getExtension('WEBGL_lose_context').loseContext();return u}`;

const br = launchHeadless('cp-bake', ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist']);
try {
  await cdp(br.port);
  const s = await openSocket(br.port);
  /** 範囲 [中心の x, 中心の y, 幅, 高さ]（m）を 1 m = sc px で描く */
  const paint = async (name: string, [cx, cy, w, h]: readonly number[], sc: number, times: number): Promise<Buffer> => {
    const m = MODELS[name],
      a = [
        VERT,
        COMMON + source(m) + trace(pitchOf(m)),
        SHOW,
        Math.round(w * sc),
        Math.round(h * sc),
        cx,
        cy,
        sc,
        times,
      ],
      r = (await s.send('Runtime.evaluate', {
        expression: `(${PAGE})(${a.map((x) => JSON.stringify(x)).join()})`,
        awaitPromise: true,
        returnByValue: true,
      })) as { result?: { result?: { value?: string }; exceptionDetails?: { exception?: { description?: string } } } },
      v = r.result?.result?.value;
    if (typeof v !== 'string') throw new Error(`${name}: ${r.result?.exceptionDetails?.exception?.description}`);
    return Buffer.from(v.split(',')[1], 'base64');
  };
  for (const [name, size] of names.flatMap((k) => sizes.map((z) => [k, z] as const))) {
    /* 絵を収める大きさ [px]（表示の大きさの 2.5〜3 倍） */
    const [W, H] = (fit || (size === 's' ? '198x138' : '264x240')).split('x').map(Number);
    /* 粗く描いて楽器の写る範囲を調べ、その範囲を絵の大きさいっぱいに描き直す。2 回目は 1 回目の範囲を細かく調べ、端を切らない */
    let box = [0, 0.5, 3.2, 3.2];
    for (const px of [480, 560]) {
      const P0 = px / Math.max(box[2], box[3]),
        { data, info } = await sharp(await paint(name, box, P0, 6))
          .ensureAlpha()
          .raw()
          .toBuffer({ resolveWithObject: true });
      let x0 = info.width,
        x1 = 0,
        y0 = info.height,
        y1 = 0;
      for (let y = 0; y < info.height; y++)
        for (let x = 0; x < info.width; x++)
          if (data[(y * info.width + x) * 4 + 3] > 20) {
            x0 = Math.min(x0, x);
            x1 = Math.max(x1, x + 1);
            y0 = Math.min(y0, y);
            y1 = Math.max(y1, y + 1);
          }
      const pad = px === 480 ? 4 : 0;
      box = [
        box[0] + ((x0 + x1) / 2 - info.width / 2) / P0,
        box[1] - ((y0 + y1) / 2 - info.height / 2) / P0,
        (x1 - x0 + pad) / P0,
        (y1 - y0 + pad) / P0,
      ];
    }
    const [cx, cy, w, h] = box,
      sc = Math.min((W - 2) / w, (H - 2) / h),
      e = 1 / sc,
      png = await paint(name, [cx, cy, w + 2 * e, h + 2 * e], sc, n),
      i = await sharp(png)
        .webp({ quality: 88, alphaQuality: 90, effort: 6 })
        .toFile(join(out, `${name}-${size}.webp`));
    console.log(`${name}-${size}`, `${i.width}×${i.height}`, `${(i.size / 1000).toFixed(1)} kB`);
  }
} finally {
  br.close();
}
process.exit(0);
