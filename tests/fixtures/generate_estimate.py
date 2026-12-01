"""
Wartości wzorcowe dla src/stats/estimate.ts (część 6 planu: estymacja).

Uruchomienie (z katalogu projektu):   python tests/fixtures/generate_estimate.py
Wymaga: numpy, scipy (sprawdzone z Python 3.13.5, numpy 2.2.5, scipy 1.18.1). statsmodels NIE jest potrzebny
(w środowisku go nie ma): przedziały, których scipy nie liczy (Wald, Newcombe, Garwood, Howe, Natrella,
metoda delta, metoda momentów), są liczone ze wzorów na funkcjach scipy.stats / scipy.special.
Tworzy obok siebie plik estimate.json. Skrypt jest deterministyczny (stałe ziarna).
"""
from __future__ import annotations

import json
import math
from pathlib import Path

import numpy as np
import scipy
from scipy import special, stats

OUT = Path(__file__).resolve().parent


def num(v):
    v = float(v)
    if math.isnan(v):
        return "NaN"
    if math.isinf(v):
        return "Infinity" if v > 0 else "-Infinity"
    return v


def floats(a) -> list:
    return [num(v) for v in np.asarray(a, dtype=float).ravel()]


LEVELS = [0.8, 0.9, 0.95, 0.99]


def samples(rng) -> dict:
    return {
        "tiny": [16.2, 17.9],
        "small": [41.0, 38.5, 44.2, 39.9, 47.4],
        "frame_times": np.round(rng.normal(16.7, 2.4, 40), 2).tolist(),
        "long_tail": np.round(rng.lognormal(2.6, 0.9, 120), 3).tolist(),
        "big": np.round(rng.normal(100, 15, 1000), 3).tolist(),
    }


# ───────────────────────────── średnia, predykcja, tolerancja ─────────────────────────────

def mean_fixture(data) -> dict:
    out = {}
    for name, values in data.items():
        x = np.asarray(values, float)
        n = len(x)
        m = x.mean()
        s = x.std(ddof=1)
        sem = stats.sem(x)
        entry = {"values": floats(x), "sem": float(sem), "mean_ci": [], "prediction": [], "tolerance": [], "upper_tolerance": []}
        for level in LEVELS:
            lo, hi = stats.t.interval(level, n - 1, loc=m, scale=sem)
            entry["mean_ci"].append({"level": level, "lower": float(lo), "upper": float(hi),
                                     "critical": float(stats.t.ppf((1 + level) / 2, n - 1))})
            half = stats.t.ppf((1 + level) / 2, n - 1) * s * math.sqrt(1 + 1 / n)
            entry["prediction"].append({"level": level, "lower": float(m - half), "upper": float(m + half)})
        for coverage, conf in [(0.9, 0.95), (0.95, 0.95), (0.99, 0.95), (0.95, 0.99), (0.9, 0.9)]:
            z = stats.norm.ppf((1 + coverage) / 2)
            chi = stats.chi2.ppf(1 - conf, n - 1)
            k = math.sqrt((n - 1) * (1 + 1 / n) * z * z / chi)
            entry["tolerance"].append({"coverage": coverage, "level": conf, "k": k, "lower": m - k * s, "upper": m + k * s})
            # jednostronna granica tolerancji: dokładny mnożnik z niecentralnego rozkładu t
            zp = stats.norm.ppf(coverage)
            k_exact = stats.nct.ppf(conf, n - 1, zp * math.sqrt(n)) / math.sqrt(n)
            entry["upper_tolerance"].append({"coverage": coverage, "level": conf, "k": float(k_exact), "upper": float(m + k_exact * s)})
        out[name] = entry
    return out


# ───────────────────────────── odsetki ─────────────────────────────

def proportion_fixture() -> list:
    out = []
    for k, n in [(0, 1), (1, 1), (0, 10), (3, 10), (10, 10), (3, 200), (0, 400), (1, 400), (50, 100), (999, 1000),
                 (18, 60), (7, 25000), (5000, 10000)]:
        res = stats.binomtest(k, n)
        for level in [0.9, 0.95, 0.99]:
            z = stats.norm.ppf((1 + level) / 2)
            p = k / n
            se = math.sqrt(p * (1 - p) / n)
            wi = res.proportion_ci(level, method="wilson")
            ex = res.proportion_ci(level, method="exact")
            out.append({"k": k, "n": n, "level": level, "se": se,
                        "wald": [p - z * se, p + z * se],
                        "wilson": [float(wi.low), float(wi.high)],
                        "exact": [float(ex.low), float(ex.high)]})
    return out


