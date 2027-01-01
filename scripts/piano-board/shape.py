"""3 種類のピアノの響板の形: 外形・駒の位置・響棒・弦・木材の値。

長さは m、角度はラジアン。座標は響板の手前の左の角（低音側）が原点で、x は高音側、y は奥（アップライトでは下）へ向かう。
寸法の出典と、仮に決めた値は src/tools/piano/SOURCES.md にある。
"""

from dataclasses import dataclass, field

import numpy as np
from scipy.interpolate import PchipInterpolator

KEYS = np.arange(21, 109)


@dataclass
class Shape:
    """響板 1 枚の形と材料"""

    out: list  # 外形の頂点
    front: tuple  # 手前の縁の高さ（左の端・右の端）
    grain: float  # 木目の方向
    split: int  # 中高音の駒の一番低い鍵
    xb: np.ndarray  # 鍵ごとの駒の位置
    yb: np.ndarray
    length: np.ndarray  # 弦の長さ
    tension: np.ndarray  # 鍵ごとの弦の張力の合計 [N]
    back: np.ndarray  # 駒から奥の止め具までの弦の長さ
    bass_degree: int  # 低音の駒の曲線の次数
    thick: tuple  # 中央と縁の厚さ
    centre: tuple  # 厚さが変わる楕円の中心（x, y）と半径（x, y）
    ribs: list  # 響棒（通る点, 長さに沿う高さを返す関数）。向きは木目と直角
    bars: list  # 角を仕切る棒（始点, 終点）
    ring: bool  # 2 本の駒を低い側の端でつなぐか
    wood: dict = field(default_factory=dict)


# ---------- グランド（コンサートグランドの図面から） ----------

# 外形（図面の高さ, 右の端 / 左の端）[cm]
_RIGHT = [(252, 67.3), (250, 73.2), (247, 79.3), (243, 83.7), (238, 86.8), (232, 88.9), (225, 90.3), (215, 91.5), (200, 93.1), (185, 94.7), (170, 96.6), (155, 98.2), (140, 100.1), (130, 101.5), (120, 104.1), (110, 107.8), (100, 113.7), (95, 117.7), (90, 122.4), (85, 128.2), (80, 134.8), (75, 141.5), (70, 146.5), (65, 148.1), (60, 148.6)]  # fmt: skip
_LEFT = [(253.9, 54.9), (254, 27.3), (252, 15.6), (250, 10.9), (247, 8.4), (243, 6.3), (238, 5.1)]
# 駒の位置（鍵, x, y）[cm]。低音の駒と中高音の駒
_BASS = np.array([(21, 43, 220), (30, 56.5, 204), (35, 62.5, 184.5), (40, 68, 160)])
_LONG = np.array([(41, 30.5, 203), (43, 35.5, 187), (46, 43.5, 167), (50, 52, 143.5), (54, 62.6, 120.5), (59, 71.5, 103), (65, 81.5, 84.5), (73, 93, 69.5), (83, 109, 56.5), (94, 125.5, 48.5), (108, 144.5, 41.5)])  # fmt: skip
# 響棒の間隔 [cm]、低音側から
_RIB_GAPS = [13.5, 13.4, 13.8, 14.3, 14.4, 14.0, 13.1, 13.2, 13.4, 12.9, 12.1, 11.6, 11.1, 10.8, 11.0, 9.9]
# 図面の原点と、外形から響板の縁までの幅 [cm]
_X0, _Y0, _RIM = 6.8, 37.0, 1.7


def _string_lengths(longest):
    plain = 0.051 * 1.92 ** ((108 - KEYS) / 12)
    return plain / np.sqrt(1 + (plain / longest) ** 2)


def _bridge(bass, long, split):
    low, high = (PchipInterpolator(b[:, 0], b[:, 1:]) for b in (bass, long))
    return np.where((KEYS < split)[:, None], low(np.minimum(KEYS, split - 1)), high(np.maximum(KEYS, split)))


