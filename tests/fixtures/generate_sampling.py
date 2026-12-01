"""
Wartości wzorcowe dla src/stats/sampling.ts (część 5 planu: próbkowanie).

Uruchomienie (z katalogu projektu):   python tests/fixtures/generate_sampling.py
Wymaga: numpy, scipy (sprawdzone z Python 3.13, numpy 2.2.5, scipy 1.18.1). statsmodels NIE jest potrzebny:
wzory z teorii próbkowania (Cochran, Horvitz–Thompson, Hájek, Kish, ICC z ANOVA, liczebności) liczymy tu
niezależnie na numpy, a kwantyle i testy bierzemy ze scipy.stats.
Tworzy obok siebie plik sampling.json. Skrypt jest deterministyczny (stałe ziarna).
"""
from __future__ import annotations

import json
import math
from pathlib import Path

import numpy as np
from scipy import stats

OUT = Path(__file__).resolve().parent
rng = np.random.default_rng(20261115)


def fl(a):
    return [float(v) for v in np.asarray(a, dtype=float).ravel()]


# ── prosta próba losowa ──
fpc = [{"n": n, "N": N, "factor": 1 - n / N} for n, N in [(10, 1000), (500, 1000), (1000, 1000), (0, 50), (49, 50)]]

srs_values = np.round(rng.lognormal(3, 0.6, 40), 3)
srs_mean = []
for N, level in [(500, 0.95), (100, 0.9), (40, 0.99), (math.inf, 0.95)]:
    n = len(srs_values)
    sd = srs_values.std(ddof=1)
    corr = 1 - n / N if math.isfinite(N) else 1.0
    se = sd / math.sqrt(n) * math.sqrt(corr)
    t = stats.t.ppf((1 + level) / 2, n - 1)
    srs_mean.append({
        "N": N if math.isfinite(N) else "Infinity", "level": level, "mean": float(srs_values.mean()), "se": se,
        "se_nc": sd / math.sqrt(n), "lower": srs_values.mean() - t * se, "upper": srs_values.mean() + t * se,
        "total": float(N * srs_values.mean()) if math.isfinite(N) else "NaN",
    })

srs_prop = []
for k, n, N, level in [(37, 400, 5000, 0.95), (0, 50, 1000, 0.95), (120, 200, 250, 0.9), (5, 100, math.inf, 0.99)]:
    p = k / n
    corr = 1 - n / N if math.isfinite(N) else 1.0
    se = math.sqrt(p * (1 - p) / n) * math.sqrt(corr)
    z = stats.norm.ppf((1 + level) / 2)
    srs_prop.append({"k": k, "n": n, "N": N if math.isfinite(N) else "Infinity", "level": level, "p": p, "se": se,
                     "lower": p - z * se, "upper": p + z * se})

bern_range = []
for N, rate, level in [(10000, 0.05, 0.95), (1000, 0.5, 0.9), (200, 0.01, 0.99), (50, 1.0, 0.95), (100, 0.0, 0.95)]:
    d = stats.binom(N, rate)
    bern_range.append({"N": N, "rate": rate, "level": level, "expected": N * rate, "sd": math.sqrt(N * rate * (1 - rate)),
                       "lower": float(d.ppf((1 - level) / 2)), "upper": float(d.ppf((1 + level) / 2))})


# ── warstwowe ──
def allocate(sizes, sds, n, method):
    sizes = np.asarray(sizes, float)
    sds = np.asarray(sds, float)
    H = len(sizes)
    score = np.ones(H) if method == "equal" else sizes if method == "proportional" else sizes * sds
    capped = np.zeros(H, bool)
    exact = np.zeros(H)
    while True:
        remaining = n - sizes[capped].sum()
        s = score[~capped].sum()
        exact[capped] = sizes[capped]
        exact[~capped] = remaining * score[~capped] / s
        over = (~capped) & (exact > sizes)
        if not over.any():
            break
        capped |= over
    base = np.minimum(sizes, np.floor(exact + 1e-9))
    missing = int(n - base.sum())
    order = sorted(range(H), key=lambda h: (-(exact[h] - math.floor(exact[h] + 1e-9)), h))
    while missing > 0:
        for h in order:
            if missing == 0:
                break
            if base[h] < sizes[h]:
                base[h] += 1
                missing -= 1
    return exact, base


