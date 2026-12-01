"""
Wartości wzorcowe dla tests/stats/special.test.ts i tests/stats/dist.test.ts (src/stats/special.ts, src/stats/dist.ts).

Uruchomienie (z katalogu projektu):   python tests/fixtures/generate_dist.py
Wymaga: numpy, scipy (sprawdzone z Python 3.13, numpy 2.2.5, scipy 1.18.1). Tworzy obok siebie plik dist.json.
Skrypt jest deterministyczny — ponowne uruchomienie daje ten sam plik.

Źródła prawdy:
  * scipy.special i scipy.stats — te same funkcje, których użytkownik użyje w Pythonie;
  * arytmetyka na dużych liczbach całkowitych (math.comb) dla logarytmu współczynnika dwumianowego;
  * mieszanki i elipsy: składane w numpy z funkcji scipy (scipy nie ma gotowej mieszanki).
JSON nie zna nieskończoności ani NaN — zapisujemy je jako napisy "Infinity", "-Infinity", "NaN".
"""
from __future__ import annotations

import json
import math
from pathlib import Path

import numpy as np
import scipy
from scipy import optimize, special, stats

try:  # mpmath (dołączany do sympy) — arytmetyka o 50 cyfrach; tam, gdzie scipy sam gubi cyfry
    import mpmath as mp

    mp.mp.dps = 50
except ImportError:  # pragma: no cover
    mp = None

OUT = Path(__file__).resolve().parent


def num(v) -> float | str:
    v = float(v)
    if math.isnan(v):
        return "NaN"
    if math.isinf(v):
        return "Infinity" if v > 0 else "-Infinity"
    return v


def nums(values) -> list:
    return [num(v) for v in np.asarray(values, dtype=float).ravel()]


# ───────────────────────────── funkcje specjalne ─────────────────────────────

