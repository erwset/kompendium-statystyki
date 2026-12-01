"""
Wartości wzorcowe dla src/world/trajectories.ts (łańcuch stref i miary trajektorii).

Uruchomienie (z katalogu projektu):   python tests/fixtures/generate_trajectories.py
Wymaga: numpy (sprawdzone z Python 3.13, numpy 2.2.5). Tworzy obok siebie plik trajectories.json.
Skrypt jest deterministyczny.

Niezależne źródła prawdy:
  * rozkład stacjonarny — wektor własny macierzy przejść (numpy.linalg.eig), a nie eliminacja Gaussa jak w TS;
  * rozkład po k krokach — potęga macierzy (numpy.linalg.matrix_power);
  * przejścia przez ściany — gęste kroczenie wzdłuż odcinka (10 000 kroków), a nie dokładne przycinanie jak w TS.
"""
from __future__ import annotations

import json
from pathlib import Path

import numpy as np

OUT = Path(__file__).resolve().parent

IDS = ["hol", "galeria", "warsztat", "taras", "tunel", "arena"]
ZONES = [
    ((0, 2, 6), (8, 4, 8)),
    ((-7, 1.5, 5), (6, 3, 10)),
    ((-7, 1.5, -4), (6, 3, 8)),
    ((7, 1, 5), (6, 2, 10)),
    ((0, 1, -1), (2, 2, 6)),
    ((3, 3, -7), (14, 6, 6)),
]
BOXES = [(np.array(c, float) - np.array(s, float) / 2, np.array(c, float) + np.array(s, float) / 2) for c, s in ZONES]

# DEFAULT_ZONE_CHAIN z trajectories.ts
NEXT = {
    "hol": {"galeria": 0.35, "taras": 0.25, "tunel": 0.4},
    "galeria": {"hol": 0.5, "warsztat": 0.5},
    "warsztat": {"galeria": 0.45, "arena": 0.55},
    "taras": {"hol": 1},
    "tunel": {"hol": 0.45, "arena": 0.55},
    "arena": {"warsztat": 0.35, "tunel": 0.65},
}
MEAN_DWELL = {"hol": 30, "galeria": 45, "warsztat": 70, "taras": 40, "tunel": 8, "arena": 90}

# drzwi: (strefa a, strefa b, oś prostopadła, płaszczyzna, zakres na drugiej osi poziomej, wysokość)
DOORS = {
    frozenset(("hol", "galeria")): (0, -4.0, (5.0, 7.0), 2.5),
    frozenset(("hol", "taras")): (0, 4.0, (5.0, 7.0), 2.0),
    frozenset(("hol", "tunel")): (2, 2.0, (-1.0, 1.0), 2.0),
    frozenset(("galeria", "warsztat")): (2, 0.0, (-8.0, -6.0), 2.5),
    frozenset(("warsztat", "arena")): (0, -4.0, (-7.0, -5.0), 2.5),
    frozenset(("tunel", "arena")): (2, -4.0, (-1.0, 1.0), 2.0),
}


def floats(a) -> list[float]:
    return [float(v) for v in np.asarray(a, dtype=float).ravel()]


def matrix(next_table) -> np.ndarray:
    P = np.array([[next_table[a].get(b, 0.0) for b in IDS] for a in IDS], float)
    return P / P.sum(axis=1, keepdims=True)


def stationary(P: np.ndarray) -> np.ndarray:
    """Wektor własny P transponowanej dla wartości własnej 1, znormowany do sumy 1."""
    w, v = np.linalg.eig(P.T)
    k = int(np.argmin(np.abs(w - 1)))
    pi = np.real(v[:, k])
    return pi / pi.sum()


