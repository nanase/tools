"""響板の図に使う表（public/piano/<種類>-shape.bin）を作る: 外形・駒の位置・弦の長さと、低いモードの形。

標準の響板だけを入れる。厚さと木材を変えたときの形は、ページが標準のモードを組み合わせて作る。
"""

import zlib

import numpy as np
from scipy.ndimage import map_coordinates
from shape import shape
from tables import Writer

# 形を入れるモードの数（約 1.4 kHz まで）と、格子の間隔 [m]、丸めた後の最大の値（大きいほど細かく、ファイルも大きい）
MODES, STEP, LEVELS = 110, 0.05, 40


def table(kind, plate):
    """表のファイルの中身（見出しの読み方は board-data.ts と同じ）"""
    s, d = shape(kind), float(plate["dx"])
    nx, ny = (int(np.ceil((n - 1) * d / STEP)) + 1 for n in plate["w"].shape[:2])
    at = np.meshgrid(np.arange(nx) * STEP / d, np.arange(ny) * STEP / d, indexing="ij")
    z = np.stack([map_coordinates(plate["w"][:, :, m].astype(float), at, order=3, mode="nearest").ravel() for m in range(MODES)])
    out = np.array(s.out)
    x, y = out.T
    area = abs(np.dot(x, np.roll(y, -1)) - np.dot(y, np.roll(x, -1))) / 2
    r = lambda a: [round(float(v), 4) for v in a]
    size = abs(z).max(1) / LEVELS
    w = Writer()
    w.put("w.s", size, "f4")
    w.put("w", np.round(z / size[:, None]), "i1")
    c = zlib.compressobj(9, zlib.DEFLATED, -15)
    head = dict(nx=nx, ny=ny, step=STEP, n=MODES, out=[r(p) for p in s.out], xb=r(s.xb), yb=r(s.yb), len=r(s.length),
                split=s.split - 21, grain=round(float(np.degrees(s.grain)), 1), area=round(float(area), 3))  # fmt: skip
    return c.compress(w.bytes(head)) + c.flush()