def special_fixture() -> dict:
    gammaln_x = [1e-300, 1e-10, 1e-5, 0.01, 0.1, 0.3, 0.5, 0.75, 0.8, 0.9, 0.99, 0.999999, 1.0, 1.000001, 1.01, 1.1,
                 1.19, 1.21, 1.5, 1.79, 1.81, 1.9, 1.99, 2.0, 2.01, 2.1, 2.19, 2.21, 2.5, 3.0, 4.5, 7.25, 9.99, 10.0,
                 10.5, 25.0, 100.0, 171.5, 1000.0, 1e5, 1e10, 1e100, -0.5, -1.5, -2.5, -10.3, -100.7, -0.000001]
    gamma_x = [0.1, 0.5, 1.0, 1.5, 2.5, 5.0, 10.0, 20.0, 23.0, 24.0, 50.5, 170.0, -0.5, -1.5, -3.3]
    logfact_n = [0, 1, 2, 5, 10, 100, 1000, 1023, 1024, 10000, 1000000]
    choose_pairs = [(0, 0), (5, 2), (10, 5), (52, 5), (100, 3), (100, 50), (1000, 1), (1000, 29), (1000, 30), (1000, 500),
                    (2000, 1), (2000, 40), (2000, 1000), (10 ** 6, 1), (10 ** 6, 2), (10 ** 6, 31), (10 ** 6, 5000)]
    beta_pairs = [(0.5, 0.5), (1.0, 1.0), (2.0, 3.0), (0.1, 5.0), (5.0, 0.1), (9.9, 9.9), (10.0, 10.0), (10.0, 3.0),
                  (3.0, 10.0), (50.0, 200.0), (500.0, 500.0), (1e4, 2e4), (1e5, 3.0), (3.0, 1e5), (0.5, 1e6),
                  (1e6, 1e6), (1e-3, 1e-3)]

    # niepełna gamma: kształty × położenia (względem kształtu) + kilka bezwzględnych
    gammainc = []
    for a in [0.01, 0.1, 0.5, 1.0, 1.5, 3.0, 9.5, 10.0, 30.5, 100.0, 1000.0, 1e4, 1e5]:
        xs = sorted({a * m for m in [1e-3, 0.1, 0.5, 0.8, 0.9, 0.99, 1.0, 1.01, 1.1, 1.3, 2.0, 5.0, 20.0]}
                    | {a + k * math.sqrt(a) for k in [-6, -3, -1, 1, 3, 6] if a + k * math.sqrt(a) > 0}
                    | {0.001, 0.5, 2.0, 50.0})
        for x in xs:
            gammainc.append({"a": a, "x": x, "p": num(special.gammainc(a, x)), "q": num(special.gammaincc(a, x))})

    gammaincinv = []
    for a in [0.01, 0.1, 0.5, 1.0, 2.5, 10.0, 100.0, 1e4]:
        for p in [1e-20, 1e-8, 0.001, 0.05, 0.3, 0.5, 0.7, 0.95, 0.999]:
            gammaincinv.append({"a": a, "p": p, "x_p": num(special.gammaincinv(a, p)), "x_q": num(special.gammainccinv(a, p))})

    betainc = []
    for a, b in beta_pairs:
        for prob in [1e-12, 1e-6, 0.01, 0.2, 0.5, 0.8, 0.99, 1 - 1e-6]:
            x = float(stats.beta.ppf(prob, a, b))
            if not (0 < x < 1):
                continue
            betainc.append({"a": a, "b": b, "x": x, "lower": num(special.betainc(a, b, x)),
                            "upper": num(special.betaincc(a, b, x))})
        for x in [0.001, 0.3, 0.7, 0.999]:
            betainc.append({"a": a, "b": b, "x": x, "lower": num(special.betainc(a, b, x)),
                            "upper": num(special.betaincc(a, b, x))})

    betaincinv = []
    for a, b in beta_pairs:
        for p in [1e-12, 1e-4, 0.025, 0.3, 0.5, 0.7, 0.975, 0.9999]:
            betaincinv.append({"a": a, "b": b, "p": p, "x_p": num(special.betaincinv(a, b, p)),
                               "x_q": num(special.betainccinv(a, b, p))})

    erf_x = [-30.0, -6.0, -3.0, -2.0, -1.0, -0.5, -1e-10, 0.0, 1e-300, 1e-10, 1e-3, 0.1, 0.5, 1.0, 1.5, 1.99, 2.0, 2.01,
             2.49, 2.5, 3.0, 5.0, 10.0, 15.0, 20.0, 26.0]
    erfinv_y = [-0.999999, -0.9, -0.5, -0.4999, -0.1, -1e-12, 1e-300, 1e-12, 1e-5, 0.1, 0.3, 0.49, 0.5, 0.7, 0.9, 0.99,
                0.999999999]
    erfcinv_q = [1e-300, 1e-100, 1e-20, 1e-5, 0.01, 0.3, 0.5, 0.9999, 1.0, 1.0001, 1.5, 1.99, 2 - 1e-10]

    return {
        "gammaln": [{"x": x, "value": num(special.gammaln(x)),
                     "mp": num(mp.log(abs(mp.gamma(mp.mpf(x))))) if mp else None} for x in gammaln_x],
        "gamma": [{"x": x, "value": num(special.gamma(x))} for x in gamma_x],
        "logfactorial": [{"n": n, "value": num(special.gammaln(n + 1))} for n in logfact_n],
        "logchoose": [{"n": n, "k": k, "value": num(math.log(math.comb(n, k)) if math.comb(n, k) > 0 else 0.0)}
                      for n, k in choose_pairs],
        "betaln": [{"a": a, "b": b, "value": num(special.betaln(a, b)),
                    "mp": num(mp.loggamma(a) + mp.loggamma(b) - mp.loggamma(mp.mpf(a) + b)) if mp else None}
                   for a, b in beta_pairs],
        "gammainc": gammainc,
        "gammaincinv": gammaincinv,
        "betainc": betainc,
        "betaincinv": betaincinv,
        "erf": [{"x": x, "erf": num(special.erf(x)), "erfc": num(special.erfc(x))} for x in erf_x],
        "erfinv": [{"y": y, "value": num(special.erfinv(y))} for y in erfinv_y],
        "erfcinv": [{"q": q, "value": num(special.erfcinv(q))} for q in erfcinv_q],
    }


# ───────────────────────────── rozkłady ─────────────────────────────

PROBS = [1e-10, 1e-4, 0.01, 0.1, 0.25, 0.5, 0.75, 0.9, 0.99, 0.9999, 1 - 1e-10]
QUANTILE_PROBS = [1e-10, 1e-3, 0.025, 0.3, 0.5, 0.7, 0.975, 0.999]
# dla dyskretnych wybieramy p „nieokrągłe", żeby nie trafiać dokładnie w schodek dystrybuanty
DISCRETE_PROBS = [1e-6, 0.0123, 0.1, 0.3333, 0.5, 0.6789, 0.9, 0.987, 1 - 1e-6]


