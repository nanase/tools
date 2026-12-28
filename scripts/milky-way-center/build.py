"""天の川といて座A*のページの画像と星の表（public/milky-way-center/）を作る。

    bun run data:milky-way-center fetch <保存先>        元の画像と Gaia の星を保存先へ取る
    bun run data:milky-way-center <保存先> [作る物…]    作る物は tone layers ring sky stars center discs（省くと全部）

保存先はリポジトリの外のフォルダにする。Python 3 と numpy・scipy・pillow・astropy が要る。
出典・許諾・加工の説明は src/tools/milky-way-center/SOURCES.md にある。
"""

import csv
import sys
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
from io import BytesIO
from pathlib import Path

import numpy as np
import plane as P
from PIL import Image, ImageCms
from scipy.ndimage import distance_transform_edt, gaussian_filter, grey_opening, map_coordinates, maximum_filter

OUT = Path(__file__).resolve().parents[2] / "public" / "milky-way-center"

# ---------- 元のデータの取得 ----------

ESO = "https://cdn.eso.org/images"
FILES = {
    "eso0932a.jpg": f"{ESO}/large/eso0932a.jpg",
    "eso0934a.jpg": f"{ESO}/large/eso0934a.jpg",
    "eso0846a.jpg": f"{ESO}/large/eso0846a.jpg",
    "eso2208-eht-mwa.jpg": f"{ESO}/large/eso2208-eht-mwa.jpg",
    "allsky.jpg": "https://www.ipac.caltech.edu/2mass/gallery/showcase/allsky_stars/Allsky-Stars_full.jpg",
    "heic0406a.jpg": "https://cdn.esahubble.org/archives/images/large/heic0406a.jpg",
    "PIA15416.jpg": "https://assets.science.nasa.gov/dynamicimage/assets/science/psd/photojournal/pia/pia15/pia15416/PIA15416.jpg?w=4000&fit=clip",
}
# 段に分けて配られる画像から切り出す大きさ [px]
CROPS = {
    "vvv4.png": (3382, 2547), "vvv6.png": (9928, 7049), "vvv7.png": (7943, 6355), "vvv9.png": (5296, 4236),
    "hawk5.png": (5038, 2183), "hawk6.png": (2880, 2202), "hawk7.png": (2371, 1863), "hawk8.png": (2700, 2700),
}  # fmt: skip
# Gaia の星。（銀経・銀緯の範囲の高さ [°], 暗いほうの G 等級の限り, 書き出す範囲の半分 [°], 明るいほうの限り）
GAIA = [(12, 10.4), (4.5, 12.6), (1.6, 14.8), (0.6, 17), (0.2, 19.5), (0.07, 21.5)]


def get(url, data=None):
    with urllib.request.urlopen(url, data, timeout=120) as r:
        return r.read()


