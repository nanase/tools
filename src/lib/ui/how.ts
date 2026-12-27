/** 「しくみ」パネルの 1 工程。components/HowSteps.astro が番号を付けて並べる */
export interface HowStep {
  h: string;
  /** 図の HTML（svg・canvas）。そのまま入れる。無ければ図を省き、見出しのすぐ下から文を始める */
  fig?: string;
  p: string | readonly string[];
  /** 灰色の 2 段目 */
  sub?: string;
  /**
   * 押すと動く図。数は CSS の動き（styles/how.css の --how-k）の 1 周の秒数。
   * canvas の図のように描く側が長さを決めるときは true（lib/ui/how-anim.ts）
   */
  anim?: number | true;
}
