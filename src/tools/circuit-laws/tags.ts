/** 図に重ねる HTML のラベルとボタン。測った値は、部品・ボタン・ほかの値と重ならない位置に置く */
export interface Btn {
  /** 読み上げの名前 */
  label: string;
  /** 選んでいるか。選ぶボタンでなければ省く */
  on?: boolean;
  go: () => void;
}
export type Spot = readonly [x: number, y: number];
/** 中心と、半分の大きさ */
type Rect = readonly [x: number, y: number, hw: number, hh: number];

export class Tags {
  private readonly els = new Map<string, HTMLElement>();
  private readonly html = new Map<string, string>();
  private readonly used = new Set<string>();
  /** よける範囲 */
  readonly taken = new Map<string, Rect>();
  private readonly last = new Map<string, Spot>();
  private readonly size = new Map<string, Spot>();
  /** 近くに置けなかったもの */
  private readonly poor = new Set<string>();
  constructor(private readonly box: HTMLElement) {}

  begin(): void {
    this.used.clear();
    this.taken.clear();
  }
  /** 中心を (x, y) [px] に合わせて置く。btn を渡すとボタンにする */
  put(key: string, cls: string, html: string, x: number, y: number, btn?: Btn): HTMLElement {
    let e = this.els.get(key);
    if (!e) {
      e = document.createElement(btn ? 'button' : 'span');
      e.dataset.key = key;
      if (e instanceof HTMLButtonElement) e.type = 'button';
      this.box.append(e);
      this.els.set(key, e);
    }
    if (btn) {
      e.onclick = btn.go;
      if (e.getAttribute('aria-label') !== btn.label) e.setAttribute('aria-label', btn.label);
      if (btn.on !== undefined) e.setAttribute('aria-pressed', String(btn.on));
    }
    if (e.className !== cls) e.className = cls;
    if (this.html.get(key) !== html) {
      this.html.set(key, html);
      e.innerHTML = html;
    }
    e.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%)`;
    this.used.add(key);
    return e;
  }
  private measure(key: string): Spot {
    const e = this.els.get(key);
    if (!e) return [0, 0];
    const id = `${e.className}|${this.html.get(key)}`,
      old = this.size.get(id);
    if (old?.[0]) return old;
    const z: Spot = [e.offsetWidth, e.offsetHeight];
    this.size.set(id, z);
    return z;
  }
  /** 図の幅か書体が変わったら測り直す */
  resized(): void {
    this.size.clear();
  }
  /** 部品など、文字のない範囲をよける */
  block(key: string, x: number, y: number, hw: number, hh: number): void {
    this.taken.set(key, [x, y, hw, hh]);
  }
  /** put したものをよける。hh は、押せる範囲より見える高さが小さいときに渡す */
  keep(key: string, x: number, y: number, hh = Number.POSITIVE_INFINITY): void {
    const [w, h] = this.measure(key);
    this.taken.set(key, [x, y, w / 2, Math.min(h / 2, hh)]);
  }
  /**
   * at の候補のうち、先にあって重ならない位置に置く。すべて重なるなら、重なりが最も小さい位置にする。
   * near は、離れすぎていないかを測る基準の点（省けば候補の先頭）。tall は見える高さ
   */
  fit(
    key: string,
    cls: string,
    html: string,
    at: readonly Spot[],
    [W, H]: Spot,
    {
      tall = Number.POSITIVE_INFINITY,
      near = at.slice(0, 1),
      btn,
    }: { tall?: number; near?: readonly Spot[]; btn?: Btn } = {},
  ): void {
    this.taken.delete(key);
    this.put(key, cls, html, ...at[0], btn);
    const [w, h0] = this.measure(key),
      h = Math.min(h0, tall),
      was = this.last.get(key);
    let best = at[0],
      least = Number.POSITIVE_INFINITY,
      poor = false;
    for (const [i, [x0, y0]] of at.entries()) {
      const x = Math.max(w / 2 + 4, Math.min(W - w / 2 - 4, x0)),
        y = Math.max(h / 2 + 4, Math.min(H - h / 2 - 4, y0)),
        far = Math.min(...near.map((q) => Math.hypot(x - q[0], y - q[1])));
      /* 前と同じ位置を少し優先し、値が変わるたびに動かないようにする */
      let cost = 0.1 * i + 1.1 * far - (was && Math.hypot(was[0] - x, was[1] - y) < 6 ? 3 : 0),
        area = 0;
      for (const [X, Y, hw, hh] of this.taken.values()) {
        const [ox, oy] = [w / 2 + hw + 2 - Math.abs(X - x), h / 2 + hh + 2 - Math.abs(Y - y)];
        if (ox <= 0 || oy <= 0) continue;
        cost += 60 + 4 * ox * oy;
        area += Math.max(0, ox - 2) * Math.max(0, oy - 2);
      }
      if (cost < least) [least, best, poor] = [cost, [x, y], area > 60 || far > (H < 380 ? 40 : 110)];
    }
    this.last.set(key, best);
    if (poor) this.poor.add(key);
    else this.poor.delete(key);
    this.put(key, cls, html, ...best, btn);
    this.taken.set(key, [...best, w / 2, h / 2]);
  }
  /** 名前が head で始まる値の中に、近くに置けないものがあれば、その組をすべて隠す */
  yield(head: string): void {
    const g = [...this.used].filter((k) => k[0] === head);
    if (!g.some((k) => this.poor.has(k))) return;
    for (const k of g) {
      this.used.delete(k);
      this.taken.delete(k);
    }
  }
  /** begin の後に置かなかったものを消す */
  end(): void {
    for (const [k, e] of this.els)
      if (!this.used.has(k)) {
        e.remove();
        for (const m of [this.els, this.html, this.last]) m.delete(k);
      }
  }
}