def mp_logdensity(dist: str, prm: dict, x: float):
    """log gęstości / szansy w 50 cyfrach (mpmath) — wzorzec tam, gdzie scipy liczy różnice wielkich ln Γ."""
    if mp is None:
        return None
    X = mp.mpf(x)
    lg = mp.loggamma
    if dist == "binomial":
        n, p = prm["n"], mp.mpf(prm["p"])
        if not (0 < prm["p"] < 1) or not (0 <= x <= n):
            return None
        return lg(n + 1) - lg(X + 1) - lg(n - X + 1) + X * mp.log(p) + (n - X) * mp.log(1 - p)
    if dist == "geometric":
        p = mp.mpf(prm["p"])
        if not (0 < prm["p"] < 1) or x < 1:
            return None
        return mp.log(p) + (X - 1) * mp.log(1 - p)
    if dist == "negativeBinomial":
        r, p = mp.mpf(prm["r"]), mp.mpf(prm["p"])
        if not (0 < prm["p"] < 1) or x < 0:
            return None
        return lg(X + r) - lg(r) - lg(X + 1) + r * mp.log(p) + X * mp.log(1 - p)
    if dist == "hypergeometric":
        N, K, n = prm["total"], prm["marked"], prm["draws"]
        if not (max(0, n - (N - K)) <= x <= min(n, K)):
            return None
        lc = lambda a, b: lg(a + 1) - lg(b + 1) - lg(a - b + 1)
        return lc(K, X) + lc(N - K, n - X) - lc(N, n)
    if dist == "poisson":
        mu = mp.mpf(prm["mean"])
        if x < 0:
            return None
        return X * mp.log(mu) - mu - lg(X + 1)
    if dist == "normal":
        z = (X - mp.mpf(prm["mean"])) / mp.mpf(prm["sd"])
        return -z * z / 2 - mp.log(mp.mpf(prm["sd"])) - mp.log(2 * mp.pi) / 2
    if dist == "exponential":
        rate = mp.mpf(prm["rate"])
        return mp.log(rate) - rate * X if x > 0 else None
    if dist in ("gamma", "erlang", "chiSquared"):
        if dist == "gamma":
            a, s = mp.mpf(prm["shape"]), mp.mpf(prm["scale"])
        elif dist == "erlang":
            a, s = mp.mpf(prm["k"]), mp.mpf(1 / prm["rate"])
        else:
            a, s = mp.mpf(prm["df"]) / 2, mp.mpf(2)
        if x <= 0:
            return None
        return (a - 1) * mp.log(X) - X / s - lg(a) - a * mp.log(s)
    if dist == "logNormal":
        mu, sg = mp.mpf(prm["mu"]), mp.mpf(prm["sigma"])
        if x <= 0:
            return None
        z = (mp.log(X) - mu) / sg
        return -z * z / 2 - mp.log(X * sg) - mp.log(2 * mp.pi) / 2
    if dist == "pareto":
        b, xm = mp.mpf(prm["shape"]), mp.mpf(prm["scale"])
        return mp.log(b) + b * mp.log(xm) - (b + 1) * mp.log(X) if x >= prm["scale"] else None
    if dist == "weibull":
        c, lam = mp.mpf(prm["shape"]), mp.mpf(prm["scale"])
        if x <= 0:
            return None
        return mp.log(c / lam) + (c - 1) * mp.log(X / lam) - (X / lam) ** c
    if dist == "beta":
        a, b = mp.mpf(prm["a"]), mp.mpf(prm["b"])
        if not (0 < x < 1):
            return None
        return (a - 1) * mp.log(X) + (b - 1) * mp.log(1 - X) - (lg(a) + lg(b) - lg(a + b))
    if dist == "studentT":
        v = mp.mpf(prm["df"])
        return lg((v + 1) / 2) - lg(v / 2) - mp.log(v * mp.pi) / 2 - (v + 1) / 2 * mp.log(1 + X * X / v)
    if dist == "fisherF":
        d1, d2 = mp.mpf(prm["d1"]), mp.mpf(prm["d2"])
        if x <= 0:
            return None
        return (d1 / 2) * mp.log(d1 / d2) + (d1 / 2 - 1) * mp.log(X) - ((d1 + d2) / 2) * mp.log(1 + d1 * X / d2)             - (lg(d1 / 2) + lg(d2 / 2) - lg((d1 + d2) / 2))
    return None


