/**
 * scripts/layout.ts がページの中へ流す関数。toString() で文字列にして渡すので、外の名前を使わない
 * （取り込み・外の定数・ほかの関数を参照しない）。型だけは外のものを使ってよい
 */

/** 崩れの種類 */
export type Kind = 'page-overflow' | 'frame-overflow' | 'overlap' | 'text-clip' | 'invisible' | 'shared-style';

/** 要素の目印 */
export interface ElRef {
  /** document.querySelector で引ける道筋 */
  path: string;
  /** タグ名・id・クラス名（3 つまで） */
  label: string;
  /** 中の文字の先頭 */
  text: string;
  /** 文書の左上からの [x, y, 幅, 高さ]。0.1 px に丸める */
  rect: [number, number, number, number];
}

/** 見つけた崩れ 1 件 */
export interface Found {
  kind: Kind;
  /** はみ出した・重なった・切れた・見えない要素 */
  el: ElRef;
  /** 比べた相手。枠からのはみ出し・文字の切れでは枠、重なりでは重なった相手。文書のはみ出しでは無い */
  other?: ElRef;
  /** 何 px はみ出したか（辺ごと）。重なりでは重なった幅と高さ */
  px: Partial<Record<'left' | 'right' | 'top' | 'bottom' | 'width' | 'height', number>>;
  /** 見えない理由など */
  note?: string;
  /** 合った許可リストの番号（cfg.allow の中の位置）。合わなければ無い */
  allowed?: number;
  /** 折りたたみ（details・閉じたパネル・「その他」）を開いてから出た */
  opened?: boolean;
}

export interface CheckCfg {
  /** これを超えたら崩れとみなす [px] */
  tol: number;
  /** 調べる範囲のセレクタ。null なら文書全体 */
  scope: string | null;
  /**
   * 共通の部品（上部バー・メニュー・フッタ）の根のセレクタ。ページの CSS を外すと見た目が変わる要素を shared-style として出す
   */
  shared: string[];
  /**
   * 閉じている共通の部品（閉じたメニュー）の根のセレクタ。shared の根の中にあるもの。
   * 根の中は shared-style で比べず、根がページの CSS の有無のどちらでも描かれていない（display: none）ことを確かめる。
   * 中はその部品を開いた状態で調べる（scripts/layout.ts の「メニュー」）。分けておくと、中だけに影響する変更では本文を調べ直さずに済む
   */
  closed: string[];
  /**
   * 許可リスト。kind が null ならどの種類にも合う。合わせるのは el（重なりでは el か other）。
   * pair があれば、重なりの相手がそれに合うときだけ合う
   */
  allow: { kind: Kind | null; selector: string; pair: string | null }[];
}

/**
 * 文書の崩れを調べる。描かれている要素だけを見る（display:none の中は、意図して隠したのか分からないので見ない）
 * - page-overflow: 文書の幅（ビューポート）から横にはみ出した要素
 * - frame-overflow: 枠（四辺の罫線か背景か影のある箱）からはみ出した要素。overflow が auto・scroll の箱の中は見ない
 * - overlap: ボタンなど操作する要素どうしの重なり
 * - text-clip: ボタンなどの文字が箱から出ているか、overflow で切られている
 * - invisible: 文字を持つのに visibility で隠れたか、大きさが 0 の要素
 * - shared-style: 共通の部品の要素で、サイト共通の CSS（SiteLayout）・フォント・動きを止める CSS のほかを外すと、見た目か大きさが変わるもの
 *   閉じた部品（cfg.closed）は中を比べず、根が描かれていれば（display: none でなければ）出す
 * どれも、親が同じ相手に同じ向きではみ出しているときは親だけを数える（はみ出しの元だけを出す）
 */