def chain_fixture() -> dict:
    P = matrix(NEXT)
    pi = stationary(P)
    means = np.array([MEAN_DWELL[z] for z in IDS], float)
    mean_visit = float(pi @ means)
    time_shares = pi * means / mean_visit
    steps = [0, 1, 2, 5, 10, 30]
    start = np.zeros(6)
    start[0] = 1
    dists = {str(s): floats(start @ np.linalg.matrix_power(P, s)) for s in steps}
    # łańcuch po zmianie jednego przejścia: Hol → Taras = 0,6, reszta wiersza Holu proporcjonalnie
    modified = {k: dict(v) for k, v in NEXT.items()}
    row = NEXT["hol"]
    others = sum(p for z, p in row.items() if z != "taras")
    modified["hol"] = {z: (0.6 if z == "taras" else p / others * 0.4) for z, p in row.items()}
    P2 = matrix(modified)
    pi2 = stationary(P2)
    # dowolna macierz 4 × 4 z pętlami w miejscu (łańcuch w czasie dyskretnym, lekcja 2.16)
    G = np.array([[0.5, 0.2, 0.2, 0.1], [0.1, 0.6, 0.3, 0.0], [0.0, 0.25, 0.5, 0.25], [0.3, 0.0, 0.1, 0.6]])
    return {
        "matrix": [floats(r) for r in P],
        "visit_shares": floats(pi),
        "time_shares": floats(time_shares),
        "mean_visit_seconds": mean_visit,
        "visits_per_hour": floats(pi * 3600 / mean_visit),
        "step_distributions_from_hol": dists,
        "modified_hol_taras_06": {"matrix": [floats(r) for r in P2], "visit_shares": floats(pi2),
                                  "time_shares": floats(pi2 * means / float(pi2 @ means))},
        "generic4": {"matrix": [floats(r) for r in G], "stationary": floats(stationary(G)),
                     "after_3_from_0": floats(np.array([1, 0, 0, 0]) @ np.linalg.matrix_power(G, 3))},
    }


def zone_index(p) -> int:
    for k, (lo, hi) in enumerate(BOXES):
        if np.all(p >= lo) and np.all(p <= hi):
            return k
    return -1


def in_door(a: int, b: int, p) -> bool:
    d = DOORS.get(frozenset((IDS[a], IDS[b])))
    if d is None:
        return False
    axis, plane, (lo, hi), height = d
    side = 2 if axis == 0 else 0
    tol = 2e-3
    return abs(p[axis] - plane) < tol and lo - tol <= p[side] <= hi + tol and -tol <= p[1] <= height + tol


def crossings_by_stepping(a, b, steps: int = 10_000) -> list[dict]:
    """Idziemy wzdłuż odcinka małymi krokami i patrzymy, kiedy zmienia się strefa."""
    out = []
    prev = zone_index(a)
    prev_inside = prev
    for i in range(1, steps + 1):
        t = i / steps
        p = a + t * (b - a)
        z = zone_index(p)
        if z == prev:
            continue
        mid = a + (t - 0.5 / steps) * (b - a)
        if z == -1:
            out.append({"kind": "outside", "from": IDS[prev] if prev >= 0 else None, "point": floats(mid)})
        elif prev == -1:
            if not out or out[-1]["kind"] != "outside":
                out.append({"kind": "outside", "from": None, "point": floats(mid)})
            out[-1]["to"] = IDS[z]
        elif not in_door(prev, z, mid):
            out.append({"kind": "wall", "from": IDS[prev], "to": IDS[z], "point": floats(mid)})
        prev = z
        if z >= 0:
            prev_inside = z
    if out and out[-1]["kind"] == "outside" and "to" not in out[-1]:
        out[-1]["to"] = None
    del prev_inside
    return out


