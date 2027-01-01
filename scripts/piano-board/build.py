"""ピアノのページの響板の表（public/piano/）を、計算だけから作り直す。

    bun run data:piano-board <保存先> [種類…]    種類は concert grand upright（省くと全部）

保存先はリポジトリの外のフォルダにする。途中の結果をそこに残し、続きから始められる。Python 3 と numpy・scipy、C のコンパイラが要る。
時間と要る容量は design/pages/piano.md の「響板の表」、寸法と値の出典は src/tools/piano/SOURCES.md にある。
"""

import os
import sys
import time
from pathlib import Path

CORES = max(1, (os.cpu_count() or 2) // 2)
for name in ("OPENBLAS_NUM_THREADS", "OMP_NUM_THREADS", "VECLIB_MAXIMUM_THREADS"):
    os.environ.setdefault(name, str(CORES))

import air  # noqa: E402
import numpy as np  # noqa: E402
import shapes  # noqa: E402
import tables  # noqa: E402
import vary  # noqa: E402
from plate import Plate  # noqa: E402

OUT = Path(__file__).resolve().parents[2] / "public" / "piano"
# 標準の響板で求めるモードの数（およそ 10 kHz まで）
COUNT = dict(concert=1500, grand=1150, upright=1150)


def plate(work, kind, scale=1.0, wood="spruce", keep=True):
    """響板のモード。標準のものは残し、厚さと木材を変えたものは大きいので残さない"""
    to = work / f"{kind}-plate.npz"
    if keep and to.exists():
        z = np.load(to)
        return {k: z[k][()] for k in z.files}
    count = COUNT[kind]
    if not keep:  # 薄いほど、同じ周波数までのモードが多い
        count = int(dict(concert=1112, grand=927, upright=747)[kind] / min(1, scale) ** 0.95 * 1.12)
    p = Plate(kind, scale=scale, fir=wood == "fir").table(count)
    if keep:
        np.savez(to, **p)
    return p


def build(work, kind):
    start = time.time()
    log = lambda s: print(f"{kind} {s} {round(time.time() - start)} s", flush=True)
    base = plate(work, kind)
    log(f"響板のモード {len(base['f'])} 個")
    for name in air.names(kind):
        air.run(work, kind, name, CORES)
    log("空気")
    eta = tables.loss(work, kind, base)
    sent, split = tables.send(work, kind, base, eta), int(base["split"])
    made = lambda p: tables.pack(tables.sources(work, kind, p, eta), sent, split)
    standard = made(base)
    (OUT / f"{kind}.bin").write_bytes(standard)
    log(f"標準の表 {len(standard) / 1000:.1f} kB")

    form = shapes.table(kind, base)
    (OUT / f"{kind}-shape.bin").write_bytes(form)
    log(f"モードの形の表 {len(form) / 1000:.1f} kB")

    def solved(h, wood):
        to = work / f"{kind}-{h:g}-{wood}.bin"
        if not to.exists():
            to.write_bytes(made(plate(work, kind, h, wood, keep=False)))
            log(f"解き直し {h:g} {wood}")
        return to.read_bytes()

    high = vary.corrections(work / f"{kind}-high.json", standard, solved)
    data = vary.table(work, kind, base, high)
    (OUT / f"{kind}-vary.bin").write_bytes(data)
    log(f"厚さと木材の表 {len(data) / 1000:.1f} kB")


def main():
    if len(sys.argv) < 2 or (kinds := sys.argv[2:] or list(COUNT)) and set(kinds) - set(COUNT):
        sys.exit(__doc__)
    work = Path(sys.argv[1]).expanduser()
    if work.resolve().is_relative_to(OUT.parents[1]):
        sys.exit("保存先はリポジトリの外のフォルダにする")
    work.mkdir(parents=True, exist_ok=True)
    for kind in kinds:
        build(work, kind)


if __name__ == "__main__":
    main()