export function checkLayout(cfg: CheckCfg): Found[] {
  const { tol } = cfg;
  const de = document.documentElement;
  const sx = window.scrollX,
    sy = window.scrollY;
  /** レイアウトのビューポートの幅（スマホで拡大・縮小しても変わらない） */
  const vw = de.clientWidth;
  const r1 = (n: number) => Math.round(n * 10) / 10;
  const found: Found[] = [];

  /* ---------- 目印 ---------- */
  const esc = (s: string) => CSS.escape(s);
  const pathOf = (el: Element): string => {
    const parts: string[] = [];
    for (let e: Element | null = el; e && e !== de; e = e.parentElement) {
      if (e.id && document.querySelectorAll(`#${esc(e.id)}`).length === 1) {
        parts.unshift(`#${esc(e.id)}`);
        break;
      }
      let s = e.localName;
      const cl = [...e.classList].slice(0, 2);
      if (cl.length) s += cl.map((c) => `.${esc(c)}`).join('');
      const p = e.parentElement;
      if (p) {
        const same = [...p.children].filter((c) => c.localName === e?.localName);
        if (same.length > 1) s += `:nth-of-type(${same.indexOf(e) + 1})`;
      }
      parts.unshift(s);
    }
    return parts.join(' > ') || 'html';
  };
  const labelOf = (el: Element) => {
    let s = el.localName;
    if (el.id) s += `#${el.id}`;
    const cl = [...el.classList].slice(0, 3);
    if (cl.length) s += `.${cl.join('.')}`;
    return s;
  };
  const rectOf = (r: DOMRect): [number, number, number, number] => [
    r1(r.left + sx),
    r1(r.top + sy),
    r1(r.width),
    r1(r.height),
  ];
  const refOf = (el: Element, r?: DOMRect): ElRef => ({
    path: pathOf(el),
    label: labelOf(el),
    text: (el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 40),
    rect: rectOf(r ?? el.getBoundingClientRect()),
  });

  /* ---------- 箱の性質 ---------- */
  /** 色が透明か。計算後の色は rgb(r, g, b)・rgba(r, g, b, a)・color(… / a) の形で出る */
  const transparent = (c: string) => {
    if (c === 'transparent') return true;
    const a = /\/\s*([\d.]+%?)\s*\)$/.exec(c) ?? /^rgba\([^,]+,[^,]+,[^,]+,\s*([\d.]+%?)\)$/.exec(c);
    return !!a && Number.parseFloat(a[1] ?? '1') === 0;
  };
  /** 枠か。四辺の罫線、背景、影のどれかがある、インラインでない箱 */
  const isFrame = (el: Element, cs: CSSStyleDeclaration) => {
    if (el === de || el === document.body || el.localName === 'main') return false;
    if (cs.display === 'inline' || cs.display === 'contents') return false;
    const sides = ['top', 'right', 'bottom', 'left'].every(
      (s) =>
        Number.parseFloat(cs.getPropertyValue(`border-${s}-width`)) > 0 &&
        cs.getPropertyValue(`border-${s}-style`) !== 'none' &&
        !transparent(cs.getPropertyValue(`border-${s}-color`)),
    );
    return sides || !transparent(cs.backgroundColor) || cs.backgroundImage !== 'none' || cs.boxShadow !== 'none';
  };
  const CONTROL_ROLES = new Set(['button', 'tab', 'radio', 'switch', 'checkbox', 'option', 'menuitem', 'slider']);
  /** 操作する要素か */
  const isControl = (el: Element, cs: CSSStyleDeclaration) => {
    const n = el.localName;
    if (n === 'button' || n === 'select' || n === 'textarea' || n === 'summary') return true;
    if (n === 'input') return (el as HTMLInputElement).type !== 'hidden';
    if (n === 'a') return el.hasAttribute('href') && cs.display !== 'inline';
    const role = el.getAttribute('role');
    return !!role && CONTROL_ROLES.has(role);
  };
  /** 文字の箱になる操作する要素（中の文字がはみ出せば切れとみなす） */
  const isLabelBox = (el: Element, cs: CSSStyleDeclaration) =>
    isControl(el, cs) && el.localName !== 'input' && el.localName !== 'textarea';
  /** 読み上げだけに残す箱（clip で切る作りか、絶対配置で 1 px 以下に縮めた作り） */
  const isSrOnly = (cs: CSSStyleDeclaration, r: DOMRect) =>
    (cs.clip !== 'auto' && cs.clip !== '') ||
    /inset\(50%|inset\(100%/.test(cs.clipPath) ||
    (cs.position === 'absolute' && r.width <= 1 && r.height <= 1);

  /* ---------- 先祖をたどる情報 ---------- */
  interface Info {
    el: Element;
    cs: CSSStyleDeclaration;
    r: DOMRect;
    parent: Info | null;
    frame: boolean;
    /** 横・縦に中身を切るか（overflow が visible でない、contain: paint） */
    clipX: boolean;
    clipY: boolean;
    /** 中身をスクロールさせるか（auto・scroll） */
    scrollX: boolean;
    scrollY: boolean;
    /** position: fixed の箱（その外の枠とは比べない） */
    fixed: boolean;
    /** 中にいる position: fixed の箱（自分を含む）。無ければ null */
    floater: Element | null;
    /** 意図して隠した中（hidden 属性・aria-hidden・inert） */
    muted: boolean;
    /** 先祖を含めた不透明度 */
    opacity: number;
    /** はみ出しを出した相手と向き（子が同じものを出さないため） */
    over: Set<string>;
    /** 先祖が中身を切る範囲と重ねた、見えている範囲（ビューポートの座標）。切られて見えなければ幅か高さが 0 */
    vis: { l: number; t: number; r: number; b: number };
    /** 子が切られる範囲 */
    clip: { l: number; t: number; r: number; b: number };
  }
  const scrolls = (v: string) => v === 'auto' || v === 'scroll';
  const clips = (v: string) => v !== 'visible';

  const infos: Info[] = [];
  const controls: Info[] = [];
  /** 描かれている要素をたどり、範囲の中のものを調べる */
  const walk = (el: Element, parent: Info | null, scoped: boolean) => {
    const n = el.localName;
    if (n === 'head' || n === 'script' || n === 'style' || n === 'template' || n === 'noscript') return;
    const cs = getComputedStyle(el);
    if (cs.display === 'none') return;
    const r = el.getBoundingClientRect();
    const root = el === de || el === document.body;
    const contain = /paint|strict|content/.test(cs.contain);
    const ix: Info = {
      el,
      cs,
      r,
      parent,
      frame: isFrame(el, cs),
      clipX: !root && (clips(cs.overflowX) || contain),
      clipY: !root && (clips(cs.overflowY) || contain),
      scrollX: !root && scrolls(cs.overflowX),
      scrollY: !root && scrolls(cs.overflowY),
      fixed: cs.position === 'fixed',
      floater: cs.position === 'fixed' ? el : (parent?.floater ?? null),
      muted:
        (parent?.muted ?? false) ||
        el.hasAttribute('hidden') ||
        el.getAttribute('aria-hidden') === 'true' ||
        el.hasAttribute('inert'),
      opacity: (parent?.opacity ?? 1) * Number(cs.opacity),
      over: new Set(),
      vis: { l: 0, t: 0, r: 0, b: 0 },
      clip: { l: -1e9, t: -1e9, r: 1e9, b: 1e9 },
    };
    const pc = ix.fixed || !parent ? { l: -1e9, t: -1e9, r: 1e9, b: 1e9 } : parent.clip;
    ix.vis = {
      l: Math.max(pc.l, r.left),
      t: Math.max(pc.t, r.top),
      r: Math.max(Math.max(pc.l, r.left), Math.min(pc.r, r.right)),
      b: Math.max(Math.max(pc.t, r.top), Math.min(pc.b, r.bottom)),
    };
    ix.clip = {
      l: ix.clipX ? Math.max(pc.l, r.left) : pc.l,
      t: ix.clipY ? Math.max(pc.t, r.top) : pc.t,
      r: ix.clipX ? Math.min(pc.r, r.right) : pc.r,
      b: ix.clipY ? Math.min(pc.b, r.bottom) : pc.b,
    };
    const inScope = scoped || (cfg.scope !== null && el.matches(cfg.scope));
    if (inScope && el.getClientRects().length > 0) {
      infos.push(ix);
      check(ix);
      if (
        isControl(el, cs) &&
        cs.visibility === 'visible' &&
        ix.opacity > 0.05 &&
        ix.vis.r - ix.vis.l > 0 &&
        ix.vis.b - ix.vis.t > 0
      )
        controls.push(ix);
    }
    /* svg の中は図形の座標なので、箱のはみ出しとは別に扱う（見ない） */
    if (n === 'svg' || n === 'math') return;
    /* 閉じた details の中身と content-visibility: hidden の中は描かれない（矩形は残る） */
    if (cs.contentVisibility === 'hidden') return;
    const closed = n === 'details' && !(el as HTMLDetailsElement).open;
    for (const c of el.children) if (!closed || c.localName === 'summary') walk(c, ix, inScope);
  };

  /** 親が同じ相手に同じ向きではみ出したか */
  const parentOver = (ix: Info, key: string) => !!ix.parent?.over.has(key);

  /** 1 つの要素を調べる */
  const check = (ix: Info) => {
    const { el, cs, r } = ix;
    const visible = cs.visibility === 'visible' && ix.opacity > 0.05 && r.width > 0 && r.height > 0;
    if (visible && !isSrOnly(cs, r)) {
      /* 文書の横のはみ出し。先祖が横を切っていれば見ない */
      let cut = false;
      for (let a = ix.parent; a; a = a.parent) if (a.clipX) cut = true;
      if (!cut) {
        const px: Found['px'] = {};
        if (r.right - vw > tol) px.right = r1(r.right - vw);
        if (-r.left > tol) px.left = r1(-r.left);
        for (const side of Object.keys(px)) ix.over.add(`page:${side}`);
        const fresh = Object.keys(px).filter((s) => !parentOver(ix, `page:${s}`));
        if (fresh.length)
          found.push({
            kind: 'page-overflow',
            el: refOf(el, r),
            px: Object.fromEntries(fresh.map((s) => [s, px[s as 'left']])),
          });
      }
      /* 枠からのはみ出し。近い枠から順に、横・縦を切る先祖に当たるまで比べる */
      let bx = false,
        by = false;
      for (let a = ix.parent; a && !(bx && by); a = a.parent) {
        if (ix.fixed) break;
        if (a.frame && !(a.scrollX && a.scrollY)) {
          const px: Found['px'] = {};
          if (!bx && !a.scrollX) {
            if (a.r.left - r.left > tol) px.left = r1(a.r.left - r.left);
            if (r.right - a.r.right > tol) px.right = r1(r.right - a.r.right);
          }
          /* インラインの箱の高さは字面の高さで、行の高さとは別なので、縦は見ない */
          if (!by && !a.scrollY && cs.display !== 'inline') {
            if (a.r.top - r.top > tol) px.top = r1(a.r.top - r.top);
            if (r.bottom - a.r.bottom > tol) px.bottom = r1(r.bottom - a.r.bottom);
          }
          const keys = Object.keys(px);
          for (const s of keys) ix.over.add(`${infos.indexOf(a)}:${s}`);
          const fresh = keys.filter((s) => !parentOver(ix, `${infos.indexOf(a)}:${s}`));
          if (fresh.length)
            found.push({
              kind: 'frame-overflow',
              el: refOf(el, r),
              other: refOf(a.el, a.r),
              px: Object.fromEntries(fresh.map((s) => [s, px[s as 'left']])),
              ...(a.clipX || a.clipY ? { note: '枠が中身を切る' } : {}),
            });
        }
        if (a.clipX) bx = true;
        if (a.clipY) by = true;
        if (a.fixed) break;
      }
    }
    /* 見えるはずなのに見えない。文字を持つ要素だけを見る */
    if (!ix.muted && !isSrOnly(cs, r)) {
      const text = (el.textContent ?? '').trim();
      /* 描かれる子孫の文字（display: none の中は除く） */
      const shown = () => (el instanceof HTMLElement ? el.innerText : (el.textContent ?? '')).trim();
      const own = [...el.childNodes].some((c) => c.nodeType === 3 && (c.textContent ?? '').trim());
      const pv = ix.parent?.cs.visibility ?? 'visible';
      /*
       * 幅か高さが 0 でも、中身を切らなければ文字は見える（line-height: 0 の上付きなど）。
       * 切る向きが 0 なら、子の文字も見えない
       */
      const zero =
        cs.visibility === 'visible' &&
        ((own && r.width === 0 && r.height === 0) ||
          (((r.width === 0 && ix.clipX) || (r.height === 0 && ix.clipY)) && !!text && !!shown()));
      if (text && cs.visibility !== 'visible' && pv === 'visible')
        found.push({ kind: 'invisible', el: refOf(el, r), px: {}, note: `visibility: ${cs.visibility}` });
      else if (zero) {
        /* 先祖が 0 に縮めて出したなら、子は出さない */
        ix.over.add('zero');
        if (!parentOver(ix, 'zero')) found.push({ kind: 'invisible', el: refOf(el, r), px: {}, note: '大きさが 0' });
      } else if ((el.localName === 'canvas' || el.localName === 'img') && (r.width === 0 || r.height === 0))
        found.push({ kind: 'invisible', el: refOf(el, r), px: {}, note: '大きさが 0' });
    }
  };

  /**
   * 文字の切れ。文字の矩形を、横・縦それぞれで近い箱と比べる。箱は、操作する要素（罫線の内側、両方の向き）か、
   * その向きの中身を切る箱。その向きにスクロールする箱か fixed の箱に当たったら、その向きは見ない
   */
  const checkText = () => {
    const reported = new Set(
      found.filter((f) => f.kind === 'frame-overflow').map((f) => `${f.el.path}|${f.other?.path}`),
    );
    /** 切れを出した要素と箱 */
    const seen = new Set<string>();
    for (const ix of infos) {
      const { el, cs } = ix;
      if (cs.visibility !== 'visible' || ix.opacity <= 0.05 || ix.muted) continue;
      for (const node of el.childNodes) {
        if (node.nodeType !== 3) continue;
        const s = (node.textContent ?? '').trim();
        if (!s) continue;
        let bx: Info | null = null,
          by: Info | null = null,
          stopX = false,
          stopY = false;
        for (let a: Info | null = ix; a && !(stopX && stopY); a = a.parent) {
          if (a.scrollX) stopX = true;
          if (a.scrollY) stopY = true;
          const label = isLabelBox(a.el, a.cs);
          if (!stopX && !bx && (label || a.clipX)) bx = a;
          if (!stopY && !by && (label || a.clipY)) by = a;
          if (bx) stopX = true;
          if (by) stopY = true;
          if (a.fixed) break;
        }
        const usable = (b: Info | null) => !!b && !isSrOnly(b.cs, b.r) && b.r.width >= 1 && b.r.height >= 1;
        if (!usable(bx)) bx = null;
        if (!usable(by)) by = null;
        if (!bx && !by) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        const rects = [...range.getClientRects()].filter((q) => q.width > 0 && q.height > 0);
        if (!rects.length) continue;
        const fs = Number.parseFloat(cs.fontSize) || 16;
        const inner = (b: Info) => {
          const r = b.el.getBoundingClientRect(),
            bs = b.cs;
          return {
            r,
            L: r.left + Number.parseFloat(bs.borderLeftWidth),
            R: r.right - Number.parseFloat(bs.borderRightWidth),
            T: r.top + Number.parseFloat(bs.borderTopWidth),
            B: r.bottom - Number.parseFloat(bs.borderBottomWidth),
          };
        };
        /** 箱ごとに、はみ出した辺をまとめる */
        const hits = new Map<Info, Found['px']>();
        if (bx) {
          const label = isLabelBox(bx.el, bx.cs);
          /* … で省く作り（text-overflow: ellipsis）は、横に切れても意図したもの。幅 0 まで縮めば見えないとして出る */
          const ellipsis = cs.textOverflow === 'ellipsis' || bx.cs.textOverflow === 'ellipsis';
          /* 長い文は、切る箱の中で流れる本文として見ない（ボタンの文字は長くても見る） */
          if (!ellipsis && (label || s.length <= 40)) {
            const { L, R } = inner(bx);
            /* 切らない箱から出るだけなら、字の幅の丸めの分（2 px）までは許す */
            const tolX = bx.clipX ? tol : Math.max(tol, 2);
            const px: Found['px'] = {};
            for (const q of rects) {
              if (L - q.left > tolX) px.left = r1(Math.max(px.left ?? 0, L - q.left));
              if (q.right - R > tolX) px.right = r1(Math.max(px.right ?? 0, q.right - R));
            }
            if (Object.keys(px).length) hits.set(bx, px);
          }
        }
        if (by) {
          const label = isLabelBox(by.el, by.cs);
          /* 行数で切る作り（line-clamp）は、縦に切れても意図したもの */
          const clamp = by.cs.getPropertyValue('-webkit-line-clamp');
          if ((!clamp || clamp === 'none') && (label || s.length <= 40)) {
            const { T, B } = inner(by);
            /* 縦は字面の上下（行の高さより大きいことがある）なので、字の大きさの 3 割まで許す */
            const tolY = Math.max(tol, fs * 0.3);
            const px: Found['px'] = { ...hits.get(by) };
            for (const q of rects) {
              if (T - q.top > tolY) px.top = r1(Math.max(px.top ?? 0, T - q.top));
              if (q.bottom - B > tolY) px.bottom = r1(Math.max(px.bottom ?? 0, q.bottom - B));
            }
            if (Object.keys(px).length) hits.set(by, px);
          }
        }
        for (const [box, px] of hits) {
          const bp = pathOf(box.el);
          if (seen.has(`${pathOf(el)}|${bp}`)) continue;
          /* 同じ箱で切れた先祖があれば、その子としては出さない */
          let dup = false;
          for (let p = ix.parent; p && p !== box; p = p.parent) if (seen.has(`${pathOf(p.el)}|${bp}`)) dup = true;
          const me = refOf(el);
          seen.add(`${me.path}|${bp}`);
          if (dup || reported.has(`${me.path}|${bp}`)) continue;
          found.push({ kind: 'text-clip', el: me, other: refOf(box.el, box.el.getBoundingClientRect()), px });
        }
      }
    }
  };

  /** 操作する要素どうしの重なり。片方がもう片方を含むものは除く */
  const checkOverlap = () => {
    const list = controls.filter((c) => !c.muted || c.el.getAttribute('aria-hidden') !== 'true');
    list.sort((a, b) => a.vis.l - b.vis.l);
    for (let i = 0; i < list.length; i++) {
      const a = list[i] as Info;
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j] as Info;
        if (b.vis.l >= a.vis.r) break;
        if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
        /* fixed で浮かせた箱は、本文の上に重ねる作り。同じ浮いた箱の中どうしだけを比べる */
        if (a.floater !== b.floater) continue;
        const w = Math.min(a.vis.r, b.vis.r) - Math.max(a.vis.l, b.vis.l),
          h = Math.min(a.vis.b, b.vis.b) - Math.max(a.vis.t, b.vis.t);
        if (w > tol && h > tol)
          found.push({
            kind: 'overlap',
            el: refOf(a.el, a.r),
            other: refOf(b.el, b.r),
            px: { width: r1(w), height: r1(h) },
          });
      }
    }
  };

  /**
   * ::before・::after の文字だけを内容にする箱（マークやアイコンの字）で、字の幅が箱の内側に収まるかを見る。
   * 疑似要素の矩形は取れないので、計算後の書体で字の幅を測る。絶対配置の疑似要素（押せる範囲を広げる透明な箱など）は見ない
   */
  const checkPseudo = () => {
    const ctx = document.createElement('canvas').getContext('2d');
    if (!ctx) return;
    for (const ix of infos) {
      const { el, cs, r } = ix;
      if (cs.visibility !== 'visible' || ix.opacity <= 0.05 || r.width === 0 || r.height === 0) continue;
      if (el.children.length || (el.textContent ?? '').trim()) continue;
      if (!ix.frame && !isLabelBox(el, cs)) continue;
      const widths: number[] = [];
      /*
       * 疑似要素が縦に積まれるなら広いほう、横に並ぶなら足した幅。flex・grid の子はブロックになるので、箱の並べ方で決める
       * （flex は向き、grid は列が 1 つか）。それ以外では、疑似要素がブロックなら縦に積まれる
       */
      const flex = /flex/.test(cs.display),
        grid = /grid/.test(cs.display);
      let stacked = flex
        ? /column/.test(cs.flexDirection)
        : grid && cs.gridTemplateColumns.trim().split(/\s+/).length <= 1 && !/column/.test(cs.gridAutoFlow);
      for (const name of ['::before', '::after']) {
        const pc = getComputedStyle(el, name);
        const m = /^"(.*)"$/.exec(pc.content);
        if (!m?.[1]?.trim() || pc.display === 'none' || pc.position === 'absolute' || pc.position === 'fixed') continue;
        if (!flex && !grid && /^(block|flex|grid|list-item|table)$/.test(pc.display)) stacked = true;
        ctx.font = pc.font;
        const ls = Number.parseFloat(pc.letterSpacing) || 0;
        widths.push(ctx.measureText(m[1]).width + ls * [...m[1]].length);
      }
      if (!widths.length) continue;
      const width = stacked ? Math.max(...widths) : widths.reduce((t, w) => t + w, 0);
      const inner =
        r.width -
        ['border-left-width', 'border-right-width', 'padding-left', 'padding-right'].reduce(
          (t, k) => t + (Number.parseFloat(cs.getPropertyValue(k)) || 0),
          0,
        );
      const over = width - inner;
      if (over > tol)
        found.push({
          kind: 'text-clip',
          el: refOf(el, r),
          px: { width: r1(over) },
          note: `::before・::after の字の幅 ${r1(width)}px が箱の内側 ${r1(inner)}px より広い`,
        });
    }
  };

  /**
   * 共通の部品にページの CSS が当たっていないか。部品の中の要素の大きさと見た目のプロパティを記録し、サイト共通の CSS と
   * @font-face と動きを止める CSS だけを残して控え直し、比べる。比べたらスタイルシートを元に戻す
   */
  const checkShared = () => {
    /** 残すスタイルシート: サイト共通の CSS、ページの中の @font-face だけのもの、scripts/page-driver.ts が足した動きを止める CSS */
    const keep = (sh: CSSStyleSheet) => {
      const n = sh.ownerNode;
      if (n instanceof HTMLLinkElement) return /\/SiteLayout\.[^/]*\.css$/.test(n.href);
      if (n instanceof HTMLElement && n.dataset.still !== undefined) return true;
      try {
        return [...sh.cssRules].every((r) => r instanceof CSSFontFaceRule);
      } catch {
        return true;
      }
    };
    if (!cfg.shared.length) return;
    const sheets = [...document.styleSheets];
    if (!sheets.some((sh) => !sh.disabled && sh.ownerNode instanceof HTMLLinkElement && keep(sh)))
      throw new Error('サイト共通の CSS（SiteLayout）が見つからず、共通の部品を比べられない');
    /* 隠れた部品（display: none）も比べる。ページの CSS で隠されたのかもしれない */
    const roots = cfg.shared.map((q) => document.querySelector(q)).filter((e): e is Element => !!e);
    if (!roots.length) throw new Error(`共通の部品（${cfg.shared.join('・')}）が見つからない`);
    const closed = cfg.closed.map((q) => document.querySelector(q)).filter((e): e is Element => !!e);
    for (const c of closed)
      if (!roots.some((r) => r.contains(c)))
        throw new Error(`閉じた部品（${c.localName}#${c.id}）が共通の部品の外にある`);
    /** 閉じた部品の中（根を除く） */
    const inClosed = (el: Element) => closed.some((c) => c !== el && c.contains(el));
    /**
     * 閉じていないか。閉じた部品は display: none で消す（サイト共通の CSS の [hidden]）。
     * ほかの値は閉じていないとみなす。visibility で隠しただけなら中の要素が visibility: visible で見えうるし、
     * display: contents なら根の箱は無くても中が描かれる
     */
    const drawn = (cs: CSSStyleDeclaration) => cs.display !== 'none';
    const PROPS = [
      'display',
      'position',
      'float',
      'background-color',
      'background-image',
      'color',
      'border-top-width',
      'border-right-width',
      'border-bottom-width',
      'border-left-width',
      'border-top-color',
      'border-radius',
      'box-shadow',
      'font-family',
      'font-size',
      'font-weight',
      'line-height',
      'opacity',
      'visibility',
      'padding',
      'margin',
      'top',
      'left',
      'transform',
      'gap',
      'grid-template-columns',
      'flex-direction',
      'text-align',
    ];
    /** svg の中は箱の大きさや背景が意味を持たないので、塗りと線だけを比べる */
    const SVG_PROPS = ['visibility', 'opacity', 'fill', 'stroke', 'stroke-width'];
    /*
     * margin・top・left は、getComputedStyle では配置から求めた値（used value）になり、配置が変わると揺れる。
     * scripts/style-page.ts と同じく、計算値を typed OM から読む
     */
    const TYPED = new Set(['margin-top', 'margin-right', 'margin-bottom', 'margin-left', 'top', 'left']);
    const propOf = (el: Element, cs: CSSStyleDeclaration, p: string) => {
      const map = el.computedStyleMap?.();
      if (map && p === 'margin')
        return ['margin-top', 'margin-right', 'margin-bottom', 'margin-left'].map((q) => String(map.get(q))).join(' ');
      if (map && TYPED.has(p)) return String(map.get(p));
      return cs.getPropertyValue(p);
    };
    const snap = () =>
      roots.map((root) => {
        const o = root.getBoundingClientRect();
        return [root, ...root.querySelectorAll('*')]
          .filter((el) => !inClosed(el))
          .map((el) => {
            const r = el.getBoundingClientRect(),
              cs = getComputedStyle(el);
            const svg = el.localName !== 'svg' && !!el.closest('svg');
            return {
              el,
              r,
              svg,
              seen: closed.includes(el) && drawn(cs),
              box: [r.left - o.left, r.top - o.top, r.width, r.height],
              v: svg
                ? [...SVG_PROPS.map((p) => cs.getPropertyValue(p)), cs.display === 'none' ? 'none' : '']
                : PROPS.map((p) => propOf(el, cs, p)),
            };
          });
      });
    /** 残すスタイルシート: サイト共通の CSS、@font-face だけのもの、scripts/page-driver.ts が足した動きを止める CSS */
    const before = snap();
    const off = sheets.filter((sh) => !sh.disabled && !keep(sh));
    /* 外す CSS が無くても、閉じた部品が描かれていないことは確認する（ページの CSS があってもなくても同じ結果になる） */
    /*
     * ページの CSS を外すと本文が崩れて広がり、スマホではビューポートまで広がって部品の幅が変わる。
     * 外している間は本文を隠す（部品は本文に依らない）
     */
    const hide = document.createElement('style');
    hide.textContent = 'main{display:none!important}';
    let after = before;
    if (off.length)
      try {
        for (const sh of off) sh.disabled = true;
        document.head.appendChild(hide);
        after = snap();
      } finally {
        hide.remove();
        for (const sh of off) sh.disabled = false;
      }
    before.forEach((list, i) => {
      const other = after[i] ?? [];
      const n = Math.min(list.length, other.length);
      /** 先祖で出した要素（子の大きさの変化はその結果として出さない） */
      const shown = new Set<Element>();
      for (let k = 0; k < n; k++) {
        const x = list[k],
          y = other[k];
        if (!x || !y || x.el !== y.el) continue;
        if (closed.includes(x.el)) {
          if (!x.seen && !y.seen) continue;
          shown.add(x.el);
          const when =
            x.seen && y.seen
              ? 'ページの CSS があってもなくても'
              : x.seen
                ? 'ページの CSS があると'
                : 'ページの CSS を外すと';
          found.push({
            kind: 'shared-style',
            el: refOf(x.el, x.seen ? x.r : y.r),
            px: {},
            note: `閉じているはずの部品が、${when}描かれている（display: none でない）`,
          });
          continue;
        }
        if (x.r.width === 0 && x.r.height === 0 && y.r.width === 0 && y.r.height === 0) continue;
        const names = x.svg ? [...SVG_PROPS, 'display'] : PROPS;
        const props = names.flatMap((p, j) => (x.v[j] !== y.v[j] ? [`${p}: ${y.v[j]} → ${x.v[j]}`] : []));
        const dw = x.box[2] - y.box[2],
          dh = x.box[3] - y.box[3];
        const sized = !x.svg && (Math.abs(dw) > tol || Math.abs(dh) > tol);
        let under = false;
        for (let p = x.el.parentElement; p; p = p.parentElement) if (shown.has(p)) under = true;
        if (!props.length && (!sized || under)) continue;
        shown.add(x.el);
        found.push({
          kind: 'shared-style',
          el: refOf(x.el, x.r),
          px: sized ? { width: r1(dw), height: r1(dh) } : {},
          note: props.length ? props.slice(0, 4).join('、') : 'ページの CSS で大きさが変わる',
        });
      }
    });
  };

  /**
   * 文書が横に広がったとき、箱は収まり中の文字だけが出ていることがある（折り返せない長い語）。文字の矩形で元を探す。
   * 右へはみ出した箱の中の文字は、その箱として出したので見ない。元が 1 つも見つからなければ文書として出す
   */
  const checkTextOverflow = () => {
    const over = de.scrollWidth - vw;
    if (cfg.scope !== null || over <= tol) return;
    let hit = found.some((f) => f.kind === 'page-overflow' && f.px.right);
    for (const ix of infos) {
      if (ix.cs.visibility !== 'visible' || ix.opacity <= 0.05) continue;
      let skip = false;
      for (let a: Info | null = ix; a; a = a.parent) if (a.clipX || a.over.has('page:right')) skip = true;
      if (skip) continue;
      let right = 0;
      for (const node of ix.el.childNodes) {
        if (node.nodeType !== 3 || !(node.textContent ?? '').trim()) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        for (const q of range.getClientRects()) right = Math.max(right, q.right);
      }
      if (right - vw > tol) {
        hit = true;
        found.push({
          kind: 'page-overflow',
          el: refOf(ix.el, ix.r),
          px: { right: r1(right - vw) },
          note: '中の文字が出る',
        });
      }
    }
    if (!hit)
      found.push({
        kind: 'page-overflow',
        el: refOf(de),
        px: { right: r1(over) },
        note: '文書の幅が広い。元の要素は見つからない',
      });
  };

  walk(de, null, cfg.scope === null);
  checkTextOverflow();
  checkText();
  checkPseudo();
  checkOverlap();
  checkShared();

  /* 文書から横にはみ出した要素は、枠からの横のはみ出しとしては出さない（同じ直しで消える）。縦は残す */
  const pageOver = new Set(found.filter((f) => f.kind === 'page-overflow').map((f) => f.el.path));
  const out = found.filter((f) => {
    if (f.kind !== 'frame-overflow' || !pageOver.has(f.el.path)) return true;
    delete f.px.left;
    delete f.px.right;
    return Object.keys(f.px).length > 0;
  });

  /* 許可リスト */
  const elOf = (x?: ElRef) => (x?.path ? document.querySelector(x.path) : null);
  for (const f of out) {
    const a1 = elOf(f.el),
      a2 = f.kind === 'overlap' ? elOf(f.other) : null;
    /* 重なりは、どちらを el にしても合うようにする */
    const pairs: [Element | null, Element | null][] = [
      [a1, a2],
      ...(a2 ? [[a2, a1] as [Element, Element | null]] : []),
    ];
    const i = cfg.allow.findIndex(
      (a) =>
        (a.kind === null || a.kind === f.kind) &&
        pairs.some(([x, y]) => !!x?.matches(a.selector) && (a.pair === null || !!y?.matches(a.pair))),
    );
    if (i >= 0) f.allowed = i;
  }
  return out;
}

