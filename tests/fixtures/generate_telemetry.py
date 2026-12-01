"""
Wartości wzorcowe dla tests/world/telemetry.test.ts (src/world/telemetry.ts).

Uruchomienie (z katalogu projektu):   python tests/fixtures/generate_telemetry.py
Wymaga: numpy, scipy (sprawdzone z Python 3.13, numpy 2.2.5, scipy 1.18.1). Tworzy telemetry.json.
Skrypt jest deterministyczny (stałe ziarna) — ponowne uruchomienie daje ten sam plik.

Generator świata losuje własnym PCG32, więc Python NIE odtwarza wylosowanych danych. Sprawdzamy:
  * wszystko, co da się policzyć z samych ustawień („prawda": średnie, percentyle, tempa, korelacje),
  * funkcje liczące na podanych danych (FPS, percentyle, udział najaktywniejszych),
  * rozkład Poissona (szanse), z którym testy porównują częstości wylosowane w TS.
Konwencje: lognorm(s = σ, scale = mediana); percentyle — np.percentile (interpolacja liniowa).
"""
from __future__ import annotations

import json
import math
from pathlib import Path

import numpy as np
import scipy
from scipy import integrate, special, stats

OUT = Path(__file__).resolve().parent

HARDWARE_SHARES = [0.25, 0.45, 0.30]
CRASH_CHANCE = [0.27, 0.14, 0.07]
FRAME_FACTOR = [1.25, 1.0, 0.8]
BASE_FRAME_MS = 12.5
ZONE_LOAD = {"hol": 1.0, "galeria": 1.1, "warsztat": 1.25, "taras": 0.8, "tunel": 0.9, "arena": 1.6}
WEEKLY_RHYTHM = [1.0, 1.0, 1.0, 1.0, 1.2, 1.6, 1.5]
HOURLY_RHYTHM = [0.25, 0.15, 0.1, 0.08, 0.08, 0.1, 0.2, 0.35, 0.5, 0.6, 0.7, 0.8,
                 0.9, 0.95, 1.0, 1.1, 1.25, 1.45, 1.7, 1.95, 2.0, 1.7, 1.1, 0.55]
EVENT_KINDS = ["interaction", "teleport", "error", "stutter"]


