/** 後ろから見た映像に重ねる、道の区間の名前と遠心力の矢印 */
import { clamp } from '@lib/num/clamp';
import { G, type Run, type Shot } from './drive';
import { arrow, type G2, SANS, text } from './ink';
import { type Zone, zones } from './line';
import { forceArrow, NARROW, type Project, type Rect } from './view';

/** 区間の名前を、車の何 m 先から出すか・どこまで出すか */
const NEAR = 17,
  FAR = 105;
const NAME: Record<Zone['kind'], string> = { ease: '緩和曲線', arc: '円弧', hard: 'きつい円弧' };

/** 映像の外にはみ出さないように描く */
function within(g: G2, { x, y, w, h }: Rect, f: () => void): void {
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  f();
  g.restore();
}

/** 路面の区間の名前。走っている区間の名前は、車の少し先に出し続ける */
export function zoneNames(g: G2, to: Project, rect: Rect, { line }: Run, c: Shot, dark: boolean): void {
  const all = zones(line);
  within(g, rect, () => {
    for (const [i, z] of all.entries()) {
      const s = Math.max(z.from + 5, c.s + NEAR),
        ahead = s - c.s,
        /* S 字の境目では同じ種類が続くので、2 つ目は近づいてから出す */
        again = i > 0 && all[i - 1].kind === z.kind && c.s + NEAR < z.from;
      if (s > z.to - 4 || ahead > FAR || again) continue;
      const p = line.at(s),
        [mid, left, right] = [0, -1.6, 1.6].map((o) => to([p.x - Math.sin(p.h) * o, p.y + Math.cos(p.h) * o, 0.02]));
      if (!mid || !left || !right) continue;
      const wide = Math.hypot(right.x - left.x, right.y - left.y);
      if (wide < 24) continue;
      const px = Math.min(rect.w < NARROW ? 18 : 23, Math.max(12, wide / 4)).toFixed(1);
      g.globalAlpha = clamp(Math.min((z.to - 4 - s) / 5, (FAR - ahead) / 14), 0, 1);
      text(g, NAME[z.kind], mid.x, mid.y, '#fff', `700 ${px}px ${SANS}`, 'center', dark ? '#0c1013' : '#2a3237');
      g.globalAlpha = 1;
    }
  });
}

export interface ForceStyle {
  /** 1 G あたりの矢印の長さ [m] */
  per: number;
  col: string;
  dark: boolean;
}
const rim = (dark: boolean): string => (dark ? '#0c1013' : '#fff');
const force = (c: Shot): string => `遠心力 ${Math.abs(c.ay / G).toFixed(2)} G`;
const say = (g: G2, s: string, x: number, y: number, px: number, dark: boolean): void =>
  text(g, s, x, y, dark ? '#ffb37a' : '#8a3204', `700 ${px}px ${SANS}`, 'center', rim(dark));

/** 車体の横から外側へ伸びる矢印。small は小さな映像のとき（値を書かない） */
export function forceMark(
  g: G2,
  to: Project,
  rect: Rect,
  c: Shot,
  { per, col, dark }: ForceStyle,
  small: boolean,
): void {
  const ends = forceArrow(to, c, rect, per);
  if (!ends) return;
  const [a, b] = ends,
    narrow = rect.w < NARROW;
  within(g, rect, () => {
    arrow(g, a, b, small ? 6 : 13, col, rim(dark));
    if (small) return;
    /* 値は矢印の上に、車体と映像の端に掛からないように書く */
    const half = narrow ? 62 : 68,
      mid = (a.x + b.x) / 2,
      x = a.x > b.x ? Math.min(mid, a.x - half - 6) : Math.max(mid, a.x + half + 6);
    say(g, force(c), clamp(x, rect.x + half, rect.x + rect.w - half), (a.y + b.y) / 2 - 21, narrow ? 16 : 18, dark);
  });
}
/** 運転席から見るときは、小さな映像の下に値を書く */
export function forceUnder(g: G2, box: Rect, narrow: boolean, c: Shot, dark: boolean): void {
  say(g, force(c), box.x + box.w / 2, box.y + box.h + (narrow ? 18 : 23), narrow ? 15 : 18, dark);
}
