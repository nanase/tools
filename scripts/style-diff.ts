/**
 * 計算後スタイルの記録（scripts/style-page.ts の StyleRec）どうしを比べる。scripts/style.ts が使う
 */
import type { StyleRec } from './style-page';

/** 変化 1 つ。同じ key のものは数えてまとめる */
export interface Change {
  key: string;
  /** どの要素か（目印と道筋の末尾） */
  where: string;
}

/** 要素の道筋と、道筋 → 内容の対応 */
function index(rec: StyleRec) {
  const path: string[] = [],
    map = new Map<string, { label: string; rect: string; sig: string[] }>();
  rec.els.forEach((e, i) => {
    const parent = e[0] as number;
    path[i] = `${parent < 0 ? '' : path[parent]}/${e[1]}${e[2]}`;
    map.set(path[i] as string, {
      label: e[3] as string,
      rect: `${e[4]},${e[5]} ${e[6]}x${e[7]}`,
      sig: rec.sigs[e[8] as number] as string[],
    });
  });
  for (const [el, name, sig] of rec.pseudo) {
    const base = path[el as number] as string;
    map.set(`${base}${name}`, {
      label: `${(rec.els[el as number] as (string | number)[])[3]}${name}`,
      rect: '',
      sig: rec.sigs[sig as number] as string[],
    });
  }
  return map;
}

const short = (v: string) => (v.length > 120 ? `${v.slice(0, 120)}…` : v);

/** 1 つの組み合わせの変化 */
export function diffRec(props: readonly string[], a: StyleRec, b: StyleRec): Change[] {
  const out: Change[] = [];
  if (a.doc[0] !== b.doc[0] || a.doc[1] !== b.doc[1])
    out.push({ key: `文書の大きさ ${a.doc.join('x')} → ${b.doc.join('x')}`, where: '文書' });
  const ia = index(a),
    ib = index(b);
  for (const [k, x] of ia) {
    const y = ib.get(k);
    const where = `${x.label} ${k.split('/').slice(-3).join('/')}`;
    if (!y) {
      out.push({ key: '要素が無くなった', where });
      continue;
    }
    if (x.rect !== y.rect) out.push({ key: '位置か大きさが変わった', where: `${where}  ${x.rect} → ${y.rect}` });
    for (let i = 0; i < props.length; i++) {
      const p = x.sig[i] as string,
        q = y.sig[i] as string;
      if (p !== q) out.push({ key: `${props[i]}: ${short(p)} → ${short(q)}`, where });
    }
  }
  for (const [k, y] of ib)
    if (!ia.has(k)) out.push({ key: '要素が増えた', where: `${y.label} ${k.split('/').slice(-3).join('/')}` });
  return out;
}

/** 変化を key ごとにまとめて、多い順の行にする */
export function group(changes: Change[]): { key: string; n: number; samples: string[] }[] {
  const m = new Map<string, { key: string; n: number; samples: string[] }>();
  for (const c of changes) {
    const g = m.get(c.key) ?? { key: c.key, n: 0, samples: [] };
    g.n++;
    if (g.samples.length < 2) g.samples.push(c.where);
    m.set(c.key, g);
  }
  return [...m.values()].sort((p, q) => q.n - p.n);
}