def wilson(k, n, level):
    ci = stats.binomtest(k, n).proportion_ci(level, method="wilson")
    return float(ci.low), float(ci.high)


def diff_proportions_fixture() -> list:
    out = []
    for ka, na, kb, nb in [(30, 200, 18, 210), (3, 200, 9, 180), (0, 50, 4, 60), (45, 50, 50, 50), (120, 1000, 150, 1000)]:
        for level in [0.9, 0.95]:
            pa, pb = ka / na, kb / nb
            z = stats.norm.ppf((1 + level) / 2)
            se = math.sqrt(pa * (1 - pa) / na + pb * (1 - pb) / nb)
            la, ua = wilson(ka, na, level)
            lb, ub = wilson(kb, nb, level)
            d = pb - pa
            out.append({"ka": ka, "na": na, "kb": kb, "nb": nb, "level": level, "se": se,
                        "wald": [d - z * se, d + z * se],
                        "newcombe": [d - math.sqrt((pb - lb) ** 2 + (ua - pa) ** 2),
                                     d + math.sqrt((ub - pb) ** 2 + (pa - la) ** 2)]})
    return out


def rate_fixture() -> list:
    out = []
    for events, exposure in [(0, 1), (0, 120.5), (1, 10), (3, 200), (17, 48.0), (250, 1000), (5000, 3.5)]:
        for level in [0.9, 0.95, 0.99]:
            a = 1 - level
            lo = 0.0 if events == 0 else stats.chi2.ppf(a / 2, 2 * events) / 2 / exposure
            hi = stats.chi2.ppf(1 - a / 2, 2 * events + 2) / 2 / exposure
            out.append({"events": events, "exposure": exposure, "level": level, "lower": float(lo), "upper": float(hi)})
    return out


# ───────────────────────────── różnica średnich (Welch) ─────────────────────────────

def welch_fixture(rng) -> list:
    pairs = [
        ([1, 2, 3, 4.0], [2, 4, 6, 9, 10.0]),
        (np.round(rng.normal(18.5, 2.5, 30), 2), np.round(rng.normal(17.6, 1.2, 45), 2)),
        (np.round(rng.lognormal(2.5, 0.8, 60), 3), np.round(rng.lognormal(2.4, 0.8, 25), 3)),
    ]
    out = []
    for a, b in pairs:
        a = np.asarray(a, float)
        b = np.asarray(b, float)
        res = stats.ttest_ind(b, a, equal_var=False)
        entry = {"a": floats(a), "b": floats(b), "df": float(res.df),
                 "se": float(math.sqrt(a.var(ddof=1) / len(a) + b.var(ddof=1) / len(b))), "ci": []}
        for level in LEVELS:
            ci = res.confidence_interval(level)
            entry["ci"].append({"level": level, "lower": float(ci.low), "upper": float(ci.high)})
        out.append(entry)
    return out


# ───────────────────────────── percentyle ─────────────────────────────

def quantile_fixture(rng) -> list:
    out = []
    for n in [5, 10, 20, 50, 100, 300]:
        x = np.round(rng.lognormal(2.8, 0.5, n), 4)
        x = np.unique(x)  # bez remisów: miejsce w szeregu jednoznacznie wynika z wartości
        while len(x) < n:
            x = np.unique(np.concatenate([x, np.round(rng.lognormal(2.8, 0.5, n - len(x)), 4)]))
        rng.shuffle(x)
        s = np.sort(x)
        for p in [0.05, 0.1, 0.25, 0.5, 0.9, 0.95, 0.99]:
            for level in [0.9, 0.95]:
                ci = stats.quantile_test(x, q=float(np.median(x)), p=p).confidence_interval(level)
                lo, hi = float(ci.low), float(ci.high)
                lr = int(np.searchsorted(s, lo)) + 1 if not math.isnan(lo) else None
                ur = int(np.searchsorted(s, hi)) + 1 if not math.isnan(hi) else None
                cov = (stats.binom.cdf(ur - 1, n, p) - stats.binom.cdf(lr - 1, n, p)) if lr and ur else None
                out.append({"values": floats(x), "p": p, "level": level, "lower": num(lo), "upper": num(hi),
                            "lower_rank": lr, "upper_rank": ur, "coverage": cov,
                            "estimate": float(np.percentile(x, p * 100))})
    return out


# ───────────────────────────── bootstrap ─────────────────────────────