strata_cases = []
for sizes, sds, n in [([5000, 3000, 2000], [10, 25, 60], 200), ([100, 400, 50], [5, 1, 40], 120), ([10, 10, 980], [100, 1, 1], 30)]:
    for method in ["equal", "proportional", "neyman"]:
        exact, alloc = allocate(sizes, sds, n, method)
        W = np.asarray(sizes) / sum(sizes)
        with np.errstate(divide="ignore"):
            var = float(np.sum(W ** 2 * (1 - alloc / np.asarray(sizes)) * np.asarray(sds, float) ** 2 / alloc))
        strata_cases.append({"sizes": sizes, "sds": sds, "n": n, "method": method, "exact": fl(exact),
                             "allocation": [int(a) for a in alloc], "se": math.sqrt(var) if math.isfinite(var) else "Infinity"})

st_sizes = [300, 150, 50]
st_strata = np.repeat([0, 1, 2], [12, 8, 6])
st_values = np.round(np.concatenate([rng.normal(20, 4, 12), rng.normal(35, 9, 8), rng.normal(80, 20, 6)]), 2)
W = np.asarray(st_sizes) / sum(st_sizes)
means = np.array([st_values[st_strata == h].mean() for h in range(3)])
var = sum(W[h] ** 2 * (1 - (st_strata == h).sum() / st_sizes[h]) * st_values[st_strata == h].var(ddof=1) / (st_strata == h).sum() for h in range(3))
strat_est = {"values": fl(st_values), "strata": [int(s) for s in st_strata], "sizes": st_sizes,
             "mean": float(W @ means), "se": math.sqrt(var), "z95": float(stats.norm.ppf(0.975))}

# ── ICC, efekt schematu, próba grupowa ──
group_sizes = [5, 8, 3, 10, 6, 7]
groups = np.repeat(np.arange(len(group_sizes)), group_sizes)
effects = rng.normal(0, 3, len(group_sizes))
icc_values = np.round(50 + effects[groups] + rng.normal(0, 2, len(groups)), 3)
k = len(group_sizes)
Ntot = len(icc_values)
gm = np.array([icc_values[groups == g].mean() for g in range(k)])
grand = icc_values.mean()
msb = float(np.sum(np.asarray(group_sizes) * (gm - grand) ** 2) / (k - 1))
msw = float(np.sum((icc_values - gm[groups]) ** 2) / (Ntot - k))
n0 = (Ntot - np.sum(np.asarray(group_sizes) ** 2) / Ntot) / (k - 1)
icc = (msb - msw) / (msb + (n0 - 1) * msw)
totals = np.array([icc_values[groups == g].sum() for g in range(k)])
r = totals.sum() / Ntot
mbar = Ntot / k
v_nc = np.sum((totals - r * np.asarray(group_sizes)) ** 2) / (k * (k - 1)) / mbar ** 2
naive = icc_values.std(ddof=1) / math.sqrt(Ntot)
cluster = {"values": fl(icc_values), "groups": [int(g) for g in groups], "msb": msb, "msw": msw, "n0": float(n0), "icc": float(icc),
           "mean": float(r), "se_nc": math.sqrt(v_nc), "se_fpc20": math.sqrt(v_nc * (1 - k / 20)), "naive_se": float(naive),
           "deff": float(v_nc / naive ** 2)}

# ── nierówne szanse ──
ht_values = np.round(rng.gamma(2, 5, 25), 3)
ht_probs = np.round(rng.uniform(0.05, 1.0, 25), 4)
ht_total = float(np.sum(ht_values / ht_probs))
ht_var = float(np.sum((1 - ht_probs) / ht_probs ** 2 * ht_values ** 2))
hajek = float(np.sum(ht_values / ht_probs) / np.sum(1 / ht_probs))
hajek_var = float(np.sum((1 - ht_probs) / ht_probs ** 2 * (ht_values - hajek) ** 2))
w = 1 / ht_probs
unequal = {"values": fl(ht_values), "probs": fl(ht_probs), "ht_total": ht_total, "ht_se": math.sqrt(ht_var), "N": 400,
           "ht_mean": ht_total / 400, "hajek": hajek, "hajek_se": math.sqrt(hajek_var) / np.sum(1 / ht_probs),
           "est_N": float(np.sum(1 / ht_probs)), "kish": float(w.sum() ** 2 / np.sum(w ** 2)), "weights": fl(w)}

