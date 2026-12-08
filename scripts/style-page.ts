/**
 * scripts/style.ts がページの中へ流す関数。toString() で文字列にして渡すので、外の名前を使わない
 * （取り込み・外の定数・ほかの関数を参照しない）。型だけは外のものを使ってよい
 */

/** 1 回の記録（1 ページ・1 つの配色・1 つの幅） */
export interface StyleRec {
  /** 文書の大きさ（scrollWidth, scrollHeight）。横にはみ出したかどうかが分かる */
  doc: [number, number];
  /**
   * 要素。1 つは [親の番号, タグ, 同じタグの兄弟の中での順, 目印, x, y, 幅, 高さ, 値の組の番号]。
   * 番号は els の中の位置。親のないもの（html）は -1。x・y は文書の左上から、矩形は 0.01 に丸める
   */
  els: (string | number)[][];
  /** ::before・::after の中身（content）があるもの。1 つは [要素の番号, 名前, 値の組の番号] */
  pseudo: (string | number)[][];
  /** 値の組。props と同じ順に並べた計算後の値。同じ組は 1 つにまとめる */
  sigs: string[][];
}

/**
 * 文書のどの要素の計算後スタイルと矩形も記録する。head の中と、描かない要素（script・style など）は記録しない。
 * props は記録するプロパティ名（CSS の名前）
 */
export function collectStyles(props: string[]): StyleRec {
  const SKIP = new Set(['head', 'script', 'style', 'template', 'noscript', 'link', 'meta', 'title', 'base']);
  const sigs: string[][] = [],
    sigIndex = new Map<string, number>();
  /*
   * margin と top・right・bottom・left は、auto や % を使った値（used value）に直して返される。
   * 直す元の配置の計算が前後するため、同じ画面でも値が揺れる（margin: 0 auto が 0px と 50px になる）。
   * 要素のものは、計算値（auto や % のまま）を typed OM から読む
   */
  const SIDES = ['margin-top', 'margin-right', 'margin-bottom', 'margin-left'];
  const sigOf = (cs: CSSStyleDeclaration, el?: Element): number => {
    const map = el?.computedStyleMap?.();
    const v = props.map((p) => {
      if (map) {
        if (p === 'margin') return SIDES.map((s) => String(map.get(s))).join(' ');
        if (p === 'top' || p === 'right' || p === 'bottom' || p === 'left') return String(map.get(p));
      }
      return cs.getPropertyValue(p);
    });
    const k = v.join('\u0001');
    let i = sigIndex.get(k);
    if (i === undefined) {
      i = sigs.length;
      sigs.push(v);
      sigIndex.set(k, i);
    }
    return i;
  };
  const round = (n: number) => Math.round(n * 100) / 100;
  const label = (el: Element) => {
    let s = el.tagName.toLowerCase();
    if (el.id) s += `#${el.id}`;
    const cl = (el.getAttribute('class') ?? '').split(/\s+/).filter(Boolean).slice(0, 3);
    if (cl.length) s += `.${cl.join('.')}`;
    return s.length > 80 ? `${s.slice(0, 80)}…` : s;
  };
  const els: (string | number)[][] = [],
    pseudo: (string | number)[][] = [];
  const index = new Map<Element, number>();
  const sx = window.scrollX,
    sy = window.scrollY;
  const walk = (el: Element, parent: number, nth: number) => {
    if (SKIP.has(el.localName)) return;
    const me = els.length,
      r = el.getBoundingClientRect(),
      cs = getComputedStyle(el);
    index.set(el, me);
    els.push([
      parent,
      el.tagName.toLowerCase(),
      nth,
      label(el),
      round(r.left + sx),
      round(r.top + sy),
      round(r.width),
      round(r.height),
      sigOf(cs, el),
    ]);
    for (const name of ['::before', '::after']) {
      const pc = getComputedStyle(el, name),
        content = pc.getPropertyValue('content');
      if (content !== 'none' && content !== 'normal') pseudo.push([me, name, sigOf(pc)]);
    }
    /* 順は、同じタグの兄弟の中で数える。別のタグの要素を足したり、描かない要素を動かしたりしても、後ろの兄弟の道筋がずれない */
    const seen = new Map<string, number>();
    for (const c of el.children) {
      const n = (seen.get(c.localName) ?? 0) + 1;
      seen.set(c.localName, n);
      walk(c, me, n);
    }
  };
  walk(document.documentElement, -1, 1);
  const root = document.documentElement;
  return { doc: [root.scrollWidth, root.scrollHeight], els, pseudo, sigs };
}
