/**
 * すべての衛星（#aview・#ac）: 大きな衛星・内側の衛星・外側の衛星の表を、空に投げた位置で点にする。
 * 拡大と移動ができ、押すか乗せた衛星の名前と離れを出す
 */
import { mul, type Vec3 } from '../../astro/vec';
import { fitContext, pixelRatio } from '../../gfx/canvas';
import { fetchJson } from '../../page/data';
import { $, esc } from '../../ui/dom';
import { PanZoom } from '../../ui/zoom';
import type { PlanetModel, PlanetState } from '../ephem';
import { type MoonTable, tablePos } from '../moons';
import { type Orient, screenOf } from '../view';
import { dms, txt } from './format';

export interface AllMoonsOptions {
  M: PlanetModel;
  /** 大きな衛星 */
  moons: readonly { name: string; r: number }[];
  /** 内側の衛星（名前と直径 [km]） */
  inner: readonly (readonly [string, number, ...number[]])[];
  /** 内側の衛星 k の位置（惑星の軌道の座標）[km] */
  innerPos(k: number, t: number): Vec3;
  /** 外側の衛星の表の URL */
  table: string;
  /** 惑星の重力定数 [km³/s²] */
  gm: number;
  /** 群の色（黒い地の上で見分けられる明るさ） */
  colors: readonly string[];
  /** 惑星の色 */
  body: string;
  /** 既定の拡大で窓の高さの半分に入る距離 [km] */
  reach: number;
  state(): PlanetState;
  orient(): Orient;
  /** 名前を出すか */
  names(): boolean;
}

interface Dot {
  name: string;
  g: number;
  d: number;
  x: number;
  y: number;
  sep: number;
}

/** 目盛りの環の間隔 [″] の候補 */
const RINGS = [3600, 1800, 600, 300, 120, 60, 30, 10];
function ringLabel(as: number): string {
  return as >= 3600 ? `${as / 3600}°` : as >= 60 ? `${as / 60}′` : `${as}″`;
}

export class AllMoons {
  private readonly aview = $('#aview');
  private readonly acv = $<HTMLCanvasElement>('#ac');
  private table: MoonTable | null = null;
  private tableLoading = false;
  private visible = false;
  /** 押した・乗せた衛星の名前 */
  private sel = '';
  private dots: Dot[] = [];
  private readonly az: PanZoom;

  constructor(private readonly o: AllMoonsOptions) {
    const { acv } = this;
    const az = new PanZoom(acv, {
      min: 0.6,
      max: 120,
      onChange: () => {
        $('#areset').hidden = !az.moved;
        txt('#azoom', `×${az.z.toFixed(az.z < 10 ? 2 : 0)}`);
        this.draw();
      },
      onTap: (x, y) => this.pick(x, y),
    });
    this.az = az;
    $('#ain').addEventListener('click', () => az.zoomCenter(1.6));
    $('#aout').addEventListener('click', () => az.zoomCenter(1 / 1.6));
    $('#areset').addEventListener('click', () => az.reset());
    acv.addEventListener('pointermove', (e) => {
      if (e.buttons || e.pointerType !== 'mouse') return;
      const r = acv.getBoundingClientRect();
      this.pick(e.clientX - r.left, e.clientY - r.top);
    });
    new IntersectionObserver(
      (es) => {
        this.visible = es[es.length - 1].isIntersecting;
        if (this.visible) {
          void this.load();
          this.draw();
        }
      },
      { rootMargin: '300px' },
    ).observe(this.aview);
  }

  private pick(x: number, y: number): void {
    let best = 16;
    let hit = '';
    for (const d of this.dots) {
      const v = Math.hypot(d.x - x, d.y - y);
      if (v < best) {
        best = v;
        hit = d.name;
      }
    }
    this.sel = hit;
    this.draw();
  }

  private async load(): Promise<void> {
    if (this.table || this.tableLoading) return;
    this.tableLoading = true;
    try {
      this.table = await fetchJson<MoonTable>(this.o.table);
      this.drawKey();
      this.draw();
    } catch {
      this.tableLoading = false;
    }
  }

  private drawKey(): void {
    const { table } = this;
    if (!table) return;
    $('#akey').innerHTML = table.groups
      .map((nm, g) => `<span><i class="pn-gd" style="background:${this.o.colors[g]}"></i>${esc(nm)}</span>`)
      .join('');
    txt('#all-aux', `${table.moons.length + this.o.inner.length + this.o.moons.length} 個`);
  }