def _grand(small):
    out = [(0.0, (48.0 - _Y0) / 100), ((148.6 - _RIM - _X0) / 100, 0.0)]
    out += [((x - _RIM - _X0) / 100, (min(y, 253.9) - _Y0 - (_RIM if y > 243 else 0)) / 100) for y, x in _RIGHT[::-1]]
    out += [(max(0.0, (x + _RIM * (x < 30) - _X0) / 100), (y - _Y0 - _RIM) / 100) for y, x in _LEFT]
    out = [(round(x, 4), round(y, 4)) for x, y in out]
    bass, long = _BASS.copy(), _LONG.copy()
    ribs_at = 158.2 - np.r_[0, np.cumsum(_RIB_GAPS)]
    if small:  # 同じ形を、幅 95 %・奥行き 155 cm に縮める。奥ほど強く縮めて、手前の駒の位置を保つ
        deep = max(y for _, y in out)
        k = (deep - 1.55) / deep**2
        out = [(round(x * 0.95, 4), round(y - k * y * y, 4)) for x, y in out]
        for b in (bass, long):
            b[:, 1] = _X0 + (b[:, 1] - _X0) * 0.95
            y = (b[:, 2] - _Y0) / 100
            b[:, 2] = _Y0 + 100 * (y - k * y * y)
        start = 158.2 - sum(_RIB_GAPS)
        ribs_at = (start + np.r_[0, np.cumsum(_RIB_GAPS[::-1])] * 0.964)[::-1]
    at = _bridge(bass, long, 41)
    strings = np.where(KEYS <= 28, 1, np.where(KEYS <= 40, 2, 3))
    grain = np.radians(130)
    c, s = np.cos(grain), np.sin(grain)
    wood = dict(EL=12.0e9, ER=0.70e9, G=0.72e9, rho=410.0, nu=0.37, bridge_E=13e9, bridge_rho=720.0, bridge_w=0.036,
                bridge_h=0.036, bass_h=0.048, crown=0.015, spring=1.0)  # fmt: skip
    width, high = 0.025, 0.0235

    def height(u, inside, _):  # 両端の 19 cm を削る
        i = np.nonzero(inside)[0]
        end = np.minimum(u - u[i[0]], u[i[-1]] - u)
        return 0.004 + (high - 0.004) * np.exp(-24 * np.clip(0.19 - end, 0, None))

    along = ribs_at / 100 - (_X0 * c + _Y0 * s) / 100
    return Shape(
        out=out, front=(out[0][1], out[1][1]), grain=grain, split=41, xb=(at[:, 0] - _X0) / 100, yb=(at[:, 1] - _Y0) / 100,
        length=_string_lengths(1.62 if small else 2.1),
        tension=np.where(KEYS <= 40, 1000.0, np.where(KEYS <= 45, 850, 720)) * strings,
        back=np.where(KEYS < 41, 0.18, np.interp(KEYS, [41, 60, 80, 108], [0.33, 0.22, 0.12, 0.05])),
        bass_degree=2, thick=(0.009, 0.006) if small else (0.0098, 0.0082), centre=(0.55, 1.05, 0.85, 1.12),
        ribs=[((p * c, p * s), height) for p in along], bars=[], ring=True,
        wood=dict(wood, rib_w=width, rib_h=high, rib_gap=0.1265),
    )  # fmt: skip


# ---------- アップライト ----------

# 駒の曲線を図から読んだ点 [図の画素]
_UP_LONG = [(737, 447), (685, 424), (643, 395), (602, 362), (558, 328), (514, 293), (471, 260), (428, 227), (385, 193), (341, 164), (296, 142), (254, 139)]  # fmt: skip
_UP_BASS = [(530, 443), (497, 424), (447, 400), (407, 384)]
_UP_RIBS = [(296, 142), (341, 164), (385, 193), (428, 227), (471, 260), (514, 293), (558, 328), (602, 362), (643, 395), (685, 424), (737, 447)]  # fmt: skip
# 響棒ごとの、削った端・平らな所・反対の端の長さと、幅・高さ [cm]
_UP_RIB_SIZE = [(16.0, 8.0, 6.0, 2.0, 2.3), (18.5, 19.0, 8.0, 2.6, 2.3), (17.5, 33.5, 11.0, 2.8, 2.6), (16.5, 48.5, 13.0, 2.8, 2.6), (16.5, 49.0, 15.0, 3.0, 2.6), (12.0, 71.5, 15.0, 3.2, 2.6), (13.0, 59.5, 16.0, 3.0, 2.6), (15.0, 46.0, 17.0, 3.0, 2.6), (15.0, 37.0, 16.5, 2.8, 2.5), (15.0, 21.0, 22.5, 2.5, 1.8), (10.0, 11.0, 26.5, 2.0, 1.7)]  # fmt: skip
_UP_BARS = [((575, 130), (806, 322)), ((238, 258), (352, 503))]
_UP_W, _UP_H = 1.41, 0.91 * 1.11