def crop(name, folder):
    vvv = name.startswith("vvv")
    ident, size, table = ("eso1242a", P.VVV_SIZE, P.VVV) if vvv else ("eso1920a", P.HAWK_SIZE, P.HAWK)
    z, (x0, y0), (w, h) = int(name[-5]), table[int(name[-5])][2], CROPS[name]
    steps = P.levels(*size)
    cols = [-(-a // 256) for a, _ in steps]
    before = sum(c * -(-b // 256) for c, (_, b) in zip(cols[:z], steps[:z], strict=True))
    out = Image.new("RGB", (w, h))

    def tile(t):
        g = (before + t[0] + t[1] * cols[z]) // 256
        return t, Image.open(BytesIO(get(f"{ESO}/zoomable/{ident}/TileGroup{g}/{z}-{t[0]}-{t[1]}.jpg"))).convert("RGB")

    tiles = [(i, j) for j in range(y0 // 256, (y0 + h - 1) // 256 + 1) for i in range(x0 // 256, (x0 + w - 1) // 256 + 1)]
    with ThreadPoolExecutor(6) as ex:
        for (i, j), im in ex.map(tile, tiles):
            out.paste(im, (i * 256 - x0, j * 256 - y0))
    out.save(folder / name)


def fetch(folder):
    folder.mkdir(parents=True, exist_ok=True)
    for name, url in FILES.items():
        if (folder / name).exists():
            continue
        try:
            (folder / name).write_bytes(get(url))
        except urllib.error.URLError as e:
            # 2MASS の配布元は中間の証明書を送らないので、Python の設定によっては取れない
            sys.exit(f"{name} を取れませんでした（{e.reason}）。ブラウザなどで {url} を {folder / name} に保存して、もう一度実行してください。")
    for name in CROPS:
        if not (folder / name).exists():
            crop(name, folder)
    for i, (s, m) in enumerate(GAIA):
        lo, hi = P.L0 % 360 - s * 0.75, P.L0 % 360 + s * 0.75
        l = f"l BETWEEN {lo} AND {hi}" if hi < 360 else f"(l>{lo} OR l<{hi - 360})"
        q = (
            f"SELECT TOP 20000 l,b,phot_g_mean_mag,bp_rp FROM gaiadr3.gaia_source WHERE {l} "
            f"AND b BETWEEN {P.B0 - s / 2} AND {P.B0 + s / 2} AND phot_g_mean_mag<{m}"
        )
        body = urllib.parse.urlencode({"REQUEST": "doQuery", "LANG": "ADQL", "FORMAT": "csv", "QUERY": q}).encode()
        if not (folder / f"gaia{i}.csv").exists():
            (folder / f"gaia{i}.csv").write_bytes(get("https://gea.esac.esa.int/tap-server/tap/sync", body))


# ---------- 調子を合わせる表 ----------
# 画像が替わる瞬間に、内側の画像 I を外側の画像 P の調子に合わせる 1 次式 P = I*g + p を、場所ごとに求める。
# 名前: (内側, 外側, 幅°, 高さ°, 横の画素, 外側の解像度°, 平均をとる広さ°, 表の列, 倍率の範囲, 外側を濃くしておく量)
TONE = {
    "gui": (P.guisard, P.brunier, 40, 30, 1200, 0.07, 1.0, 22, (0.6, 1.35), 0.0),
    "vvv": (P.vvv, P.twomass, 20, 16, 1100, 0.06, 0.8, 28, (0.15, 2.5), 1.0),
    "hawk": (P.hawk, P.vvv, 0.6, 0.28, 1500, 0.45 / 3600, 40 / 3600, 34, (0.15, 3.2), 0.6),
    "naco": (P.naco, P.hawk, 0.0078, 0.0078, 1000, 0.08 / 3600, 3 / 3600, 16, (0.15, 1.6), 1.3),
}


def tone_table(name):
    inner, outer, wide, high, w, res, win, nx, cap, q = TONE[name]
    h, ny, px = round(w * high / wide), round(nx * high / wide), wide / w
    l, b = P.grid(wide, high, w, h)
    a, ok = inner(l, b, px)
    p = outer(l, b, px)[0] ** (1 + q)
    k, s = ok.astype(np.float32), win / px
    d = gaussian_filter(k, s, truncate=3) + 1e-4
    mean = lambda v: gaussian_filter(v * k, s, truncate=3) / d
    near = distance_transform_edt(d < 0.35, return_distances=False, return_indices=True)
    iy, ix = ((np.arange(ny) + 0.5) / ny * h).astype(int), ((np.arange(nx) + 0.5) / nx * w).astype(int)
    iy, ix = np.meshgrid(iy, ix, indexing="ij")
    gain, add = [], []
    for c in range(3):
        i = np.sqrt(np.maximum(gaussian_filter(a[..., c] ** 2, res / px), 0))
        mi, mp = mean(i), mean(p[..., c])
        vi, vp = mean(i * i) - mi**2, mean(p[..., c] ** 2) - mp**2
        g = np.clip(np.sqrt(np.maximum(vp, 1e-6) / np.maximum(vi, 1e-6)), *cap)
        gain.append(g[near[0], near[1]][iy, ix])
        add.append((mp - g * mi)[near[0], near[1]][iy, ix])
    return np.round(np.stack(gain + add, -1) * 100).astype("<i2")


def tone(_):
    (OUT / "tone.bin").write_bytes(b"".join(tone_table(n).tobytes() for n in TONE))


# ---------- 画像の層 ----------
# 1 つの層には 1 つの元の画像だけを入れる。ふちの幅があるのは、ほかの元の画像の上に重ねる層で、透明度を付けてなじませる。
# 名前: (元の画像, 幅°, 高さ°, 横の画素, 品質, ふちの幅°)。src/tools/milky-way-center/layers.ts と合わせる
LAYERS = {
    "v0": (P.brunier, 360, 180, 2400, 45, 0),
    "v1": (P.brunier, 120, 90, 1600, 46, 0),
    "v2": (P.guisard, 38, 28.5, 1600, 54, 3.2),
    "v3": (P.guisard, 14.4, 10.8, 1600, 47, 0),
    "v4": (P.guisard, 6, 4.5, 1400, 54, 0),
    "i0": (P.twomass, 360, 180, 2400, 44, 0),
    "i1": (P.twomass, 95, 71.25, 1400, 50, 0),
    "i2": (P.vvv, 20, 15, 1600, 48, 2.2),
    "i3": (P.vvv, 10, 7.5, 1440, 48, 0),
    "i4": (P.vvv, 5, 3.75, 1440, 49, 0),
    "i5": (P.vvv, 2.2, 1.65, 1440, 49, 0),
    "i6": (P.vvv, 0.9, 0.675, 1440, 49, 0),
    "i7": (P.hawk, 0.6, 0.28, 1800, 51, 0.05),
    "i8": (P.hawk, 0.24, 0.18, 1440, 49, 0),
    "i9": (P.hawk, 0.1, 0.075, 1440, 49, 0),
    "i10": (P.hawk, 0.03, 0.0225, 1440, 52, 0),
    "i11": (P.hawk, 0.0165, 0.0124, 1200, 54, 0),
    "i12": (P.naco, 0.0078, 0.0078, 1000, 56, 0.0008),
}
GLOW = (0.0092, 0.0069)


def read(source, wide, high, w):
    h = round(w * high / wide)
    return source(*P.grid(wide, high, w, h), wide / w)


def fringe(ok, px, edge):
    d = distance_transform_edt(np.pad(ok, 4))[4:-4, 4:-4] * px
    return gaussian_filter(P.smooth(d / edge), edge / px * 0.12) * (d > 0)


def picture(a):
    return Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype("u1"))


def layer(job):
    name, folder = job
    P.use(folder)
    source, wide, high, w, quality, edge = LAYERS[name]
    a, ok = read(source, wide, high, w)
    if edge:
        a = np.concatenate([a, fringe(ok, wide / w, edge)[..., None]], -1)
    picture(a).save(OUT / f"{name}.avif", quality=quality, speed=4)


def glow():
    """星を除いた中心の星団。動く星の点の後ろに淡く敷く"""
    wide, high = GLOW
    a, ok = read(P.naco, wide, high, 1440)
    t = fringe(ok, wide / 1440, 0.0008)[..., None]
    a = a * t + read(P.hawk, wide, high, 1440)[0] ** (1 + TONE["naco"][-1]) * (1 - t)
    a = np.stack([gaussian_filter(grey_opening(a[..., k], size=(23, 23)), 9) for k in range(3)], -1)
    picture(a).resize((1000, 750), Image.Resampling.BICUBIC).save(OUT / "glow.avif", quality=66, speed=4)


def layers(folder):
    with ProcessPoolExecutor(4) as ex:
        list(ex.map(layer, [(n, folder) for n in LAYERS]))
    glow()


# ---------- ブラックホールの画像 ----------


def ring(_):
    """電波の画像を、輪の中心を原点にして銀河の北が上になるように回す。画像の横幅は論文の縮尺の線から 139.06 μas"""
    size, n = 2000, 640
    a = np.asarray(Image.open(P.SRC / "eso2208-eht-mwa.jpg").convert("RGB").resize((size, size), 1), np.float32) / 255
    # 輪の中心: 方向ごとの明るさの峰に円を当てる
    g, c = gaussian_filter(a.sum(2), 12), np.array([1000.0, 1000.0])
    way, r = np.radians(np.arange(0, 360, 3)), np.arange(150, 620, 2.0)
    for _ in range(12):
        x, y = c[0] + np.outer(np.cos(way), r), c[1] + np.outer(np.sin(way), r)
        k = r[map_coordinates(g, [y, x], order=1).argmax(1)]
        p = np.c_[c[0] + np.cos(way) * k, c[1] + np.sin(way) * k]
        c = np.linalg.lstsq(np.c_[2 * p, np.ones(len(p))], (p**2).sum(1), rcond=None)[0][:2]
    t = (np.arange(n) + 0.5) / n * 140 - 70
    x, y = np.meshgrid(t, t)
    e, m = P.to_equatorial(-x, -y)
    at = [c[1] - m / 139.06 * size, c[0] - e / 139.06 * size]
    o = np.stack([map_coordinates(a[..., k], at, order=1, mode="nearest") for k in range(3)], -1)
    # まわりは、暗い所から順に透明にして背景になじませる
    d = np.hypot(x, y)
    light = np.maximum(np.clip(o.max(2) / 0.45, 0, 1), P.smooth((44 - d) / 14))
    alpha = np.where(d < 30, 1, light) * P.smooth((66 - d) / 20)
    picture(np.dstack([o, alpha])).save(OUT / "ring.webp", quality=95, method=6, alpha_quality=95)


# ---------- 想像図の奥の空 ----------


def srgb(name):
    im = Image.open(P.SRC / name)
    icc = im.info.get("icc_profile")
    if icc:
        im = ImageCms.profileToProfile(im, BytesIO(icc), ImageCms.createProfile("sRGB"), outputMode="RGB")
    return im.convert("RGB")


def dark(a, floor, gamma=1.0):
    """floor より暗い背景を黒にする"""
    return np.clip((a - floor) / (255 - floor), 0, 1) ** gamma * 255


def sky(_):
    """遠くの銀河の空（4 辺は黒くする）と、アンドロメダ銀河"""
    n = 2048
    a = np.asarray(srgb("heic0406a.jpg").resize((n, n), Image.Resampling.LANCZOS)).astype(float)
    a = dark(a, np.median(a, axis=(0, 1)) + 9, 0.92)
    y, x = np.mgrid[0:n, 0:n] / (n - 1) * 2 - 1
    a *= np.clip((1 - np.maximum(abs(x), abs(y))) / 0.02, 0, 1)[..., None]
    Image.fromarray(a.astype("u1")).save(OUT / "field.webp", quality=80, method=6)

    a = np.asarray(srgb("PIA15416.jpg")).astype(float)
    # 手前の星（橙の点）を弱め、全体を少し青へ寄せて明るくする。中心の古い星の光は残す
    y, x = np.mgrid[0 : a.shape[0], 0 : a.shape[1]]
    far = np.clip((np.hypot(x - 1960, y - 1640) - 260) / 200, 0, 1)
    q = (np.clip((a[..., 0] - a[..., 2]) / 30, 0, 1) * far)[..., None]
    a = a * (1 - q) + a.min(2, keepdims=True) * q
    im = Image.fromarray(np.clip(a * [1.12, 1.32, 1.62], 0, 255).astype("u1"))
    # 長い軸が横になるように回して切り抜き、だ円の外を黒くする
    cx, cy, r, n = 2080, 1590, 1760, 1024
    im = im.crop([int(v) for v in (cx - r * 1.45, cy - r * 1.45, cx + r * 1.45, cy + r * 1.45)]).rotate(36, Image.Resampling.BICUBIC)
    k = im.size[0]
    m = int(k * (1 - 1 / 1.45) / 2)
    im = im.crop((m, m, k - m, k - m)).resize((n, n), Image.Resampling.LANCZOS)
    a = dark(np.asarray(im).astype(float), np.array([14, 16, 24]))
    y, x = np.mgrid[0:n, 0:n] / (n - 1) * 2 - 1
    c, s = np.cos(np.radians(62)), np.sin(np.radians(62))
    a *= P.smooth((1 - np.hypot(x * c - y * s, (x * s + y * c) / 0.42)) / 0.28)[..., None]
    Image.fromarray(a.astype("u1")).save(OUT / "andromeda.webp", quality=84, method=6)


# ---------- 星の表 ----------


def stars(folder):
    """可視光で近づいたときの星の点。1 点 6 バイト: 右・上へのずれ（範囲の半分を 32767 とする）、G 等級×10、色 BP−RP×50"""
    out, brighter = b"", -99
    for i, (s, m) in enumerate(GAIA):
        rows = list(csv.DictReader(open(folder / f"gaia{i}.csv", encoding="utf-8")))
        a = np.array([[float(r[k] or 1.5) for k in ("l", "b", "phot_g_mean_mag", "bp_rp")] for r in rows])
        a = a[(a[:, 2] >= brighter) & (a[:, 2] < m)]
        half, brighter = s * 0.75, m
        x, y = -((a[:, 0] - P.L0 + 180) % 360 - 180), a[:, 1] - P.B0
        far = np.maximum(abs(x), abs(y))
        o = np.argsort(far)[: (far < half).sum()]
        d = np.zeros(len(o), dtype=[("x", "<i2"), ("y", "<i2"), ("m", "u1"), ("c", "u1")])
        d["x"], d["y"] = np.round(x[o] / half * 32767), np.round(y[o] / half * 32767)
        d["m"], d["c"] = np.clip(a[o, 2] * 10, 0, 255), np.clip(a[o, 3] * 50, 0, 255)
        print("Gaia", half, len(o))
        out += d.tobytes()
    (OUT / "stars.bin").write_bytes(out)


def center(_):
    """中心の星団の画像から取った動かない星。1 点 8 バイト: 東・北へのずれ [ミリ秒角]、明るさの目安×10、色"""
    a, c = P.image("eso0846a.jpg"), P.COEF["naco"]
    s, scale = a.sum(2), c["scale"] * 3600
    b = gaussian_filter(s, 1.3) - gaussian_filter(s, 5.2)
    y, x = np.nonzero(b == maximum_filter(b, 7))
    k = np.argsort(-b[y, x])[:2600]
    k = k[(x[k] > 6) & (y[k] > 6) & (x[k] < 893) & (y[k] < 893)]
    # 山のまわりの重心で、画素より細かい位置を求める
    u, v = np.mgrid[-3:4, -3:4][::-1]
    w = [np.clip(b[j - 3 : j + 4, i - 3 : i + 4], 0, None) for i, j in zip(x[k], y[k], strict=True)]
    x = x[k] + np.array([(q * u).sum() / q.sum() for q in w])
    y = y[k] + np.array([(q * v).sum() / q.sum() for q in w])
    flat = s - grey_opening(s, size=(9, 9))
    f = np.array([flat[int(j) - 2 : int(j) + 3, int(i) - 2 : int(i) + 3].sum() for i, j in zip(x, y, strict=True)])
    # 明るさの目安の 0 点は、論文の表 4 の星の K 等級に合わせた
    m = ZERO - 2.5 * np.log10(f + 1e-3)
    e, n = -(x - c["x"]) * scale, -(y - c["y"]) * scale
    o = np.nonzero((f > 0.35) & (np.hypot(e, n) > 1.25))[0]
    d = np.zeros(len(o), dtype=[("e", "<i2"), ("n", "<i2"), ("m", "u1"), ("c", "u1", 3)])
    d["e"], d["n"], d["m"] = np.round(e[o] * 1000), np.round(n[o] * 1000), np.clip(np.round(m[o] * 10), 0, 255)
    for q, i in zip(d, o, strict=True):
        t = a[int(y[i]) - 1 : int(y[i]) + 3, int(x[i]) - 1 : int(x[i]) + 3].mean((0, 1))
        q["c"] = (t / t.max() * 255).astype("u1")
    print("中心の星", len(o))
    (OUT / "center.bin").write_bytes(d.tobytes())


ZERO = 17.216

# ---------- 大きさの目安に添える小さな絵 ----------

SIDE = 192


def ball(paint, limb=0.35):
    """半径 1 の球を正面から見た絵。paint は右・上・手前の座標から色を返す"""
    y, x = np.mgrid[0:512, 0:512]
    x, y = (x + 0.5) / 256 - 1, 1 - (y + 0.5) / 256
    r = np.hypot(x, y)
    z = np.sqrt(np.clip(1 - r * r, 0, 1))
    a = np.dstack([np.clip(paint(x, y, z) * (1 - limb + limb * z)[..., None], 0, 1), np.clip((1 - r) * 256, 0, 1)])
    return picture(a).resize((SIDE, SIDE), Image.Resampling.LANCZOS)


def mapped(file, lon, limb=0.35):
    """このサイトのほかのページの地図（正距円筒図法）を球に貼る"""
    t = np.asarray(Image.open(OUT.parent / file).convert("RGB"), np.float32) / 255

    def paint(x, y, z):
        v = (0.5 - np.arcsin(np.clip(y, -1, 1)) / np.pi) * (t.shape[0] - 1)
        h = ((np.arctan2(x, z) + np.radians(lon)) / (2 * np.pi) + 0.5) % 1 * (t.shape[1] - 1)
        return np.stack([map_coordinates(t[..., k], [v, h], order=1) for k in range(3)], -1)

    return ball(paint, limb)


def plain(color, stripe=0.0, seed=1):
    """1 色の球。stripe は東西に伸びた淡いむらの強さ"""
    q = gaussian_filter(np.random.default_rng(seed).normal(size=(512, 512)), (10, 52))
    return ball(lambda x, y, z: np.array(color) * (1 + stripe * (q / abs(q).max())[..., None]), 0.4)


def pluto(x, y, z):
    """冥王星。明るいハート形の平原と、赤道の暗い所だけを描く"""
    u, v = (x - 0.14) / 0.36, (y + 0.02) / 0.36
    heart = gaussian_filter(((u * u + v * v - 1) ** 3 < u * u * v**3).astype(float), 5)
    dark = gaussian_filter(((abs(y + 0.3) < 0.16) & (abs(x - 0.14) > 0.5)).astype(float), 16)
    c = np.array([0.8, 0.68, 0.54]) * (1 - 0.45 * dark[..., None])
    return c + (np.array([0.95, 0.88, 0.76]) - c) * heart[..., None]


def discs(_):
    """横に並べた 8 個の絵。並びは sizes.ts の番号と合わせる"""
    row = [
        mapped("moon/color8.jpg", 0, 0.12), plain([0.97, 0.93, 0.82], 0.05), mapped("solar/mars.webp", 60),
        mapped("jupiter/j2025a.webp", 40), mapped("saturn/s2025a.webp", 0), plain([0.68, 0.87, 0.9], 0.02),
        plain([0.45, 0.62, 0.88], 0.06, 3), ball(pluto),
    ]  # fmt: skip
    im = Image.new("RGBA", (SIDE * len(row), SIDE))
    for k, a in enumerate(row):
        im.paste(a, (k * SIDE, 0))
    im.save(OUT / "discs.webp", quality=82)


MAKE = {"tone": tone, "layers": layers, "ring": ring, "sky": sky, "stars": stars, "center": center, "discs": discs}

if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    if sys.argv[1] == "fetch":
        fetch(Path(sys.argv[2]))
        sys.exit()
    P.use(sys.argv[1])
    OUT.mkdir(parents=True, exist_ok=True)
    for name in sys.argv[2:] or MAKE:
        MAKE[name](Path(sys.argv[1]))
    files = sorted(OUT.iterdir())
    print("合計", sum(f.stat().st_size for f in files) // 1000, "KB", {f.name: f.stat().st_size // 1000 for f in files})
