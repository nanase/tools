/**
 * 画像の畳み込みのページのテスト画像（public/image-convolution/chart.webp、256 × 192 の灰色）を作る。
 * ヘッドレスの Chrome の WebGL で、自作の距離関数の場面を 64 × 64 の区画ごとに描く。
 *
 *   bun run scripts/image-convolution-chart.ts
 *
 * 場面は scripts/image-convolution-chart/scene.glsl。星やノイズのような 1 画素の模様は、描いた後に種付きの乱数で足す。
 * macOS で動かす（WebGL に Metal を使う）。GPU によって画素の値が少し変わる
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromeBin, launchHeadless } from './headless';
import { finish } from './image-convolution-chart/post';
import { cdp, openSocket } from './lib/cdp';

const ROOT = fileURLToPath(new URL('../', import.meta.url)),
  OUT = `${ROOT}public/image-convolution/chart.webp`,
  W = 256,
  H = 192,
  /** 区画の幅と、1 画素あたりのサンプル数 */
  T = 64,
  SPP = 400,
  FONT = "'Hiragino Sans', 'Noto Sans JP', sans-serif";
const glsl = (n: string): string => readFileSync(`${ROOT}scripts/image-convolution-chart/${n}.glsl`, 'utf8');

/** ページの中で動く: 文字の画像を用意し、サンプルを重ねて画素ごとの平均を返す */
const draw = (src: string): string => `(async () => {
  const W = ${W}, H = ${H}, T = ${T}, cv = new OffscreenCanvas(T, T), gl = cv.getContext('webgl2');
  if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('float の描画先がありません');
  const tc = new OffscreenCanvas(1024, 512), g = tc.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, 1024, 512); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = "900 210px ${FONT}"; g.fillText('F', 128, 134); g.fillText('字', 384, 134);
  g.font = "700 150px ${FONT}"; g.fillText('Aa画像', 256, 390, 490);
  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o);
    if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
  const p = gl.createProgram();
  gl.attachShader(p, sh(gl.VERTEX_SHADER, '#version 300 es\\nvoid main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0,1);}'));
  gl.attachShader(p, sh(gl.FRAGMENT_SHADER, ${JSON.stringify(src)}));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  gl.useProgram(p);
  const tx = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tx);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, tc);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const rb = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, rb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA32F, T, T);
  gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer());
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, rb);
  gl.viewport(0, 0, T, T);
  const u = (n) => gl.getUniformLocation(p, n), out = new Float64Array(W * H), buf = new Float32Array(T * T * 4);
  gl.uniform2f(u('uRes'), T, T);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
  if (!gl.getExtension('EXT_float_blend')) throw new Error('float の合成ができません');
  for (let t = 0; t < 12; t++) {
    gl.uniform1i(u('uTile'), t);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    for (let s = 0; s < ${SPP}; s++) { gl.uniform1i(u('uSample'), s); gl.drawArrays(gl.TRIANGLES, 0, 3); if (s % 8 === 7) gl.finish(); }
    gl.readPixels(0, 0, T, T, gl.RGBA, gl.FLOAT, buf);
    const ox = (t % 4) * T, oy = Math.floor(t / 4) * T;
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) out[(oy + y) * W + ox + x] = buf[4 * ((T - 1 - y) * T + x)] / ${SPP};
  }
  return Array.from(out, (v) => Math.round(v * 1e4) / 1e4);
})()`;
/** 灰色の画素を、可逆の WebP にする */
const encode = (v: number[]): string => `(async () => {
  const v = ${JSON.stringify(v)}, cv = new OffscreenCanvas(${W}, ${H}), g = cv.getContext('2d'), d = g.createImageData(${W}, ${H});
  v.forEach((b, i) => { d.data[4 * i] = d.data[4 * i + 1] = d.data[4 * i + 2] = b; d.data[4 * i + 3] = 255; });
  g.putImageData(d, 0, 0);
  const b = new Uint8Array(await (await cv.convertToBlob({ type: 'image/webp', quality: 1 })).arrayBuffer());
  let s = ''; for (const c of b) s += String.fromCharCode(c);
  return btoa(s);
})()`;

const browser = launchHeadless(
  'image-convolution-chart',
  ['--use-angle=metal', '--ignore-gpu-blocklist'],
  chromeBin() ?? undefined,
);
await cdp(browser.port);
const { send } = await openSocket(browser.port);
const run = async (expression: string): Promise<unknown> => {
  const m = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (m.result?.exceptionDetails) throw new Error(JSON.stringify(m.result.exceptionDetails).slice(0, 1500));
  return m.result?.result?.value;
};
const v = (await run(draw(glsl('common') + glsl('scene') + glsl('trace')))) as number[],
  file = Buffer.from(String(await run(encode(finish(v)))), 'base64');
writeFileSync(OUT, file);
console.log(`chart.webp ${(file.length / 1024).toFixed(1)} KB`);
browser.close();
process.exit(0);