def _upright():
    split = 48
    metre = lambda p: np.array([(806 - p[0]) / 568 * _UP_W, (p[1] - 130) / 373 * _UP_H])
    dist = lambda q: np.r_[0, np.cumsum(np.hypot(*np.diff(q, axis=0).T))]

    def along(points, k0, k1):  # 図の曲線の上に、鍵を等しい間隔で並べる
        q = np.array([100 * metre(p) for p in points])
        s = dist(q)
        return np.c_[k0 + (k1 - k0) * s / s[-1], q]

    at = _bridge(along(_UP_BASS, 21, split - 1), along(_UP_LONG, split, 108), split)
    strings = np.where(KEYS <= 30, 1, np.where(KEYS < split, 2, 3))
    treble = np.interp(KEYS, [split, 55, 60, 70, 108], [650, 711, 800, 800, 700])

    def rib(row):
        a, flat, b, _, high = row

        def height(u, inside, down):
            i = np.nonzero(inside)[0]
            v = (u - u[i[0]]) / (u[i[-1]] - u[i[0]]) * (a + flat + b)
            v = v if down else a + flat + b - v
            return np.where(inside, np.interp(v, [0, a, a + flat, a + flat + b], [0.5, high, high, 0.5]) / 100, 0.005)

        return height

    wood = dict(EL=15.9e9, ER=0.69e9, G=0.77e9, rho=440.0, nu=0.37, bridge_E=14e9, bridge_rho=674.0, bridge_w=0.028,
                bridge_h=0.039, bass_h=0.055, crown=0.004, spring=0.75)  # fmt: skip
    return Shape(
        out=[(0.0, 0.0), (_UP_W, 0.0), (_UP_W, _UP_H), (0.0, _UP_H)], front=(0.0, 0.0), grain=np.radians(147), split=split,
        xb=at[:, 0] / 100, yb=at[:, 1] / 100, length=_string_lengths(1.2),
        tension=np.where(KEYS <= 30, 910.0, np.where(KEYS < split, 830.0, treble)) * strings,
        back=np.where(KEYS < split, 0.12, np.interp(KEYS, [split, 60, 80, 108], [0.14, 0.12, 0.10, 0.05])),
        bass_degree=3, thick=(0.009, 0.009), centre=(0.7, 0.5, 0.9, 0.6),
        ribs=[(tuple(metre(p)), rib(r)) for p, r in zip(_UP_RIBS, _UP_RIB_SIZE, strict=True)],
        bars=[(metre(a), metre(b)) for a, b in _UP_BARS], ring=False,
        wood=dict(wood, rib_w=0.021, rib_h=0.0235, rib_gap=0.1265),
    )  # fmt: skip


def shape(kind, scale=1.0, fir=False):
    """種類 kind の響板。scale は厚さの倍率、fir はエゾマツ（スプルースの値に、2 つの木材の比を掛ける）"""
    s = _upright() if kind == "upright" else _grand(kind == "grand")
    s.thick = tuple(scale * t for t in s.thick)
    if fir:
        s.wood |= dict(rho=s.wood["rho"] * 400 / 392, EL=s.wood["EL"] * 10 / 11.5, ER=s.wood["ER"] * 0.65 / 0.47)
    return s


def inside(x, y, polygon):
    """点が多角形の中にあるか"""
    x, y = np.asarray(x, float), np.asarray(y, float)
    r = np.zeros(x.shape, bool)
    for (a, b), (c, d) in zip(polygon, polygon[-1:] + polygon[:-1], strict=True):
        r ^= ((b > y) != (d > y)) & (x < (c - a) * (y - b) / ((d - b) if d != b else 1e-12) + a)
    return r
