/**
 * コード進行のページの緊張のレール: 和音を駅（幅は拍の数）として並べ、緊張の高さのレールの上をトロッコが走る。
 * 地図の右下に小さく重ね、トロッコの周りだけを見せてトロッコに合わせて流す。トロッコのいる名前のある進行の名前を、転調のラベルより上の段に表示する。
 * ドミナントからトニックへ進む所で落ち、旗を立てる。急に高くなる所ではトロッコから「緊張！」の吹き出しを出す。
 * 繰り返すときは最後の和音の次に最初の和音を続けて描き、最後から最初へ戻る所の解決も見せる。
 * 駅は押して選び、横へドラッグして並べ替える
 */
import { pixelRatio } from '@lib/gfx/canvas';
import { mix } from '@lib/gfx/color';
import { cssVars } from '@lib/ui/theme';
import { alpha } from './map';
import { car, type Line, coaster as woodCoaster } from './rail-art';
import type { Entry } from './song';
import { keyTonic, roman } from './theory';

const css = (n: string): string => cssVars()(n);
export interface CoasterState {
  entries: Entry[];
  beats: number;
  sel: number | null;
  play: number;
  /** トロッコの位置（曲の先頭からの拍）。見せる範囲もこれに合わせる */
  cart: number;
  /** 演奏中か（吹き出しは演奏中だけ） */
  playing: boolean;
  /** 繰り返すか（最後の次に最初を続けて描く） */
  loop: boolean;
  /** ドラッグで入れる位置の線（なければ null） */
  caret: number | null;
}
/** 描く駅。b は見せている範囲の左端からの拍 */
interface Item {
  k: number;
  e: Entry;
  b: number;
}
const PAD = 6,
  /** 駅の段の高さ */
  STRIP = 22,
  /** 1 拍の幅 [px] */
  PXB = 20,
  /** トロッコを置く位置（左からの割合） */
  AT = 0.35,
  /** 「緊張！」を出す高さの上がり方（ドミナントへ上がるときは RISE_D から） */
  JUMP = 0.45,
  RISE_D = 0.25,
  /** 上の端に空ける、進行の名前の段の高さ（転調のラベルと重ならないように、ラベルより上に置く） */
  TITLE = 16;

