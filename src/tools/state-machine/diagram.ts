/**
 * 状態遷移図の SVG。状態は円、遷移は矢じり付きの曲線（入力で移るのは実線、時間で移るのは破線）。
 * 今の状態と、たどった矢印とラベルは client.ts が class（now・go）で光らせる
 */
import type { Scene } from './kit';

/** 状態の円の半径 */
export const R = 36;
/** ラベルの幅の見積もり（全角 13.5、半角 7.5） */
const tw = (s: string): number => [...s].reduce((p, ch) => p + (ch.charCodeAt(0) > 255 ? 13.5 : 7.5), 0);
const u = (a: number): [number, number] => [Math.cos(a), Math.sin(a)];
const f1 = (v: number): string => String(Math.round(v * 10) / 10);

export function diagramSvg(sc: Scene): string {
  const S = Object.fromEntries(sc.states.map((s) => [s.id, s]));
  let edges = '',
    labels = '';
  sc.tr.forEach((t, i) => {
    const h = t[3];
    if (h.hide) return;
    const A = S[t[0]],
      B = S[t[2]];
    let d: string,
      lx: number,
      ly: number,
      anchor = 'middle';
    if (A === B) {
      /* 自分へ戻る矢印: 円の外へ膨らむ輪 */
      const a = ((h.la ?? -90) * Math.PI) / 180,
        sp = 0.42;
      const p0 = u(a - sp),
        p1 = u(a + sp),
        c0 = u(a - 0.75),
        c1 = u(a + 0.75),
        R2 = R * 2.5;
      d = `M${f1(A.x + R * p0[0])} ${f1(A.y + R * p0[1])}C${f1(A.x + R2 * c0[0])} ${f1(A.y + R2 * c0[1])} ${f1(A.x + R2 * c1[0])} ${f1(A.y + R2 * c1[1])} ${f1(A.x + (R + 2) * p1[0])} ${f1(A.y + (R + 2) * p1[1])}`;
      const w = tw(h.lb ?? ''),
        lr = R * 1.6 + 8 + (Math.abs(Math.cos(a)) * w) / 2 + Math.abs(Math.sin(a)) * 8;
      lx = A.x + lr * Math.cos(a) + (h.lx ?? 0);
      ly = A.y + lr * Math.sin(a) + 5 + (h.ly ?? 0);
    } else {
      /* 2 つの状態の間: 中点から法線の向きへ b だけ曲げた 2 次ベジエ */
      const dx = B.x - A.x,
        dy = B.y - A.y,
        L = Math.hypot(dx, dy),
        nx = -dy / L,
        ny = dx / L,
        b = h.b ?? 0;
      const cx = (A.x + B.x) / 2 + nx * b,
        cy = (A.y + B.y) / 2 + ny * b;
      const a0 = Math.atan2(cy - A.y, cx - A.x),
        a1 = Math.atan2(cy - B.y, cx - B.x);
      const sx = A.x + R * Math.cos(a0),
        sy = A.y + R * Math.sin(a0),
        ex = B.x + (R + 2) * Math.cos(a1),
        ey = B.y + (R + 2) * Math.sin(a1);
      d = `M${f1(sx)} ${f1(sy)}Q${f1(cx)} ${f1(cy)} ${f1(ex)} ${f1(ey)}`;
      const mx = 0.25 * sx + 0.5 * cx + 0.25 * ex,
        my = 0.25 * sy + 0.5 * cy + 0.25 * ey;
      const side = b ? Math.sign(b) : (h.side ?? -1),
        w = tw(h.lb ?? ''),
        off = 7 + (Math.abs(nx) * w) / 2 + Math.abs(ny) * 8;
      lx = mx + nx * side * off + (h.lx ?? 0);
      ly = my + ny * side * off + 5 + (h.ly ?? 0);
      /* 線の横に置くラベルは線の側の端でそろえる。狭い画面で文字が大きくなっても、線と反対の側へ伸びる */
      if (Math.abs(nx) > 0.45) {
        const out = Math.sign(nx * side);
        lx -= (out * w) / 2;
        anchor = out > 0 ? 'start' : 'end';
      }
    }
    edges += `<path class="se${t[1].after != null ? ' tm' : ''}" data-e="${i}" d="${d}" marker-end="url(#sm-ah)"/>`;
    if (h.lb)
      labels += `<text class="sel" data-e="${i}" x="${f1(lx)}" y="${f1(ly)}" text-anchor="${anchor}">${h.lb}</text>`;
  });
  let states = '';
  for (const st of sc.states) {
    const lines = st.nm.split('\n');
    states += `<g class="ss" data-st="${st.id}" transform="translate(${st.x} ${st.y})"><circle class="ssr" r="${R + 5}"/><circle class="ssc" r="${R}"/>`;
    lines.forEach((ln, i) => {
      states += `<text class="ssn" y="${(i - (lines.length - 1) / 2) * 16 + 5}" text-anchor="middle">${ln}</text>`;
    });
    states += '</g>';
  }
  const marker = (id: string, cls: string) =>
    `<marker id="${id}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10Z" class="${cls}"/></marker>`;
  return (
    `<svg class="sm-sd" viewBox="${sc.vb}" role="img" aria-label="${sc.name}の状態遷移図">` +
    `<defs>${marker('sm-ah', 'ahp')}${marker('sm-ahg', 'ahg')}</defs>` +
    `<g>${edges}</g><g>${labels}</g>${states}` +
    '<path class="tmr" data-tmr d=""/><text class="ncl" data-nc text-anchor="middle">変化なし</text></svg>'
  );
}

/** 今の状態の円を光らせ、e 番の矢印とラベルを光らせる（e が null なら矢印はそのまま、−1 なら消す） */
export function lightDiagram(svg: SVGSVGElement, s: string, e: number | null): void {
  for (const g of svg.querySelectorAll<SVGGElement>('[data-st]')) g.classList.toggle('now', g.dataset.st === s);
  if (e == null) return;
  for (const p of svg.querySelectorAll<SVGElement>('[data-e]')) {
    const on = Number(p.dataset.e) === e;
    p.classList.remove('go');
    if (on) {
      /* 同じ矢印をもう一度たどったときも光り直すよう、class を付け直す前にいったん描かせる */
      void p.getBoundingClientRect();
      p.classList.add('go');
    }
    if (p.tagName === 'path') p.setAttribute('marker-end', `url(#${on ? 'sm-ahg' : 'sm-ah'})`);
  }
}

/** 時間で移る状態の周りの輪（残り p: 1 → 0） */
export function ringPath(x: number, y: number, p: number): string {
  const r = R + 9,
    a0 = -Math.PI / 2,
    a1 = a0 + Math.max(0.001, p) * 2 * Math.PI,
    big = a1 - a0 > Math.PI ? 1 : 0;
  return `M${f1(x + r * Math.cos(a0))} ${f1(y + r * Math.sin(a0))}A${r} ${r} 0 ${big} 1 ${f1(x + r * Math.cos(a1))} ${f1(y + r * Math.sin(a1))}`;
}
