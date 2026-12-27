/**
 * 曲の弾き始めの待ち。音の準備と曲の読み込みの間に、押し直し・曲の選び直しなどで中止できる。
 * 待つ間の弾き始めは 1 つだけで、待つ間にもう一度始めようとすると、始めずに中止する（押し直し）。
 * chord-progression の StartWait は、新しい弾き始めが古いものを中止し、画面が隠れたときの扱いも持つので、別に残してある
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

  /** 待っている弾き始めを中止する */
  cancel(): void {
    this.id = 0;
  }

  /**
   * 弾き始めを待つ。待っている弾き始めがあれば、それを中止するだけで undefined を返す（押し直し）。
   * load が終わったとき、中止されていなければ、待ちを終えて結果を返す。中止されていれば undefined。
   * load には、中止されていないかを見る live を渡す（中止されたら、知らせずに終える）。
   * load が例外になったときも待ちを終える（終えないと、次の押し直しが中止になるだけで始まらない）。
   * 例外は、中止したあとのものも呼んだ側へ届く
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