def dump(name: str, data: dict) -> None:
    data = {"_info": {"generator": "tests/fixtures/generate_telemetry.py", "numpy": np.__version__, "scipy": scipy.__version__}, **data}
    path = OUT / name
    path.write_text(json.dumps(data, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"zapisano {path.name}: {path.stat().st_size} bajtów")


def floats(a) -> list[float]:
    return [float(v) for v in np.asarray(a, dtype=float).ravel()]


def zone_frame_ms(zone: str, hw: int) -> float:
    return BASE_FRAME_MS * ZONE_LOAD[zone] * FRAME_FACTOR[hw]


# ───────────────────────────── pomocniki ─────────────────────────────

def helpers() -> dict:
    ks = [0, 1, 2, 5, 10, 50, 100, 255, 256, 300, 1000, 100000]
    ps = [1e-12, 1e-6, 0.001, 0.02, 0.02425, 0.025, 0.1, 0.3, 0.5, 0.7, 0.95, 0.975, 0.999, 1 - 1e-6, 1 - 1e-12]
    xs = [-40.0, -5.0, -1.0, 0.0, 0.5, 2.0, 30.0]
    poisson = []
    for rate in [0.5, 3.0, 9.5, 10.0, 12.0, 40.0, 250.0]:
        kmax = int(stats.poisson.ppf(1 - 1e-9, rate)) + 1
        poisson.append({"rate": rate, "pmf": floats(stats.poisson.pmf(np.arange(kmax + 1), rate)), "mean": rate, "var": rate})
    return {
        "logFactorial": [{"k": k, "value": float(special.gammaln(k + 1))} for k in ks],
        "normalQuantile": [{"p": p, "value": float(stats.norm.ppf(p))} for p in ps],
        "logistic": [{"x": x, "value": float(special.expit(x))} for x in xs],
        "logit": [{"p": p, "value": float(special.logit(p))} for p in [0.01, 0.25, 0.4, 0.5, 0.9]],
        "poisson": poisson,
    }


# ───────────────────────────── tabela sesji ─────────────────────────────

def telemetry_truth(cfg: dict) -> dict:
    s = np.array(cfg["hardwareShares"], dtype=float)
    s = s / s.sum()
    dur = [stats.lognorm(s=cfg["durationSigma"], scale=m) for m in cfg["durationMedianMin"]]
    load = [stats.lognorm(s=cfg["loadSigma"], scale=m) for m in cfg["loadMedianSec"]]
    dmean = np.array([d.mean() for d in dur])
    lmean = np.array([d.mean() for d in load])
    eps = {k: [cfg["eventRatePerMin"][k][h] * dmean[h] for h in range(3)] for k in EVENT_KINDS}
    eps_all = {k: float(np.dot(s, eps[k])) for k in EVENT_KINDS}
    dmean_all = float(np.dot(s, dmean))
    days = [WEEKLY_RHYTHM[(cfg["startWeekday"] + d) % 7] for d in range(cfg["days"])]

    def by_hw(base: float, driver: str):
        if driver == "none":
            return [base] * 3
        if driver != "hardware":
            return None
        return [float(special.expit(special.logit(base) + cfg["outcomeStrength"] * (h - 1))) for h in range(3)]

    a = cfg["userActivityAlpha"]
    return {
        "hardwareShares": floats(s),
        "durationMeanMin": floats(dmean),
        "durationP95Min": [float(d.ppf(0.95)) for d in dur],
        "durationMeanOverall": dmean_all,
        "loadMeanSec": floats(lmean),
        "loadMeanOverall": float(np.dot(s, lmean)),
        "eventsPerSession": {k: floats(v) for k, v in eps.items()},
        "eventsPerSessionOverall": eps_all,
        "eventsPerMinuteOverall": {k: eps_all[k] / dmean_all for k in EVENT_KINDS},
        "crashOverall": float(np.dot(s, cfg["crashChance"])),
        "sessionsPerUser": cfg["sessions"] / cfg["users"],
        "topOnePercentShare": 0.01 ** (1 - 1 / a) if a > 1 else 1.0,
        "dayChance": floats(np.array(days) / sum(days)),
        "hourChance": floats(np.array(HOURLY_RHYTHM) / sum(HOURLY_RHYTHM)),
        "taskChanceByHardware": by_hw(cfg["taskChance"], cfg["taskDependsOn"]),
        "returnChanceByHardware": by_hw(cfg["returnChance"], cfg["returnDependsOn"]),
    }


def telemetry() -> dict:
    default = {
        "sessions": 5000, "users": 1000, "userActivityAlpha": 1.16, "hardwareShares": HARDWARE_SHARES,
        "days": 28, "startWeekday": 0, "deployDay": 14,
        "durationMedianMin": [10, 12, 15], "durationSigma": 0.8,
        "loadMedianSec": [8, 5, 3], "loadSigma": 0.4,
        "eventRatePerMin": {"interaction": [2, 2, 2], "teleport": [0.5, 0.5, 0.5], "error": [0.04, 0.02, 0.01], "stutter": [0.3, 0.1, 0.05]},
        "crashChance": CRASH_CHANCE, "taskChance": 0.4, "returnChance": 0.25,
        "taskDependsOn": "none", "returnDependsOn": "none", "outcomeStrength": 0.5,
    }
    other = {**default, "hardwareShares": [1, 1, 2], "days": 10, "startWeekday": 3, "durationMedianMin": [6, 9, 20],
             "durationSigma": 1.1, "loadMedianSec": [10, 4, 2.5], "loadSigma": 0.25, "userActivityAlpha": 2.5,
             "taskDependsOn": "hardware", "returnDependsOn": "duration", "outcomeStrength": 0.8,
             "eventRatePerMin": {**default["eventRatePerMin"], "error": [0.1, 0.05, 0.0]}}
    # udział najaktywniejszych na podanych liczbach (sortowanie, ⌈ułamek × n⌉ największych)
    counts = [5, 0, 12, 3, 3, 40, 1, 7, 2, 9, 0, 18]
    top = []
    for f in [0.01, 0.1, 0.25, 0.5, 1.0]:
        take = max(1, math.ceil(f * len(counts) - 1e-9))
        srt = sorted(counts)
        top.append({"fraction": f, "share": sum(srt[-take:]) / sum(srt)})
    pareto = [{"fraction": f, "alpha": a, "share": f ** (1 - 1 / a)} for f in [0.01, 0.1, 0.2] for a in [1.16, 1.5, 2.0, 3.0]]
    return {
        "configs": [{"config": c, "truth": telemetry_truth(c)} for c in [default, other]],
        "topUsersShare": {"counts": counts, "cases": top},
        "paretoTopShare": pareto,
    }


# ───────────────────────────── czasy klatek ─────────────────────────────

def frame_stats(x: np.ndarray) -> dict:
    n = len(x)
    worst = np.sort(x)[-math.ceil(n / 100):]
    p99 = float(np.percentile(x, 99))
    return {
        "frames": n, "totalMs": float(x.sum()), "meanFrameMs": float(x.mean()),
        "medianMs": float(np.percentile(x, 50)), "p95Ms": float(np.percentile(x, 95)), "p99Ms": p99,
        "fps": float(n / (x.sum() / 1000)), "fpsMeanOfInstant": float(np.mean(1000 / x)),
        "worstOnePercentMs": float(worst.mean()), "onePercentLowFps": float(1000 / worst.mean()), "fpsAtP99": 1000 / p99,
    }


def frames() -> dict:
    rng = np.random.default_rng(20261111)
    small = np.array([16.7, 16.9, 17.1, 50.0, 16.8, 16.6, 120.0, 17.0])
    big = 20 * np.exp(rng.normal(0, 0.1, 1500) - 0.005)
    big[rng.random(1500) < 0.01] += 100
    big = np.round(big, 4)
    # trzy odcinki: 120 s Tarasu (10 ms), 60 s Holu (12,5 ms), 60 s Areny (20 ms) — FPS 100, 80, 50
    seg_frames = np.concatenate([np.full(12000, 10.0), np.full(4800, 12.5), np.full(3000, 20.0)])
    seg_label = np.concatenate([np.zeros(12000), np.ones(4800), np.full(3000, 2)]).astype(int)
    per = []
    for k in range(3):
        f = seg_frames[seg_label == k]
        per.append({"frames": int(len(f)), "totalMs": float(f.sum()), "fps": float(len(f) / (f.sum() / 1000))})
    seg_small = {"frameMs": [10, 10, 30, 12, 50, 50, 50], "segment": [0, 0, 0, 1, 2, 2, 2]}
    fs = np.array(seg_small["frameMs"], float)
    lab = np.array(seg_small["segment"])
    per_small = [{"frames": int((lab == k).sum()), "totalMs": float(fs[lab == k].sum()), "fps": float((lab == k).sum() / (fs[lab == k].sum() / 1000))} for k in range(3)]

    def series_truth(hw, segments, jitter, q, stutter_ms):
        out = []
        for zone, sec in segments:
            base = zone_frame_ms(zone, hw)
            mean = base + q * stutter_ms
            out.append({"zone": zone, "seconds": sec, "baseMs": base, "medianSmoothMs": base * math.exp(-jitter ** 2 / 2),
                        "meanFrameMs": mean, "fps": 1000 / mean, "expectedFrames": sec * 1000 / mean})
        frames_total = sum(s["expectedFrames"] for s in out)
        return {"segments": out, "fpsOverall": frames_total / sum(s["seconds"] for s in out),
                "fpsMeanOfSegments": float(np.mean([s["fps"] for s in out]))}

    three = [("taras", 120), ("hol", 60), ("arena", 60)]
    return {
        "frameStats": [{"frameMs": floats(small), **frame_stats(small)}, {"frameMs": floats(big), **frame_stats(big)}],
        "fpsBySegment": [
            {"runs": [{"frameMs": 10.0, "count": 12000, "segment": 0}, {"frameMs": 12.5, "count": 4800, "segment": 1}, {"frameMs": 20.0, "count": 3000, "segment": 2}], "perSegment": per,
             "meanOfSegmentFps": float(np.mean([p["fps"] for p in per])), "overallFps": float(len(seg_frames) / (seg_frames.sum() / 1000))},
            {**seg_small, "perSegment": per_small, "meanOfSegmentFps": float(np.mean([p["fps"] for p in per_small])),
             "overallFps": float(len(fs) / (fs.sum() / 1000))},
        ],
        "frameSeriesTruth": [
            {"config": {"hardware": 1, "segments": [{"zone": "arena", "seconds": 60}], "jitter": 0.1, "autocorrelation": 0.9, "stutterChance": 0.01, "stutterMs": 100},
             "truth": series_truth(1, [("arena", 60)], 0.1, 0.01, 100)},
            {"config": {"hardware": 0, "segments": [{"zone": z, "seconds": s} for z, s in three], "jitter": 0.2, "autocorrelation": 0.5, "stutterChance": 0.0, "stutterMs": 100},
             "truth": series_truth(0, three, 0.2, 0.0, 100)},
            {"config": {"hardware": 2, "segments": [{"zone": "tunel", "seconds": 30}, {"zone": "warsztat", "seconds": 90}], "jitter": 0.05, "autocorrelation": 0.0, "stutterChance": 0.05, "stutterMs": 60},
             "truth": series_truth(2, [("tunel", 30), ("warsztat", 90)], 0.05, 0.05, 60)},
        ],
    }


# ───────────────────────────── próbki, mieszanki, pary ─────────────────────────────

def clustered() -> list[dict]:
    out = []
    for S, m, sd, icc in [(20, 50, 4, 0.5), (8, 50, 2, 0.9), (100, 1, 3, 0.3), (40, 10, 5, 0.0)]:
        n = S * m
        deff = 1 + (m - 1) * icc
        # błąd standardowy średniej z pełnej macierzy kowariancji (niezależnie od wzoru): wariancja = 1ᵀΣ1 / n²
        block = np.full((m, m), icc * sd * sd) + np.eye(m) * (1 - icc) * sd * sd
        var_mean = S * block.sum() / n ** 2
        out.append({"config": {"sessions": S, "samplesPerSession": m, "mean": 20, "totalSd": sd, "withinSessionCorrelation": icc},
                    "truth": {"designEffect": deff, "effectiveN": n / deff, "seMean": float(math.sqrt(var_mean)), "naiveSeMean": sd / math.sqrt(n)}})
    return out


def mixture() -> list[dict]:
    out = []
    for zone, w, sd in [("arena", 0.4, 2.0), ("hol", 0.25, 1.0), ("taras", 0.9, 0.5)]:
        m0, m2 = zone_frame_ms(zone, 0), zone_frame_ms(zone, 2)
        pdf = lambda x: w * stats.norm.pdf(x, m0, sd) + (1 - w) * stats.norm.pdf(x, m2, sd)
        lo, hi = min(m0, m2) - 12 * sd, max(m0, m2) + 12 * sd
        mean = integrate.quad(lambda x: x * pdf(x), lo, hi, points=[m0, m2], limit=200)[0]
        var = integrate.quad(lambda x: (x - mean) ** 2 * pdf(x), lo, hi, points=[m0, m2], limit=200)[0]
        xs = np.linspace(lo / 1.2, hi / 1.1, 13)
        out.append({"config": {"zone": zone, "weakShare": w, "sdMs": sd},
                    "mean": mean, "variance": var, "means": [m0, m2],
                    "points": [{"x": float(x), "density": float(pdf(x)), "cdf": float(w * stats.norm.cdf(x, m0, sd) + (1 - w) * stats.norm.cdf(x, m2, sd))} for x in xs]})
    return out


def pairs() -> list[dict]:
    rng = np.random.default_rng(7)
    out = []
    for shape, r, c in [("linear", 0.7, 1.0), ("linear", -0.3, 1.0), ("curvedIncreasing", 0.7, 1.0), ("curvedIncreasing", 0.9, 1.5), ("uShape", 0.9, 1.0), ("none", 0.7, 1.0)]:
        rr = 0.0 if shape == "none" else r
        if shape in ("none", "uShape"):
            truth = {"pearson": 0.0, "spearman": 0.0, "kendall": 0.0}
        else:
            truth = {"spearman": 6 / math.pi * math.asin(rr / 2), "kendall": 2 / math.pi * math.asin(rr),
                     "pearson": rr if shape == "linear" else c * rr / math.sqrt(math.expm1(c * c))}
        # sprawdzian wzorów na dużej próbie z numpy (ten sam przepis co w TS)
        n = 400_000
        zx, e = rng.standard_normal(n), rng.standard_normal(n)
        lat = rr * zx + math.sqrt(1 - rr * rr) * e
        if shape == "curvedIncreasing":
            y = 20 * np.exp(c * lat - c * c / 2)
        elif shape == "uShape":
            y = rr * (zx * zx - 1) / math.sqrt(2) + math.sqrt(1 - rr * rr) * e
        else:
            y = lat
        emp_p = stats.pearsonr(zx, y)[0]
        emp_s = stats.spearmanr(zx[:100_000], y[:100_000])[0]
        emp_k = stats.kendalltau(zx[:50_000], y[:50_000])[0]
        assert abs(emp_p - truth["pearson"]) < 0.02, (shape, r, emp_p, truth)
        assert abs(emp_s - truth["spearman"]) < 0.02, (shape, r, emp_s, truth)
        assert abs(emp_k - truth["kendall"]) < 0.02, (shape, r, emp_k, truth)
        out.append({"config": {"shape": shape, "strength": r, "curvature": c}, "truth": truth})
    return out


def anscombe() -> list[dict]:
    x123 = [10, 8, 13, 9, 11, 14, 6, 4, 12, 7, 5]
    sets = {
        "I": (x123, [8.04, 6.95, 7.58, 8.81, 8.33, 9.96, 7.24, 4.26, 10.84, 4.82, 5.68]),
        "II": (x123, [9.14, 8.14, 8.74, 8.77, 9.26, 8.10, 6.13, 3.10, 9.13, 7.26, 4.74]),
        "III": (x123, [7.46, 6.77, 12.74, 7.11, 7.81, 8.84, 6.08, 5.39, 8.15, 6.42, 5.73]),
        "IV": ([8, 8, 8, 8, 8, 8, 8, 19, 8, 8, 8], [6.58, 5.76, 7.71, 8.84, 8.47, 7.04, 5.25, 12.50, 5.56, 7.91, 6.89]),
    }
    out = []
    for name, (x, y) in sets.items():
        lr = stats.linregress(x, y)
        out.append({"name": name, "x": x, "y": y, "meanX": float(np.mean(x)), "meanY": float(np.mean(y)),
                    "varX": float(np.var(x, ddof=1)), "varY": float(np.var(y, ddof=1)),
                    "pearson": float(stats.pearsonr(x, y)[0]), "slope": float(lr.slope), "intercept": float(lr.intercept)})
    return out


def simpson() -> list[dict]:
    out = []
    for zone, wb, wa, d in [("arena", 0.2, 0.6, 1.0), ("arena", 0.2, 0.25, 1.0), ("hol", 0.5, 0.1, 0.5), ("warsztat", 0.3, 0.9, 2.0)]:
        w, s = zone_frame_ms(zone, 0), zone_frame_ms(zone, 2)
        before = wb * w + (1 - wb) * s
        after = wa * (w - d) + (1 - wa) * (s - d)
        out.append({"config": {"zone": zone, "weakShareBefore": wb, "weakShareAfter": wa, "improvementMs": d},
                    "truth": {"weak": [w, w - d], "strong": [s, s - d], "overallBefore": before, "overallAfter": after,
                              "overallDiff": after - before, "paradox": bool(d > 0 and after - before > 0), "shareShiftToReverse": d / (w - s)}})
    return out


def main() -> None:
    dump("telemetry.json", {
        "helpers": helpers(),
        "telemetry": telemetry(),
        "frames": frames(),
        "clustered": clustered(),
        "mixture": mixture(),
        "pairs": pairs(),
        "anscombe": anscombe(),
        "simpson": simpson(),
    })


if __name__ == "__main__":
    main()