  draw(): void {
    if (!this.visible) return;
    const { M, colors: GC } = this.o;
    const { aview, acv, az, table } = this;
    const W = aview.clientWidth,
      H = aview.clientHeight;
    const dpr = pixelRatio(2);
    const c = fitContext(acv, W, H, dpr);
    if (!c) return;
    c.fillStyle = '#000';
    c.fillRect(0, 0, W, H);
    const st = this.o.state();
    const g = st.geo;
    const mode = this.o.orient();
    const pxRe = ((H / 2 / this.o.reach) * M.re * az.z) as number;
    const cx = W / 2 + az.x,
      cy = H / 2 + az.y;
    const rs = st.diam / 2;
    /* 目盛りの環 */
    const ppa = pxRe / rs;
    const step = RINGS.filter((a) => a * ppa >= 70).pop() ?? RINGS[0];
    c.strokeStyle = '#2b3237';
    c.fillStyle = '#6d777e';
    c.lineWidth = 1;
    c.font = '500 10.5px "Fira Mono", monospace';
    c.textAlign = 'left';
    const far = Math.hypot(Math.max(cx, W - cx), Math.max(cy, H - cy));
    for (let k = 1; k * step * ppa < far && k < 60; k++) {
      const r = k * step * ppa;
      c.beginPath();
      c.arc(cx, cy, r, 0, 2 * Math.PI);
      c.stroke();
      c.fillText(ringLabel(k * step), cx + 4, cy - r - 3);
    }
    /* 衛星の位置 */
    const dots: Dot[] = [];
    const put = (name: string, gr: number, d: number, v: Vec3) => {
      const [sx, sy, sz] = screenOf(M, st, mode, v);
      if (sz > 0 && Math.hypot(sx, sy * (M.re / M.rp)) < 1) return;
      dots.push({ name, g: gr, d, x: cx + sx * pxRe, y: cy - sy * pxRe, sep: Math.hypot(sx, sy) * rs });
    };
    this.o.moons.forEach((m, k) => {
      put(m.name, 1, 2 * m.r, g.moons[k]);
    });
    const tl = g.jdTT - g.lt;
    this.o.inner.forEach(([nm, d], k) => {
      put(nm, 0, d, mul(g.M, this.o.innerPos(k, tl)));
    });
    let outside = false;
    if (table) {
      table.moons.forEach((m, k) => {
        const p = table && tablePos(table, k, tl, this.o.gm);
        if (p) put(m.n, m.g, m.d, mul(g.M, p));
        else outside = true;
      });
    }
    this.dots = dots;
    const m = $('#a-msg');
    m.hidden = !outside;
    if (outside) m.textContent = '外側の衛星は 2015〜2036 年だけ表示します。';
    /* 惑星 */
    c.fillStyle = this.o.body;
    c.beginPath();
    c.arc(cx, cy, Math.max(3, pxRe), 0, 2 * Math.PI);
    c.fill();
    /* 大きな衛星が上に来るよう、小さなものから描く */
    const order = [...dots].sort((a, b) => a.d - b.d);
    for (const d of order) {
      if (d.x < -6 || d.x > W + 6 || d.y < -6 || d.y > H + 6) continue;
      c.fillStyle = GC[d.g];
      c.beginPath();
      c.arc(d.x, d.y, d.d > 1000 ? 3.4 : d.d > 20 ? 2.6 : 1.9, 0, 2 * Math.PI);
      c.fill();
    }
    /* 名前: 大きな衛星から置き、重なるものは出さない（拡大すると出る）。仮符号は拡大したときだけ。選んだ衛星はいつも出す */
    const sel = dots.find((d) => d.name === this.sel);
    const boxes: [number, number, number, number][] = [
      [cx - Math.max(3, pxRe), cy - Math.max(3, pxRe), cx + Math.max(3, pxRe), cy + Math.max(3, pxRe)],
    ];
    c.font = '500 11px system-ui, sans-serif';
    c.textBaseline = 'middle';
    const pad = W < 640 ? 6 : 0;
    const label = (d: Dot, force: boolean) => {
      const w = c.measureText(d.name).width;
      const x0 = d.x + 6,
        x1 = x0 + w,
        y0 = d.y - 7,
        y1 = d.y + 7;
      if (x1 < 0 || x0 > W || y1 < 0 || y0 > H) return;
      if (!force && boxes.some((b) => x0 - pad < b[2] && x1 + pad > b[0] && y0 - pad < b[3] && y1 + pad > b[1])) return;
      boxes.push([x0, y0, x1, y1]);
      c.fillStyle = force ? '#fff' : GC[d.g];
      c.fillText(d.name, x0, d.y);
    };
    if (sel) {
      c.strokeStyle = '#fff';
      c.beginPath();
      c.arc(sel.x, sel.y, 6, 0, 2 * Math.PI);
      c.stroke();
      label(sel, true);
    }
    if (this.o.names())
      for (const d of [...dots].sort((a, b) => b.d - a.d))
        if (d !== sel && (az.z >= 3 || !d.name.startsWith('S/'))) label(d, false);
    c.textBaseline = 'alphabetic';
    txt(
      '#a-info',
      sel
        ? `${sel.name} · ${table?.groups[sel.g] ?? ''} · ${sel.sep >= 3600 ? `${(sel.sep / 3600).toFixed(2)}°` : dms(sel.sep)}`
        : '',
    );
  }
}
