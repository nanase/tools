/**
 * scripts/behavior.ts がページの中へ流す関数。toString() で文字列にして渡すので、どの関数も外の名前を使わない
 * （取り込み・外の定数・ほかの関数を参照しない）。型だけは外のものを使ってよい
 */

/** 読み込みの前に流す設定 */
export interface PreludeCfg {
  /** Math.random の種 */
  seed: number;
  /** 1 コマの間隔 [ms]。requestAnimationFrame を仮想時間のタイマーへ置き換える */
  frame: number;
  /** このページの設定のキー（settings:/tools/<id>/）と、読み込みの前に書く値（JSON）。null なら書かない */
  key: string;
  storage: string | null;
  /** 偽の AudioContext を差し込むか */
  audio: boolean;
}

/** 1 回の記録 */
export interface Snap {
  /** main の本文（innerText） */
  text: string;
  /** 入力欄・選択の値と、押した状態（aria-pressed など） */
  controls: string[];
  /** main の中の svg（入れ子の内側は外側に含まれるので除く）の outerHTML */
  svgs: string[];
  /** canvas の大きさと画素のハッシュ */
  canvases: string[];
  /** 偽の AudioContext への呼び出し（差し込んだページだけ） */
  audio: string[] | null;
}

/**
 * 読み込みの前に流す。乱数を固定し、requestAnimationFrame を仮想時間のタイマーにし、設定を書き、
 * 求められれば偽の AudioContext を差し込む。iframe の中でも流れる
 */
export function prelude(
  cfg: PreludeCfg,
  pageClock: (w: Window & typeof globalThis) => () => number,
  observers: (frame: number) => void,
  fakeAudio: (g: typeof globalThis, log: string[]) => void,
): void {
  /* 乱数: mulberry32。lib/num/rng.ts の random も読み込み時に Math.random を拾うので、これで決まる */
  let s = cfg.seed >>> 0;
  Math.random = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const RealDate = Date,
    epoch = RealDate.now(),
    clock = pageClock(window);
  performance.now = clock;
  const FakeDate = function (this: unknown, ...a: unknown[]) {
    const d = a.length ? new RealDate(...(a as [number])) : new RealDate(epoch + clock());
    return new.target ? d : d.toString();
  } as unknown as DateConstructor;
  Object.assign(FakeDate, {
    now: () => epoch + clock(),
    parse: RealDate.parse,
    UTC: RealDate.UTC,
    prototype: RealDate.prototype,
  });
  window.Date = FakeDate;
  /* 本物の requestAnimationFrame は実時間の描画に合わせて呼ばれ、回数が揃わない。仮想時間のタイマーで呼ぶ */
  const frames = new Map<number, ReturnType<typeof setTimeout>>();
  let n = 0;
  window.requestAnimationFrame = (cb: FrameRequestCallback): number => {
    const id = ++n;
    frames.set(
      id,
      setTimeout(() => {
        frames.delete(id);
        cb(performance.now());
      }, cfg.frame),
    );
    return id;
  };
  window.cancelAnimationFrame = (id: number): void => {
    clearTimeout(frames.get(id));
    frames.delete(id);
  };
  observers(cfg.frame);
  /* CSS の transition と animation は実時間で進み、visibility の切り替わりで本文に出る・出ないが揺れる。止めて端の状態にする */
  const still = document.createElement('style');
  still.textContent = '*,*::before,*::after{transition:none!important;animation-play-state:paused!important}';
  /* scripts/layout-page.ts がページの CSS を外すときに、これは残す */
  still.dataset.still = '';
  const putStill = () => (document.head ?? document.documentElement).append(still);
  if (document.documentElement) putStill();
  else
    new MutationObserver((_, o) => {
      if (!document.documentElement) return;
      o.disconnect();
      putStill();
    }).observe(document, { childList: true });
  /* WebGL の canvas は描いた絵を画面へ合成すると捨て、合成の済んだコマしか読めない。合成は実時間で進むので、捨てさせない */
  const getContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, attrs?: object) {
    const a = type.startsWith('webgl') ? { ...attrs, preserveDrawingBuffer: true } : attrs;
    return Reflect.apply(getContext, this, a === undefined ? [type] : [type, a]);
  } as typeof getContext;
  /* シェーダの並列コンパイルは GPU 側で実時間に進み、終わりを聞いて待つ回数が揺れる。無いことにして、決まった時間だけ待たせる */
  for (const C of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) {
    if (!C) continue;
    const get = C.prototype.getExtension,
      list = C.prototype.getSupportedExtensions;
    C.prototype.getExtension = function (this: WebGLRenderingContext, name: string) {
      return name === 'KHR_parallel_shader_compile' ? null : Reflect.apply(get, this, [name]);
    } as typeof get;
    C.prototype.getSupportedExtensions = function (this: WebGLRenderingContext) {
      return list.call(this)?.filter((x) => x !== 'KHR_parallel_shader_compile') ?? null;
    };
  }
  if (cfg.storage !== null && window === window.top && `settings:${location.pathname}` === cfg.key) {
    try {
      localStorage.setItem(cfg.key, cfg.storage);
    } catch {
      /* 保存できない環境 */
    }
  }
  /* 本物の AudioContext の時計は音声のスレッドが実時間で進める。どのページも偽物に替え、記録は求められたページだけに残す */
  const log: string[] = [];
  if (cfg.audio) Object.assign(window, { __behaviorAudio: log });
  fakeAudio(globalThis, log);
  /* Web Animations は実時間の描画で進み、終わりの呼び出しが揺れる。見た目は動かさず、仮想時間で長さだけ待って終える */
  Element.prototype.animate = function (this: Element, _k: unknown, o?: number | KeyframeAnimationOptions) {
    const ms =
      typeof o === 'number'
        ? o
        : Number(o?.duration ?? 0) * Math.max(1, Number(o?.iterations ?? 1)) + Number(o?.delay ?? 0);
    let done: (a: Animation) => void = () => {};
    const a = {
      playState: 'running',
      onfinish: null as ((e: Event) => void) | null,
      oncancel: null as ((e: Event) => void) | null,
      finished: new Promise<Animation>((ok) => {
        done = ok;
      }),
      effect: null,
      currentTime: 0,
      timer: 0 as unknown as ReturnType<typeof setTimeout>,
      finish() {
        if (a.playState === 'finished') return;
        clearTimeout(a.timer);
        a.playState = 'finished';
        done(a as unknown as Animation);
        a.onfinish?.(new Event('finish'));
      },
      cancel() {
        clearTimeout(a.timer);
        a.playState = 'idle';
        a.oncancel?.(new Event('cancel'));
      },
      play() {},
      pause() {},
      reverse() {},
      commitStyles() {},
      persist() {},
      addEventListener(t: string, f: (e: Event) => void) {
        if (t === 'finish') void a.finished.then(() => f(new Event('finish')));
      },
      removeEventListener() {},
    };
    a.timer = setTimeout(() => a.finish(), Number.isFinite(ms) ? ms : 0);
    return a as unknown as Animation;
  };
}