rule3 = []
for n, level in [(1, 0.95), (30, 0.95), (400, 0.95), (100000, 0.99), (50, 0.8)]:
    rule3.append({"n": n, "level": level, "approx": -math.log(1 - level) / n,
                  "exact": float(stats.beta.ppf(level, 1, n)), "two_sided": float(stats.beta.ppf(1 - (1 - level) / 2, 1, n))})

# ── aliasing (inny wzór niż w TS: zawinięcie modulo) ──
alias = []
for f, fs in [(23, 24), (1, 24), (12, 24), (13, 24), (25, 24), (48, 24), (-5, 24), (0.7, 1.0), (59.9, 60), (3.3, 2.0), (36, 24)]:
    a = (f + fs / 2) % fs - fs / 2
    if math.isclose(a, -fs / 2):
        a = fs / 2
    alias.append({"f": f, "fs": fs, "alias": a})

# ── liczebności i moc ──
def z(level):
    return float(stats.norm.ppf((1 + level) / 2))


size_mean = []
for sd, margin, level, N in [(12, 2, 0.95, math.inf), (30, 1, 0.99, math.inf), (12, 2, 0.95, 500), (5, 5, 0.9, math.inf)]:
    n0 = (z(level) * sd / margin) ** 2
    n = n0 / (1 + n0 / N) if math.isfinite(N) else n0
    size_mean.append({"sd": sd, "margin": margin, "level": level, "N": N if math.isfinite(N) else "Infinity", "exact": n})

size_prop = []
for p, margin, level, N in [(0.02, 0.005, 0.95, math.inf), (0.5, 0.03, 0.95, math.inf), (0.5, 0.03, 0.95, 2000), (0.1, 0.01, 0.9, math.inf)]:
    n0 = z(level) ** 2 * p * (1 - p) / margin ** 2
    n = n0 / (1 + n0 / N) if math.isfinite(N) else n0
    size_prop.append({"p": p, "margin": margin, "level": level, "N": N if math.isfinite(N) else "Infinity", "exact": n})

size_pct = []
for q, margin, level, rel in [(0.5, 0.02, 0.95, False), (0.95, 0.005, 0.95, False), (0.99, 0.1, 0.95, True), (0.95, 0.1, 0.95, True), (0.999, 0.2, 0.9, True)]:
    d = margin * (1 - q) if rel else margin
    size_pct.append({"q": q, "margin": margin, "level": level, "relative": rel, "exact": z(level) ** 2 * q * (1 - q) / d ** 2})

size_rare = [{"rate": rate, "rel": rel, "level": level, "exact": z(level) ** 2 * (1 - rate) / (rate * rel ** 2)}
             for rate, rel, level in [(0.001, 0.2, 0.95), (0.01, 0.1, 0.99), (0.0001, 0.5, 0.9)]]
size_see = [{"rate": rate, "prob": prob, "exact": math.log(1 - prob) / math.log(1 - rate)}
            for rate, prob in [(0.01, 0.95), (0.001, 0.99), (0.2, 0.5)]]


def zb(alpha, power):
    return float(stats.norm.ppf(1 - alpha / 2)), float(stats.norm.ppf(power))


size_2m = []
for sd, diff, alpha, power in [(10, 2, 0.05, 0.8), (10, 2, 0.01, 0.9), (3.5, 0.5, 0.05, 0.8), (1, -1, 0.05, 0.95)]:
    za, zp = zb(alpha, power)
    n = 2 * (za + zp) ** 2 * sd ** 2 / diff ** 2
    se = sd * math.sqrt(2 / math.ceil(n - 1e-9))
    pw = stats.norm.cdf(abs(diff) / se - za) + stats.norm.cdf(-abs(diff) / se - za)
    size_2m.append({"sd": sd, "diff": diff, "alpha": alpha, "power": power, "exact": n, "power_at_n": float(pw)})

