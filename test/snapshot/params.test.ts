/**
 * 入力の定義（params.ts）の表記と確定する値の固定。
 * 定義ごとに、値の並び・代表の値での表記（format）・確定する値（fix・snap・範囲への丸め）を書き出す。
 * 並びの長い定義は、先頭と末尾と等間隔の値だけを見る
 */
import { describe, expect, it } from 'vitest';
import { accept, formatter, kindOf, previewText, resolve, valueList } from '../../src/lib/ui/param-core';
import type { ParamDef } from '../../src/lib/ui/param-def';
import { show, snapPath } from './support';

const loaders = import.meta.glob('../../src/tools/*/params.ts');

const isDef = (x: unknown): x is ParamDef => {
  const o = x as Record<string, unknown> | null;
  return !!o && typeof o === 'object' && typeof o.k === 'string' && 'min' in o && 'max' in o && 'pre' in o;
};

/** エクスポートの中の定義を、出てきた順に集める（同じ定義を指す別名は 1 つにする） */
function defsOf(mod: Record<string, unknown>): [string, ParamDef][] {
  const seen = new Set<unknown>(),
    out: [string, ParamDef][] = [];
  const walk = (v: unknown, path: string, depth: number) => {
    if (isDef(v)) {
      if (!seen.has(v)) {
        seen.add(v);
        out.push([path, v]);
      }
      return;
    }
    if (depth > 2 || !v || typeof v !== 'object') return;
    for (const [k, x] of Object.entries(v)) walk(x, `${path}.${k}`, depth + 1);
  };
  for (const [k, v] of Object.entries(mod)) walk(v, k, 0);
  return out;
}

const attempt = <T>(f: () => T): T | string => {
  try {
    return f();
  } catch (e) {
    return `throws ${(e as Error).message.slice(0, 60)}`;
  }
};

/** 並びから、先頭・末尾・等間隔の値を最大 n 個選ぶ */
const pick = (L: readonly number[], n: number): number[] => {
  if (L.length <= n) return [...L];
  return Array.from({ length: n }, (_, i) => L[Math.round((i * (L.length - 1)) / (n - 1))]);
};

const S = (x: unknown): string => (typeof x === 'string' ? x : show(x));

/** 値を変えた理由の文と入力中の案内で、末尾に「。」が 1 つだけ付いていないものを集める */
function badEnds(d: ParamDef): string[] {
  const list = attempt(() => valueList(d, 12)),
    L = Array.isArray(list) ? list : [],
    f = formatter(d),
    span = Math.abs(d.max - d.min);
  /* 範囲の外・端・並びや整数から外れた値 */
  const values = [d.min - span * 0.1 - 1, d.max + span * 0.5 + 1, d.min + span * 0.3137, d.min + span * 0.7219];
  return values.flatMap((v) => {
    const r = attempt(() => resolve(d, L, f, v));
    if (typeof r === 'string' || !r.why) return [];
    return [r.why, previewText(r, v, f)].filter((t) => !/^[^。]+。$/.test(t));
  });
}

/** 範囲の端の値を断る定義。sign に pos と書いてあるので、下限の 0 を受け付けない */
const REFUSES_END = new Set(['piano-action drop 0']);

/** 1 つの定義を書き出す。値ごとに 1 行で、前の列と同じ値は = にする */
function rows(d: ParamDef): string {
  const list = attempt(() => valueList(d, 12)),
    L = Array.isArray(list) ? list : [];
  /* 下限・上限・範囲外の上下の値は必ず入れる（確定する値の丸めを固定するため）。残りは 12 個に収まるよう間引く */
  const span = Math.abs(d.max - d.min);
  const must = [d.min, d.max, d.v, d.min - span * 0.1 || -1, d.max + span * 0.5 || 1];
  const extra = [...d.pre.map((p) => p[0]), ...pick(L, 4), (d.min + d.max) / 2];
  const uniq = (xs: number[]) => [...new Set(xs.map((x) => Number(x.toPrecision(12))))];
  const need = uniq(must),
    rest = uniq(extra).filter((x) => !need.includes(x));
  const values = [...need, ...pick(rest, Math.max(0, 12 - need.length))]
    .filter((x, i, a) => a.indexOf(x) === i)
    .sort((a, b) => a - b);
  const f = formatter(d);
  const head = [
    `kind ${kindOf(d)}  range ${show([d.min, d.max, d.v])}  unit ${JSON.stringify(d.unit)}`,
    `list ${Array.isArray(list) ? `${L.length} ${show(pick(L, 8))}` : list}`,
    `pre ${d.pre.map((p) => `${show(p[0])}=${p[1]}`).join(' ')}`,
  ];
  const lines = values.map((v) => {
    const input = S(attempt(() => f.input(v))),
      view = S(attempt(() => f.view(v))),
      step = S(attempt(() => f.step(v))),
      text = S(attempt(() => f.text(v))),
      preview = S(attempt(() => f.preview(v))),
      fx = attempt(() => d.fix?.(v)),
      r = attempt(() => resolve(d, L, f, v));
    const rs = typeof r === 'string' ? r : `${show(r.w)}${r.why ? ` ${r.why}` : ''}${r.bound ? ` [${r.bound}]` : ''}`;
    const cols = [
      show(v),
      input,
      view === input ? '=' : view,
      step === input ? '=' : step,
      text,
      preview === text ? '=' : preview,
      fx ? (typeof fx === 'string' ? fx : `${show(fx[0])} ${fx[1]}`) : '-',
      rs === show(v) ? '=' : rs,
    ];
    return `  ${cols.join(' | ')}`;
  });
  return [...head, '  v | input | view | step | text | preview | fix | resolve', ...lines].join('\n');
}

/** ParamDef を 1 つも持たない params.ts。ここにない params.ts で定義が見つからなければ落ちる */
const NO_DEFS = new Set([
  'demosaic',
  'fft',
  'gif',
  'image-corruption',
  'jupiter',
  'passive-combination',
  'png',
  'saturn',
  'sunrise',
  'wavelet',
]);

describe('params.ts の表記と確定する値', () => {
  for (const [path, load] of Object.entries(loaders)) {
    const tool = path.split('/')[4];
    it(tool, async () => {
      const defs = defsOf((await load()) as Record<string, unknown>);
      if (!defs.length) {
        expect(NO_DEFS.has(tool), `${tool}: 定義が見つからない（ParamDef の形が変わった？）`).toBe(true);
        return;
      }
      expect(NO_DEFS.has(tool), `${tool}: 定義があるので NO_DEFS から外す`).toBe(false);
      expect(defs.flatMap(([, d]) => badEnds(d))).toEqual([]);
      const refused = defs.flatMap(([, d]) =>
        [d.min, d.max].filter((v) => !accept(d, v)).map((v) => `${tool} ${d.k} ${v}`),
      );
      expect(refused.filter((x) => !REFUSES_END.has(x))).toEqual([]);
      const text = defs.map(([p, d]) => `## ${p} (${d.k})\n${rows(d)}\n`).join('\n');
      await expect(text).toMatchFileSnapshot(snapPath('params', tool));
    });
  }
});
