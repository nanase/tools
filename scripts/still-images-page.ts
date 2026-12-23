/** scripts/still-images.ts がブラウザの中で動かす部分。距離関数で表した場面を、光の経路をたどって描く */
import { COMMON, MARKET, STILL } from './still-images-scenes';
import { marketTexture, stillTexture } from './still-images-textures';

const W = 512,
  H = 384;

const VERT = `#version 300 es
in vec2 a;void main(){gl_Position=vec4(a,0,1);}`;

const SCENES: Record<string, { glsl: string; tex: () => HTMLCanvasElement }> = {
  still: { glsl: STILL, tex: stillTexture },
  market: { glsl: MARKET, tex: marketTexture },
};

let gl: WebGL2RenderingContext, prog: WebGLProgram, tex: WebGLTexture;
let done = 0;

function start(name: string): string {
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const g = cv.getContext('webgl2', { preserveDrawingBuffer: true });
  if (!g) return 'webgl2 が使えません';
  gl = g;
  if (!gl.getExtension('EXT_color_buffer_float') || !gl.getExtension('EXT_float_blend'))
    return '浮動小数の描画が使えません';
  const p = gl.createProgram() as WebGLProgram,
    s = SCENES[name];
  for (const [type, src] of [
    [gl.VERTEX_SHADER, VERT],
    [gl.FRAGMENT_SHADER, COMMON.replace('/*SCENE*/', s.glsl)],
  ] as const) {
    const sh = gl.createShader(type) as WebGLShader;
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) return `${gl.getShaderInfoLog(sh)}`;
    gl.attachShader(p, sh);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return `${gl.getProgramInfoLog(p)}`;
  prog = p;
  gl.useProgram(p);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const a = gl.getAttribLocation(p, 'a');
  gl.enableVertexAttribArray(a);
  gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
  /* 物に印刷する絵 */
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, s.tex());
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.uniform1i(gl.getUniformLocation(p, 'tx'), 0);
  /* 明るさを足し込む先 */
  tex = gl.createTexture() as WebGLTexture;
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, W, H);
  gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer());
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  gl.viewport(0, 0, W, H);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE);
  done = 0;
  return '';
}

/** n 回分を足す。1 回の描画は小さく分け、GPU を長くふさがない */
function step(n: number): number {
  const u = gl.getUniformLocation(prog, 'seed'),
    px = new Float32Array(4);
  gl.enable(gl.SCISSOR_TEST);
  for (let i = 0; i < n; i++) {
    gl.uniform1ui(u, ++done);
    for (let y = 0; y < H; y += 96) {
      gl.scissor(0, y, W, 96);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.FLOAT, px);
  }
  return done;
}

/** ここまでの平均を 8 ビットにして PNG で返す */
function image(): string {
  const f = new Float32Array(W * H * 4),
    c = document.createElement('canvas');
  gl.readPixels(0, 0, W, H, gl.RGBA, gl.FLOAT, f);
  c.width = W;
  c.height = H;
  const x = c.getContext('2d') as CanvasRenderingContext2D,
    im = x.createImageData(W, H),
    enc = (v: number) => {
      const l = Math.max(0, Math.min(1, v));
      return 255 * (l <= 0.0031308 ? 12.92 * l : 1.055 * l ** (1 / 2.4) - 0.055);
    };
  for (let y = 0; y < H; y++)
    for (let i = 0; i < W; i++) {
      const s = ((H - 1 - y) * W + i) * 4,
        d = (y * W + i) * 4;
      for (let k = 0; k < 3; k++) im.data[d + k] = Math.round(enc(f[s + k] / f[s + 3]));
      im.data[d + 3] = 255;
    }
  x.putImageData(im, 0, 0);
  return c.toDataURL('image/png');
}

Object.assign(window, { stills: { start, step, image } });
