"""
Wartości wzorcowe dla tests/world/selection.test.ts (src/world/selection.ts).

Uruchomienie (z katalogu projektu):   python tests/fixtures/generate_selection.py
Wymaga: numpy, scipy (sprawdzone z Python 3.13, numpy 2.2.5, scipy 1.18.1). Tworzy selection.json.

Funkcje doboru, które nie losują (przeżywalność, odcięcie danych, sesje trwające w chwili, próba wygodna,
średnia „z losowej chwili", estymator Horvitza–Thompsona, test SRM), sprawdzamy dokładnie na stałych danych.
Przy funkcjach losujących sprawdzamy PRAWDZIWĄ SZANSĘ każdego rekordu (np. szansa odpowiedzi w ankiecie,
szansa braku), a samo losowanie testy w TS porównują z tą szansą statystycznie.
Konwencja: wynik z liczony z odchyleniem próby, np.std(ddof=1).
"""
from __future__ import annotations

import json
import math
from pathlib import Path

import numpy as np
import scipy
from scipy import special, stats

OUT = Path(__file__).resolve().parent


def dump(name: str, data: dict) -> None:
    data = {"_info": {"generator": "tests/fixtures/generate_selection.py", "numpy": np.__version__, "scipy": scipy.__version__}, **data}
    path = OUT / name
    path.write_text(json.dumps(data, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"zapisano {path.name}: {path.stat().st_size} bajtów")


def floats(a) -> list[float]:
    return [float(v) for v in np.asarray(a, dtype=float).ravel()]


def nan_to_none(a) -> list:
    return [None if math.isnan(v) else float(v) for v in a]


def tilted(base: float, tilt: float, score: np.ndarray) -> np.ndarray:
    if base in (0.0, 1.0):
        return np.full(len(score), base)
    return special.expit(special.logit(base) + tilt * score)


def z(values: np.ndarray) -> np.ndarray:
    s = values.std(ddof=1)
    return (values - values.mean()) / s if s > 0 else np.zeros(len(values))


def main() -> None:
    rng = np.random.default_rng(20261111)
    durations = [0.5, 3.0, 7.9, 8.0, 12.0, 14.99, 15.0, 40.0, 2.0, 0.0]
    start = [0.0, 10.0, 50.0, 95.0, 99.9, 100.0, 120.0, -30.0, 60.0, 80.0]
    dur2 = [30.0, 100.0, 40.0, 4.0, 0.2, 10.0, 5.0, 50.0, 40.0, 20.0]

    # odcięcie danych w chwili 100, okno od −10
    cut, win = 100.0, -10.0
    kept, cens, obs = [], [], []
    for s, d in zip(start, dur2):
        if s < win or s >= cut:
            kept.append(0); cens.append(0); obs.append(float("nan"))
        else:
            kept.append(1)
            if s + d > cut:
                cens.append(1); obs.append(cut - s)
            else:
                cens.append(0); obs.append(d)

    # samodobór i braki: prawdziwa szansa każdego rekordu
    values = np.round(rng.lognormal(2.5, 0.8, 25), 3)
    other = np.round(rng.normal(20, 4, 25), 3)
    self_sel = [{"baseChance": b, "tilt": t, "chance": floats(tilted(b, t, z(values)))} for b, t in [(0.2, 1.0), (0.5, -2.0), (0.0, 1.0), (1.0, 3.0), (0.3, 0.0)]]
    missing = [
        {"mechanism": "completelyRandom", "chance": 0.1, "tilt": 1.5, "missChance": floats(tilted(0.1, 1.5, np.zeros(25)))},
        {"mechanism": "dependsOnValue", "chance": 0.1, "tilt": 1.5, "missChance": floats(tilted(0.1, 1.5, z(values)))},
        {"mechanism": "dependsOnOther", "chance": 0.25, "tilt": -1.0, "missChance": floats(tilted(0.25, -1.0, z(other)))},
    ]

    # paradoks inspekcji
    lb = [{"durations": d, "mean": float(np.mean(d)), "lengthBiased": float(np.sum(np.square(d)) / np.sum(d))}
          for d in [[10.0, 10.0, 10.0], [1.0, 9.0], [2.0, 3.0, 5.0, 50.0, 0.5], floats(np.round(rng.lognormal(2.4, 0.8, 40), 2))]]
    # dla rozkładu logarytmiczno-normalnego: E[X²]/E[X] = mediana × e^(1,5 σ²)
    lognormal_lb = {"median": 12.0, "sigma": 0.8, "mean": float(stats.lognorm(s=0.8, scale=12).mean()),
                    "lengthBiased": float(stats.lognorm(s=0.8, scale=12).moment(2) / stats.lognorm(s=0.8, scale=12).mean())}

    active = [{"moment": m, "kept": [1 if s <= m < s + d else 0 for s, d in zip(start, dur2)]} for m in [0.0, 50.0, 99.95, 100.0, -1000.0]]

    # próba wygodna: pierwsze `count` według klucza, remisy według kolejności
    keys = [5.0, 1.0, 3.0, 1.0, 9.0, 3.0, 0.0, 7.0]
    conv = []
    for count in [0, 1, 3, 5, 8, 20]:
        order = sorted(range(len(keys)), key=lambda i: (keys[i], i))
        k = [0] * len(keys)
        for i in order[:count]:
            k[i] = 1
        conv.append({"count": count, "kept": k})

    # Horvitz–Thompson na stałej masce
    ht_kept = [1, 0, 1, 1, 0, 1, 1]
    ht_chance = [0.1, 0.1, 0.1, 0.02, 0.02, 0.5, 1.0]
    ht = float(sum(1 / c for k, c in zip(ht_kept, ht_chance) if k))

    # SRM: scipy.stats.chisquare
    srm = []
    for c, t, share in [(5000, 5000, 0.5), (5100, 4900, 0.5), (5210, 4790, 0.5), (900, 100, 0.1), (850, 150, 0.1), (3, 0, 0.5), (40000, 39000, 0.5)]:
        exp_t = (c + t) * share
        res = stats.chisquare([c, t], [c + t - exp_t, exp_t])
        srm.append({"control": c, "treatment": t, "share": share, "statistic": float(res.statistic), "pValue": float(res.pvalue)})

    adoption = [{"day": d, "share": 0.0 if d < 14 else 1 - (1 - 0.3) ** (math.floor(d - 14) + 1)} for d in [0, 13, 13.5, 14, 15, 16, 20, 40]]

    dup = [{"n": n, "duplicateChance": p, "maxExtraCopies": m, "expectedLogRows": n * (1 + p * (1 + m) / 2)} for n, p, m in [(1000, 0.05, 2), (500, 0.2, 1), (0, 0.5, 3), (100, 0.0, 4)]]

    categories = [0, 0, 1, 2, 2, 2, 1, 0, 2, 1]
    loss = [0.2, 0.0, 0.05]
    mean_loss = float(np.mean([loss[c] for c in categories]))
    broken = []
    for share in [0.5, 0.1, 0.9]:
        tt = share * (1 - mean_loss)
        broken.append({"treatmentShare": share, "expected": tt / (tt + 1 - share)})

    dump("selection.json", {
        "survivorship": {"durations": durations, "cases": [
            {"reach": 15, "kept": [1 if d >= 15 else 0 for d in durations]},
            {"reach": "warsztat", "reachMin": 8, "kept": [1 if d >= 8 else 0 for d in durations]},
            {"reach": "hol", "reachMin": 0, "kept": [1] * len(durations)},
        ]},
        "censor": {"start": start, "duration": dur2, "cutoff": cut, "windowStart": win, "kept": kept, "censored": cens, "observed": nan_to_none(obs)},
        "selfSelection": {"values": floats(values), "cases": self_sel},
        "missing": {"values": floats(values), "other": floats(other), "cases": missing},
        "lengthBiased": lb,
        "lognormalLengthBiased": lognormal_lb,
        "active": {"start": start, "duration": dur2, "cases": active},
        "convenience": {"keys": keys, "cases": conv},
        "horvitzThompson": {"kept": ht_kept, "chance": ht_chance, "total": ht},
        "srm": srm,
        "adoption": adoption,
        "duplicates": dup,
        "brokenSampler": {"categories": categories, "lossInTreatment": loss, "cases": broken},
    })


if __name__ == "__main__":
    main()
