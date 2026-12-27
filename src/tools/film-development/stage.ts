/** 図: フィルムと丸い窓、その上に重ねる目盛り・見ている場所のマーク・拡大の操作 */
import { clamp } from '@lib/num/clamp';
import { Choice } from '@lib/ui/choice';
import { $, $$, setText } from '@lib/ui/dom';
import { RM } from '@lib/ui/motion';
import { Camera, type Layout, LEVELS, type Level, layoutOf } from './camera';
import type { FilmGL } from './film-gl';
import { bindGestures } from './gestures';
import type { Film } from './process';
import { HALF } from './shaders';
import { toneName } from './words';

/** 丸い窓に映す幅 [µm] */
const LOUPE = 26;
/** 「写真の一部」で寄る所 [µm]。窓とベランダのあるあたり */
const PART = { x: -12700, y: -7600 };
/** 丸い窓を押したときに寄る幅 [µm] */
const NEAR = 40;
/** 矢印キーでマークが動く長さ [µm] */
const NUDGE = 400;
/** 見ている所の名前を出す幅の上限 [µm]。広く見ている間は、1 つの明るさで呼べない */
const NAMED = 1000;
/** 目盛りの長さの候補 [µm] と、線の上限 [px] */
const BARS = [2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000],
  BAR_PX = 130;

export class Stage {
  private readonly cam = new Camera();
  private readonly host = $('#fi-stage');
  private readonly cv = $<HTMLCanvasElement>('#fi-cv');
  private readonly zoom: Choice<Level | ''>;
  /** 丸い窓が見ている所。日なたの壁と、暗い水面 */
  private readonly spots = [
    { x: -13300, y: 3000, pin: $('#fi-pin0'), glass: $('#fi-lp0') },
    { x: 5200, y: 9300, pin: $('#fi-pin1'), glass: $('#fi-lp1') },
  ];
  private readonly sizes = $$('.fi-lp small', this.host);
  private lay: Layout = layoutOf(1, 1);
  private film: Film | null = null;
  private raf = 0;
  /** 前に描いた時刻 [ms]。動きが止まっている間は 0 */
  private last = 0;
  private stopped = false;

  constructor(private readonly gl: FilmGL) {
    this.zoom = new Choice<Level | ''>($('#fi-zoom'), (v) => v && this.pick(v));
    this.bindSpots();
    bindGestures(this.cv, {
      pan: (dx, dy) => {
        /* 全体を見ているときは、ページのスクロールに渡す */
        if (this.cam.whole) return false;
        this.cam.pan(this.lay, dx, dy);
        this.touch();
        return true;
      },
      zoom: (k, x, y) => {
        this.cam.zoom(this.lay, k, x, y);
        this.touch();
      },
    });
    new ResizeObserver(() => this.touch()).observe(this.host);
  }
  show(film: Film): void {
    this.film = film;
    this.touch();
  }
  /** GPU の描画が止まった */
  stop(): void {
    this.stopped = true;
    cancelAnimationFrame(this.raf);
  }

  /* ---------- 操作 ---------- */
  private pick(v: Level): void {
    const { cam } = this,
      w = LEVELS[v],
      { x, y } = this.spots[0];
    if (v === 'all') cam.go(0, 0, w);
    else if (v === 'part') cam.go(PART.x, PART.y, w);
    /* 広く見ているときは、明るい所の丸い窓のあたりへ寄る */ else if (cam.look.w > LEVELS.part * 0.7)
      cam.go(...inFrame(x + 2100, y - 200), w);
    else cam.go(cam.look.x, cam.look.y, w);
    this.touch();
  }
  private bindSpots(): void {
    for (const s of this.spots) {
      s.glass.addEventListener('click', () => {
        this.cam.go(s.x, s.y, NEAR);
        this.touch();
      });
      const put = (x: number, y: number): void => {
        [s.x, s.y] = inFrame(x, y);
        this.touch();
      };
      s.pin.addEventListener('pointerdown', (e) => s.pin.setPointerCapture(e.pointerId));
      s.pin.addEventListener('pointermove', (e) => {
        if (!s.pin.hasPointerCapture(e.pointerId)) return;
        const r = this.host.getBoundingClientRect();
        put(...this.cam.toFilm(this.lay, e.clientX - r.left, e.clientY - r.top));
      });
      s.pin.addEventListener('keydown', (e) => {
        const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
        if (!d) return;
        e.preventDefault();
        put(s.x + d[0] * NUDGE, s.y + d[1] * NUDGE);
      });
    }
  }