def mp_tails(dist: str, prm: dict, x: float):
    """(cdf, sf) w 50 cyfrach dla rozkładów opartych na niepełnej funkcji gamma; None dla pozostałych."""
    if mp is None:
        return None
    if dist == "pareto" and x >= prm["scale"]:
        upper = (mp.mpf(prm["scale"]) / mp.mpf(x)) ** mp.mpf(prm["shape"])
        return (1 - upper, upper)
    # rozkłady z niepełnej funkcji beta: tylko umiarkowane parametry (mpmath.betainc przy 1e4+ jest bardzo wolne)
    beta_args = None
    if dist == "beta" and 0 < x < 1 and max(prm["a"], prm["b"]) <= 1000:
        beta_args = (mp.mpf(prm["a"]), mp.mpf(prm["b"]), mp.mpf(x), False)
    elif dist == "fisherF" and x > 0 and max(prm["d1"], prm["d2"]) <= 1000:
        d1, d2, X = mp.mpf(prm["d1"]), mp.mpf(prm["d2"]), mp.mpf(x)
        beta_args = (d1 / 2, d2 / 2, d1 * X / (d1 * X + d2), False)
    elif dist == "studentT" and x != 0 and prm["df"] <= 1000:
        v, X = mp.mpf(prm["df"]), mp.mpf(x)
        beta_args = (v / 2, mp.mpf(1) / 2, v / (v + X * X), True)
    if beta_args is not None:
        a, b, u, is_t = beta_args
        lower = mp.betainc(a, b, 0, u, regularized=True)
        upper = mp.betainc(a, b, u, 1, regularized=True)
        if not is_t:
            return (lower, upper)
        tail = lower / 2  # szansa ogona |T| > |x|, podzielona na pół
        return (tail, 1 - tail) if x < 0 else (1 - tail, tail)
    if dist == "poisson" and x >= 0 and prm["mean"] > 0:
        a, y = mp.mpf(math.floor(x) + 1), mp.mpf(prm["mean"])
    elif dist in ("gamma", "erlang", "chiSquared") and x > 0:
        if dist == "gamma":
            a, y = mp.mpf(prm["shape"]), mp.mpf(x) / mp.mpf(prm["scale"])
        elif dist == "erlang":
            a, y = mp.mpf(prm["k"]), mp.mpf(x) / mp.mpf(1 / prm["rate"])
        else:
            a, y = mp.mpf(prm["df"]) / 2, mp.mpf(x) / 2
    else:
        return None
    try:
        lower = mp.gammainc(a, 0, y, regularized=True)
    except mp.libmp.NoConvergence:
        return None
    upper = 1 - lower  # 50 cyfr wystarcza: nasze punkty mają ogony ≥ 1e-12
    return (upper, lower) if dist == "poisson" else (lower, upper)


def with_mp(dist: str, params: dict, point: dict, x: float) -> dict:
    ld = mp_logdensity(dist, params, x)
    if ld is not None:
        point["mp_logdensity"] = num(ld)
        point["mp_density"] = num(mp.exp(ld))
    tails = mp_tails(dist, params, x)
    if tails is not None:
        point["mp_cdf"], point["mp_sf"] = num(tails[0]), num(tails[1])
    return point


def continuous_entry(name: str, params: dict, frozen) -> dict:
    xs = sorted({float(frozen.ppf(p)) for p in PROBS} | set(getattr(frozen, "_extra_x", [])))
    xs = [x for x in xs if math.isfinite(x)]
    mean, var = frozen.stats(moments="mv")
    return {
        "dist": name, "params": params,
        "mean": num(mean), "variance": num(var),
        "points": [with_mp(name, params, {"x": x, "pdf": num(frozen.pdf(x)), "logpdf": num(frozen.logpdf(x)),
                                          "cdf": num(frozen.cdf(x)), "sf": num(frozen.sf(x))}, x) for x in xs],
        "quantiles": [{"p": p, "ppf": num(frozen.ppf(p)), "isf": num(frozen.isf(p))} for p in QUANTILE_PROBS],
    }


