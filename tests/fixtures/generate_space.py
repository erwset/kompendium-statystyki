"""
Wartości wzorcowe dla src/world/space.ts (geometria Stacji, woksele, ciągi sond, pola, kierunki).

Uruchomienie (z katalogu projektu):   python tests/fixtures/generate_space.py
Wymaga: numpy, scipy (sprawdzone z Python 3.13, numpy 2.2.5, scipy 1.18.1).
Tworzy obok siebie plik space.json. Skrypt jest deterministyczny (stałe ziarna).

Geometria stref jest przepisana z src/world/defaults.ts; test sprawdza, że obie kopie są zgodne.
Niezależne źródła prawdy: numpy.histogramdd (zliczenia w wokselach), scipy.stats.qmc.Halton,
scipy.integrate (całki pól), scipy.stats.vonmises_fisher (losowe kierunki skupione).
"""
from __future__ import annotations

import json
import math
from pathlib import Path

import numpy as np
import scipy
from scipy import integrate, stats

OUT = Path(__file__).resolve().parent

# id, środek, rozmiar, obciążenie — kolejność jak ZONES w defaults.ts
ZONES = [
    ("hol", (0, 2, 6), (8, 4, 8), 1.0),
    ("galeria", (-7, 1.5, 5), (6, 3, 10), 1.1),
    ("warsztat", (-7, 1.5, -4), (6, 3, 8), 1.25),
    ("taras", (7, 1, 5), (6, 2, 10), 0.8),
    ("tunel", (0, 1, -1), (2, 2, 6), 0.9),
    ("arena", (3, 3, -7), (14, 6, 6), 1.6),
]
BOXES = [
    (np.array(c, float) - np.array(s, float) / 2, np.array(c, float) + np.array(s, float) / 2) for _, c, s, _ in ZONES
]
IDS = [z[0] for z in ZONES]


def floats(a) -> list[float]:
    return [float(v) for v in np.asarray(a, dtype=float).ravel()]


def zone_index(p) -> int:
    """Pierwsza strefa (w kolejności ZONES), której pudełko zawiera punkt (ściany wliczone); −1 poza."""
    for k, (lo, hi) in enumerate(BOXES):
        if np.all(p >= lo) and np.all(p <= hi):
            return k
    return -1


def overlap_volume(alo, ahi, blo, bhi) -> float:
    lengths = np.minimum(ahi, bhi) - np.maximum(alo, blo)
    return float(np.prod(lengths)) if np.all(lengths > 0) else 0.0


def zones_fixture() -> dict:
    out = []
    for (zid, c, s, load), (lo, hi) in zip(ZONES, BOXES):
        sx, sy, sz = s
        out.append({
            "id": zid, "center": floats(c), "size": floats(s), "load": load,
            "min": floats(lo), "max": floats(hi),
            "volume": sx * sy * sz, "surface": 2 * (sx * sy + sy * sz + sz * sx), "floor": sx * sz,
        })
    total = sum(z["volume"] for z in out)
    lo = np.min([b[0] for b in BOXES], axis=0)
    hi = np.max([b[1] for b in BOXES], axis=0)
    return {
        "zones": out,
        "station_volume": total,
        "volume_shares": {z["id"]: z["volume"] / total for z in out},
        "station_box": {"min": floats(lo), "max": floats(hi)},
    }