def bootstrap_fixture(rng, data) -> dict:
    # przedział z GOTOWEGO rozkładu: deterministyczny
    dist = np.round(rng.normal(10, 2, 999), 4)
    estimate = 10.4
    intervals = []
    for level in [0.8, 0.9, 0.95, 0.99]:
        a = 1 - level
        lo, hi = np.percentile(dist, [a / 2 * 100, (1 - a / 2) * 100])
        intervals.append({"level": level, "percentile": [float(lo), float(hi)], "basic": [2 * estimate - hi, 2 * estimate - lo]})
    # scipy.stats.bootstrap — inne losowania niż nasz generator; porównujemy w granicach błędu Monte Carlo
    x = np.asarray(data["long_tail"], float)
    reference = {"values": floats(x)}
    for stat_name, fn in [("mean", np.mean), ("median", np.median)]:
        for method in ["percentile", "basic"]:
            res = stats.bootstrap((x,), fn, n_resamples=40000, method=method, confidence_level=0.95,
                                  rng=np.random.default_rng(5), vectorized=True)
            reference[f"{stat_name}_{method}"] = {"lower": float(res.confidence_interval.low),
                                                  "upper": float(res.confidence_interval.high),
                                                  "se": float(res.standard_error)}
    return {"distribution": floats(dist), "estimate": estimate, "intervals": intervals, "scipy": reference}


# ───────────────────────────── iloraz: metoda delta ─────────────────────────────

def ratio_fixture(rng) -> list:
    out = []
    for users in [15, 80, 400]:
        sessions = rng.integers(1, 30, users).astype(float)
        events = rng.poisson(0.4 * sessions * rng.gamma(2.0, 0.5, users)).astype(float)
        mx, my = events.mean(), sessions.mean()
        c = np.cov(events, sessions, ddof=1)
        var_r = (c[0, 0] / my ** 2 - 2 * mx * c[0, 1] / my ** 3 + mx ** 2 * c[1, 1] / my ** 4) / users
        se = math.sqrt(var_r)
        r = mx / my
        entry = {"numerators": floats(events), "denominators": floats(sessions), "ratio": float(r), "se": se, "ci": []}
        for level in [0.9, 0.95]:
            z = stats.norm.ppf((1 + level) / 2)
            entry["ci"].append({"level": level, "lower": r - z * se, "upper": r + z * se})
        out.append(entry)
    return out


# ───────────────────────────── największa wiarygodność, momenty, Bayes ─────────────────────────────

def likelihood_fixture(rng) -> dict:
    bern = (rng.random(50) < 0.3).astype(int)
    counts = rng.poisson(2.7, 60)
    waits = np.round(rng.exponential(4.0, 45), 4)
    normal = np.round(rng.normal(16.7, 2.4, 70), 3)
    lognormal = np.round(rng.lognormal(2.6, 0.7, 90), 4)
    norm_fit = stats.norm.fit(normal)
    exp_fit = stats.expon.fit(waits, floc=0)
    ln_fit = stats.lognorm.fit(lognormal, floc=0)
    return {
        "bernoulli": {"values": [int(v) for v in bern], "p_hat": float(bern.mean()),
                      "loglik": [{"p": p, "value": num(stats.bernoulli.logpmf(bern, p).sum())} for p in [0.0, 0.1, 0.3, float(bern.mean()), 0.9, 1.0]]},
        "poisson": {"values": [int(v) for v in counts], "rate_hat": float(counts.mean()),
                    "loglik": [{"rate": r, "value": float(stats.poisson.logpmf(counts, r).sum())} for r in [0.5, 2.0, float(counts.mean()), 5.0]]},
        "exponential": {"values": floats(waits), "scale_hat": float(exp_fit[1]),
                        "loglik": [{"rate": r, "value": float(stats.expon.logpdf(waits, scale=1 / r).sum())} for r in [0.1, 0.25, 1 / float(waits.mean()), 1.0]]},
        "normal": {"values": floats(normal), "mean_hat": float(norm_fit[0]), "sd_hat": float(norm_fit[1]),
                   "loglik": [{"mean": m, "sd": s, "value": float(stats.norm.logpdf(normal, m, s).sum())}
                              for m, s in [(16.0, 2.0), (16.7, 2.4), (float(norm_fit[0]), float(norm_fit[1])), (20.0, 5.0)]]},
        "lognormal": {"values": floats(lognormal), "sigma_hat": float(ln_fit[0]), "scale_hat": float(ln_fit[2]),
                      "loglik": [{"mu": mu, "sigma": s, "value": float(stats.lognorm.logpdf(lognormal, s=s, scale=math.exp(mu)).sum())}
                                 for mu, s in [(2.0, 1.0), (2.6, 0.7), (math.log(float(ln_fit[2])), float(ln_fit[0]))]]},
    }