  /* ---------- 描画 ---------- */
  private touch(): void {
    if (!this.raf && !this.stopped) this.raf = requestAnimationFrame((now) => this.frame(now));
  }
  private frame(now: number): void {
    this.raf = 0;
    const { cam, gl, film, host } = this,
      w = host.clientWidth,
      h = host.clientHeight;
    if (!film || !gl.ready || !w || !h) return;
    const dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : 1 / 60,
      moving = cam.step(dt, RM.matches);
    this.last = moving ? now : 0;
    if (moving) this.touch();
    this.lay = layoutOf(w, h);
    gl.begin(w, h);
    const a = cam.area(this.lay),
      s = cam.scale(a);
    gl.draw(a, { ...cam.look, w: s * a.w }, film);
    host.classList.toggle('fi-deep', !cam.whole);
    if (cam.whole) this.drawLoupes(film);
    else this.drawPlace(s, film);
    this.drawBar(s);
    this.zoom.set(cam.level);
  }
  /** 丸い窓と、写真の上のマーク・引き出し線 */
  private drawLoupes(film: Film): void {
    const { r, loupes } = this.lay,
      lines = this.spots.map((s, i) => {
        const [x, y] = loupes[i],
          [px, py] = this.cam.toPx(this.lay, s.x, s.y),
          a = Math.atan2(y - py, x - px),
          [c, d] = [Math.cos(a), Math.sin(a)];
        this.gl.draw({ x: x - r, y: y - r, w: r * 2, h: r * 2 }, { x: s.x, y: s.y, w: LOUPE }, film, true);
        Object.assign(s.glass.style, box(x - r, y - r, r * 2, r * 2));
        s.pin.style.left = `${px}px`;
        s.pin.style.top = `${py}px`;
        setText($('b', s.glass), toneName(this.gl.stopsAt(s.x, s.y)));
        return `M${px + c * 9} ${py + d * 9}L${x - c * r} ${y - d * r}`;
      });
    $('#fi-lead').setAttribute('d', lines.join(''));
    for (const e of this.sizes) setText(e, `${film.print > 0 ? 'ネガの粒・' : ''}直径 ${LOUPE} µm`);
  }
  /** 拡大中は、写真のどこを見ているかを小さな写真に示す */
  private drawPlace(s: number, film: Film): void {
    const { w, h, narrow } = this.lay,
      { x, y, w: wide } = this.cam.look,
      mw = narrow ? 96 : 150,
      mh = (mw * HALF.y) / HALF.x,
      at = { x: w - mw - 14, y: h - mh - 14, w: mw, h: mh },
      k = mw / (2 * HALF.x),
      name = $('#fi-at');
    this.gl.draw(at, { x: 0, y: 0, w: 2 * HALF.x }, film);
    Object.assign($('#fi-map').style, box(at.x, at.y, mw, mh));
    Object.assign(
      $('#fi-mark').style,
      box(mw / 2 + x * k, mh / 2 + y * k, Math.max(9, s * w * k), Math.max(9, s * h * k)),
    );
    name.hidden = wide > NAMED;
    const off = Math.abs(x) > HALF.x || Math.abs(y) > HALF.y;
    setText(
      name,
      `${off ? 'コマの外' : toneName(this.gl.stopsAt(x, y))}${film.print > 0 && s < 0.6 ? '（ネガの粒）' : ''}`,
    );
  }
  private drawBar(s: number): void {
    const um = BARS.findLast((v) => v / s < BAR_PX) ?? BARS[0];
    $('#fi-bar i').style.width = `${um / s}px`;
    setText('#fi-bar span', um < 1000 ? `${um} µm` : `${um / 1000} mm`);
  }
}
/** コマの縁の内側に収める [µm] */
const inFrame = (x: number, y: number): [number, number] => [
  clamp(x, 100 - HALF.x, HALF.x - 100),
  clamp(y, 100 - HALF.y, HALF.y - 100),
];
const box = (x: number, y: number, w: number, h: number): Record<string, string> => ({
  left: `${x}px`,
  top: `${y}px`,
  width: `${w}px`,
  height: `${h}px`,
});