/**
 * ページの時計とタイマー。w の setTimeout・setInterval・clear* を置き換え、時計（ms）を返す。
 * ページの時計は、仮想時間とも切り離して独自に進める。
 * 仮想時間は、読み込みの間は実時間の速さしだいで数 ms 揺れ、ブラウザのタイマーも数 ms 遅れて鳴ることがある。
 * setTimeout・setInterval は預かり、期限の早いもの（同じなら先に仕掛けたもの）から 1 つずつ、ブラウザの
 * setTimeout(0) のタスクで呼ぶ。呼ぶ前に時計をその期限へ進める。時計は scripts/page-driver.ts の advance が __behaviorUntil で
 * 渡した時刻までしか進まず、そこに届くと止まる（読み込みの間は 0 のまま）。
 * performance.now と Date.now はこの時計から作る（prelude）。lib/num/clock.ts の perfNow・epochNow も読み込み時にこれを拾う
 */
export function pageClock(w: Window & typeof globalThis): () => number {
  let now = 0,
    until = 0,
    started = false,
    ticking = false,
    nextTimer = 1,
    depth = 0;
  const clock = () => now;
  /** nest はタイマーの入れ子の段数。ブラウザと同じく 5 段を超えたら 4 ms より短くしない（0 ms で掛け続けても時計が進む） */
  type Timer = { id: number; cb: TimerHandler; args: unknown[]; due: number; nest: number; every?: number };
  const rawSet = w.setTimeout.bind(w),
    timers = new Map<number, Timer>();
  const earliest = () => {
    let best: Timer | null = null;
    for (const t of timers.values()) if (!best || t.due < best.due || (t.due === best.due && t.id < best.id)) best = t;
    return best;
  };
  const schedule = () => {
    if (started && !ticking) {
      ticking = true;
      rawSet(tick, 0);
    }
  };
  function tick() {
    ticking = false;
    const t = earliest();
    if (!t || t.due > until) {
      now = until;
      return;
    }
    now = Math.max(now, t.due);
    if (t.every === undefined) timers.delete(t.id);
    else t.due += t.every;
    schedule();
    /* 例外はそのまま投げる（ブラウザのタイマーと同じく、捕まえられなかった例外として出る） */
    depth = t.nest;
    try {
      if (typeof t.cb === 'function') t.cb(...t.args);
      else new Function(t.cb)();
    } finally {
      depth = 0;
    }
  }
  const put = (cb: TimerHandler, d: unknown, args: unknown[], every: boolean) => {
    const id = nextTimer++,
      nest = depth + 1,
      ms = Math.max(nest > 5 ? 4 : 0, Number(d) || 0);
    timers.set(id, { id, cb, args, due: now + ms, nest, every: every ? Math.max(1, ms) : undefined });
    schedule();
    return id;
  };
  const drop = (id?: number) => {
    if (id !== undefined) timers.delete(id);
  };
  Object.assign(w, {
    setTimeout: (cb: TimerHandler, d?: number, ...a: unknown[]) => put(cb, d, a, false),
    setInterval: (cb: TimerHandler, d?: number, ...a: unknown[]) => put(cb, d, a, true),
    clearTimeout: drop,
    clearInterval: drop,
    /** 時計を ms まで進めてよいことにする */
    __behaviorUntil(ms: number) {
      started = true;
      until = Math.max(until, ms);
      schedule();
    },
    /** 時計が渡した時刻に届き、呼ぶタイマーが残っていない */
    __behaviorIdle: () => !ticking && now === until,
  });
  return clock;
}