def discrete_entry(name: str, params: dict, frozen, max_points: int = 40) -> dict:
    lo = frozen.ppf(1e-9)
    hi = frozen.ppf(1 - 1e-9)
    support_lo, support_hi = frozen.support()
    lo = max(lo, support_lo)
    hi = min(hi, support_hi)
    ks = np.arange(int(lo), int(hi) + 1)
    if len(ks) > max_points:
        ks = np.unique(np.round(np.linspace(lo, hi, max_points)).astype(int))
    extra = [int(support_lo) - 1, int(support_lo)]
    if math.isfinite(support_hi):
        extra += [int(support_hi), int(support_hi) + 1]
    ks = sorted(set(int(k) for k in ks) | set(extra))
    mean, var = frozen.stats(moments="mv")
    return {
        "dist": name, "params": params,
        "mean": num(mean), "variance": num(var),
        "points": [with_mp(name, params, {"k": k, "pmf": num(frozen.pmf(k)), "logpmf": num(frozen.logpmf(k)),
                                          "cdf": num(frozen.cdf(k)), "sf": num(frozen.sf(k))}, k) for k in ks],
        "quantiles": [{"p": p, "ppf": num(frozen.ppf(p)), "isf": num(frozen.isf(p))} for p in DISCRETE_PROBS],
    }


def distributions_fixture() -> list:
    out = []
    # dyskretne
    for p in [0.3, 0.0, 1.0, 0.999]:
        out.append(discrete_entry("bernoulli", {"p": p}, stats.bernoulli(p)))
    for n, p in [(20, 0.3), (1, 0.5), (100, 0.01), (1000, 0.5), (10 ** 6, 0.3), (50, 0.999), (10, 0.0), (10, 1.0), (0, 0.4)]:
        out.append(discrete_entry("binomial", {"n": n, "p": p}, stats.binom(n, p)))
    for p in [0.2, 0.001, 0.9, 1.0]:
        out.append(discrete_entry("geometric", {"p": p}, stats.geom(p)))
    for r, p in [(3, 0.4), (0.5, 0.1), (50, 0.8), (2.5, 0.999), (1000, 0.01), (1, 0.2)]:
        out.append(discrete_entry("negativeBinomial", {"r": r, "p": p}, stats.nbinom(r, p)))
    for total, marked, draws in [(200, 30, 20), (10, 3, 5), (1000, 600, 300), (100000, 30000, 2000), (50, 0, 10),
                                 (50, 50, 10), (20, 7, 20), (500, 250, 499)]:
        out.append(discrete_entry("hypergeometric", {"total": total, "marked": marked, "draws": draws},
                                  stats.hypergeom(total, marked, draws)))
    for mu in [4.0, 0.01, 30.0, 1000.0, 1e6]:
        out.append(discrete_entry("poisson", {"mean": mu}, stats.poisson(mu)))
    for lo, hi in [(1, 6), (-5, 5), (0, 0)]:
        out.append(discrete_entry("discreteUniform", {"min": lo, "max": hi}, stats.randint(lo, hi + 1)))

    # ciągłe
    for lo, hi in [(0.0, 1.0), (-2.0, 5.0)]:
        out.append(continuous_entry("uniform", {"min": lo, "max": hi}, stats.uniform(loc=lo, scale=hi - lo)))
    for mu, sd in [(0.0, 1.0), (16.7, 2.4), (-1000.0, 0.001)]:
        out.append(continuous_entry("normal", {"mean": mu, "sd": sd}, stats.norm(mu, sd)))
    for rate in [1.0, 0.5, 1000.0]:
        out.append(continuous_entry("exponential", {"rate": rate}, stats.expon(scale=1 / rate)))
    for shape, scale in [(3.0, 2.0), (0.1, 1.0), (0.5, 3.0), (100.0, 0.1), (1e4, 1.0), (1.0, 2.0)]:
        out.append(continuous_entry("gamma", {"shape": shape, "scale": scale}, stats.gamma(shape, scale=scale)))
    for k, rate in [(3, 2.0), (1, 0.5), (20, 0.1)]:
        out.append(continuous_entry("erlang", {"k": k, "rate": rate}, stats.erlang(k, scale=1 / rate)))
    for mu, sigma in [(2.6, 0.9), (0.0, 1.0), (-1.0, 0.1), (5.0, 2.5)]:
        out.append(continuous_entry("logNormal", {"mu": mu, "sigma": sigma}, stats.lognorm(sigma, scale=math.exp(mu))))
    for shape, scale in [(1.5, 1.0), (0.8, 2.0), (3.0, 10.0), (2.0, 1.0)]:
        out.append(continuous_entry("pareto", {"shape": shape, "scale": scale}, stats.pareto(shape, scale=scale)))
    for shape, scale in [(1.5, 10.0), (0.5, 1.0), (1.0, 2.0), (5.0, 3.0)]:
        out.append(continuous_entry("weibull", {"shape": shape, "scale": scale}, stats.weibull_min(shape, scale=scale)))
    for a, b in [(2.0, 8.0), (0.5, 0.5), (1.0, 1.0), (0.1, 0.1), (50.0, 200.0), (1e4, 3e4), (3.0, 1e5), (1.0, 3.0),
                 (2.5, 1.0)]:
        out.append(continuous_entry("beta", {"a": a, "b": b}, stats.beta(a, b)))
    for df in [1.0, 2.0, 2.5, 5.0, 30.0, 0.5, 1e6]:
        out.append(continuous_entry("studentT", {"df": df}, stats.t(df)))
    for df in [1.0, 2.0, 4.0, 10.5, 100.0, 1e4, 0.5]:
        out.append(continuous_entry("chiSquared", {"df": df}, stats.chi2(df)))
    for d1, d2 in [(5.0, 20.0), (1.0, 1.0), (2.0, 3.0), (10.0, 4.5), (100.0, 1000.0), (1.0, 1e5), (0.5, 7.0), (3.0, 4.0)]:
        out.append(continuous_entry("fisherF", {"d1": d1, "d2": d2}, stats.f(d1, d2)))
    return out


