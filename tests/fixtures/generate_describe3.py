"""
Wartości wzorcowe dla histogramPeaks i modes (src/stats/describe.ts).

Uruchomienie (z katalogu projektu):   python tests/fixtures/generate_describe3.py
Wymaga: numpy, scipy. Tworzy obok siebie plik describe3.json.
Skrypt jest deterministyczny (stałe ziarno) — ponowne uruchomienie daje ten sam plik.

Źródła prawdy:
  * scipy.signal.find_peaks(zliczenia dopełnione zerem z obu stron, prominence=próg) — garby histogramu;
    numery koszyków i dołków przesunięte o 1 (bez dopisanego zera z lewej);
  * statistics.multimode z biblioteki standardowej Pythona — wartości najczęstsze (posortowane rosnąco).
"""
from __future__ import annotations

import json
import statistics
from pathlib import Path

import numpy as np
import scipy
from scipy.signal import find_peaks

OUT = Path(__file__).resolve().parent


def peaks_case(counts, min_prominence):
    x = np.concatenate([[0], np.asarray(counts, dtype=float), [0]])
    idx, props = find_peaks(x, prominence=(min_prominence, None))
    return {
        "counts": [float(c) for c in counts],
        "minProminence": float(min_prominence),
        "index": [int(i) - 1 for i in idx],
        "height": [float(x[i]) for i in idx],
        "prominence": [float(p) for p in props["prominences"]],
        "leftBase": [int(b) - 1 for b in props["left_bases"]],
        "rightBase": [int(b) - 1 for b in props["right_bases"]],
    }


def main() -> None:
    rng = np.random.default_rng(20261112)
    peaks = []
    # ręczne przypadki: krawędzie, płaskie szczyty, remisy dołków, brak danych
    hand = [
        ([1, 5, 2, 4, 1], 0),
        ([1, 5, 2, 4, 1], 3),
        ([], 0),
        ([0, 0, 0], 0),
        ([7], 0),
        ([3, 3, 3], 0),
        ([2, 6, 6, 1, 6, 6, 6, 2], 0),
        ([5, 1, 1, 5], 0),
        ([4, 2, 2, 4, 2, 2, 4], 1),
        ([0, 3, 0, 3, 0, 3, 0], 0),
        ([1, 2, 3, 4, 5], 0),
        ([5, 4, 3, 2, 1], 0),
        ([1, 3, 2, 8, 2, 3, 1], 2),
    ]
    for counts, prom in hand:
        peaks.append(peaks_case(counts, prom))
    # losowe histogramy: dwa garby z mieszanki dzwonów (jak lekcja 0.4) i zupełnie losowe zliczenia
    for k in range(12):
        n = int(rng.integers(100, 1500))
        weak = rng.normal(25, 2.5, size=int(n * 0.4))
        strong = rng.normal(16, 2.5, size=n - weak.size)
        width = float(rng.choice([0.5, 1.0, 1.5, 2.0, 3.0]))
        edges = np.arange(6, 40 + width, width)
        counts, _ = np.histogram(np.concatenate([weak, strong]), bins=edges)
        prom = max(3, 0.15 * counts.max()) if k % 2 == 0 else 0
        peaks.append(peaks_case(counts.tolist(), prom))
    for k in range(8):
        counts = rng.integers(0, 12, size=int(rng.integers(5, 40)))
        peaks.append(peaks_case(counts.tolist(), float(k % 4)))

    modes = []
    hand_modes = [[3, 1, 3, 2, 1], [], [4], [2, 2, 2], [1.5, 2.5, 1.5, -1.0, -1.0, 7.0], [0, 1, 2, 3]]
    for xs in hand_modes:
        mm = sorted(statistics.multimode(xs)) if xs else []
        cnt = max([xs.count(v) for v in xs], default=0)
        modes.append({"values": [float(v) for v in xs], "modes": [float(v) for v in mm], "count": cnt})
    for _ in range(6):
        xs = rng.integers(0, 8, size=int(rng.integers(5, 60))).tolist()
        mm = sorted(statistics.multimode(xs))
        modes.append({"values": [float(v) for v in xs], "modes": [float(v) for v in mm], "count": max(xs.count(v) for v in xs)})

    data = {
        "_meta": {"numpy": np.__version__, "scipy": scipy.__version__, "seed": 20261112},
        "peaks": peaks,
        "modes": modes,
    }
    (OUT / "describe3.json").write_text(json.dumps(data, indent=1), encoding="utf-8")


if __name__ == "__main__":
    main()
