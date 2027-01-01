import { C } from './draw';

interface Track {
  pts: { x: number; y: number; t: number }[];
  /** 今も同じ指が続きを描いているか */
  live: boolean;
}
/** 記録しないときに、軌跡が消えるまでの時間 [s] */
const FADE = 1.2;
/** 1 コマでこの距離より離れた点は、別の線にする [mm] */
const JUMP = 9;

/** 検出した位置の軌跡。keep がオンなら消さない */
export class Ink {
  private list: Track[] = [];
  keep = false;
  private t = 0;

  /** 検出した位置を足し、dt [s] だけ進める。消えていく途中なら true */
  add(ps: readonly { x: number; y: number }[], dt: number): boolean {
    this.t += dt;
    const used = new Set<Track>();
    for (const p of ps) {
      const gap = (l: Track): number => {
        const e = l.pts[l.pts.length - 1];
        return Math.hypot(e.x - p.x, e.y - p.y);
      };
      let l = this.list.filter((q) => q.live && !used.has(q)).sort((a, b) => gap(a) - gap(b))[0];
      if (!l || gap(l) > JUMP) {
        l = { pts: [], live: true };
        this.list.push(l);
      }
      used.add(l);
      if (!l.pts.length || gap(l) > 0.15) l.pts.push({ x: p.x, y: p.y, t: this.t });
      else if (l.pts.length < 2) l.pts[0].t = this.t;
    }
    for (const l of this.list) {
      if (!used.has(l)) l.live = false;
      if (!this.keep) while (l.pts.length > (l.live ? 1 : 0) && this.t - l.pts[0].t > FADE) l.pts.shift();
    }
    this.list = this.list.filter((l) => l.pts.length).slice(-60);
    return !this.keep && this.list.some((l) => l.pts.length > 1 || !l.live);
  }
  clear(): void {
    this.list = [];
  }
  /** 左上が (x, y)、1 mm が k px のガラスに重ねて描く */
  draw(g: CanvasRenderingContext2D, x: number, y: number, k: number): void {
    g.lineCap = g.lineJoin = 'round';
    g.strokeStyle = C.hit;
    g.lineWidth = 3;
    if (this.keep) {
      /* 長く記録しても重くならないように、1 本の線をまとめて引く */
      g.globalAlpha = 0.9;
      for (const l of this.list) {
        g.beginPath();
        for (const p of l.pts) g.lineTo(x + p.x * k, y + p.y * k);
        g.stroke();
      }
      g.globalAlpha = 1;
      return;
    }
    for (const l of this.list)
      for (let i = 1; i < l.pts.length; i++) {
        const a = l.pts[i - 1],
          b = l.pts[i];
        g.globalAlpha = Math.max(0, 1 - (this.t - b.t) / FADE);
        g.beginPath();
        g.moveTo(x + a.x * k, y + a.y * k);
        g.lineTo(x + b.x * k, y + b.y * k);
        g.stroke();
      }
    g.globalAlpha = 1;
  }
}