# ───────────────────────────── mieszanki, wielomianowy, wielowymiarowy ─────────────────────────────

def mixture_fixture() -> dict:
    # ciągła: sprzęt mocny i słaby
    comps = [stats.norm(12, 2), stats.norm(25, 4)]
    w = np.array([0.6, 0.4])
    xs = [0.0, 5.0, 10.0, 12.0, 15.0, 18.0, 20.0, 25.0, 30.0, 40.0, 60.0]
    mean = float(sum(wi * c.mean() for wi, c in zip(w, comps)))
    var = float(sum(wi * (c.var() + (c.mean() - mean) ** 2) for wi, c in zip(w, comps)))

    def cdf(x):
        return float(sum(wi * c.cdf(x) for wi, c in zip(w, comps)))

    def sf(x):
        return float(sum(wi * c.sf(x) for wi, c in zip(w, comps)))

    quantiles = []
    for p in [1e-6, 0.01, 0.25, 0.5, 0.6, 0.75, 0.99, 1 - 1e-6]:
        ppf = optimize.brentq(lambda x: cdf(x) - p, -100, 200, xtol=1e-14, rtol=1e-15)
        isf = optimize.brentq(lambda x: sf(x) - p, -100, 200, xtol=1e-14, rtol=1e-15)
        quantiles.append({"p": p, "ppf": ppf, "isf": isf})
    continuous = {
        "components": [{"mean": 12.0, "sd": 2.0}, {"mean": 25.0, "sd": 4.0}], "weights": [0.6, 0.4],
        "mean": mean, "variance": var,
        "points": [{"x": x,
                    "pdf": float(sum(wi * c.pdf(x) for wi, c in zip(w, comps))),
                    "cdf": cdf(x), "sf": sf(x),
                    "responsibilities": nums([wi * c.pdf(x) for wi, c in zip(w, comps)] /
                                             sum(wi * c.pdf(x) for wi, c in zip(w, comps)))}
                   for x in xs],
        "quantiles": quantiles,
    }
    # dyskretna: dwie grupy użytkowników o różnym tempie błędów
    dcomps = [stats.poisson(2), stats.poisson(10)]
    dw = np.array([0.3, 0.7])
    ks = list(range(0, 31))
    dmean = float(sum(wi * c.mean() for wi, c in zip(dw, dcomps)))
    dvar = float(sum(wi * (c.var() + (c.mean() - dmean) ** 2) for wi, c in zip(dw, dcomps)))
    dcdf = lambda k: float(sum(wi * c.cdf(k) for wi, c in zip(dw, dcomps)))
    dquant = []
    for p in DISCRETE_PROBS:
        k = 0
        while dcdf(k) < p:
            k += 1
        dquant.append({"p": p, "ppf": k})
    discrete = {
        "components": [{"mean": 2.0}, {"mean": 10.0}], "weights": [0.3, 0.7],
        "mean": dmean, "variance": dvar,
        "points": [{"k": k, "pmf": float(sum(wi * c.pmf(k) for wi, c in zip(dw, dcomps))), "cdf": dcdf(k),
                    "sf": float(sum(wi * c.sf(k) for wi, c in zip(dw, dcomps)))} for k in ks],
        "quantiles": dquant,
    }
    return {"continuous": continuous, "discrete": discrete}