/**
 * ResizeObserver と IntersectionObserver を、仮想時間の frame [ms] ごとの見回りで呼ぶものに置き換える。
 * 本物は実時間の描画のたびに呼ばれ、仮想時間のどの時刻に届くかが揺れる（見えたら動き出すページの始まりがずれる）。
 * 大きさと交わりは getBoundingClientRect から求める。変換（transform）で変わった大きさも変化として数える
 */
export function observers(frame: number): void {
  const px = (v: string) => Number.parseFloat(v) || 0;
  const report = (e: unknown) =>
    setTimeout(() => {
      throw e;
    });

  type Size = { inlineSize: number; blockSize: number };
  class FakeResizeObserver {
    readonly els = new Map<Element, string | null>();
    constructor(private readonly cb: ResizeObserverCallback) {
      ros.add(this);
      tick();
    }
    observe(el: Element) {
      if (!this.els.has(el)) this.els.set(el, null);
    }
    unobserve(el: Element) {
      this.els.delete(el);
    }
    disconnect() {
      this.els.clear();
    }
    check() {
      const out: ResizeObserverEntry[] = [];
      for (const [el, last] of this.els) {
        /* HTML の要素は変換（transform）を含まない offsetWidth・offsetHeight から求める。動きの途中の大きさを拾わない */
        const r = el.getBoundingClientRect(),
          html = el instanceof HTMLElement,
          bw = html ? el.offsetWidth : r.width,
          bh = html ? el.offsetHeight : r.height;
        let w = bw,
          h = bh,
          x = 0,
          y = 0;
        if (html) {
          const cs = getComputedStyle(el);
          x = px(cs.paddingLeft);
          y = px(cs.paddingTop);
          w = Math.max(0, w - x - px(cs.paddingRight) - px(cs.borderLeftWidth) - px(cs.borderRightWidth));
          h = Math.max(0, h - y - px(cs.paddingBottom) - px(cs.borderTopWidth) - px(cs.borderBottomWidth));
        }
        const key = `${w},${h}`;
        if (key === last) continue;
        this.els.set(el, key);
        const box = (a: number, b: number): Size[] => [{ inlineSize: a, blockSize: b }];
        out.push({
          target: el,
          contentRect: new DOMRectReadOnly(x, y, w, h),
          contentBoxSize: box(w, h),
          borderBoxSize: box(bw, bh),
          devicePixelContentBoxSize: box(w * devicePixelRatio, h * devicePixelRatio),
        } as unknown as ResizeObserverEntry);
      }
      if (out.length) this.cb(out, this as unknown as ResizeObserver);
    }
  }

  class FakeIntersectionObserver {
    readonly els = new Map<Element, string | null>();
    readonly root: Element | Document | null;
    readonly rootMargin: string;
    readonly thresholds: number[];
    constructor(
      private readonly cb: IntersectionObserverCallback,
      o: IntersectionObserverInit = {},
    ) {
      this.root = o.root ?? null;
      this.rootMargin = o.rootMargin ?? '0px';
      const t = o.threshold ?? 0;
      this.thresholds = (Array.isArray(t) ? [...t] : [t]).sort((a, b) => a - b);
      ios.add(this);
      tick();
    }
    observe(el: Element) {
      if (!this.els.has(el)) this.els.set(el, null);
    }
    unobserve(el: Element) {
      this.els.delete(el);
    }
    disconnect() {
      this.els.clear();
    }
    takeRecords() {
      return [];
    }
    check() {
      const rb =
          this.root instanceof Element ? this.root.getBoundingClientRect() : new DOMRect(0, 0, innerWidth, innerHeight),
        m = this.rootMargin.trim().split(/\s+/),
        [mt = '0px', mr = mt, mb = mt, ml = mr] = m,
        len = (v: string, base: number) => (v.endsWith('%') ? (px(v) / 100) * base : px(v)),
        top = rb.top - len(mt, rb.height),
        right = rb.right + len(mr, rb.width),
        bottom = rb.bottom + len(mb, rb.height),
        left = rb.left - len(ml, rb.width);
      const out: IntersectionObserverEntry[] = [];
      for (const [el, last] of this.els) {
        const r = el.getBoundingClientRect(),
          shown = el.getClientRects().length > 0,
          ix = Math.max(r.left, left),
          iy = Math.max(r.top, top),
          iw = Math.min(r.right, right) - ix,
          ih = Math.min(r.bottom, bottom) - iy,
          hit = shown && iw >= 0 && ih >= 0,
          area = r.width * r.height,
          ratio = hit ? (area > 0 ? (iw * ih) / area : 1) : 0,
          idx = hit ? this.thresholds.filter((t) => ratio >= t).length : -1,
          key = `${hit},${idx}`;
        if (key === last) continue;
        this.els.set(el, key);
        out.push({
          target: el,
          isIntersecting: hit,
          intersectionRatio: ratio,
          boundingClientRect: r,
          intersectionRect: hit ? new DOMRectReadOnly(ix, iy, iw, ih) : new DOMRectReadOnly(),
          rootBounds: new DOMRectReadOnly(left, top, right - left, bottom - top),
          time: performance.now(),
        } as IntersectionObserverEntry);
      }
      if (out.length) this.cb(out, this as unknown as IntersectionObserver);
    }
  }

  const ros = new Set<FakeResizeObserver>(),
    ios = new Set<FakeIntersectionObserver>();
  Object.assign(window, { ResizeObserver: FakeResizeObserver, IntersectionObserver: FakeIntersectionObserver });
  /* 見回りは最初の観察者を作ったときに始める。読み込みの前に始めると、ページの時計の原点（prelude）とずれる */
  let ticking = false;
  function tick() {
    if (ticking) return;
    ticking = true;
    setInterval(() => {
      for (const o of [...ros, ...ios])
        try {
          o.check();
        } catch (e) {
          report(e);
        }
    }, frame);
  }
}

