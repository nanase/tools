/**
 * セグメントボタン（.seg）で選び直したとき、選んだボタンの塗りを前のボタンから滑らせる。
 * 塗りは .seg の ::before に描き、位置と大きさを CSS 変数（--sl-x・--sl-y・--sl-w・--sl-h・--sl-r）で渡す（site.css）。
 * 動かすのは、押されたボタンが 1 つだけの .seg に限る。無いときと 2 つ以上のときは data-sl を外し、ボタン自身の塗りに戻す。
 * どのページのスクリプトが aria-pressed を書き換えても追えるよう、文書全体の aria-pressed の変化を見る
 */

const SEG = '.seg';
const PRESSED = 'button[aria-pressed="true"]';

/** seg の塗りを、押されたボタンへ置く。now なら動かさずにその場へ置く */
function place(seg: HTMLElement, now: boolean): void {
  const on = seg.querySelectorAll<HTMLElement>(PRESSED);
  const b = on.length === 1 ? on[0] : null;
  /* 隠れている間は測れない。見えたときに ResizeObserver から呼ばれる */
  if (!b || b.offsetParent !== seg) {
    delete seg.dataset.sl;
    return;
  }
  const s = seg.style;
  s.setProperty('--sl-x', `${b.offsetLeft}px`);
  s.setProperty('--sl-y', `${b.offsetTop}px`);
  s.setProperty('--sl-w', `${b.offsetWidth}px`);
  s.setProperty('--sl-h', `${b.offsetHeight}px`);
  s.setProperty('--sl-r', getComputedStyle(b).borderTopLeftRadius);
  /* 初めて置くときは ::before ができたばかりで動かない。大きさが変わっただけのときは "now" で動きを止め、次のコマで戻す */
  if (now && seg.dataset.sl !== undefined) {
    seg.dataset.sl = 'now';
    requestAnimationFrame(() => {
      if (seg.dataset.sl === 'now') seg.dataset.sl = '';
    });
  } else seg.dataset.sl = '';
}

/** initToolPage から 1 度だけ呼ぶ */
export function initSegSlide(): void {
  /* 観察の仕組みが無い環境（試験の偽の DOM）では動かさない。塗りはボタン自身のまま */
  if (typeof MutationObserver === 'undefined' || typeof ResizeObserver === 'undefined') return;
  const seen = new WeakSet<HTMLElement>();
  const ro = new ResizeObserver((es) => {
    for (const e of es) place(e.target as HTMLElement, true);
  });
  const watch = (seg: HTMLElement): void => {
    if (seen.has(seg)) return;
    seen.add(seg);
    /* ボタンの幅は字（フォントの読み込み）でも変わるので、ボタンも見る */
    ro.observe(seg);
    for (const b of seg.querySelectorAll('button')) ro.observe(b);
  };
  for (const seg of document.querySelectorAll<HTMLElement>(SEG)) watch(seg);
  new MutationObserver((ms) => {
    const dirty = new Set<HTMLElement>();
    for (const m of ms) {
      const t = m.target as Element;
      if (m.type === 'attributes') {
        const seg = t.parentElement?.closest<HTMLElement>(SEG);
        if (seg) dirty.add(seg);
        continue;
      }
      /* 後から足された .seg（サンプルを替えたときに作り直す欄など） */
      for (const n of m.addedNodes) {
        if (!(n instanceof HTMLElement)) continue;
        const segs = n.matches(SEG) ? [n] : [...n.querySelectorAll<HTMLElement>(SEG)];
        for (const seg of segs) {
          watch(seg);
          dirty.add(seg);
        }
        const seg = n.closest<HTMLElement>(SEG);
        if (seg && n instanceof HTMLButtonElement) {
          ro.observe(n);
          dirty.add(seg);
        }
      }
    }
    for (const seg of dirty) place(seg, false);
  }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-pressed'] });
}
