/**
 * 曲の弾き始めの待ち。音の準備と曲の読み込みの間に、押し直し・曲の選び直しなどで取りやめられる。
 * 待つ間の弾き始めは 1 つだけで、待つ間にもう一度始めようとすると、始めずに取りやめる（押し直し）。
 * chord-progression の StartWait は、新しい弾き始めが古いものを取りやめ、画面が隠れたときの扱いも持つので、別に残してある
 */
export class StartGate {
  /** 弾き始めの通し番号 */
  private seq = 0;
  /** 待っている弾き始めの番号（待っていなければ 0） */
  private id = 0;

  /** 待っている弾き始めがあるか */
  get waiting(): boolean {
    return this.id !== 0;
  }

  /** 待っている弾き始めを取りやめる */
  cancel(): void {
    this.id = 0;
  }

  /**
   * 弾き始めを待つ。待っている弾き始めがあれば、それを取りやめるだけで undefined を返す（押し直し）。
   * load が終わったとき、取りやめられていなければ、待ちを終えて結果を返す。取りやめられていれば undefined。
   * load には、取りやめられていないかを見る live を渡す（取りやめられたら、知らせずに終える）。
   * load が例外になったときも待ちを終える（終えないと、次の押し直しが取りやめになるだけで始まらない）。
   * 例外は、取りやめたあとのものも呼んだ側へ届く
   */
  async start<T>(load: (live: () => boolean) => Promise<T>): Promise<T | undefined> {
    if (this.id) {
      this.id = 0;
      return undefined;
    }
    const id = ++this.seq,
      live = (): boolean => this.id === id;
    this.id = id;
    let r: T;
    try {
      r = await load(live);
    } catch (e) {
      if (live()) this.id = 0;
      throw e;
    }
    if (!live()) return undefined;
    this.id = 0;
    return r;
  }
}