def multinomial_fixture() -> list:
    cases = []
    for n, p, counts_list in [
        (10, [0.1, 0.2, 0.3, 0.4], [[1, 2, 3, 4], [0, 0, 0, 10], [10, 0, 0, 0], [2, 2, 3, 3], [1, 1, 1, 1]]),
        (200, [0.25, 0.2, 0.15, 0.15, 0.15, 0.1], [[50, 40, 30, 30, 30, 20], [60, 35, 25, 30, 30, 20], [200, 0, 0, 0, 0, 0]]),
        (5, [0.5, 0.0, 0.5], [[2, 0, 3], [2, 1, 2]]),
    ]:
        for counts in counts_list:
            cases.append({"n": n, "p": p, "counts": counts,
                          "pmf": num(stats.multinomial.pmf(counts, n, p)) if sum(counts) == n else 0.0,
                          "logpmf": num(stats.multinomial.logpmf(counts, n, p)) if sum(counts) == n else "-Infinity"})
    return cases


def mvn_fixture() -> list:
    cases = []
    for mean, cov, points in [
        ([1.0, 2.0], [[4.0, 1.2], [1.2, 1.0]], [[1.0, 2.0], [0.0, 0.0], [3.0, 3.5], [-2.0, 4.0], [10.0, -5.0]]),
        ([0.0, 1.0, -1.0], [[2.0, 0.3, -0.4], [0.3, 1.0, 0.2], [-0.4, 0.2, 0.5]],
         [[0.0, 1.0, -1.0], [1.0, 1.0, 1.0], [-2.0, 0.5, -1.5], [3.0, -2.0, 0.0]]),
        ([5.0, -3.0], [[1.0, 0.0], [0.0, 9.0]], [[5.0, -3.0], [6.0, 0.0]]),
    ]:
        m = np.array(mean)
        c = np.array(cov)
        frozen = stats.multivariate_normal(m, c)
        inv = np.linalg.inv(c)
        values, vectors = np.linalg.eigh(c)
        order = np.argsort(values)[::-1]
        dim = len(mean)
        cases.append({
            "mean": mean, "cov": cov,
            "cholesky": [nums(row) for row in np.linalg.cholesky(c)],
            "eigenvalues": nums(values[order]),
            "eigenvectors": [nums(vectors[:, i]) for i in order],
            "radius95": float(math.sqrt(stats.chi2.ppf(0.95, dim))),
            "radius50": float(math.sqrt(stats.chi2.ppf(0.5, dim))),
            "points": [{"x": pt, "pdf": num(frozen.pdf(pt)), "logpdf": num(frozen.logpdf(pt)),
                        "mahalanobis2": float((np.array(pt) - m) @ inv @ (np.array(pt) - m))} for pt in points],
        })
    return cases


def dump() -> None:
    data = {
        "_info": {"generator": "tests/fixtures/generate_dist.py", "numpy": np.__version__, "scipy": scipy.__version__},
        "special": special_fixture(),
        "distributions": distributions_fixture(),
        "mixture": mixture_fixture(),
        "multinomial": multinomial_fixture(),
        "mvn": mvn_fixture(),
    }
    path = OUT / "dist.json"
    path.write_text(json.dumps(data, indent=0, ensure_ascii=False, allow_nan=False) + "\n", encoding="utf-8")
    print(f"zapisano {path.name}: {path.stat().st_size} bajtów")


if __name__ == "__main__":
    dump()
