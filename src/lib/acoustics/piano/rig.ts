/**
 * 計算用の Worker が持つピアノ 1 台（DOM に依存しない）。響板の表・弦・共鳴の計算に使う値をまとめて作り、
 * 打鍵ごとにハンマーの衝突を解いて、音を出すスレッドへ渡す値（Hit）にする。衝突の結果は、鍵と速さとソフトペダルごとに覚えておく
 */
import { Attack, type Hit } from './attack';
import type { BoardSound } from './board';
import { type EngineSpec, engineSpec } from './engine';
import type { Contact } from './hammer';
import { makePiano, type Piano, type PianoSpec, type Strike, strikeKey } from './model';
import { KEY_LO, KEYS } from './strings';

/** 覚えておく衝突の数 */
const CACHE = 600;

/** 打鍵の指定 */
export interface Blow {
  key: number;
  /** ハンマーの速さ [m/s] */
  v: number;
  soft: boolean;
  /** 鍵盤の音の大きさ（1 が標準） */
  thump: number;
  /** 鍵ごとにダンパーが上がっているか（1 なら共鳴できる） */
  free: Uint8Array;
}

export class Rig {
  readonly engine: EngineSpec;
  private readonly P: Piano;
  private readonly attack: Attack;
  private readonly contacts = new Map<string, Contact>();
  constructor(
    spec: PianoSpec,
    readonly board: BoardSound,
    id: number,
  ) {
    this.P = makePiano(spec, board.d, board.fs);
    this.attack = new Attack(this.P, board);
    this.engine = engineSpec(id, board, this.attack.low, this.attack.ring.spec);
  }
  strike({ key, v, soft, thump, free }: Blow): { strike: Strike; hit: Hit } {
    const { P, contacts } = this,
      up = (k: number) => free[k - KEY_LO] === 1,
      id = `${key}|${v}|${+soft}`,
      strike = strikeKey(P, { key, v, soft, free: up, view: true }, this.board.fs, contacts.get(id));
    if (!contacts.has(id)) {
      if (contacts.size >= CACHE) contacts.delete(contacts.keys().next().value as string);
      contacts.set(id, strike.contact);
    }
    return { strike, hit: this.attack.hit(strike, v, up, thump) };
  }
  /** 鍵 k（0〜KEYS − 1）を初めて打つときの計算を、先に済ませる */
  warm(k: number): void {
    this.board.early(k);
    this.board.gain(k);
    this.attack.ring.path(k);
  }
  static readonly keys = KEYS;
}
