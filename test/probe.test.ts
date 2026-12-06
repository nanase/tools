import { createHash } from 'node:crypto';
import { it } from 'vitest';

const fns: Record<string, (x: number) => number> = {
  'x**2': (x) => x ** 2,
  'x**3': (x) => x ** 3,
  'x**4': (x) => x ** 4,
  'x**0.25': (x) => Math.abs(x) ** 0.25,
  'x**1.5': (x) => Math.abs(x) ** 1.5,
  'x**-1': (x) => (x || 1) ** -1,
  exp: Math.exp,
  log: (x) => Math.log(Math.abs(x) + 1e-3),
  log10: (x) => Math.log10(Math.abs(x) + 1e-3),
  log2: (x) => Math.log2(Math.abs(x) + 1e-3),
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  tanh: Math.tanh,
  atan: Math.atan,
  atan2: (x) => Math.atan2(x, 1.7),
  sqrt: (x) => Math.sqrt(Math.abs(x)),
  cbrt: Math.cbrt,
  hypot: (x) => Math.hypot(x, 1.3),
  sinh: Math.sinh,
  cosh: Math.cosh,
  expm1: Math.expm1,
  log1p: (x) => Math.log1p(Math.abs(x)),
};

it('probe', () => {
  const out: string[] = [];
  for (const [name, f] of Object.entries(fns)) {
    const h = createHash('sha1');
    const b = new Float64Array(1);
    for (let i = -20000; i <= 20000; i++) {
      b[0] = f(i * 0.00137 + 0.0003);
      h.update(Buffer.from(b.buffer));
    }
    out.push(`PROBE|${name}|${h.digest('hex').slice(0, 10)}`);
  }
  console.log(out.join('\n'));
});