def moments_fixture(rng) -> dict:
    g = np.round(rng.gamma(3.0, 2.0, 200), 4)
    b = np.round(rng.beta(2.0, 5.0, 150), 5)
    mg, vg = g.mean(), g.var(ddof=0)
    mb, vb = b.mean(), b.var(ddof=0)
    common = mb * (1 - mb) / vb - 1
    return {"gamma": {"values": floats(g), "shape": mg * mg / vg, "scale": vg / mg},
            "beta": {"values": floats(b), "alpha": mb * common, "beta": (1 - mb) * common}}


def bayes_fixture() -> list:
    out = []
    for a, b, k, f in [(1, 1, 3, 197), (2, 98, 3, 197), (20, 980, 3, 197), (1, 1, 0, 10), (0.5, 0.5, 12, 30), (1, 1, 60, 40)]:
        pa, pb = a + k, b + f
        for level in [0.9, 0.95]:
            lo, hi = stats.beta.interval(level, pa, pb)
            out.append({"prior": [a, b], "successes": k, "failures": f, "level": level,
                        "alpha": pa, "beta": pb, "mean": float(stats.beta.mean(pa, pb)), "sd": float(stats.beta.std(pa, pb)),
                        "mode": (pa - 1) / (pa + pb - 2) if pa > 1 and pb > 1 else "NaN",
                        "lower": float(lo), "upper": float(hi)})
    return out


# ───────────────────────────── funkcje rozkładów (prywatne pomocniki) ─────────────────────────────

def distributions_fixture() -> dict:
    ps = [1e-10, 1e-5, 0.001, 0.005, 0.025, 0.05, 0.1, 0.3, 0.5, 0.7, 0.9, 0.95, 0.975, 0.995, 0.999, 0.99999]
    dfs = [1, 2, 3, 4.5, 9, 29, 100, 1000]
    return {
        "normal_quantile": [{"p": p, "value": float(stats.norm.ppf(p))} for p in ps],
        "t_quantile": [{"p": p, "df": d, "value": float(stats.t.ppf(p, d))} for p in ps[2:-1] for d in dfs],
        "t_cdf": [{"t": t, "df": d, "value": float(stats.t.cdf(t, d))} for t in [-30, -4, -2.1, -0.5, 0, 0.3, 1.7, 2.5, 6] for d in dfs],
        "chi2_quantile": [{"p": p, "k": k, "value": float(stats.chi2.ppf(p, k))} for p in ps[1:] for k in [1, 2, 3, 6, 19, 99, 1000, 10002]],
        "beta_quantile": [{"p": p, "a": a, "b": b, "value": float(stats.beta.ppf(p, a, b))}
                          for p in [0.005, 0.025, 0.05, 0.5, 0.95, 0.975, 0.995]
                          for a, b in [(0.5, 0.5), (1, 1), (1, 400), (4, 197), (2, 8), (60, 41), (7, 24994), (999, 2)]],
        "ln_gamma": [{"x": x, "value": float(special.gammaln(x))} for x in [0.1, 0.5, 1, 1.5, 2, 3, 7.25, 10, 101, 1001, 25001]],
        "reg_beta": [{"x": x, "a": a, "b": b, "value": float(special.betainc(a, b, x))}
                     for x in [0.001, 0.1, 0.35, 0.5, 0.9, 0.999] for a, b in [(0.5, 0.5), (2, 3), (30, 70), (0.5, 12)]],
        "reg_gamma": [{"x": x, "a": a, "lower": float(special.gammainc(a, x)), "upper": float(special.gammaincc(a, x))}
                      for x in [0.01, 0.5, 1, 3, 10, 40] for a in [0.5, 1, 2.5, 10, 30]],
    }


if __name__ == "__main__":
    rng = np.random.default_rng(20261112)
    data = samples(rng)
    fixture = {
        "_info": {"generator": "tests/fixtures/generate_estimate.py", "numpy": np.__version__, "scipy": scipy.__version__},
        "means": mean_fixture(data),
        "proportions": proportion_fixture(),
        "diff_proportions": diff_proportions_fixture(),
        "rates": rate_fixture(),
        "welch": welch_fixture(rng),
        "quantiles": quantile_fixture(rng),
        "bootstrap": bootstrap_fixture(rng, data),
        "ratios": ratio_fixture(rng),
        "likelihood": likelihood_fixture(rng),
        "moments": moments_fixture(rng),
        "bayes": bayes_fixture(),
        "distributions": distributions_fixture(),
    }
    path = OUT / "estimate.json"
    path.write_text(json.dumps(fixture, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"zapisano {path.name}: {path.stat().st_size} bajtów")