export class Coaster {
  private W = 240;
  private H = 110;
  private readonly ctx: CanvasRenderingContext2D;
  constructor(private readonly cv: HTMLCanvasElement) {
    this.ctx = cv.getContext('2d') as CanvasRenderingContext2D;
  }
  /** 右の端を地図に溶かす幅（文字をその手前に置く） */
  private fadeR = PAD;
  /** 絵の左右の余白 [px]。パネルの端まで描くときは 0 にする */
  private pad = PAD;
  /** 進行の名前の左の端 */
  private nameX = 0;
  layout(w: number, h: number, fadeR = PAD, pad = PAD): void {
    const dpr = pixelRatio(2);
    this.fadeR = fadeR;
    this.pad = pad;
    this.W = w;
    this.H = h - TITLE;
    this.cv.width = Math.round(w * dpr);
    this.cv.height = Math.round(h * dpr);
    this.cv.style.width = `${w}px`;
    this.cv.style.height = `${h}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  /** 拍 from〜to にかかる周の番号の範囲。繰り返すなら前後の周も描き、短い曲では何周も並ぶ */
  private laps(st: CoasterState, from: number, to: number): [number, number] {
    return st.loop && st.beats > 0 ? [Math.floor(from / st.beats), Math.floor(to / st.beats)] : [0, 0];
  }
  /** 見せる駅と、見せる範囲の拍の数・左端 */
  private view(st: CoasterState): { items: Item[]; V: number; s0: number } {
    const V = Math.max(4, (this.W - this.pad * 2) / PXB),
      s0 = st.cart - V * AT,
      { entries: es, beats: tot } = st,
      items: Item[] = [],
      [n0, n1] = this.laps(st, s0, s0 + V);
    es.forEach((e, k) => {
      for (let n = n0; n <= n1; n++) {
        const b = e.start - s0 + n * tot;
        if (b < V && b + e.beats > 0) items.push({ k, e, b });
      }
    });
    items.sort((a, b) => a.b - b.b);
    return { items, V, s0 };
  }
  private xOf(b: number, V: number): number {
    return this.pad + (b / V) * (this.W - this.pad * 2);
  }
  /** x にある駅の番号（なければ −1） */
  stationAt(st: CoasterState, x: number): number {
    const { items, V } = this.view(st);
    return items.find((it) => x >= this.xOf(it.b, V) && x < this.xOf(it.b + it.e.beats, V))?.k ?? -1;
  }
  /** x の前に入れるときの位置（0〜駅の数）と、その線の x */
  slotAt(st: CoasterState, x: number): [number, number] {
    const { items, V } = this.view(st),
      g = items.findIndex((it) => x < this.xOf(it.b + it.e.beats / 2, V));
    if (g < 0) {
      const last = items.at(-1);
      return last ? [last.k + 1, this.xOf(last.b + last.e.beats, V)] : [0, this.pad];
    }
    return [items[g].k, this.xOf(items[g].b, V)];
  }
  /** 次の和音（繰り返さないなら最後の次はない） */
  private nextOf(st: CoasterState, k: number): Entry | undefined {
    const n = st.entries.length;
    return k + 1 < n ? st.entries[k + 1] : st.loop ? st.entries[0] : undefined;
  }
  /** 前の和音（繰り返すなら最初の前は最後） */
  private prevOf(st: CoasterState, k: number): Entry | undefined {
    const n = st.entries.length;
    return k > 0 ? st.entries[k - 1] : st.loop && n > 1 ? st.entries[n - 1] : undefined;
  }
  /** k 番目の和音で転調するなら、その調。繰り返して先頭に戻る所も、調が変わるなら転調とみる */
  private modTo(st: CoasterState, k: number): Entry['key'] | null {
    const es = st.entries,
      e = es[k],
      last = es[es.length - 1];
    if (k > 0) return e.c.mod ?? null;
    return st.loop && es.length > 1 && (last.key.t !== e.key.t || last.key.m !== e.key.m) ? e.key : null;
  }
  /** k 番目の和音が、ドミナントからのトニックか（最後から最初へ戻る所も） */
  private solved(st: CoasterState, k: number): boolean {
    return this.prevOf(st, k)?.fn === 'D' && st.entries[k].fn === 'T';
  }
  /** 緊張の高さ t（0〜1）の y */
  private hy(t: number): number {
    const top = 36,
      bot = this.H - STRIP - 10;
    return bot - t * (bot - top);
  }
  /** 曲の先頭から b 拍の所のレールの高さ: 駅の 6 割までは平ら、残りで次の駅の高さへなめらかに移る */
  private railAt(st: CoasterState, b: number): number {
    const { entries: es, beats: tot } = st,
      t = st.loop ? b - Math.floor(b / tot) * tot : b;
    /* t を含む駅（二分探索。レールの 1 px ごとに呼ぶ） */
    let k = 0;
    for (let hi = es.length; hi - k > 1; ) {
      const m = (k + hi) >> 1;
      if (es[m].start <= t) k = m;
      else hi = m;
    }
    const e = es[k],
      f = Math.max(0, Math.min(1, (t - e.start) / e.beats)),
      to = this.nextOf(st, k)?.tension ?? e.tension,
      u = f < 0.6 ? 0 : (f - 0.6) / 0.4;
    return this.hy(e.tension + (to - e.tension) * u * u * (3 - 2 * u));
  }
  /** 見せている範囲の x でのレールの高さ */
  private yAt(st: CoasterState, V: number, s0: number, x: number): number {
    return this.railAt(st, s0 + ((x - this.pad) / (this.W - this.pad * 2)) * V);
  }
  /** 上の段にトロッコのいる進行の名前（名前のある進行の中だけ）、その下にレールと駅 */
  draw(st: CoasterState): void {
    const { ctx, W, H } = this,
      { items, s0 } = this.view(st),
      here = items.find((q) => st.cart - s0 >= q.b && st.cart - s0 < q.b + q.e.beats)?.e.grp;
    ctx.clearRect(0, 0, W, H + TITLE);
    if (here) {
      ctx.fillStyle = css('--ink-2');
      ctx.font = `700 12px ${css('--sans')}`;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(here.n, W - this.fadeR, 12);
    }
    this.nameX = here ? W - this.fadeR - ctx.measureText(here.n).width : W;
    ctx.save();
    ctx.translate(0, TITLE);
    this.scene(st);
    ctx.restore();
  }
  /** 絵に渡すレールの高さと拍の境目。流れるときに端の骨組みが急に出たり消えたりしないよう、見える範囲の外まで含める */
  private line(st: CoasterState, V: number, s0: number, ground: number): Line {
    const tot = st.beats,
      beat = this.xOf(1, V) - this.xOf(0, V),
      /* 繰り返さない曲は、先頭より左と終わりより右にレールがない */
      x0 = Math.max(this.pad - 2 * beat, st.loop ? Number.NEGATIVE_INFINITY : this.xOf(-s0, V)),
      x1 = Math.min(this.W - this.pad + 2 * beat, st.loop ? Number.POSITIVE_INFINITY : this.xOf(tot - s0, V)),
      y = new Float32Array(Math.max(1, Math.floor(x1 - x0) + 1)),
      beats: number[] = [],
      tops: number[] = [],
      odd: boolean[] = [],
      [n0, n1] = this.laps(st, s0 - 2, s0 + V + 2);
    for (let i = 0; i < y.length; i++) y[i] = this.yAt(st, V, s0, x0 + i);
    /* 高さと筋交いの向きは曲の先頭からの拍 b で決める。流れた量から計算すると、わずかな差で組み方が変わって瞬く */
    for (let n = n0; n <= n1; n++) {
      const from = s0 - n * tot,
        /* 拍の数が小数の MIDI ファイルを繰り返すとき、次の周の先頭の柱に近すぎる柱は立てない */
        end = Math.min(st.loop ? tot - 0.25 : tot, from + V + 2);
      for (let b = Math.max(0, Math.floor(from) - 2); b <= end; b++) {
        const x = this.xOf(b + n * tot - s0, V);
        if (x < x0 - 0.5 || x > x1 + 0.5) continue;
        beats.push(x);
        tops.push(this.railAt(st, b));
        odd.push(b % 2 > 0);
      }
    }
    return { x0, y, beats, tops, odd, ground };
  }
  private scene(st: CoasterState): void {
    const { ctx, W, H } = this,
      ink = css('--ink'),
      ink3 = css('--ink-3'),
      surf = css('--surface'),
      lv = css('--cp-lv'),
      dcol = css('--cp-d'),
      sel = css('--cp-sel'),
      mono = css('--mono'),
      sans = css('--sans'),
      col = { T: css('--cp-t'), S: css('--cp-s'), D: dcol },
      { items, V, s0 } = this.view(st),
      sy = H - STRIP - 2;
    if (!items.length) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(this.pad, 0, W - this.pad * 2, H);
    ctx.clip();
    const w = (n: string) => css(`--cp-w-${n}`);
    woodCoaster(ctx, this.line(st, V, s0, sy), {
      front: w('front'),
      back: w('back'),
      brace: w('brace'),
      tie: w('tie'),
      steel: w('steel'),
    });
    /* ラベルと旗は、文字が隠れないように車より手前に描く */
    const signs: (() => void)[] = [];
    /* 駅 */
    for (const it of items) {
      const { e, k } = it,
        xa = this.xOf(it.b, V),
        w = this.xOf(it.b + e.beats, V) - xa,
        c = col[e.fn],
        on = k === st.play,
        isSel = k === st.sel;
      ctx.fillStyle = on ? c : alpha(c, 0.16);
      ctx.strokeStyle = isSel ? sel : c;
      ctx.lineWidth = isSel ? 2.5 : 1.2;
      ctx.beginPath();
      ctx.roundRect(xa + 1, sy, w - 2, STRIP - 2, 4);
      ctx.fill();
      ctx.stroke();
      ctx.save();
      ctx.beginPath();
      ctx.rect(xa + 2, sy, w - 4, STRIP);
      ctx.clip();
      ctx.fillStyle = on ? surf : ink;
      ctx.font = `700 11px ${mono}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(roman(e.ch, e.key), xa + 5, sy + STRIP / 2);
      ctx.restore();
      /* 転調する所: 上の端に新しい調のラベルを立て、駅まで点線で下ろす。繰り返して先頭に戻る所も、調が変わるなら転調とみる */
      const to = this.modTo(st, k);
      if (to) {
        const lb = `転調 ${keyTonic(to)}${to.m === 'min' ? 'm' : ''}`;
        ctx.font = `700 10px ${sans}`;
        const tw = ctx.measureText(lb).width + 8;
        ctx.strokeStyle = sel;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([2, 2]);
        ctx.beginPath();
        ctx.moveTo(xa + 1, 17);
        ctx.lineTo(xa + 1, sy);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = sel;
        ctx.fillRect(xa, sy - 1, 3, STRIP - 1);
        signs.push(() => {
          ctx.fillStyle = sel;
          ctx.beginPath();
          ctx.roundRect(xa, 3, tw, 14, 3);
          ctx.fill();
          ctx.fillStyle = surf;
          ctx.font = `700 10px ${sans}`;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(lb, xa + 4, 10.5);
        });
      }
      /* 繰り返しで曲の先頭に戻る所（転調のラベルを立てた所は、その点線と重なるので引かない） */
      if (k === 0 && st.loop && st.entries.length > 1 && !to) {
        ctx.strokeStyle = ink3;
        ctx.lineWidth = 1.2;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(xa, 18);
        ctx.lineTo(xa, sy);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      /* 解決: ドミナントからトニックへ（最後から最初へ戻る所も） */
      if (this.solved(st, k)) {
        const rail = this.yAt(st, V, s0, xa + 3),
          /* 旗の上の端。乗っている人より高く立て、転調のラベルがあればその下に置く */
          y = Math.max(rail - 58, to ? 19 : 0);
        signs.push(() => {
          ctx.strokeStyle = lv;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(xa + 3, rail - 3);
          ctx.lineTo(xa + 3, y);
          ctx.stroke();
          ctx.fillStyle = lv;
          ctx.fillRect(xa + 3, y, 28, 13);
          ctx.fillStyle = surf;
          ctx.font = `700 10px ${sans}`;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText('解決', xa + 6, y + 6.5);
        });
      }
    }
    ctx.restore();
    if (st.caret !== null) {
      ctx.fillStyle = sel;
      ctx.fillRect(st.caret - 1.5, sy - 4, 3, STRIP + 4);
    }
    /* トロッコ。前後の車輪をレールに載せる */
    const x = this.xOf(st.cart - s0, V),
      y = this.yAt(st, V, s0, x),
      [y0, y1] = [this.yAt(st, V, s0, x - 6.5), this.yAt(st, V, s0, x + 6.5)];
    car(ctx, x, (y0 + y1) / 2 - 0.5, Math.atan2(y1 - y0, 13), {
      front: lv,
      rim: mix(lv, '#ffffff', 0.45),
      side: mix(lv, '#000000', 0.38),
      inside: mix(lv, '#000000', 0.66),
      wheel: w('wheel'),
      hub: w('steel'),
    });
    ctx.save();
    ctx.beginPath();
    ctx.rect(this.pad, 0, W - this.pad * 2, H);
    ctx.clip();
    for (const f of signs) f();
    ctx.restore();
    /* 急に高くなる所: 上りの手前から上り切った少しあとまで「緊張！」 */
    if (!st.playing) return;
    const cur = items.find((q) => x >= this.xOf(q.b, V) && x < this.xOf(q.b + q.e.beats, V));
    if (!cur) return;
    const f = (st.cart - s0 - cur.b) / cur.e.beats,
      nx = this.nextOf(st, cur.k),
      pv = this.prevOf(st, cur.k),
      tense = (a: Entry, b: Entry) => b.tension - a.tension >= (b.fn === 'D' ? RISE_D : JUMP),
      rising = nx && f >= 0.5 && tense(cur.e, nx),
      risen = pv && f < 0.25 && tense(pv, cur.e);
    if (!rising && !risen) return;
    const bw = 46,
      bh = 17,
      /* 乗っている人の頭の上 */
      top = y - 29,
      /* 上り始めか上り切る所にラベルか旗があれば、上り下りのあいだずっと、それより上の段に出す */
      [from, to] = rising ? [cur.k, st.entries.indexOf(nx)] : [st.entries.indexOf(pv as Entry), cur.k],
      busy = [from, to].some((k) => this.modTo(st, k) || this.solved(st, k)),
      by = Math.max(1 - TITLE, busy ? 1 - TITLE : Math.min(y - 60, top - bh - 5)),
      /* 右上の進行の名前にかからないようにする */
      bx = Math.max(PAD, Math.min(this.nameX - 4 - bw, W - PAD - bw, x - 14));
    ctx.fillStyle = surf;
    ctx.strokeStyle = dcol;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, bh, 5);
    ctx.fill();
    ctx.stroke();
    /* 吹き出しの口（トロッコへ向ける） */
    ctx.beginPath();
    const tx = Math.max(bx + 8, Math.min(x + 4, bx + bw - 10)),
      tipX = tx + 1,
      tipY = Math.max(by + bh + 3, Math.min(top - 1, by + bh + 16));
    ctx.moveTo(tx - 3, by + bh - 0.5);
    ctx.lineTo(tipX, tipY);
    ctx.lineTo(tx + 4, by + bh - 0.5);
    ctx.fill();
    ctx.stroke();
    ctx.fillRect(tx - 2, by + bh - 2, 5, 2.5);
    ctx.fillStyle = dcol;
    ctx.font = `700 11px ${sans}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('緊張！', bx + 5, by + bh / 2 + 0.5);
  }
}
