"""いて座A*を原点にした銀河座標の平面へ、元の画像を写す。

平面の単位は度で、銀経は左へ、銀緯は上へ増える。画素の位置の式の係数は coef.json にある。
元の画像（保存先のフォルダ）の取り方は build.py、合わせ方と許諾は src/tools/milky-way-center/SOURCES.md。
"""

import json
import math
from functools import cache
from pathlib import Path

import astropy.units as u
import numpy as np
from astropy.coordinates import SkyCoord
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates

Image.MAX_IMAGE_PIXELS = None

# いて座A*の銀河座標（赤経 266.41683708°、赤緯 -29.00781056°）
L0, B0 = -0.0557727, -0.0461608
COEF = json.loads(Path(__file__).with_name("coef.json").read_text(encoding="utf-8"))
SRC = Path()


def use(folder):
    """元の画像のフォルダを決める"""
    global SRC
    SRC = Path(folder)


def smooth(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


# ---------- 段に分けて配られる画像（Zoomify） ----------
# 段ごとの幅は切り上げなので、比はちょうど 2 倍にならない


def levels(w, h):
    out = [(w, h)]
    while max(out[-1]) > 256:
        out.append((math.ceil(out[-1][0] / 2), math.ceil(out[-1][1] / 2)))
    return out[::-1]


def rescale(x, y, size, a, b):
    """段 a の画素の位置を段 b に直す。画素の中心は +0.5"""
    (w0, h0), (w1, h1) = levels(*size)[a], levels(*size)[b]
    return (x + 0.5) * w1 / w0 - 0.5, (y + 0.5) * h1 / h0 - 0.5


VVV_SIZE, HAWK_SIZE = (108199, 81503), (40303, 17463)
# 段: (1 画素の度, ファイル, 切り出しの左上の画素)
VVV = {
    4: (21.7549 / 3600, "vvv4.png", (0, 0)),
    6: (21.7549 / 3600 / 4, "vvv6.png", (1980, 0)),
    7: (21.7549 / 3600 / 8, "vvv7.png", (9917, 3640)),
    9: (21.7549 / 3600 / 32, "vvv9.png", (52908, 25154)),
}
HAWK = {
    5: (1.47585e-5 * 8, "hawk5.png", (0, 0)),
    6: (1.47585e-5 * 4, "hawk6.png", (3600, 1378)),
    7: (1.47585e-5 * 2, "hawk7.png", (8895, 4027)),
    8: (1.47585e-5, "hawk8.png", (18812, 8567)),
}

# ---------- 画素の読み取り ----------


@cache
def image(name):
    return np.asarray(Image.open(SRC / name).convert("RGB"), np.float32) / 255


def sample(a, x, y, sigma):
    """画素の位置 x・y を読む。縮めるときは、光の量に近い 2 乗の値で先にぼかす"""
    none = np.zeros(x.shape + (3,), np.float32), np.zeros(x.shape, bool)
    y0, y1 = int(max(0, y.min() - 9)), int(min(a.shape[0], y.max() + 9))
    x0, x1 = int(max(0, x.min() - 9)), int(min(a.shape[1], x.max() + 9))
    if y1 <= y0 or x1 <= x0:
        return none
    a = a[y0:y1, x0:x1]
    at = [y - y0, x - x0]
    out = []
    for k in range(3):
        p = a[..., k] ** 2.0
        if sigma > 0.35:
            p = gaussian_filter(p, sigma)
        out.append(map_coordinates(p, at, order=1, cval=0))
    ok = (at[0] > 1) & (at[1] > 1) & (at[0] < a.shape[0] - 2) & (at[1] < a.shape[1] - 2)
    return np.clip(np.stack(out, -1), 0, 1) ** 0.5, ok


def blur(src, px):
    r = px / src
    return 0.42 * np.sqrt(max(0, r * r - 1))


# ---------- 位置の式 ----------


def terms(x, y, d):
    return np.stack([x**i * y**j for i in range(d + 1) for j in range(d + 1 - i)], 1)


def poly(c, x, y):
    a = terms(x.ravel() / c["scale"], y.ravel() / c["scale"], c["degree"])
    return (a @ np.array(c["x"])).reshape(x.shape), (a @ np.array(c["y"])).reshape(x.shape)


def correct(name, l, b):
    """読む位置のずれの補正。測った範囲の外では、端の値を保ちながら 2.5 倍の広さまでに 0 へ戻す"""
    for c in COEF["correction"].get(name, []):
        p = ((l - L0 + 180) % 360 - 180 - c["x"]) / c["w"]
        q = (b - B0 - c["y"]) / c["h"]
        far = c.get("k", 2.5)
        t = smooth((far - np.maximum(abs(p), abs(q))) / (far - 1))
        a = terms(np.clip(p, -1, 1).ravel(), np.clip(q, -1, 1).ravel(), c["degree"])
        l = l + t * (a @ np.array(c["l"])).reshape(l.shape)
        b = b + t * (a @ np.array(c["b"])).reshape(b.shape)
    return l, b


def coarse(fn, l, b, n):
    """滑らかな変換 fn を粗い格子で計算して広げる"""
    h, w = l.shape
    gy, gx = np.meshgrid(np.linspace(0, h - 1, n), np.linspace(0, w - 1, n), indexing="ij")
    x, y = fn(map_coordinates(l, [gy, gx], order=1), map_coordinates(b, [gy, gx], order=1))
    qy, qx = np.mgrid[0:h, 0:w]
    at = [qy * (n - 1) / (h - 1), qx * (n - 1) / (w - 1)]
    return map_coordinates(x, at, order=1), map_coordinates(y, at, order=1)


# ---------- 元の画像。どれも（銀経, 銀緯, 1 画素の度）から（色, 画像の中か）を返す ----------


def brunier(l, b, px):
    """可視光の全天（eso0932a）"""
    l, b = correct("bru", l, b)
    near = np.clip(b, -72, 72)
    x, y = poly(COEF["bru"], l, near)
    y = y - (b - near) * 3000 / 180
    a, wide = image("eso0932a.jpg"), l.max() - l.min() > 200
    if wide:
        a, x = np.concatenate([a[:, -400:], a, a[:, :400]], 1), x + 400
    c, _ = sample(a, x, np.clip(y, 12, 2985), blur(0.06, px))
    return np.clip(c * 1.18, 0, 1), np.ones(l.shape, bool)


def tangent(ra, de, r0=257.6, d0=-28.7):
    ra, de, r0, d0 = map(np.radians, (ra, de, r0, d0))
    c = np.maximum(np.sin(d0) * np.sin(de) + np.cos(d0) * np.cos(de) * np.cos(ra - r0), 0.3)
    x = np.cos(de) * np.sin(ra - r0) / c
    y = (np.cos(d0) * np.sin(de) - np.sin(d0) * np.cos(de) * np.cos(ra - r0)) / c
    return np.degrees(x), np.degrees(y)


def guisard(l, b, px):
    """可視光の銀河の中心の方向（eso0934a）"""
    l, b = correct("gui", l, b)

    def at(l, b):
        g = SkyCoord(l * u.deg, b * u.deg, frame="galactic").icrs
        x, y = tangent(g.ra.deg, g.dec.deg)
        return poly(COEF["gui"], np.clip(x, -26, 26), np.clip(y, -26, 26))

    x, y = coarse(at, l, b, 160)
    return sample(image("eso0934a.jpg"), x, y, blur(0.00757, px))


@cache
def ellipse():
    """2MASS の全天の画像で、空の映る楕円の左右と上下の端。背景の灰色から求める"""
    a = image("allsky.jpg")
    row = np.nonzero(np.abs(a[1750] - a[1750][5]).sum(1) > 0.12)[0]
    col = np.nonzero(np.abs(a[:, 3400] - a[:, 3400][5]).sum(1) > 0.12)[0]
    return row[0], row[-1], col[0], col[col < 3420][-1]


def twomass(l, b, px):
    """近赤外線の全天（2MASS）。ハンメル図法で、中心の画素は VVV に合わせて測った"""
    x0, x1, y0, y1 = ellipse()
    lr, br = np.radians(l), np.radians(b)
    q = np.sqrt(1 + np.cos(br) * np.cos(lr / 2))
    x = 3402 - np.cos(br) * np.sin(lr / 2) / q * (x1 - x0) / 2
    y = 1757 - np.sin(br) / q * (y1 - y0) / 2
    return sample(image("allsky.jpg"), x, y, blur(0.05, px))


def stepped(table, size, name, base):
    def read(l, b, px):
        l, b = correct(name, l, b)
        z = next((z for z in table if table[z][0] <= px * 1.05), max(table))
        scale, file, (ox, oy) = table[z]
        x, y = rescale(*poly(COEF[name], l, b), size, base, z)
        return sample(image(file), x - ox, y - oy, blur(scale, px))

    return read


vvv = stepped(VVV, VVV_SIZE, "vvv", 4)  # 近赤外線の中心部（eso1242a）
hawk = stepped(HAWK, HAWK_SIZE, "hawk", 5)  # 近赤外線の銀河の中心（eso1920a）


@cache
def north():
    """銀河の北の位置角 [rad]。天の北から東回り"""
    c, d = (SkyCoord(L0 * u.deg, (B0 + k) * u.deg, frame="galactic") for k in (0, 0.01))
    return c.icrs.position_angle(d.icrs).rad


def to_equatorial(dl, db):
    """銀経・銀緯のずれを、東・北へのずれに直す"""
    p = north()
    e = dl * np.sin(p + np.pi / 2) + db * np.sin(p)
    return e, dl * np.cos(p + np.pi / 2) + db * np.cos(p)


def naco(l, b, px):
    """近赤外線の中心の星団（eso0846a）"""
    c = COEF["naco"]
    e, n = to_equatorial((l - L0) * np.cos(np.radians(B0)), b - B0)
    r, s = np.radians(c["turn"]), c["scale"]
    x = c["x"] - (e * np.cos(r) - n * np.sin(r)) / s
    y = c["y"] - (n * np.cos(r) + e * np.sin(r)) / s
    return sample(image("eso0846a.jpg"), x, y, blur(s, px))


def grid(wide, high, w, h):
    """中心がいて座A*で wide°×high° の範囲を、w×h の画素に分けたときの銀経と銀緯"""
    x = (np.arange(w) + 0.5) / w * wide - wide / 2
    y = (np.arange(h) + 0.5) / h * high - high / 2
    x, y = np.meshgrid(x, y)
    return ((L0 - x + 180) % 360 - 180 if wide > 200 else L0 - x), B0 - y