def track_fixture() -> dict:
    positions = np.array([
        [0, 1.6, 6], [2, 1.6, 5.5], [6, 1.6, 6], [8, 1.6, 1], [0, 1.6, 4], [-7, 1.6, 4], [-6, 1.6, 6.5],
        [-2, 1.6, 6.2], [0, 1.2, 0], [5, 3, -7], [-3, 2, -9], [-7, 1.6, -2], [-6, 1.6, -6], [-2, 1.6, -6],
        [-2, 1.6, -6], [-1.95, 1.6, -6.02], [-1, 1.6, -6.05], [0, 1.6, 8], [12, 1.6, 8], [8, 1.6, 8],
    ], float)
    gaps = [1.0, 2.5, 3.0, 4.0, 2.0, 1.0, 3.0, 2.2, 5.0, 4.0, 3.0, 1.5, 2.0, 0.5, 6.0, 1.0, 1.0, 2.0, 1.5]
    times = np.concatenate([[0.0], np.cumsum(gaps)]) + 0.5  # pierwsza próbka w 0,5 s
    duration = float(times[-1] + 2.5)
    zones = [zone_index(p) for p in positions]
    n = len(times)
    d = np.linalg.norm(np.diff(positions, axis=0), axis=1)
    dt = np.diff(times)
    speeds = d / dt
    path = float(d.sum())

    def tort(i0, i1):
        straight = float(np.linalg.norm(positions[i1] - positions[i0]))
        return float(d[i0:i1].sum()) / straight if straight > 1e-9 else None

    window = 6.0
    groups: dict[int, list[int]] = {}
    for i in range(n):
        groups.setdefault(int(np.floor((times[i] - times[0]) / window)), []).append(i)
    ratios = [tort(g[0], g[-1]) for g in groups.values() if len(g) >= 2]
    ratios = [r for r in ratios if r is not None]

    # czas w strefach: ważony czasem i po próbkach
    hold = np.append(dt, duration - times[-1])
    tw = {z: 0.0 for z in IDS}
    outside_tw = 0.0
    for i in range(n):
        if zones[i] >= 0:
            tw[IDS[zones[i]]] += float(hold[i])
        else:
            outside_tw += float(hold[i])
    observed = duration - times[0]
    ps_share = {z: sum(1 for k in zones if k >= 0 and IDS[k] == z) / n for z in IDS}

    visits = []
    for i in range(n):
        z = zones[i]
        if visits and visits[-1]["zone_index"] == z and visits[-1]["open"]:
            continue
        if visits and visits[-1]["open"]:
            visits[-1]["exit"] = float(times[i])
            visits[-1]["open"] = False
        if z >= 0:
            visits.append({"zone_index": z, "zone": IDS[z], "enter": float(times[i]), "exit": duration, "open": True})
    for v in visits:
        del v["zone_index"], v["open"]

    crossings = []
    for i in range(n - 1):
        if zones[i] >= 0 and zones[i] == zones[i + 1]:
            continue
        for c in crossings_by_stepping(positions[i], positions[i + 1]):
            crossings.append({**c, "segment": i})

    return {
        "times": floats(times), "positions": [floats(p) for p in positions], "duration": duration,
        "zones": [IDS[z] if z >= 0 else None for z in zones],
        "path_length": path, "speeds": floats(speeds), "mean_speed": path / float(times[-1] - times[0]),
        "tortuosity": tort(0, n - 1), "tortuosity_window": window, "tortuosity_windowed": float(np.mean(ratios)),
        "stop_time_02": float(dt[speeds < 0.2].sum()),
        "time_weighted": {"seconds": tw, "shares": {z: tw[z] / observed for z in IDS}, "outside_share": outside_tw / observed},
        "per_sample": {"shares": ps_share, "seconds": {z: ps_share[z] * observed for z in IDS}},
        "visits": visits,
        "crossings": crossings,
    }


def main() -> None:
    data = {"_info": {"generator": "tests/fixtures/generate_trajectories.py", "numpy": np.__version__},
            "chain": chain_fixture(), "track": track_fixture()}
    path = OUT / "trajectories.json"
    path.write_text(json.dumps(data, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"zapisano {path.name}: {path.stat().st_size} bajtów")


if __name__ == "__main__":
    main()
