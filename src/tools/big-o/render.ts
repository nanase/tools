/** 式の表示（MathML）と読み上げ */
import { type E, kids } from './expr';

const MN = '<mi>𝑛</mi>';
export const numT = (v: number): string => (v === Math.E ? '𝑒' : String(v));
const wrap = (s: string): string => `<mrow><mo stretchy="false">(</mo>${s}<mo stretchy="false">)</mo></mrow>`;
/** log で始まる・終わるもの。隣との間を空けるか、括弧で囲む */
export const logish = (e: E): boolean =>
  e.t === 'log' || e.t === 'logb' || e.t === 'lstar' || (e.t === 'pow' && logish(e.b));
function ml(e: E): string {
  switch (e.t) {
    case 'hole':
      return '<mi class="bo-mh">□</mi>';
    case 'n':
      return MN;
    case 'num':
      return e.v === Math.E ? '<mi>𝑒</mi>' : `<mn>${numT(e.v)}</mn>`;
    case 'add':
      return `<mrow>${e.a.map(ml).join('<mo>+</mo>')}</mrow>`;
    case 'mul':
      return `<mrow>${e.a
        .map((c, i) => {
          const s = c.t === 'add' || c.t === 'div' ? wrap(ml(c)) : ml(c);
          if (!i) return s;
          const p = e.a[i - 1];
          const dot = c.t === 'num' || c.t === 'fact' || (c.t === 'pow' && c.b.t === 'num');
          return (
            (dot
              ? '<mo lspace="0.15em" rspace="0.15em">⋅</mo>'
              : logish(c) || logish(p)
                ? '<mspace width="0.17em"/>'
                : '') + s
          );
        })
        .join('')}</mrow>`;
    case 'pow':
      if (e.b.t === 'log')
        return `<mrow><msup><mi>log</mi>${ml(e.e)}</msup><mspace width="0.12em"/>${arg(e.b.x)}</mrow>`;
      return `<msup>${kids(e.b).length ? wrap(ml(e.b)) : ml(e.b)}${ml(e.e)}</msup>`;
    case 'log':
      return `<mrow><mi>log</mi><mspace width="0.17em"/>${arg(e.x)}</mrow>`;
    case 'logb':
      if (e.b.t === 'num' && e.b.v === Math.E) return `<mrow><mi>ln</mi><mspace width="0.17em"/>${arg(e.x)}</mrow>`;
      return `<mrow><msub><mi>log</mi>${ml(e.b)}</msub><mspace width="0.17em"/>${arg(e.x)}</mrow>`;
    case 'lstar':
      return `<mrow><msup><mi>log</mi><mo>*</mo></msup><mspace width="0.12em"/>${arg(e.x)}</mrow>`;
    case 'alpha':
      return `<mrow><mi>𝛼</mi>${wrap(ml(e.x))}</mrow>`;
    case 'div':
      return `<mrow>${e.p.t === 'add' || logish(e.p) ? wrap(ml(e.p)) : ml(e.p)}<mo lspace="0.08em" rspace="0.08em" stretchy="false">/</mo>${e.q.t === 'add' || e.q.t === 'mul' || e.q.t === 'div' ? wrap(ml(e.q)) : ml(e.q)}</mrow>`;
    case 'sqrt':
      return `<msqrt><mspace width="0" height="0.72em" depth="0.12em"/>${ml(e.x)}</msqrt>`;
    case 'fact':
      return `<mrow>${kids(e.x).length ? wrap(ml(e.x)) : ml(e.x)}<mo lspace="0" rspace="0">!</mo></mrow>`;
  }
}
/** log の中身。和と積は括弧で囲む */
const arg = (x: E): string => (x.t === 'add' || x.t === 'mul' || x.t === 'div' ? wrap(ml(x)) : ml(x));
export const math = (e: E, o = true): string =>
  `<math>${o ? '<mrow><mi mathvariant="normal">O</mi><mo stretchy="false">(</mo>' : ''}${ml(e)}${o ? '<mo stretchy="false">)</mo></mrow>' : ''}</math>`;

/** 読み上げ用 */
export function say(e: E): string {
  switch (e.t) {
    case 'hole':
      return '空き';
    case 'n':
      return 'n';
    case 'num':
      return e.v === Math.E ? 'e' : String(e.v);
    case 'add':
      return e.a.map(say).join(' 足す ');
    case 'mul':
      return e.a.map(say).join(' ');
    case 'pow':
      return `${say(e.b)} の ${say(e.e)} 乗`;
    case 'log':
      return `log ${say(e.x)}`;
    case 'logb':
      return `底が ${say(e.b)} の log ${say(e.x)}`;
    case 'lstar':
      return `ログスター ${say(e.x)}`;
    case 'alpha':
      return `アルファ ${say(e.x)}`;
    case 'div':
      return `${say(e.p)} 割る ${say(e.q)}`;
    case 'sqrt':
      return `ルート ${say(e.x)}`;
    case 'fact':
      return `${say(e.x)} の階乗`;
  }
}
