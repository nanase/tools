/** 1 枚の撮影の条件と、その揺れ（DOM に依存しない） */
import { F, TE } from './params';
import { type Axis2, blurUm, type Case, FRAME, type Method, type Run, simulate } from './shake';
import { type Subject, type SubjectId, subjectOf } from './subjects';

/** 初めに見せる揺れの番号。補正なしのぶれがひと目で分かる大きさのもの */
const FIRST = 8;

export class Shoot {
  /** 焦点距離 [mm] と、露光の長さ [s] */
  f = F.v;
  te = TE.v;
  /** 補正のオン・オフ */
  on = true;
  method: Method = 'lens';
  kind: Case = 'hand';
  shot = FIRST;
  subject: Subject = subjectOf('clock');
  run: Run = simulate(this);

  /** 条件を変えたら呼ぶ。揺れと補正を作り直す */
  update(o: Partial<Pick<Shoot, 'f' | 'te' | 'on' | 'method' | 'kind' | 'shot'>> & { subject?: SubjectId }): void {
    const { subject, ...rest } = o;
    Object.assign(this, rest);
    if (subject) this.subject = subjectOf(subject);
    this.run = simulate(this);
  }
  /** 揺れと補正の組の名前 */
  get id(): string {
    return [this.shot, this.kind, this.run.limit].join();
  }
  /** 再生で見せる、露光の前後の時間 [s] */
  get side(): number {
    return Math.max(0.04, this.te * 0.35);
  }
  /** ぶれの大きさ [µm] */
  blur(on: boolean): number {
    return blurUm(this.run, this.f, this.te, on);
  }
  /** 時刻 t に、動く被写体の像がセンサーの上で動いていた量 [mm]。露光のちょうど真ん中を 0 とする */
  flow(t: number): number {
    return (t - this.te / 2) * (this.subject.speed ?? 0) * this.f;
  }
}
/** センサーの上の長さ [mm] を、写真の幅と高さに対する割合にする */
export const share = ([x, y]: Axis2): Axis2 => [x / FRAME[0], y / FRAME[1]];