def doors_fixture() -> list[dict]:
    """Drzwi: wspólna ściana na osi x lub z, otwór szer. min(2, wspólny odcinek), wys. min(2,5, niższa strefa)."""
    doors = []
    for a in range(6):
        for b in range(a + 1, 6):
            (alo, ahi), (blo, bhi) = BOXES[a], BOXES[b]
            for axis in (0, 2):
                if abs(ahi[axis] - blo[axis]) < 1e-9:
                    plane = ahi[axis]
                elif abs(bhi[axis] - alo[axis]) < 1e-9:
                    plane = bhi[axis]
                else:
                    continue
                side = 2 if axis == 0 else 0
                lo_s, hi_s = max(alo[side], blo[side]), min(ahi[side], bhi[side])
                top = min(ahi[1], bhi[1])
                if hi_s - lo_s <= 1e-9:
                    continue
                width = min(2.0, hi_s - lo_s)
                height = min(2.5, top)
                mid = (lo_s + hi_s) / 2
                dmin = [0.0, 0.0, 0.0]
                dmax = [0.0, height, 0.0]
                dmin[axis] = dmax[axis] = float(plane)
                dmin[side], dmax[side] = mid - width / 2, mid + width / 2
                doors.append({"zones": [IDS[a], IDS[b]], "axis": axis, "plane": float(plane),
                              "min": dmin, "max": dmax, "width": width, "height": height})
                break
    return doors


def voxel_fixture() -> list[dict]:
    rng = np.random.default_rng(20261111)
    station_lo = np.min([b[0] for b in BOXES], axis=0)
    station_hi = np.max([b[1] for b in BOXES], axis=0)
    # punkty także poza Stacją (pudełko szersze o 1 m)
    points = rng.uniform(station_lo - 1, station_hi + 1, size=(600, 3))
    out = []
    for size, offset in [(1.0, (0, 0, 0)), (2.5, (0.7, 0.3, 1.1)), (3.0, (-0.5, 0, 0)), (4.0, (0, 0, 0))]:
        offset = np.array(offset, float)
        shift = np.mod(offset, size)
        origin = np.where(shift > 1e-12, station_lo + shift - size, station_lo)
        dims = np.maximum(1, np.ceil((station_hi - origin) / size - 1e-9)).astype(int)
        edges = [origin[k] + size * np.arange(dims[k] + 1) for k in range(3)]
        counts, _ = np.histogramdd(points, bins=edges)
        # numer woksela = ix + nx × (iy + ny × iz) → kolejność C po osiach (iz, iy, ix)
        counts_flat = np.transpose(counts, (2, 1, 0)).ravel()
        fractions, center_zone = [], []
        for iz in range(dims[2]):
            for iy in range(dims[1]):
                for ix in range(dims[0]):
                    vlo = origin + size * np.array([ix, iy, iz])
                    vhi = vlo + size
                    inside = sum(overlap_volume(vlo, vhi, lo, hi) for lo, hi in BOXES)
                    fractions.append(inside / size ** 3)
                    center_zone.append(zone_index(vlo + size / 2))
        out.append({"size": size, "offset": floats(offset), "origin": floats(origin), "dims": [int(d) for d in dims],
                    "counts": floats(counts_flat), "fractions": fractions, "center_zone": center_zone})
    return {"points": [floats(p) for p in points], "point_zone": [zone_index(p) for p in points], "grids": out}


def halton_fixture() -> dict:
    sampler = stats.qmc.Halton(d=3, scramble=False)
    unit = sampler.random(40)  # numery 0…39, bazy 2, 3, 5
    box_lo, box_hi = np.array([-4.0, 0.0, -10.0]), np.array([10.0, 6.0, -4.0])
    return {"unit": [floats(p) for p in unit], "arena_box": {"min": floats(box_lo), "max": floats(box_hi)},
            "arena": [floats(box_lo + p * (box_hi - box_lo)) for p in unit]}


def bump(p, center, radius, peak, base):
    d2 = sum((p[k] - center[k]) ** 2 for k in range(3))
    if d2 >= radius * radius:
        return base
    s = 1 - d2 / (radius * radius)
    return base + peak * s * s


def box_mean(f, lo, hi) -> float:
    val, _ = integrate.tplquad(lambda z, y, x: f((x, y, z)), lo[0], hi[0], lo[1], hi[1], lo[2], hi[2],
                               epsabs=1e-10, epsrel=1e-10)
    return val / float(np.prod(np.array(hi) - np.array(lo)))


