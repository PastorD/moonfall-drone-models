"""Rebuild the bundled south polar LOLA tiles from the original PDS .IMG.

    uv run --with-requirements web/requirements.txt web/pack_polar.py /path/to/ldem_80s_80m.img

The matching PDS label specifies a 7600 square, little-endian signed 16-bit
pixel grid. Each DN is half a metre relative to a radius of 1,737,400 m.
"""
import gzip
import hashlib
from pathlib import Path
import sys

import numpy as np

SOURCE = "https://pds-geosciences.wustl.edu/lro/lro-l-lola-3-rdr-v1/lrolol_1xxx/data/lola_gdr/polar/img/ldem_80s_80m.img"
SHA256 = "e6591eeea35402ca5e124ca00f5bf0774381a2d4fa919144b455d82b8ff65fdc"
OUT = Path(__file__).parent / "data" / "polar"


def save(name, grid):
    # Reversible 2D differencing with 16-bit wrap. Store byte planes
    # separately so repeated sign bytes compress well in standard gzip.
    diff = grid.astype("<i2", copy=True)
    diff[:, 1:] -= diff[:, :-1]
    diff[1:, :] -= diff[:-1, :]
    packed = diff.view(np.uint8).reshape(-1, 2).T.tobytes()
    data = gzip.compress(packed, compresslevel=6, mtime=0)
    (OUT / f"{name}.dem").write_bytes(data)


def main(path):
    with open(path, "rb") as f:
        if hashlib.file_digest(f, "sha256").hexdigest() != SHA256:
            sys.exit(f"Expected the PDS V2 grid from {SOURCE}")
    grid = np.memmap(path, mode="r", dtype="<i2", shape=(7600, 7600))
    OUT.mkdir(exist_ok=True)
    for j in range(5):
        for i in range(5):
            save(f"{i}-{j}", grid[j*1520:(j+1)*1520, i*1520:(i+1)*1520])
    # Small locator map only. Flight always uses the original samples.
    save("overview", np.rint(grid.reshape(950, 8, 950, 8).mean(axis=(1, 3))))


if __name__ == "__main__":
    main(sys.argv[1])