size_2p = []
for p1, p2, alpha, power in [(0.1, 0.12, 0.05, 0.8), (0.5, 0.45, 0.05, 0.9), (0.02, 0.01, 0.01, 0.8)]:
    za, zp = zb(alpha, power)
    pb = (p1 + p2) / 2
    n = (za * math.sqrt(2 * pb * (1 - pb)) + zp * math.sqrt(p1 * (1 - p1) + p2 * (1 - p2))) ** 2 / (p1 - p2) ** 2
    nn = math.ceil(n - 1e-9)
    s0 = math.sqrt(2 * pb * (1 - pb) / nn)
    s1 = math.sqrt((p1 * (1 - p1) + p2 * (1 - p2)) / nn)
    pw = stats.norm.cdf((abs(p1 - p2) - za * s0) / s1) + stats.norm.cdf((-abs(p1 - p2) - za * s0) / s1)
    size_2p.append({"p1": p1, "p2": p2, "alpha": alpha, "power": power, "exact": n, "power_at_n": float(pw)})

scale_up = []
for count, rate, level in [(37, 0.02, 0.95), (500, 0.1, 0.9), (3, 0.5, 0.99), (12, 1.0, 0.95)]:
    est = count / rate
    se = math.sqrt(count * (1 - rate)) / rate
    zz = z(level)
    scale_up.append({"count": count, "rate": rate, "level": level, "estimate": est, "se": se,
                     "lower": max(count, est - zz * se), "upper": est + zz * se})

# ── reprezentatywność ──
chi_cases = []
for obs, shares in [([180, 95, 25], [0.5, 0.35, 0.15]), ([5040, 4960], [0.5, 0.5]), ([50600, 49400], [1, 1]), ([10, 20, 30, 40], [4, 3, 2, 1])]:
    sh = np.asarray(shares, float)
    exp = sh / sh.sum() * sum(obs)
    res = stats.chisquare(obs, exp)
    chi_cases.append({"observed": obs, "shares": shares, "statistic": float(res.statistic), "p": float(res.pvalue), "expected": fl(exp)})

ks_cases = []
pairs = [
    (np.round(rng.normal(0, 1, 15), 2), np.round(rng.normal(0.8, 1, 12), 2)),
    (np.round(rng.normal(0, 1, 40), 1), np.round(rng.normal(0, 1.5, 40), 1)),  # remisy
    (np.array([1, 2, 2, 3, 3, 3, 4]), np.array([2, 3, 3, 4, 5, 5])),
    (np.round(rng.exponential(5, 200), 3), np.round(rng.exponential(6, 150), 3)),
    (np.arange(10.0), np.arange(10.0)),
]
for a, b in pairs:
    res = stats.ks_2samp(a, b, method="exact")
    ks_cases.append({"a": fl(a), "b": fl(b), "statistic": float(res.statistic), "p": float(res.pvalue)})
big_a = np.round(rng.normal(0, 1, 1500), 4)
big_b = np.round(rng.normal(0.08, 1, 1200), 4)
d_big = float(stats.ks_2samp(big_a, big_b).statistic)
ks_big = {"a": fl(big_a), "b": fl(big_b), "statistic": d_big,
          "p_kstwobign": float(stats.kstwobign.sf(math.sqrt(1500 * 1200 / 2700) * d_big)),
          "p_scipy_asymp": float(stats.ks_2samp(big_a, big_b, method="asymp").pvalue)}
kolmogorov = [{"x": x, "sf": float(stats.kstwobign.sf(x))} for x in [0.3, 0.6, 0.9, 0.99, 1.0, 1.2, 1.36, 2.0, 3.0]]

out = {
    "fpc": fpc, "srs_values": fl(srs_values), "srs_mean": srs_mean, "srs_prop": srs_prop, "bern_range": bern_range,
    "strata": strata_cases, "strat_est": strat_est, "cluster": cluster, "unequal": unequal, "rule3": rule3,
    "alias": alias, "size_mean": size_mean, "size_prop": size_prop, "size_pct": size_pct, "size_rare": size_rare,
    "size_see": size_see, "size_2m": size_2m, "size_2p": size_2p, "scale_up": scale_up, "chi": chi_cases,
    "ks": ks_cases, "ks_big": ks_big, "kolmogorov": kolmogorov,
}
(OUT / "sampling.json").write_text(json.dumps(out, indent=1, allow_nan=False), encoding="utf-8")
print("zapisano sampling.json")
