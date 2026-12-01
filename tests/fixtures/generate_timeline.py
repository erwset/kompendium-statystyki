"""
Wartości wzorcowe dla tests/world/timeline.test.ts (src/world/timeline.ts).

Uruchomienie (z katalogu projektu):   python tests/fixtures/generate_timeline.py
Wymaga: numpy, scipy (sprawdzone z Python 3.13, numpy 2.2.5, scipy 1.18.1). Tworzy timeline.json.

Python nie odtwarza losowania (generator świata ma własny PCG32). Sprawdzamy części wyliczalne:
  * przewidywalną część szeregu (poziom, trend, rytmy, skok, zmiana nachylenia) — przepisaną tu niezależnie,
  * efektywną liczebność szumu AR(1) — z pełnej macierzy korelacji (scipy.linalg.toeplitz), nie ze wzoru na sumę,
  * oczekiwaną liczbę sesji w godzinie,
  * prawdę porównania przed/po (średnie okresów, naiwne przed/po, różnica w różnicach) — liczoną „na piechotę",
  * oczekiwaną średnią k największych z n wyników z dzwonu — z całek statystyk pozycyjnych (scipy.integrate.quad).
"""
from __future__ import annotations

import json
import math
from pathlib import Path

import numpy as np
import scipy
from scipy import integrate, linalg, special, stats

OUT = Path(__file__).resolve().parent

WEEKLY_RHYTHM = [1.0, 1.0, 1.0, 1.0, 1.2, 1.6, 1.5]
HOURLY_RHYTHM = [0.25, 0.15, 0.1, 0.08, 0.08, 0.1, 0.2, 0.35, 0.5, 0.6, 0.7, 0.8,
                 0.9, 0.95, 1.0, 1.1, 1.25, 1.45, 1.7, 1.95, 2.0, 1.7, 1.1, 0.55]
WEEKLY_PATTERN = [-0.4, -0.4, -0.4, -0.4, 0.0, 0.8, 0.8]
DAILY_PATTERN = [r / np.mean(HOURLY_RHYTHM) - 1 for r in HOURLY_RHYTHM]