/** 崩れの箇所を枠で囲む（スクリーンショットのため）。rects は文書の左上からの [x, y, 幅, 高さ] */
export function markRects(rects: { r: [number, number, number, number]; color: string; label: string }[]): void {
  const host = document.createElement('div');
  host.setAttribute('data-layout-marks', '');
  host.style.cssText = 'position:absolute;left:0;top:0;width:0;height:0;z-index:2147483647;pointer-events:none';
  for (const { r, color, label } of rects) {
    const d = document.createElement('div');
    d.style.cssText = `position:absolute;left:${r[0] - 2}px;top:${r[1] - 2}px;width:${r[2] + 4}px;height:${r[3] + 4}px;outline:2px solid ${color};outline-offset:0;box-sizing:border-box;background:color-mix(in srgb,${color} 12%,transparent)`;
    const t = document.createElement('span');
    t.textContent = label;
    t.style.cssText = `position:absolute;left:0;top:-16px;font:700 11px/14px monospace;color:#fff;background:${color};padding:0 3px;white-space:nowrap`;
    d.appendChild(t);
    host.appendChild(d);
  }
  document.body.appendChild(host);
}

/** メニュー（#menu）が見えるように出ているか。ページの中で動かす（scripts/layout.ts・shot-diff.ts） */
export function menuShown(): boolean {
  const m = document.getElementById('menu');
  if (!m) return false;
  const r = m.getBoundingClientRect();
  if (r.width < 1 || r.height < 1 || getComputedStyle(m).visibility !== 'visible') return false;
  for (let e: Element | null = m; e; e = e.parentElement) if (Number(getComputedStyle(e).opacity) < 0.05) return false;
  return true;
}

/**
 * main の中の折りたたみを開く（閉じた details、閉じたパネル .pnl.shut、「その他」の .more）。
 * 開いた数を返す。ポップアップ（aria-controls で開く吹き出しやメニュー）は開かない
 */
export function expandAll(): number {
  const root = document.querySelector('main') ?? document.body;
  let n = 0;
  for (const d of root.querySelectorAll<HTMLDetailsElement>('details:not([open])')) {
    d.open = true;
    n++;
  }
  for (const b of root.querySelectorAll<HTMLElement>('.pnl.shut>.ph .fold, .more-h[aria-expanded="false"]')) {
    b.click();
    n++;
  }
  return n;
}
