/**
 * 計算の頼み先。ふだんは Worker に頼む。Worker が落ちるか長く応答しなければ 1 度だけ作り直し、
 * それでもだめなら画面側で同じ計算をする。
 * 共通の lib/ui/latest-worker.ts は、1 つの依頼に 1 つの応答が返る計算のもの。ここでは 1 枚の写真に何枚もの画像が順に返り、
 * その間に別の注文も挟むので使わない
 */
import type { Ask, Reply, Want } from './msg';

/** 画面側で計算するときの本体（core.ts） */
export interface Local {
  connect(to: (m: Reply) => void): void;
  take(m: Ask): void;
}
export interface EngineHooks {
  /** Worker を作る。作れなければ例外を投げてよい */
  spawn(): Worker;
  local(): Promise<Local>;
  onReply(m: Reply): void;
  /** 頼み先を替えた。写真となぞった範囲を渡し直す */
  onSwitch(): void;
  /** どの頼み先でも計算できなかった */
  onDead(): void;
}

/** 応答がないまま、動いていないとみなす秒数 */
const SILENT = 12;
/** Worker を作る回数 */
const TRIES = 2;

export class Engine {
  private worker: Worker | null = null;
  private send: (m: Ask, move: Transferable[]) => void = () => {};
  private fails = 0;
  private quiet = 0;
  /** 注文した絵が戻るのを待っている */
  waiting = false;
  /** どの頼み先でも計算できなかった。以後の頼みは捨てる */
  dead = false;

  constructor(private readonly h: EngineHooks) {
    this.open();
  }

  private open(): void {
    if (this.fails < TRIES) {
      try {
        const me = this.h.spawn();
        this.worker = me;
        this.send = (m, move) => me.postMessage(m, move);
        /* 替えた後に届く、前の Worker の応答は捨てる */
        me.onmessage = (e: MessageEvent<Reply>) => {
          if (this.worker === me) this.got(e.data);
        };
        me.onerror = me.onmessageerror = () => {
          if (this.worker === me) this.lose();
        };
        return;
      } catch {
        this.fails = TRIES;
      }
    }
    this.worker = null;
    const core = this.h.local().then((c) => {
      c.connect((m) => this.got(m));
      return c;
    });
    core.catch(() => this.lose());
    this.send = (m) => void core.then((c) => c.take(m)).catch(() => {});
  }

  private lose(): void {
    this.worker?.terminate();
    this.worker = null;
    this.waiting = false;
    this.quiet = 0;
    if (++this.fails > TRIES) {
      this.dead = true;
      this.h.onDead();
      return;
    }
    this.open();
    this.h.onSwitch();
  }

  private got(m: Reply): void {
    this.quiet = 0;
    if (m.t === 'fail') {
      this.lose();
      return;
    }
    if (m.t === 'made') this.waiting = false;
    this.h.onReply(m);
  }

  ask(m: Ask, move: Transferable[] = []): void {
    if (this.dead) return;
    if (m.t === 'load') this.waiting = false;
    this.send(m, move);
  }

  /** 絵を注文する。戻るまで waiting になる */
  order(m: Want): void {
    if (this.dead) return;
    this.waiting = true;
    this.quiet = 0;
    this.send(m, []);
  }

  /** 毎フレーム呼ぶ。注文したのに長く応答がなければ、頼み先を替える */
  tick(dt: number): void {
    if (!this.waiting || !this.worker) return;
    this.quiet += dt;
    if (this.quiet > SILENT) this.lose();
  }
}
