/** 図の上のマウス・指・キーの操作。部品と鍵の見分けは pick に任せ、起きたことだけを知らせる */
export interface Hit {
  /** 部品の id と鍵の番号（全体に通る部品は -1） */
  id: string;
  n: number;
}
export interface PointerActions {
  pick: (u: number, v: number) => Hit | null;
  rotate: (da: number, de: number) => void;
  pan: (dx: number, dy: number) => void;
  zoom: (k: number, at?: readonly [number, number]) => void;
  /** 視点を「斜め」に戻す */
  home: () => void;
  /** 鍵を押した・離した */
  key: (n: number, on: boolean, mouse: boolean) => void;
  /** 鍵でない所を押した。何もなければ null */
  tap: (h: Hit | null) => void;
  /** 指している部品が変わった（鍵の上と、何もない所では null） */
  hover: (h: Hit | null) => void;
  /** マウスが動いた */
  move: (e: PointerEvent) => void;
  /** 動いている部品があるか。あれば、指している部品を調べない */
  busy: () => boolean;
}
const KEYTOP = ['keytop', 'keyfront', 'keyblack'];
const isKey = (h: Hit | null): h is Hit => !!h && h.n >= 0 && KEYTOP.includes(h.id);
/** タッチで鍵を弾くときの、押している時間 [ms] */
const TAP_MS = 180;
/** 動かしたとみなすまでの長さ [px] */
const SLOP = { touch: 8, mouse: 4 };

interface Down {
  x: number;
  y: number;
  x0: number;
  y0: number;
  moved: boolean;
  /** 押している鍵 */
  key: number | null;
  /** 平行移動か（右か中のボタン・Shift） */
  slide: boolean;
}

export function listen(el: HTMLElement, on: PointerActions): void {
  const downs = new Map<number, Down>(),
    uv = (e: { clientX: number; clientY: number }): [number, number] => {
      const r = el.getBoundingClientRect();
      return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
    };
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  el.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button > 2) return;
    el.setPointerCapture(e.pointerId);
    const play = e.pointerType !== 'touch' && e.button === 0 && !e.shiftKey,
      h = play ? on.pick(...uv(e)) : null,
      key = isKey(h) ? h.n : null;
    downs.set(e.pointerId, {
      x: e.clientX,
      y: e.clientY,
      x0: e.clientX,
      y0: e.clientY,
      moved: false,
      key,
      slide: e.button !== 0 || e.shiftKey,
    });
    if (key !== null) on.key(key, true, e.pointerType === 'mouse');
    on.hover(null);
  });

  let asked = 0;
  const hover = (e: PointerEvent) => {
    if (e.pointerType === 'touch' || asked) return;
    asked = requestAnimationFrame(() => {
      asked = 0;
      if (downs.size) return;
      const h = on.busy() ? null : on.pick(...uv(e));
      el.style.cursor = h ? 'pointer' : '';
      on.hover(isKey(h) ? null : h);
      on.move(e);
    });
  };
  el.addEventListener('pointermove', (e) => {
    const p = downs.get(e.pointerId);
    if (!p) {
      hover(e);
      return;
    }
    if (p.key !== null) return;
    const two = downs.size === 2 ? [...downs.values()] : null,
      gap = () => (two ? Math.hypot(two[0].x - two[1].x, two[0].y - two[1].y) : 0),
      gap0 = gap(),
      dx = e.clientX - p.x,
      dy = e.clientY - p.y;
    if (!p.moved && !two) {
      /* 指は横に動かしたときだけ回し、縦のスクロールを妨げない */
      const far =
        e.pointerType === 'touch'
          ? Math.abs(e.clientX - p.x0) >= SLOP.touch
          : Math.hypot(e.clientX - p.x0, e.clientY - p.y0) >= SLOP.mouse;
      if (!far) return;
    }
    const first = !p.moved && !two;
    p.moved = true;
    p.x = e.clientX;
    p.y = e.clientY;
    if (first) return;
    if (two) {
      const gap1 = gap();
      on.pan(dx / 2, dy / 2);
      if (gap0 > 8 && gap1 > 8) on.zoom(gap0 / gap1);
    } else if (p.slide) on.pan(dx, dy);
    else on.rotate(-dx * 0.32, dy * 0.28);
  });
  /** 指で軽く触れて弾いた鍵を離すタイマー。同じ鍵を続けて触れたら、後の分だけを使う */
  const taps = new Map<number, ReturnType<typeof setTimeout>>();
  const end = (e: PointerEvent) => {
    const p = downs.get(e.pointerId);
    if (!p) return;
    downs.delete(e.pointerId);
    const mouse = e.pointerType === 'mouse';
    if (p.key !== null) {
      on.key(p.key, false, mouse);
      return;
    }
    if (e.type !== 'pointerup' || p.moved || downs.size) return;
    const h = on.pick(...uv(e));
    if (e.pointerType === 'touch' && isKey(h)) {
      clearTimeout(taps.get(h.n));
      on.key(h.n, true, mouse);
      taps.set(
        h.n,
        setTimeout(() => on.key(h.n, false, mouse), TAP_MS),
      );
    } else on.tap(h);
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
  el.addEventListener('pointerleave', () => on.hover(null));
  /* 修飾キーのないホイールはページのスクロールに渡す */
  el.addEventListener(
    'wheel',
    (e) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      on.zoom(Math.exp(e.deltaY * 0.004), uv(e));
    },
    { passive: false },
  );
  const KEYS: Record<string, () => void> = {
    ArrowLeft: () => on.rotate(-6, 0),
    ArrowRight: () => on.rotate(6, 0),
    ArrowUp: () => on.rotate(0, 4),
    ArrowDown: () => on.rotate(0, -4),
    '+': () => on.zoom(0.85),
    ';': () => on.zoom(0.85),
    '-': () => on.zoom(1 / 0.85),
    '0': () => on.home(),
  };
  el.addEventListener('keydown', (e) => {
    const f = KEYS[e.key];
    if (!f || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    f();
  });
}