/**
 * 偽の AudioContext と AudioWorkletNode を g に差し込み、主スレッドからの呼び出しを log へ書く。
 * 1 行は「時刻 [s] ノード 操作」。時刻は AudioContext の currentTime（動いている間だけ performance.now に合わせて進む）。
 * ノードは作った順の番号（#1 …）で呼ぶ。数値は 6 桁に丸め、型付き配列は長さとハッシュに縮める
 */
export function fakeAudio(g: typeof globalThis, log: string[]): void {
  const num = (v: number) => (Number.isFinite(v) ? String(Number(v.toPrecision(6))) : String(v));
  const hashView = (v: ArrayBufferView) => {
    const b = new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
    let h = 0x811c9dc5;
    for (let i = 0; i < b.length; i++) h = Math.imul(h ^ (b[i] as number), 0x01000193);
    return (h >>> 0).toString(16).padStart(8, '0');
  };
  const show = (v: unknown): string => {
    const seen = new WeakSet<object>();
    const rep = (_k: string, x: unknown): unknown => {
      if (typeof x === 'number') return Number.isFinite(x) ? Number(x.toPrecision(6)) : String(x);
      if (typeof x === 'function') return '[関数]';
      if (typeof x === 'bigint') return `${x}n`;
      if (x && typeof x === 'object') {
        if (ArrayBuffer.isView(x))
          return `${x.constructor.name}(${(x as { length?: number }).length ?? x.byteLength}) ${hashView(x)}`;
        if (x instanceof ArrayBuffer) return `ArrayBuffer(${x.byteLength}) ${hashView(new Uint8Array(x))}`;
        if (typeof MessagePort !== 'undefined' && x instanceof MessagePort) return '[MessagePort]';
        const nid = (x as { __id?: number }).__id;
        if (nid) return `#${nid}`;
        if (seen.has(x)) return '[循環]';
        seen.add(x);
      }
      return x;
    };
    return typeof v === 'number' ? num(v) : (JSON.stringify(v, rep) ?? String(v));
  };
  const perf = () => g.performance.now();
  let next = 0;

  class Param {
    private v: number;
    constructor(
      private readonly owner: string,
      private readonly name: string,
      v: number,
      private readonly ctx: Ctx,
    ) {
      this.v = v;
    }
    get defaultValue() {
      return 0;
    }
    get minValue() {
      return -3.4028234663852886e38;
    }
    get maxValue() {
      return 3.4028234663852886e38;
    }
    get value() {
      return this.v;
    }
    set value(v: number) {
      this.v = v;
      this.ctx.put(`${this.owner}.${this.name}.value = ${num(v)}`);
    }
    private call(m: string, args: unknown[]) {
      if (m !== 'cancelScheduledValues' && m !== 'cancelAndHoldAtTime' && typeof args[0] === 'number') this.v = args[0];
      if (m === 'setValueCurveAtTime' && ArrayBuffer.isView(args[0])) this.v = Number((args[0] as Float32Array).at(-1));
      this.ctx.put(`${this.owner}.${this.name}.${m}(${args.map(show).join(', ')})`);
      return this;
    }
    setValueAtTime(...a: unknown[]) {
      return this.call('setValueAtTime', a);
    }
    linearRampToValueAtTime(...a: unknown[]) {
      return this.call('linearRampToValueAtTime', a);
    }
    exponentialRampToValueAtTime(...a: unknown[]) {
      return this.call('exponentialRampToValueAtTime', a);
    }
    setTargetAtTime(...a: unknown[]) {
      return this.call('setTargetAtTime', a);
    }
    setValueCurveAtTime(...a: unknown[]) {
      return this.call('setValueCurveAtTime', a);
    }
    cancelScheduledValues(...a: unknown[]) {
      return this.call('cancelScheduledValues', a);
    }
    cancelAndHoldAtTime(...a: unknown[]) {
      return this.call('cancelAndHoldAtTime', a);
    }
  }

  /** AudioParam として扱う名前 */
  const PARAMS = new Set([
    'gain',
    'frequency',
    'detune',
    'Q',
    'threshold',
    'knee',
    'ratio',
    'attack',
    'release',
    'pan',
    'delayTime',
    'playbackRate',
    'offset',
    'positionX',
    'positionY',
    'positionZ',
    'orientationX',
    'orientationY',
    'orientationZ',
  ]);
  const DEF: Record<string, number> = {
    gain: 1,
    frequency: 440,
    Q: 1,
    threshold: -24,
    knee: 30,
    ratio: 12,
    attack: 0.003,
    release: 0.25,
    playbackRate: 1,
    offset: 1,
  };

  /** ノード。知らない名前の AudioParam は読んだときに作り、知らない値の代入は記録する */
  function node(
    ctx: Ctx,
    kind: string,
    args: unknown[],
    extra: (tag: string) => Record<string, unknown> = () => ({}),
  ): Record<string, unknown> {
    const id = ++next,
      tag = `#${id}`;
    const params = new Map<string, Param>();
    const base: Record<string, unknown> = {
      __id: id,
      context: ctx,
      numberOfInputs: 1,
      numberOfOutputs: 1,
      channelCount: 2,
      channelCountMode: 'max',
      channelInterpretation: 'speakers',
      connect(dst: { __id?: number; owner?: string; name?: string }, ...rest: unknown[]) {
        const to =
          dst instanceof Param
            ? `${(dst as unknown as { owner: string }).owner}.${(dst as unknown as { name: string }).name}`
            : `#${dst?.__id}`;
        ctx.put(`${tag}.connect(${[to, ...rest.map(show)].join(', ')})`);
        return dst;
      },
      disconnect(...a: unknown[]) {
        ctx.put(`${tag}.disconnect(${a.map((x) => (x instanceof Param ? '[AudioParam]' : show(x))).join(', ')})`);
      },
      start(...a: unknown[]) {
        ctx.put(`${tag}.start(${a.map(show).join(', ')})`);
      },
      stop(...a: unknown[]) {
        ctx.put(`${tag}.stop(${a.map(show).join(', ')})`);
      },
      setPeriodicWave(...a: unknown[]) {
        ctx.put(`${tag}.setPeriodicWave(${a.map(show).join(', ')})`);
      },
      addEventListener() {},
      removeEventListener() {},
      /* 解析器と圧縮器: 無音として答える */
      fftSize: 2048,
      frequencyBinCount: 1024,
      reduction: 0,
      getFloatTimeDomainData(a: Float32Array) {
        a.fill(0);
      },
      getByteTimeDomainData(a: Uint8Array) {
        a.fill(128);
      },
      getFloatFrequencyData(a: Float32Array) {
        a.fill(-Infinity);
      },
      getByteFrequencyData(a: Uint8Array) {
        a.fill(0);
      },
      ...extra(tag),
    };
    ctx.put(`${tag} = ${kind}(${args.map(show).join(', ')})`);
    return new Proxy(base, {
      get(t, k) {
        if (typeof k === 'string' && PARAMS.has(k) && !(k in t)) {
          let p = params.get(k);
          if (!p) {
            p = new Param(tag, k, DEF[k] ?? 0, ctx);
            params.set(k, p);
          }
          return p;
        }
        return t[k as string];
      },
      set(t, k, v) {
        t[k as string] = v;
        if (typeof k === 'string' && !k.startsWith('on')) ctx.put(`${tag}.${k} = ${show(v)}`);
        else if (typeof k === 'string') ctx.put(`${tag}.${k} = ${v ? '[関数]' : 'null'}`);
        return true;
      },
    });
  }

  class Ctx extends EventTarget {
    readonly sampleRate: number;
    readonly baseLatency = 0.01;
    readonly outputLatency = 0;
    readonly __id: number;
    state: AudioContextState = 'suspended';
    onstatechange: ((e: Event) => void) | null = null;
    readonly destination: Record<string, unknown>;
    readonly listener: Record<string, unknown>;
    readonly audioWorklet: { addModule(url: string | URL): Promise<void> };
    /** 動いていた時間の合計 [s] と、動き始めた performance.now */
    private acc = 0;
    private from = 0;
    constructor(opt?: { sampleRate?: number; latencyHint?: unknown }) {
      super();
      this.__id = ++next;
      this.sampleRate = opt?.sampleRate ?? 48000;
      this.put(`#${this.__id} = AudioContext(${show(opt ?? null)})`);
      this.destination = node(this, 'destination', []);
      this.listener = node(this, 'listener', []);
      this.audioWorklet = {
        addModule: (url) => {
          this.put(`addModule(${show(String(url).replace(/^[a-z]+:\/\/[^/]+/, ''))})`);
          return Promise.resolve();
        },
      };
      /* 作ったときに動き出す（自動再生の制限のない環境と同じ） */
      this.go('running');
    }
    get currentTime(): number {
      return this.acc + (this.state === 'running' ? (perf() - this.from) / 1000 : 0);
    }
    put(s: string) {
      log.push(`${this.currentTime.toFixed(4)} ${s}`);
    }
    private go(st: AudioContextState) {
      if (st === this.state) return;
      if (this.state === 'running') this.acc += (perf() - this.from) / 1000;
      if (st === 'running') this.from = perf();
      this.state = st;
      const e = new Event('statechange');
      this.dispatchEvent(e);
      this.onstatechange?.(e);
    }
    resume() {
      this.put('resume()');
      if (this.state !== 'closed') this.go('running');
      return Promise.resolve();
    }
    suspend() {
      this.put('suspend()');
      if (this.state !== 'closed') this.go('suspended');
      return Promise.resolve();
    }
    close() {
      this.put('close()');
      this.go('closed');
      return Promise.resolve();
    }
    getOutputTimestamp() {
      return { contextTime: this.currentTime, performanceTime: perf() };
    }
    createBuffer(ch: number, len: number, sr: number) {
      this.put(`createBuffer(${ch}, ${len}, ${sr})`);
      const data = Array.from({ length: ch }, () => new Float32Array(len));
      return {
        numberOfChannels: ch,
        length: len,
        sampleRate: sr,
        duration: len / sr,
        getChannelData: (i: number) => data[i],
        copyToChannel(src: Float32Array, i: number, at = 0) {
          data[i]?.set(src, at);
        },
        copyFromChannel(dst: Float32Array, i: number, at = 0) {
          dst.set((data[i] as Float32Array).subarray(at, at + dst.length));
        },
      };
    }
    decodeAudioData(buf: ArrayBuffer) {
      this.put(`decodeAudioData(${show(buf)})`);
      return Promise.resolve(this.createBuffer(1, 1, this.sampleRate));
    }
    createPeriodicWave(...a: unknown[]) {
      this.put(`createPeriodicWave(${a.map(show).join(', ')})`);
      return {};
    }
  }
  /* create*（createGain など）はどれも記録するノードを返す */
  const ctxProxy = (c: Ctx) =>
    new Proxy(c, {
      get(t, k) {
        if (typeof k === 'string' && /^create[A-Z]/.test(k) && !(k in Ctx.prototype))
          return (...a: unknown[]) => node(t, k.slice(6), a);
        const v = Reflect.get(t, k, t);
        return typeof v === 'function' ? v.bind(t) : v;
      },
    });

  /** 最後に作った AudioContext */
  let last: Ctx | null = null;
  const Fake = function (this: unknown, opt?: { sampleRate?: number }) {
    last = new Ctx(opt);
    return ctxProxy(last);
  } as unknown as typeof AudioContext;
  const WorkletNode = function (this: unknown, c: Ctx, name: string, opt?: unknown) {
    return node(c, 'AudioWorkletNode', [name, opt ?? null], (tag) => {
      const params = new Map<string, Param>();
      return {
        parameters: {
          get(k: string) {
            let p = params.get(k);
            if (!p) {
              p = new Param(tag, `parameters.${k}`, 0, c);
              params.set(k, p);
            }
            return p;
          },
          has: () => true,
        },
        port: {
          onmessage: null,
          onmessageerror: null,
          postMessage(m: unknown, tr?: unknown) {
            c.put(`${tag}.port.postMessage(${show(m)}${tr ? `, ${show(tr)}` : ''})`);
          },
          start() {},
          close() {},
          addEventListener() {},
          removeEventListener() {},
        },
      };
    });
  } as unknown as typeof AudioWorkletNode;
  /* Worker へ送る音の指示（ピアノの打鍵など）も記録する。時刻は最後に作った AudioContext のもの */
  const RealWorker = g.Worker;
  if (RealWorker) {
    const post = RealWorker.prototype.postMessage;
    let wn = 0;
    const names = new WeakMap<Worker, string>();
    g.Worker = class extends RealWorker {
      constructor(url: string | URL, o?: WorkerOptions) {
        super(url, o);
        names.set(this, `worker${++wn}`);
        const at = String(url).replace(/^[a-z]+:\/\/[^/]+/, '');
        log.push(`${last ? last.currentTime.toFixed(4) : '-'} ${names.get(this)} = Worker(${show(at)})`);
      }
    };
    RealWorker.prototype.postMessage = function (this: Worker, m: unknown, tr?: unknown) {
      const n = names.get(this);
      if (n)
        log.push(
          `${last ? last.currentTime.toFixed(4) : '-'} ${n}.postMessage(${show(m)}${tr ? `, ${show(tr)}` : ''})`,
        );
      return Reflect.apply(post, this, tr === undefined ? [m] : [m, tr]);
    } as typeof post;
  }
  Object.assign(g, { AudioContext: Fake, webkitAudioContext: Fake, AudioWorkletNode: WorkletNode });
}

