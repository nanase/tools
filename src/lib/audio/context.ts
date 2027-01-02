/**
 * AudioContext の作り方と、AudioWorklet を読み込んで鳴らし始めるまでの手順。
 * - audioCtor: AudioContext のコンストラクタ（古い Safari は webkitAudioContext）
 * - makeContext: AudioContext を作る。標本化周波数を選べない環境では、指定を外して作り直す
 * - WorkletHost: 押した操作の中で AudioContext を作って動かし、ワークレットを 1 度だけ読み込む。
 *   ファイルだけは、先にブラウザのキャッシュへ入れておける（prefetch）
 */
import { wakeOnRelease } from './gesture';

type Ctor = typeof AudioContext;

/** AudioContext のコンストラクタ。どちらも無い環境では undefined */
export function audioCtor(): Ctor | undefined {
  return globalThis.AudioContext ?? (globalThis as unknown as { webkitAudioContext?: Ctor }).webkitAudioContext;
}

/**
 * AudioContext を作る。opts を省くと引数なしで作る。sampleRate を指定して作れなければ、sampleRate だけを外して
 * 作り直す（残りの指定も無ければ引数なし）。AudioContext の無い環境では null
 */
export function makeContext(opts?: AudioContextOptions): AudioContext | null {
  const AC = audioCtor();
  if (!AC) return null;
  if (!opts) return new AC();
  if (opts.sampleRate === undefined) return new AC(opts);
  try {
    return new AC(opts);
  } catch {
    const { sampleRate: _, ...rest } = opts;
    return Object.keys(rest).length ? new AC(rest) : new AC();
  }
}

/** 使える状態にするのを待つ間、動かし直す操作（gesture.ts の wakeOnRelease と同じ組） */
const RESUME_EVENTS = ['pointerup', 'click', 'keydown'] as const;

export interface WorkletHostOptions {
  /** ワークレットのモジュールの URL */
  url: string;
  /** AudioContext の作り方。まだ作っていないときに呼ぶ。省くと makeContext()。作れなければ null を返す */
  make?: () => AudioContext | null;
  /** 指で押して動かなかったときに、指を離したら動かす（gesture.ts の wakeOnRelease） */
  wake?: boolean;
  /**
   * 読み込んだあとに 1 度だけ呼ぶ。ノードを作ってつなぎ、読み込む前に受けた設定を送る。false を返すか例外を投げたら、
   * 読み込めなかったものとする
   */
  build: (ac: AudioContext) => boolean;
  /** ready() で、読み込めて 2 度目の resume を済ませたあとに呼ぶ（止めるまでの時間を数え直すなど） */
  resumed?: () => void;
}

/** AudioContext と、そこへ読み込むワークレット 1 つ */
export class WorkletHost {
  private cur: AudioContext | null = null;
  private loading: Promise<boolean> | null = null;
  /** 使える状態になるのを待っている ready() の数 */
  private pending = 0;
  /** 待つ間の受け口を置いた document */
  private doc: Document | undefined;

  constructor(private readonly o: WorkletHostOptions) {}

  /**
   * 作った AudioContext。ほかのページの AudioContext に相乗りするときは、ready() の前に入れておく。
   * ワークレットは最初の AudioContext へ読み込むので、読み込みを始めたあとに別のものを入れると例外を投げる
   * （読み込めなかったあとは替えられる）
   */
  get ac(): AudioContext | null {
    return this.cur;
  }
  set ac(ac: AudioContext | null) {
    if (this.loading && ac !== this.cur) throw new Error('読み込みを始めた AudioContext は替えられない');
    this.cur = ac;
  }

  /**
   * ワークレットのファイルをブラウザのキャッシュへ入れておく。AudioContext は作らないので、ページを開いてすぐ呼べる。
   * 失敗しても、ready() が読み込み直す
   */
  prefetch(): void {
    if (this.loading) return;
    void fetch(this.o.url)
      .then((r) => r.arrayBuffer())
      .catch(() => undefined);
  }

  /** AudioContext を作り（まだ無ければ）、ワークレットを読み込む。resume はしない。作れない・読み込めないときは false */
  load(): Promise<boolean> {
    const ac = this.open();
    if (!ac) return Promise.resolve(false);
    return this.fetchModule(ac);
  }

  /** 使える状態にする（押した操作の中で呼ぶ）。AudioContext を作れないときも含め、鳴らせなければ false（拒否しない） */
  async ready(): Promise<boolean> {
    const ac = this.open();
    if (!ac) return false;
    /* iPhone の Safari は、押した操作の中で最初の await より前に resume しないと音を出さない */
    void ac.resume().catch(() => undefined);
    if (this.o.wake) wakeOnRelease(ac);
    this.arm();
    try {
      if (!(await this.fetchModule(ac))) return false;
      try {
        await ac.resume();
      } catch {
        /* 再生できない環境 */
      }
    } finally {
      this.disarm();
    }
    this.o.resumed?.();
    return ac.state === 'running';
  }

  /** ready() が待つ間、操作のたびに動かし直す受け口を置く（待つ ready() が複数でも 1 組）。document の無い・部分的な環境では何もしない */
  private arm(): void {
    if (this.pending++ > 0) return;
    this.doc = globalThis.document;
    for (const t of RESUME_EVENTS) this.doc?.addEventListener?.(t, this.onGesture, true);
  }

  private disarm(): void {
    if (--this.pending > 0) return;
    for (const t of RESUME_EVENTS) this.doc?.removeEventListener?.(t, this.onGesture, true);
    this.doc = undefined;
  }

  /**
   * 待つ間の操作で resume する。呼び出し側が押し直しを中止して ready() を呼ばなくても、その操作の中で動かしておく
   * （wake の受け口は最初に離したときに外れる）
   */
  private readonly onGesture = (): void => {
    if (this.cur && this.cur.state !== 'running' && this.cur.state !== 'closed')
      void this.cur.resume().catch(() => undefined);
  };

  /** AudioContext を作る（まだ無ければ）。作れなければ null（数の上限など）。作れなかったことは覚えない */
  private open(): AudioContext | null {
    if (!this.cur) {
      try {
        this.cur = (this.o.make ?? makeContext)();
      } catch {
        return null;
      }
    }
    return this.cur;
  }

  private fetchModule(ac: AudioContext): Promise<boolean> {
    if (this.loading) return this.loading;
    /* 安全でない文脈（http）や古いブラウザには audioWorklet が無い。読み込みを始めないので、ac は替えられる */
    if (!ac.audioWorklet) return Promise.resolve(false);
    /* addModule の失敗は覚えない（一時的な回線の失敗でも、次に頼まれたときに読み込み直す）。build の失敗は覚える */
    const p: Promise<boolean> = ac.audioWorklet.addModule(this.o.url).then(
      () => {
        try {
          return this.o.build(ac);
        } catch {
          return false;
        }
      },
      () => {
        if (this.loading === p) this.loading = null;
        return false;
      },
    );
    this.loading = p;
    return p;
  }
}