def dump(name: str, data: dict) -> None:
    data = {"_info": {"generator": "tests/fixtures/generate_timeline.py", "numpy": np.__version__, "scipy": scipy.__version__}, **data}
    path = OUT / name
    path.write_text(json.dumps(data, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"zapisano {path.name}: {path.stat().st_size} bajtów")


def floats(a) -> list[float]:
    return [float(v) for v in np.asarray(a, dtype=float).ravel()]


DEFAULT_SERIES = {
    "granularity": "day", "points": 56, "startWeekday": 0, "level": 20, "trendPerDay": 0, "weeklyAmplitude": 1,
    "dailyAmplitude": 1, "stepAt": None, "stepSize": 0, "slopeChangePerDay": 0,
}


def series_expected(cfg: dict) -> list[float]:
    c = {**DEFAULT_SERIES, **cfg}
    hourly = c["granularity"] == "hour"
    out = []
    for t in range(c["points"]):
        day = t / 24 if hourly else t
        weekday = (c["startWeekday"] + (t // 24 if hourly else t)) % 7
        hour = t % 24 if hourly else 0
        v = c["level"] + c["trendPerDay"] * day + c["weeklyAmplitude"] * WEEKLY_PATTERN[weekday]
        if hourly:
            v += c["dailyAmplitude"] * DAILY_PATTERN[hour]
        if c["stepAt"] is not None and t >= c["stepAt"]:
            step_day = c["stepAt"] / 24 if hourly else c["stepAt"]
            v += c["stepSize"] + c["slopeChangePerDay"] * (day - step_day)
        out.append(v)
    return out


def series() -> dict:
    configs = [
        {},
        {"stepAt": 28, "stepSize": -1.8, "trendPerDay": -0.05},
        {"stepAt": 28, "stepSize": -1, "slopeChangePerDay": -0.05, "weeklyAmplitude": 2.5, "startWeekday": 5},
        {"granularity": "hour", "points": 72, "startWeekday": 4, "dailyAmplitude": 2, "trendPerDay": 0.24, "stepAt": 30, "stepSize": 1, "slopeChangePerDay": 0.5},
        {"points": 1, "level": -3},
    ]
    eff = []
    for n in [1, 2, 10, 56, 1440]:
        for phi in [0.0, 0.5, 0.9, -0.3]:
            corr = linalg.toeplitz(phi ** np.arange(n))
            eff.append({"n": n, "phi": phi, "value": float(n * n / corr.sum())})
    return {
        "weeklyPattern": WEEKLY_PATTERN,
        "dailyPattern": floats(DAILY_PATTERN),
        "expected": [{"config": c, "values": floats(series_expected(c))} for c in configs],
        "ar1EffectiveSize": eff,
    }


def hourly_sessions() -> list[dict]:
    out = []
    for cfg in [{"days": 14, "startWeekday": 0, "sessionsPerDay": 2400, "growthPerDay": 0, "holidays": [], "holidayFactor": 1.5},
                {"days": 9, "startWeekday": 2, "sessionsPerDay": 1000, "growthPerDay": 0.01, "holidays": [3, 7], "holidayFactor": 1.5}]:
        rate = []
        for d in range(cfg["days"]):
            w = (cfg["startWeekday"] + d) % 7
            for h in range(24):
                r = cfg["sessionsPerDay"] * WEEKLY_RHYTHM[w] / np.mean(WEEKLY_RHYTHM) * HOURLY_RHYTHM[h] / sum(HOURLY_RHYTHM)
                r *= max(0.0, 1 + cfg["growthPerDay"] * d) * (cfg["holidayFactor"] if d in cfg["holidays"] else 1)
                rate.append(r)
        out.append({"config": cfg, "rate": floats(rate)})
    return out


DEFAULT_COMPARISON = {
    "daysBefore": 28, "daysAfter": 28, "deployWeekday": 0, "treatedLevel": 20, "controlLevel": 12.5, "effect": -2,
    "commonTrendPerDay": 0, "treatedExtraTrendPerDay": 0, "weeklyAmplitude": 1, "events": [],
}
HOLIDAY = {"name": "święto", "fromDay": 3, "toDay": 6, "size": 1.5, "affects": "both"}
CAMPAIGN = {"name": "kampania", "fromDay": 0, "toDay": 13, "size": 1, "affects": "treated"}


def comparison_truth(cfg: dict) -> dict:
    c = {**DEFAULT_COMPARISON, **cfg}
    days = np.arange(-c["daysBefore"], c["daysAfter"])

    def parts(group: str) -> dict:
        treated = group == "treated"
        weekday = (c["deployWeekday"] + days) % 7
        ev = np.zeros(len(days))
        for e in c["events"]:
            if e["affects"] in ("both", group):
                ev += np.where((days >= e["fromDay"]) & (days <= e["toDay"]), e["size"], 0.0)
        return {
            "level": np.full(len(days), c["treatedLevel"] if treated else c["controlLevel"], dtype=float),
            "trend": (c["commonTrendPerDay"] + (c["treatedExtraTrendPerDay"] if treated else 0)) * days,
            "weekly": c["weeklyAmplitude"] * np.array(WEEKLY_PATTERN)[weekday],
            "events": ev,
            "effect": np.where(days >= 0, c["effect"], 0.0) if treated else np.zeros(len(days)),
        }

    pt, pc = parts("treated"), parts("control")
    before, after = days < 0, days >= 0
    tot_t = sum(pt.values())
    tot_c = sum(pc.values())
    ch = lambda p, k: float(p[k][after].mean() - p[k][before].mean())
    tb, ta = float(tot_t[before].mean()), float(tot_t[after].mean())
    cb, ca = float(tot_c[before].mean()), float(tot_c[after].mean())
    return {
        "effect": c["effect"], "treatedBefore": tb, "treatedAfter": ta, "controlBefore": cb, "controlAfter": ca,
        "naiveDiff": ta - tb, "controlDiff": ca - cb, "diffInDiff": (ta - tb) - (ca - cb),
        "naiveBias": {"trend": ch(pt, "trend"), "weekly": ch(pt, "weekly"), "events": ch(pt, "events")},
        "didBias": {"trend": ch(pt, "trend") - ch(pc, "trend"), "events": ch(pt, "events") - ch(pc, "events")},
    }


def comparison() -> list[dict]:
    configs = [
        {},
        {"events": [HOLIDAY, CAMPAIGN]},
        {"commonTrendPerDay": -0.03, "treatedExtraTrendPerDay": 0.02},
        {"daysBefore": 10, "daysAfter": 4, "deployWeekday": 3, "weeklyAmplitude": 1.5, "effect": 0,
         "events": [{"name": "x", "fromDay": -12, "toDay": -8, "size": -2, "affects": "control"}]},
    ]
    return [{"config": c, "truth": comparison_truth(c)} for c in configs]


def expected_order_stat(j: int, n: int) -> float:
    """E[X_(j:n)] dla dzwonu standardowego, j = 1 to najmniejszy."""
    log_c = special.gammaln(n + 1) - special.gammaln(j) - special.gammaln(n - j + 1)

    def f(x):
        cdf = stats.norm.cdf(x)
        return x * math.exp(log_c + (j - 1) * stats.norm.logcdf(x) + (n - j) * stats.norm.logsf(x)) * stats.norm.pdf(x) if 0 < cdf else 0.0

    return integrate.quad(f, -12, 12, limit=400, epsabs=1e-13, epsrel=1e-12)[0]


def worst_zones() -> list[dict]:
    out = []
    for zones, k, mean, between, noise, fix in [(60, 10, 20, 2, 2, 0), (20, 3, 15, 1, 3, -1), (5, 5, 10, 2, 0.5, 0), (60, 1, 20, 2, 2, 0), (2, 1, 0, 1, 0, 0)]:
        top = float(np.mean([expected_order_stat(j, zones) for j in range(zones - k + 1, zones + 1)]))
        total_sd = math.sqrt(between ** 2 + noise ** 2)
        r = between ** 2 / total_sd ** 2
        w1 = mean + total_sd * top
        w2 = mean + r * (w1 - mean) + fix
        out.append({"config": {"zones": zones, "worstCount": k, "meanMs": mean, "betweenSd": between, "noiseSd": noise, "fixEffectMs": fix},
                    "topMeanStandard": top,
                    "truth": {"reliability": r, "expectedWorstWeek1": w1, "expectedWorstWeek2": w2, "expectedWorstChange": w2 - w1}})
    assert abs(out[-1]["topMeanStandard"] - 1 / math.sqrt(math.pi)) < 1e-10  # większy z dwóch: 1/√π
    return out


def main() -> None:
    dump("timeline.json", {"series": series(), "hourlySessions": hourly_sessions(), "comparison": comparison(), "worstZones": worst_zones()})


if __name__ == "__main__":
    main()
