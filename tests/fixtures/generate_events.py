"""
Wartości wzorcowe dla src/world/events.ts (procesy punktowe, korelacja wewnątrzgrupowa, ekspozycja).

Uruchomienie (z katalogu projektu):   python tests/fixtures/generate_events.py
Wymaga: numpy, scipy (sprawdzone z Python 3.13, numpy 2.2.5, scipy 1.18.1). Tworzy obok siebie events.json.
Skrypt jest deterministyczny (stałe ziarna).

Niezależne źródła prawdy:
  * scipy.stats.poisson — rozkład liczby zdarzeń jednorodnego procesu Poissona;
  * scipy.special.gamma — oczekiwana odległość do najbliższego sąsiada w procesie Poissona w 3D;
  * numpy.random.Generator.dirichlet — symulacja korelacji wewnątrzgrupowej (ICC) w modelu
    „udziały użytkownika → udziały sesji", sprawdzająca wzór dokładny z iccTruth.
"""
from __future__ import annotations

import json
import math
from pathlib import Path

import numpy as np
import scipy
from scipy import special, stats

OUT = Path(__file__).resolve().parent


def floats(a) -> list[float]:
    return [float(v) for v in np.asarray(a, dtype=float).ravel()]


def poisson_fixture() -> list[dict]:
    out = []
    for mean in [0.7, 4.2, 37.5]:
        hi = int(stats.poisson.ppf(1 - 1e-9, mean)) + 1
        ks = np.arange(hi + 1)
        out.append({"mean": mean, "k": [int(k) for k in ks], "pmf": floats(stats.poisson.pmf(ks, mean))})
    return out


def nearest_neighbour_fixture() -> list[dict]:
    # E[odległość do najbliższego sąsiada] = Γ(4/3) × (3 / (4π λ))^(1/3), λ = punktów na m³ (bez efektu brzegu)
    return [{"intensity": lam, "mean_nn": float(special.gamma(4 / 3) * (3 / (4 * math.pi * lam)) ** (1 / 3))}
            for lam in [0.1, 0.5, 2.0]]


def icc_fixture() -> list[dict]:
    rng = np.random.default_rng(31337)
    m = np.array([0.15, 0.14, 0.22, 0.05, 0.04, 0.40])
    out = []
    for user_icc, session_icc in [(0.0, 0.3), (0.2, 0.3), (0.5, 0.0), (0.1, 0.6)]:
        users = 200_000
        if user_icc > 0:
            p = rng.dirichlet((1 / user_icc - 1) * m, size=users)
        else:
            p = np.tile(m, (users, 1))
        if session_icc > 0:
            # osobny Dirichlet dla każdego użytkownika — wektorowo przez gammy
            g = rng.gamma((1 / session_icc - 1) * p)
            q = g / g.sum(axis=1, keepdims=True)
        else:
            q = p
        # ICC próbek tej samej sesji = wariancja udziału sesji / (m × (1 − m)), uśredniona po strefach
        within_session = float(np.mean(q.var(axis=0) / (m * (1 - m))))
        within_user = float(np.mean(p.var(axis=0) / (m * (1 - m))))
        out.append({"user_icc": user_icc, "session_icc": session_icc, "shares": floats(m),
                    "mc_within_session": within_session, "mc_within_user": within_user,
                    "formula_within_session": user_icc + (1 - user_icc) * session_icc})
    return out


def design_effect_fixture() -> list[dict]:
    """Efekt schematu z definicji: wariancja odsetka z próby grupowej / wariancja przy próbkach niezależnych (symulacja)."""
    rng = np.random.default_rng(99)
    out = []
    m = np.array([0.3, 0.7])
    for sessions, users, M, user_icc, session_icc in [(40, 40, 50, 0.0, 0.3), (40, 10, 20, 0.2, 0.2)]:
        reps = 20_000
        estimates = np.empty(reps)
        for r in range(reps):
            if user_icc > 0:
                p = rng.dirichlet((1 / user_icc - 1) * m, size=users)[:, 0]
            else:
                p = np.full(users, m[0])
            pu = p[np.arange(sessions) % users]
            a = (1 / session_icc - 1)
            q = rng.beta(a * pu, a * (1 - pu))
            estimates[r] = rng.binomial(M, q).sum() / (sessions * M)
        deff = float(estimates.var() / (m[0] * m[1] / (sessions * M)))
        out.append({"sessions": sessions, "users": users, "samples": M, "user_icc": user_icc,
                    "session_icc": session_icc, "mc_design_effect": deff})
    return out


def main() -> None:
    data = {
        "_info": {"generator": "tests/fixtures/generate_events.py", "numpy": np.__version__, "scipy": scipy.__version__},
        "poisson": poisson_fixture(),
        "nearest_neighbour": nearest_neighbour_fixture(),
        "icc": icc_fixture(),
        "design_effect": design_effect_fixture(),
    }
    path = OUT / "events.json"
    path.write_text(json.dumps(data, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"zapisano {path.name}: {path.stat().st_size} bajtów")


if __name__ == "__main__":
    main()
