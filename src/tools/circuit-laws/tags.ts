/** 図に重ねる HTML のラベルとボタン。測った値は、部品・ボタン・ほかの値と重ならない位置に置く */
export interface Btn {
  /** 読み上げの名前 */
  label: string;
  /** 選んでいるか。選ぶボタンでなければ省く */
  on?: boolean;
  /** 文字の周りの余白が隣のボタンに掛かるとき、余白を削ってよい */
  soft?: true;
  go: () => void;
}
export type Spot = readonly [x: number, y: number];
/** 中心と、半分の大きさ */
type Rect = readonly [x: number, y: number, hw: number, hh: number];
/** 左上と右下 */
export type Box = readonly [l: number, t: number, r: number, b: number];

/**
 * box のうち、others に掛からない最も広い部分。幅と高さは least より小さくしない。
 * すべては避けられないときは、重なる相手が最も少ない部分を返す
 */
export function clear(box: Box, others: readonly Box[], least = 14): Box {
  const size = (q: Box): number => (q[2] - q[0]) * (q[3] - q[1]);
  let best = box,
    few = Number.POSITIVE_INFINITY;
  /* 相手ごとに 4 つの辺のどこを削るかを、すべて試す。1 つずつ決めると、後の相手を避けられなくなることがある */
  const cut = (now: Box, from: number, hit: number): void => {
    if (hit > few || (hit === few && size(now) <= size(best))) return;
    const [l, t, r, b] = now;
    for (let i = from; i < others.length; i++) {
      const o = others[i];
      if (o[0] >= r || o[2] <= l || o[1] >= b || o[3] <= t) continue;
      const parts = (
        [
          [o[2], t, r, b],
          [l, t, o[0], b],
          [l, o[3], r, b],
          [l, t, r, o[1]],
        ] satisfies Box[]
      )
        .filter((q) => q[2] - q[0] >= least && q[3] - q[1] >= least)
        .sort((p, q) => size(q) - size(p));
      for (const q of parts) cut(q, i + 1, hit);
      if (!parts.length) cut(now, i + 1, hit + 1);
      return;
    }
    [best, few] = [now, hit];
  };
  cut(box, 0, 0);
  return best;
}

export class Tags {
  private readonly els = new Map<string, HTMLElement>();
  private readonly html = new Map<string, string>();
  private readonly used = new Set<string>();
  /** よける範囲 */
  readonly taken = new Map<string, Rect>();
  private readonly last = new Map<string, Spot>();
  private readonly size = new Map<string, Spot>();
  private readonly pos = new Map<string, Spot>();
  /** 部品や導線に重ねた、押せる範囲。trim で隣のボタンの分を除く */
  private readonly areas = new Map<string, Box>();
  private readonly soft = new Set<string>();
  /** 近くに置けなかったもの */
  private readonly poor = new Set<string>();
  constructor(private readonly box: HTMLElement) {}

  begin(): void {
    this.used.clear();
    this.taken.clear();
    this.areas.clear();
    this.soft.clear();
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
      if (btn.soft) this.soft.add(key);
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
    this.pos.set(key, [x, y]);
    return e;
  }
  /** 部品や導線の、幅 w・高さ h の押せる範囲を置く */
  area(key: string, cls: string, x: number, y: number, w: number, h: number, btn: Btn): void {
    this.put(key, cls, '<span></span>', x, y, btn);
    this.areas.set(key, [x - w / 2, y - h / 2, x + w / 2, y + h / 2]);
  }
  /** 押せる範囲を、ほかのボタンに重ならない大きさにする。すべて置いた後に呼ぶ。held は動かしている最中のもの */
  trim(held = ''): void {
    const others: Box[] = [],
      names: [string, Box][] = [];
    for (const k of this.used) {
      if (k === held || this.areas.has(k) || !(this.els.get(k) instanceof HTMLButtonElement)) continue;
      const [x, y] = this.pos.get(k) ?? [0, 0],
        [w, h] = this.measure(k),
        box: Box = [x - w / 2, y - h / 2, x + w / 2, y + h / 2];
      if (this.soft.has(k)) names.push([k, box]);
      else others.push(box);
    }
    for (const [k, box] of [...names, ...this.areas]) {
      const [l, t, r, b] = clear(box, others),
        e = this.els.get(k);
      others.push([l, t, r, b]);
      if (!e) continue;
      const [x, y] = [(l + r) / 2, (t + b) / 2],
        [w, h] = [r - l, b - t],
        move = `transform:translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%)`;
      if (this.soft.has(k) && w * h > (box[2] - box[0]) * (box[3] - box[1]) - 0.01) {
        e.style.cssText = move;
        continue;
      }
      /* 削った分だけ中身をずらし、文字や線の位置を変えない */
      const [dx, dy] = [(box[0] + box[2]) / 2 - x, (box[1] + box[3]) / 2 - y];
      e.style.cssText = `${move};width:${w.toFixed(1)}px;height:${h.toFixed(1)}px;min-width:0;min-height:0;--dx:${dx.toFixed(1)}px;--dy:${dy.toFixed(1)}px`;
    }
  }
  private measure(key: string): Spot {
    const e = this.els.get(key);
    if (!e) return [0, 0];
    const id = `${e.className}|${this.html.get(key)}`,
      old = this.size.get(id);
    if (old?.[0]) return old;
    /* trim で付けた大きさを外して測る */
    e.style.cssText = `transform:${e.style.transform}`;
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
        for (const m of [this.els, this.html, this.last, this.pos]) m.delete(k);
      }
  }
}
