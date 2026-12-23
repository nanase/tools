/**
 * デモザイクのテスト画像を、GPU のパストレーシングで描いて PNG にする。場面は scripts/demosaic-scene/<名前>.glsl。
 *   bun scripts/demosaic-scene/render.ts <名前> <出力.png> [1 画素の標本の数] [倍率]
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { launchHeadless } from '../headless';
import { cdp, openSocket } from '../lib/cdp';

const [name, out, spp = '64', scale = '1'] = process.argv.slice(2);
const dir = new URL('./', import.meta.url).pathname;
const read = (f: string) => readFileSync(`${dir}${f}`, 'utf8');
const frag = `${read('common.glsl')}\n${read(`${name}.glsl`)}\n${read('trace.glsl')}`;
const texJs = existsSync(`${dir}${name}.tex.js`) ? read(`${name}.tex.js`) : '';

const page = `(async () => {
  const W = 384 * ${scale}, H = 256 * ${scale};
  const tc = document.createElement('canvas'); tc.width = tc.height = 2048;
  const g = tc.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 2048, 2048);
  { ${texJs} }
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const gl = cv.getContext('webgl2', { preserveDrawingBuffer: true });
  if (!gl || !gl.getExtension('EXT_color_buffer_float')) return 'NG webgl';
  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o);
    if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
  const p = gl.createProgram();
  gl.attachShader(p, sh(gl.VERTEX_SHADER, '#version 300 es\\nvoid main(){vec2 v=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);gl_Position=vec4(v,0,1);}'));
  gl.attachShader(p, sh(gl.FRAGMENT_SHADER, ${JSON.stringify(frag)}));
  gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  gl.useProgram(p);
  const tex = (f, w, h, src) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    if (src) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, src);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, w, h, 0, gl.RGBA, gl.FLOAT, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, f], [gl.TEXTURE_MAG_FILTER, f], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return t; };
  const T = tex(gl.LINEAR, 0, 0, tc), A = [tex(gl.NEAREST, W, H), tex(gl.NEAREST, W, H)];
  const F = A.map((t) => { const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return f; });
  const U = (n) => gl.getUniformLocation(p, n);
  gl.viewport(0, 0, W, H); gl.uniform1i(U('uPrev'), 0); gl.uniform1i(U('uTex'), 1);
  gl.uniform2f(U('uRes'), W, H);
  gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, T); gl.activeTexture(gl.TEXTURE0);
  const px = new Float32Array(4 * W * H), one = new Float32Array(4);
  for (let i = 0; i < ${spp}; i++) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, F[i & 1 ^ 1]); gl.bindTexture(gl.TEXTURE_2D, A[i & 1]);
    gl.uniform1i(U('uFrame'), i); gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (i % 4 === 3) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.FLOAT, one);
  }
  gl.readPixels(0, 0, W, H, gl.RGBA, gl.FLOAT, px);
  const oc = document.createElement('canvas'); oc.width = W; oc.height = H; const og = oc.getContext('2d'), id = og.createImageData(W, H);
  const EX = ${/EXPO = ([\d.]+)/.exec(frag)?.[1] ?? '1'};
  /* 明るい所だけをなだらかに抑えて sRGB にする */
  const tone = (v) => { v *= EX; if (v > .6) v = .6 + .4 * (1 - Math.exp(-(v - .6) / .4)); return v <= .0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055; };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const s = 4 * ((H - 1 - y) * W + x), d = 4 * (y * W + x);
    for (let c = 0; c < 3; c++) id.data[d + c] = Math.round(255 * tone(px[s + c] / px[s + 3])); id.data[d + 3] = 255; }
  og.putImageData(id, 0, 0);
  return oc.toDataURL('image/png');
})()`;

const b = launchHeadless('demosaic-scene', ['--use-angle=metal', '--ignore-gpu-blocklist']);
try {
  await cdp(b.port);
  const { send, ws } = await openSocket(b.port);
  const r = (await send('Runtime.evaluate', { expression: page, awaitPromise: true, returnByValue: true })) as {
    result?: { result?: { value?: unknown }; exceptionDetails?: { exception?: { description?: string } } };
  };
  const v = String(r.result?.result?.value ?? '');
  if (!v.startsWith('data:')) throw new Error(r.result?.exceptionDetails?.exception?.description ?? v);
  writeFileSync(out, Buffer.from(v.split(',')[1], 'base64'));
  ws.close();
} finally {
  b.close();
}
process.exit(0);