/** ページの今の状態を記録する。main の本文・操作の状態・svg・canvas の画素のハッシュ・偽の AudioContext の記録 */
export function collect(): Snap {
  const root = document.querySelector('main') ?? document.body;
  const desc = (el: Element) => {
    const parts: string[] = [];
    for (let e: Element | null = el, i = 0; e && e !== root && i < 4; i++, e = e.parentElement) {
      let s = e.tagName.toLowerCase();
      if (e.id) s += `#${e.id}`;
      const cl = [...e.classList].filter((c) => c.length < 24).slice(0, 2);
      if (cl.length) s += `.${cl.join('.')}`;
      parts.unshift(s);
      if (e.id) break;
    }
    return parts.join(' > ');
  };
  const controls: string[] = [];
  for (const el of root.querySelectorAll(
    'input, select, textarea, [aria-pressed], [aria-checked], [aria-expanded], [aria-valuenow]',
  )) {
    const v: string[] = [];
    if (el instanceof HTMLInputElement)
      v.push(el.type === 'checkbox' || el.type === 'radio' ? `checked=${el.checked}` : `value=${el.value}`);
    else if (el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement) v.push(`value=${el.value}`);
    for (const a of ['aria-pressed', 'aria-checked', 'aria-expanded', 'aria-valuenow'])
      if (el.hasAttribute(a)) v.push(`${a}=${el.getAttribute(a)}`);
    if ((el as HTMLButtonElement).disabled) v.push('disabled');
    controls.push(`${desc(el)} ${v.join(' ')}`);
  }
  const svgs = [...root.querySelectorAll('svg')]
    .filter((s) => !s.parentElement?.closest('svg'))
    .map((s) => s.outerHTML);
  /* 画素は 2D の canvas へ写して読む。WebGL の canvas や、OffscreenCanvas へ渡した canvas もこれで読める */
  const canvases: string[] = [];
  const tmp = document.createElement('canvas');
  for (const c of document.querySelectorAll('canvas')) {
    const w = c.width,
      h = c.height;
    let hash = '空';
    if (w > 0 && h > 0) {
      try {
        tmp.width = w;
        tmp.height = h;
        const x = tmp.getContext('2d', { willReadFrequently: true });
        if (!x) throw new Error('2D の文脈を作れません');
        x.clearRect(0, 0, w, h);
        x.drawImage(c, 0, 0);
        const d = new Uint32Array(x.getImageData(0, 0, w, h).data.buffer);
        let h1 = 0x811c9dc5,
          h2 = 0x9747b28c;
        for (let i = 0; i < d.length; i++) {
          const v = d[i] as number;
          h1 = Math.imul(h1 ^ v, 0x01000193);
          h2 = Math.imul(h2 ^ v, 0x5bd1e995) ^ (h2 >>> 15);
        }
        hash = (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
      } catch (e) {
        hash = `読めません: ${String(e).slice(0, 80)}`;
      }
    }
    canvases.push(`${desc(c)} ${w}x${h} ${hash}`);
  }
  const audio = (window as unknown as { __behaviorAudio?: string[] }).__behaviorAudio;
  return {
    text: (root as HTMLElement).innerText,
    controls,
    svgs,
    canvases,
    audio: audio ? [...audio] : null,
  };
}

/**
 * 既定の状態から設定を動かし、保存された設定（JSON）を返す。数値の行は PageUp か PageDown を times 回押し、
 * 選択肢の群（保存するもの）は押している 1 つ隣（dir が 1 なら次、-1 なら前、端は反対の端へ）を times 回押す。
 * keep に id を挙げた群は動かさない（DERIVE_KEEP）。何も保存されなければ null
 */
export function derive(key: string, dir: 1 | -1, times: number, keep: readonly string[] = []): string | null {
  const root = document.querySelector('main') ?? document.body;
  for (let i = 0; i < times; i++) {
    for (const sc of root.querySelectorAll('.sc[role=slider]'))
      sc.dispatchEvent(
        new KeyboardEvent('keydown', { key: dir > 0 ? 'PageUp' : 'PageDown', bubbles: true, cancelable: true }),
      );
    const groups = new Map<Element, HTMLButtonElement[]>();
    for (const b of root.querySelectorAll<HTMLButtonElement>('button[data-v]')) {
      const g = b.parentElement?.closest('[id]');
      if (!g || g.hasAttribute('data-nosave') || keep.includes(g.id)) continue;
      groups.set(g, [...(groups.get(g) ?? []), b]);
    }
    for (const bs of groups.values()) {
      const on = bs.findIndex((b) => b.getAttribute('aria-pressed') === 'true');
      if (on < 0) continue;
      const to = bs[(on + dir + bs.length) % bs.length];
      if (to && !to.disabled) to.click();
    }
  }
  /* lib/ui/store.ts は少し待ってまとめて書く。ページを離れるときの書き込みを呼んで、今すぐ書かせる */
  dispatchEvent(new Event('pagehide'));
  return localStorage.getItem(key);
}

/**
 * 設定を動かすとき（derive）に動かさない選択肢の群の id。ページ → id の並び。
 * 動かすと計算が重くなりすぎて、崩れの検査と振る舞いの記録の時間を食う群を挙げる
 * - impact の計算の細かさ（p-q）: 既定の 70 が先頭なので、1 つ前へ動かすと端を回って 140 になる。
 *   Worker の計算は 15 秒から 148 秒になり、崩れの検査では a を幅ごとに開くので、全ページの時間の 4 分の 1 近くを占めていた
 */
export const DERIVE_KEEP: Readonly<Record<string, readonly string[]>> = { impact: ['p-q'] };

/** page の設定を動かす式（ページの中で評価する）。DERIVE_KEEP の群は動かさない */
export const deriveExpr = (page: string, key: string, dir: 1 | -1, times: number): string =>
  `(${derive})(${JSON.stringify(key)}, ${dir}, ${times}, ${JSON.stringify(DERIVE_KEEP[page] ?? [])})`;