def fields_fixture() -> dict:
    # „masa" garbu: 4π ∫ r² (1 − r²/R²)² dr od 0 do R
    masses = []
    for peak, radius in [(1.0, 1.0), (4.0, 2.5), (0.3, 7.0)]:
        val, _ = integrate.quad(lambda r: 4 * math.pi * r * r * (1 - r * r / radius ** 2) ** 2, 0, radius)
        masses.append({"peak": peak, "radius": radius, "integral": peak * val})
    arena_lo, arena_hi = BOXES[5]
    warsztat_lo, warsztat_hi = BOXES[2]
    # garb w całości w Arenie
    inside = dict(center=(2.0, 3.0, -7.0), radius=2.5, peak=4.0, base=1.0)
    # garb w narożniku Warsztatu: środek na krawędzi x = −4, z = 0, więc w strefie leży dokładnie ćwierć kuli
    # (y od 0,1 do 2,9 mieści się w 0…3). Średnia = ćwierć „masy" / objętość strefy — liczona też wprost.
    edge = dict(center=(-4.0, 1.5, 0.0), radius=1.4, peak=2.0, base=0.0)
    edge_exact = 2.0 * 32 * math.pi * 1.4 ** 3 / 105 / 4 / 144
    # obciążenie Areny: 1,6 × (1 + 0,5 × głębokość / 6), głębokość = −4 − z
    load = lambda p: 1.6 * (1 + 0.5 * (-4 - p[2]) / 6)
    return {
        "hotspot_mass": masses,
        "hotspot_inside": {**{k: (floats(v) if isinstance(v, tuple) else v) for k, v in inside.items()},
                           "box": "arena", "mean": box_mean(lambda p: bump(p, **inside), arena_lo, arena_hi)},
        "hotspot_edge": {**{k: (floats(v) if isinstance(v, tuple) else v) for k, v in edge.items()},
                         "box": "warsztat", "mean": edge_exact,
                         "mean_tplquad": box_mean(lambda p: bump(p, **edge), warsztat_lo, warsztat_hi)},
        "render_load_arena_mean": box_mean(load, arena_lo, arena_hi),
        "render_load_points": [
            {"p": [0.0, 2.0, 6.0], "value": 1.0},
            {"p": [-7.0, 1.0, -4.0], "value": 1.25},
            {"p": [3.0, 3.0, -4.0], "value": 1.6},
            {"p": [3.0, 3.0, -7.0], "value": 1.6 * 1.25},
            {"p": [3.0, 3.0, -10.0], "value": 2.4},
            {"p": [3.0, 3.0, 0.0], "value": 0.0},
        ],
    }


def vmf_fixture() -> dict:
    kappas = [1e-6, 1e-3, 0.01, 0.5, 1.0, 2.0, 5.0, 10.0, 50.0, 300.0]
    # oczekiwana długość średniej strzałki A(κ) = coth κ − 1/κ, liczona w długiej precyzji przez szereg dla małych κ
    lengths = []
    for k in kappas:
        if k < 1e-2:
            lengths.append(k / 3 - k ** 3 / 45 + 2 * k ** 5 / 945)
        else:
            lengths.append(1 / math.tanh(k) - 1 / k)
    mu = np.array([0.0, 0.0, -1.0])
    rng = np.random.default_rng(7)
    samples = {}
    for k in [0.5, 5.0, 40.0]:
        x = stats.vonmises_fisher(mu, k).rvs(200_000, random_state=rng)
        cosines = x @ mu
        samples[str(k)] = {"mean_cos": float(cosines.mean()), "mean_cos_sq": float((cosines ** 2).mean())}
    return {"kappas": kappas, "mean_length": lengths, "scipy_samples": samples}


def main() -> None:
    data = {
        "_info": {"generator": "tests/fixtures/generate_space.py", "numpy": np.__version__, "scipy": scipy.__version__},
        **zones_fixture(),
        "doors": doors_fixture(),
        "voxels": voxel_fixture(),
        "halton": halton_fixture(),
        "fields": fields_fixture(),
        "vmf": vmf_fixture(),
    }
    path = OUT / "space.json"
    path.write_text(json.dumps(data, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"zapisano {path.name}: {path.stat().st_size} bajtów")


if __name__ == "__main__":
    main()
