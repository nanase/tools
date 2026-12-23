/**
 * 画像の拡大縮小の見本のうち、立体の場面を経路追跡で描いて public/image-resize/<名前>.webp に書く。
 *
 *   bun scripts/image-resize-samples.ts <場面> [1 画素の光線の数] [出力の置き場]
 *
 * 場面の形と材質は scripts/image-resize-scenes/<場面>.ts の GLSL。ヘッドレスのブラウザの WebGL2 で計算する。
 * cwebp が要る
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { launchHeadless } from './headless';
import { HEAD, TAIL, TONE, type Tone } from './image-resize-scenes/common';
import { writeWebp } from './image-resize-scenes/webp';
import { cdp, openSocket } from './lib/cdp';

const [name, spp = '400', out = fileURLToPath(new URL('../public/image-resize', import.meta.url))] =
  process.argv.slice(2);
const sc = (await import(`./image-resize-scenes/${name}`)) as { GLSL: string; T: Tone };
const W = 768,
  H = 512;

/** ページの中で動く。描いた画像の data URL を返す */
async function run(fs: string, tone: string, w: number, h: number, n: number, t: Tone): Promise<string> {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const g = cv.getContext('webgl2', { preserveDrawingBuffer: true }) as WebGL2RenderingContext;
  if (!g.getExtension('EXT_color_buffer_float')) throw new Error('float の描画先が使えません');
  const prog = (src: string): WebGLProgram => {
    const p = g.createProgram() as WebGLProgram;
    const vs =
      '#version 300 es\nvoid main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2.0 - 1.0, 0, 1); }';
    for (const [t, s] of [
      [g.VERTEX_SHADER, vs],
      [g.FRAGMENT_SHADER, src],
    ] as const) {
      const o = g.createShader(t) as WebGLShader;
      g.shaderSource(o, s);
      g.compileShader(o);
      if (!g.getShaderParameter(o, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(o) ?? '');
      g.attachShader(p, o);
    }
    g.linkProgram(p);
    if (!g.getProgramParameter(p, g.LINK_STATUS)) throw new Error(g.getProgramInfoLog(p) ?? '');
    return p;
  };
  const tex = [0, 1].map(() => {
    const t = g.createTexture(),
      f = g.createFramebuffer();
    g.bindTexture(g.TEXTURE_2D, t);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.NEAREST);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.NEAREST);
    g.texStorage2D(g.TEXTURE_2D, 1, g.RGBA32F, w, h);
    g.bindFramebuffer(g.FRAMEBUFFER, f);
    g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, t, 0);
    g.clearColor(0, 0, 0, 0);
    g.clear(g.COLOR_BUFFER_BIT);
    return { t, f };
  });
  const p = prog(fs),
    q = prog(tone),
    px = new Float32Array(4);
  g.viewport(0, 0, w, h);
  g.enable(g.SCISSOR_TEST);
  g.useProgram(p);
  g.uniform2f(g.getUniformLocation(p, 'R'), w, h);
  /* 1 回の描画が長いとブラウザに止められるので、横に細かく分けて描く */
  const rows = 64;
  for (let i = 0; i < n; i++) {
    g.bindTexture(g.TEXTURE_2D, tex[i % 2].t);
    g.bindFramebuffer(g.FRAMEBUFFER, tex[1 - (i % 2)].f);
    g.uniform1i(g.getUniformLocation(p, 'F'), i);
    for (let y = 0; y < h; y += rows) {
      g.scissor(0, y, w, rows);
      g.drawArrays(g.TRIANGLES, 0, 3);
      g.flush();
    }
    g.readPixels(0, 0, 1, 1, g.RGBA, g.FLOAT, px);
    await new Promise((r) => setTimeout(r, 0));
  }
  g.bindFramebuffer(g.FRAMEBUFFER, null);
  g.scissor(0, 0, w, h);
  g.useProgram(q);
  g.uniform4f(g.getUniformLocation(q, 'T'), t.expo, t.knee, t.white, t.keep);
  g.bindTexture(g.TEXTURE_2D, tex[n % 2].t);
  g.drawArrays(g.TRIANGLES, 0, 3);
  return cv.toDataURL();
}

const b = launchHeadless('image-resize-samples');
await cdp(b.port);
const { send } = await openSocket(b.port),
  t0 = Date.now(),
  r = await send('Runtime.evaluate', {
    expression: `(${run})(${JSON.stringify(HEAD + sc.GLSL + TAIL)},${JSON.stringify(TONE)},${W},${H},${Number(spp)},${JSON.stringify(sc.T)})`,
    awaitPromise: true,
    returnByValue: true,
  }),
  v = r.result?.result?.value;
if (typeof v !== 'string') {
  console.error(
    JSON.stringify(r.result?.exceptionDetails ?? r)
      .replaceAll('\\n', '\n')
      .slice(0, 3000),
  );
  b.close();
  process.exit(1);
}
mkdirSync(out, { recursive: true });
const png = `${tmpdir()}/image-resize-${name}.png`;
writeFileSync(png, Buffer.from(v.split(',')[1], 'base64'));
/* 4 枚を選んでも 300 kB に収まる大きさにする */
writeWebp(png, `${out}/${name}`, 74000);
console.log(`${name}: ${spp} spp ${((Date.now() - t0) / 1000).toFixed(1)} s`);
b.close();
process.exit(0);
