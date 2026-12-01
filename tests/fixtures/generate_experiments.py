"""
Wartości wzorcowe dla src/stats/experiments.ts, src/stats/forecast.ts i src/stats/meta.ts (lekcje 14.10, 14.18–14.25).

Uruchomienie (z katalogu projektu):   python tests/fixtures/generate_experiments.py
Wymaga: numpy, scipy (sprawdzone z Python 3.13, numpy 2.2.5, scipy 1.18.1). statsmodels w środowisku NIE MA, więc
to, co dałby statsmodels (combine_effects, proportions_ztest, OLS z cov_type='cluster', get_prediction), jest tu
przeliczone NIEZALEŻNIE — macierzowo w numpy (TS liczy pętlami i przez własne moduły):
  • metaanaliza: wagi, Q, I², τ² DerSimonian–Laird, przedział predykcji (t z k − 2), Egger przez numpy.linalg.lstsq,
  • A/B: scipy.stats.chisquare (SRM), scipy.stats.ttest_ind(equal_var=False) z confidence_interval, przedział Wilsona
    (Newcombe) ze wzoru, błąd grupowy CR1 jako kanapka macierzowa, ICC(1) z ANOVA, poprawka Holma ze wzoru,
  • prognozy: regresja trend + pozycja cyklu przez lstsq, przedział nowej obserwacji ze wzoru (t z n − k),
    Holt–Winters addytywny przepisany od zera + siatka parametrów, Diebold–Mariano ze wzoru,
  • kolejki: Erlang C ze wzoru z silniami (TS: rekurencja Erlanga B).
Tworzy obok siebie plik experiments.json. Skrypt jest deterministyczny (stałe ziarno).
"""
from __future__ import annotations

import json
import math
from pathlib import Path

import numpy as np
from scipy import stats

OUT = Path(__file__).resolve().parent
rng = np.random.default_rng(20261124)


def fl(a):
    return [float(x) for x in np.asarray(a, dtype=float).ravel()]


# ═══════════════════════════════ metaanaliza ═══════════════════════════════

def meta_all(y, se, level=0.95):
    y = np.asarray(y, float)
    se = np.asarray(se, float)
    k = len(y)
    z = stats.norm.ppf(0.5 + level / 2)
    w = 1 / se**2
    fe = np.sum(w * y) / np.sum(w)
    fe_se = math.sqrt(1 / np.sum(w))
    q = float(np.sum(w * (y - fe) ** 2))
    df = k - 1
    i2 = max(0.0, (q - df) / q) * 100 if q > 0 else 0.0
    tau2 = max(0.0, (q - df) / (np.sum(w) - np.sum(w**2) / np.sum(w)))
    wr = 1 / (se**2 + tau2)
    re = np.sum(wr * y) / np.sum(wr)
    re_se = math.sqrt(1 / np.sum(wr))
    t = stats.t.ppf(0.5 + level / 2, k - 2)
    half = t * math.sqrt(tau2 + re_se**2)
    # Egger: y/se = a + b * (1/se), zwykła MNK
    X = np.column_stack([np.ones(k), 1 / se])
    yy = y / se
    beta, *_ = np.linalg.lstsq(X, yy, rcond=None)
    resid = yy - X @ beta
    s2 = resid @ resid / (k - 2)
    cov = s2 * np.linalg.inv(X.T @ X)
    a_se = math.sqrt(cov[0, 0])
    ta = beta[0] / a_se
    tc = stats.t.ppf(0.5 + level / 2, k - 2)
    return {
        "effects": fl(y), "ses": fl(se),
        "fixed": {"estimate": float(fe), "se": fe_se, "lower": float(fe - z * fe_se), "upper": float(fe + z * fe_se),
                  "z": float(fe / fe_se), "p": float(2 * stats.norm.sf(abs(fe / fe_se))), "weightPercent": fl(100 * w / np.sum(w))},
        "q": q, "df": df, "pQ": float(stats.chi2.sf(q, df)), "i2": float(i2), "h2": float(q / df),
        "random": {"tau2": float(tau2), "estimate": float(re), "se": re_se, "lower": float(re - z * re_se), "upper": float(re + z * re_se),
                   "p": float(2 * stats.norm.sf(abs(re / re_se))), "predLower": float(re - half), "predUpper": float(re + half),
                   "weightPercent": fl(100 * wr / np.sum(wr))},
        "egger": {"intercept": float(beta[0]), "se": a_se, "slope": float(beta[1]), "t": float(ta),
                  "p": float(2 * stats.t.sf(abs(ta), k - 2)), "lower": float(beta[0] - tc * a_se), "upper": float(beta[0] + tc * a_se)},
    }


meta_het = meta_all([0.9, 1.6, 0.2, 1.1, -0.3, 0.7], [0.30, 0.45, 0.25, 0.60, 0.35, 0.20])
meta_hom = meta_all([0.50, 0.55, 0.48, 0.60, 0.52], [0.10, 0.20, 0.15, 0.25, 0.12])
zs = [2.1, 1.3, 2.8, 0.4, 1.9]
fsn = max(0.0, (sum(zs) / stats.norm.ppf(0.95)) ** 2 - len(zs))
meta = {"heterogeneous": meta_het, "homogeneous": meta_hom, "rosenthal": {"zs": zs, "failSafeN": fsn}}

# ═══════════════════════════════ eksperymenty ═══════════════════════════════

# kontrola proporcji
srm_counts = [5020, 4880]
srm = stats.chisquare(srm_counts, [sum(srm_counts) / 2] * 2)
srm3_counts = [3300, 3350, 3050]
srm3_shares = [0.34, 0.33, 0.33]
tot3 = sum(srm3_counts)
srm3 = stats.chisquare(srm3_counts, [s * tot3 for s in srm3_shares])


def wilson(s, n, level):
    z = stats.norm.ppf(0.5 + level / 2)
    p = s / n
    center = (p + z * z / (2 * n)) / (1 + z * z / n)
    half = z / (1 + z * z / n) * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n))
    return center - half, center + half


def proportions(sA, nA, sB, nB, level=0.95):
    z = stats.norm.ppf(0.5 + level / 2)
    pA, pB = sA / nA, sB / nB
    d = pB - pA
    se = math.sqrt(pA * (1 - pA) / nA + pB * (1 - pB) / nB)
    pooled = (sA + sB) / (nA + nB)
    zz = d / math.sqrt(pooled * (1 - pooled) * (1 / nA + 1 / nB))
    lA, uA = wilson(sA, nA, level)
    lB, uB = wilson(sB, nB, level)
    lr = math.log(pB / pA)
    sel = math.sqrt((1 - pA) / sA + (1 - pB) / sB)
    return {"sA": sA, "nA": nA, "sB": sB, "nB": nB, "difference": d, "se": se, "lower": d - z * se, "upper": d + z * se,
            "newcombeLower": d - math.sqrt((pB - lB) ** 2 + (uA - pA) ** 2), "newcombeUpper": d + math.sqrt((uB - pB) ** 2 + (pA - lA) ** 2),
            "z": zz, "p": float(2 * stats.norm.sf(abs(zz))), "relativeLift": pB / pA - 1,
            "relativeLower": math.exp(lr - z * sel) - 1, "relativeUpper": math.exp(lr + z * sel) - 1}


# średnie (Welch)
mA = rng.lognormal(math.log(30), 0.5, 80)
mB = rng.lognormal(math.log(32), 0.5, 95)
tt = stats.ttest_ind(mB, mA, equal_var=False)
ci = tt.confidence_interval(0.95)
seA2 = np.var(mA, ddof=1) / len(mA)
seB2 = np.var(mB, ddof=1) / len(mB)
meanA, meanB = mA.mean(), mB.mean()
rel = (meanB - meanA) / meanA
rel_se = math.sqrt(seB2 / meanA**2 + meanB**2 * seA2 / meanA**4)
z95 = stats.norm.ppf(0.975)
means = {"a": fl(mA), "b": fl(mB), "difference": float(meanB - meanA), "se": float(math.sqrt(seA2 + seB2)), "df": float(tt.df),
         "lower": float(ci.low), "upper": float(ci.high), "t": float(tt.statistic), "p": float(tt.pvalue),
         "relativeLift": float(rel), "relativeLower": float(rel - z95 * rel_se), "relativeUpper": float(rel + z95 * rel_se)}

# efekt po dniu ekspozycji
ndays = 6
day = rng.integers(0, ndays, 300)
var = rng.integers(0, 2, 300)
vals = rng.normal(20, 4, 300) + var * (1.0 + 3.0 * 0.5 ** (day / 2))
rows = []
for d in range(ndays):
    a = vals[(day == d) & (var == 0)]
    b = vals[(day == d) & (var == 1)]
    se = math.sqrt(np.var(a, ddof=1) / len(a) + np.var(b, ddof=1) / len(b))
    diff = b.mean() - a.mean()
    rows.append({"nA": int(len(a)), "nB": int(len(b)), "difference": float(diff), "se": se, "lower": float(diff - z95 * se), "upper": float(diff + z95 * se)})
exposure = {"day": [int(x) for x in day], "variant": [int(x) for x in var], "values": fl(vals), "rows": rows}

# krzywa nowości
nd = np.arange(14, dtype=float)
neff = 1.2 + 2.5 * 0.5 ** (nd / 3) + rng.normal(0, 0.15, 14)
nw = 1 / rng.uniform(0.05, 0.3, 14) ** 2
grid = np.arange(1, 61) * 0.5
best = None
for h in grid:
    x = 0.5 ** (nd / h)
    X = np.column_stack([np.ones(14), x])
    sw = np.sqrt(nw)
    beta, *_ = np.linalg.lstsq(X * sw[:, None], neff * sw, rcond=None)
    sse = float(np.sum(nw * (neff - X @ beta) ** 2))
    if best is None or sse < best[0]:
        best = (sse, float(beta[0]), float(beta[1]), float(h))
novelty = {"days": fl(nd), "effects": fl(neff), "weights": fl(nw), "sse": best[0], "longRun": best[1], "novelty": best[2], "halfLife": best[3]}

# segmenty
nseg = 4
seg = rng.integers(0, nseg, 400)
svar = rng.integers(0, 2, 400)
sval = rng.normal(10, 3, 400) + svar * np.array([0.0, 0.5, 1.5, 3.0])[seg]
eff, ses, ps = [], [], []
for g in range(nseg):
    a = sval[(seg == g) & (svar == 0)]
    b = sval[(seg == g) & (svar == 1)]
    r = stats.ttest_ind(b, a, equal_var=False)
    eff.append(b.mean() - a.mean())
    ses.append(math.sqrt(np.var(a, ddof=1) / len(a) + np.var(b, ddof=1) / len(b)))
    ps.append(float(r.pvalue))
eff, ses, ps = np.array(eff), np.array(ses), np.array(ps)
order = np.argsort(ps)
m = len(ps)
holm = np.empty(m)
running = 0.0
for rank, idx in enumerate(order):
    running = max(running, min(1.0, (m - rank) * ps[idx]))
    holm[idx] = running
w = 1 / ses**2
fe = np.sum(w * eff) / np.sum(w)
q = float(np.sum(w * (eff - fe) ** 2))
tau2 = max(0.0, (q - (m - 1)) / (np.sum(w) - np.sum(w**2) / np.sum(w)))
mu = np.sum(eff / (ses**2 + tau2)) / np.sum(1 / (ses**2 + tau2))
wt = tau2 / (tau2 + ses**2)
shr = wt * eff + (1 - wt) * mu
segments = {"values": fl(sval), "variant": [int(x) for x in svar], "segment": [int(x) for x in seg],
            "effects": fl(eff), "ses": fl(ses), "p": fl(ps), "holm": fl(holm), "q": q, "tau2": float(tau2), "shrunk": fl(shr), "weights": fl(wt)}

# losowanie po klastrach
G = 30
cl_size = rng.integers(4, 12, G)
cl = np.repeat(np.arange(G), cl_size)
cl_var = np.repeat(rng.integers(0, 2, G), cl_size)
cl_level = np.repeat(rng.normal(0, 2, G), cl_size)
cl_val = 10 + 0.8 * cl_var + cl_level + rng.normal(0, 2, len(cl))
n = len(cl_val)
X = np.column_stack([np.ones(n), cl_var])
beta, *_ = np.linalg.lstsq(X, cl_val, rcond=None)
res = cl_val - X @ beta
XtXi = np.linalg.inv(X.T @ X)
naive_se = math.sqrt((res @ res / (n - 2)) * XtXi[1, 1])
meat = np.zeros((2, 2))
for g in range(G):
    sg = X[cl == g].T @ res[cl == g]
    meat += np.outer(sg, sg)
covc = XtXi @ meat @ XtXi * (G / (G - 1)) * ((n - 1) / (n - 2))
cl_se = math.sqrt(covc[1, 1])
tcrit = stats.t.ppf(0.975, G - 1)
grand = cl_val.mean()
gm = np.array([cl_val[cl == g].mean() for g in range(G)])
msb = np.sum(cl_size * (gm - grand) ** 2) / (G - 1)
msw = sum(np.sum((cl_val[cl == g] - gm[g]) ** 2) for g in range(G)) / (n - G)
n0 = (n - np.sum(cl_size**2) / n) / (G - 1)
icc = (msb - msw) / (msb + (n0 - 1) * msw)
cluster = {"values": fl(cl_val), "variant": [int(x) for x in cl_var], "clusters": [int(x) for x in cl],
           "difference": float(beta[1]), "naiveSe": naive_se, "clusteredSe": cl_se,
           "clusteredLower": float(beta[1] - tcrit * cl_se), "clusteredUpper": float(beta[1] + tcrit * cl_se),
           "clusteredP": float(2 * stats.t.sf(abs(beta[1] / cl_se), G - 1)), "icc": float(icc),
           "designEffect": float(1 + (n / G - 1) * icc)}

experiments = {
    "srm": {"counts": srm_counts, "statistic": float(srm.statistic), "p": float(srm.pvalue)},
    "srm3": {"counts": srm3_counts, "shares": srm3_shares, "statistic": float(srm3.statistic), "p": float(srm3.pvalue)},
    "proportions": proportions(412, 5000, 468, 5100),
    "proportionsSmall": proportions(3, 40, 9, 38),
    "means": means, "exposure": exposure, "novelty": novelty, "segments": segments, "cluster": cluster,
}

# ═══════════════════════════════ prognozy ═══════════════════════════════

period = 7
nT = 42
tt_idx = np.arange(nT)
week = np.array([0, -1, -1.5, -1, 2, 6, 5])
series = 100 + 0.8 * tt_idx + week[tt_idx % period] + rng.normal(0, 2, nT)
H = 7


def design(idx):
    cols = [np.ones(len(idx)), idx.astype(float)]
    for p in range(1, period):
        cols.append((idx % period == p).astype(float))
    return np.column_stack(cols)


Xf = design(tt_idx)
bf, *_ = np.linalg.lstsq(Xf, series, rcond=None)
rf = series - Xf @ bf
kf = Xf.shape[1]
sig2 = rf @ rf / (nT - kf)
XtXi = np.linalg.inv(Xf.T @ Xf)
Xn = design(np.arange(nT, nT + H))
pm = Xn @ bf
lev = np.einsum("ij,jk,ik->i", Xn, XtXi, Xn)
tq = stats.t.ppf(0.975, nT - kf)
trend = {"series": fl(series), "coefficients": fl(bf), "sigma": float(math.sqrt(sig2)), "mean": fl(pm),
         "lower": fl(pm - tq * np.sqrt(sig2 * (1 + lev))), "upper": fl(pm + tq * np.sqrt(sig2 * (1 + lev))),
         "meanLower": fl(pm - tq * np.sqrt(sig2 * lev)), "meanUpper": fl(pm + tq * np.sqrt(sig2 * lev))}


def hw_sse(x, m, a, b, g):
    """Holt–Winters addytywny przepisany od zera (start jak w timeseries.ts: dwa pierwsze cykle)."""
    first = x[:m].mean()
    second = x[m:2 * m].mean()
    lvl, slope = first, (second - first) / m
    season = list(x[:m] - first)
    sse = 0.0
    for t in range(m, len(x)):
        s = season[t - m]
        f = lvl + slope + s
        sse += (x[t] - f) ** 2
        new_level = a * (x[t] - s) + (1 - a) * (lvl + slope)
        season.append(g * (x[t] - lvl - slope) + (1 - g) * s)
        slope = b * (new_level - lvl) + (1 - b) * slope
        lvl = new_level
    return sse


hw_best = None
for a in [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9]:
    for b in [0, 0.05, 0.1, 0.2]:
        for g in [0, 0.1, 0.2, 0.4]:
            s = hw_sse(series, period, a, b, g)
            if hw_best is None or s < hw_best[0]:
                hw_best = (s, a, b, g)
holtwinters = {"sse": hw_best[0], "alpha": hw_best[1], "beta": hw_best[2], "gamma": hw_best[3]}

# miary trafności
actual = np.array([12.0, 15.0, 0.4, 20.0, 18.0, 0.0, 14.0])
fcast = np.array([10.0, 16.0, 2.0, 19.0, 21.0, 1.0, 13.0])
train = np.array([10.0, 12, 9, 14, 13, 11, 15, 12])
err = actual - fcast
nz = actual != 0
den = np.abs(actual) + np.abs(fcast)
okd = den > 0
scale = np.mean(np.abs(np.diff(train)))
accuracy = {"actual": fl(actual), "forecast": fl(fcast), "training": fl(train),
            "mae": float(np.mean(np.abs(err))), "rmse": float(math.sqrt(np.mean(err**2))),
            "mape": float(100 * np.mean(np.abs(err[nz] / actual[nz]))), "smape": float(100 * np.mean(2 * np.abs(err[okd]) / den[okd])),
            "mase": float(np.mean(np.abs(err)) / scale)}

# Diebold–Mariano
eA = rng.normal(0, 2.0, 60)
eB = 0.6 * eA + rng.normal(0, 1.2, 60)
hdm = 3
d = eA**2 - eB**2
dbar = d.mean()
nd_ = len(d)
gam = [np.sum((d[l:] - dbar) * (d[:nd_ - l] - dbar)) / nd_ for l in range(hdm)]
lrv = gam[0] + 2 * sum(gam[1:])
dm = dbar / math.sqrt(lrv / nd_)
dmres = {"errorsA": fl(eA), "errorsB": fl(eB), "horizon": hdm, "meanDifference": float(dbar), "longRunVariance": float(lrv),
         "statistic": float(dm), "p": float(2 * stats.norm.sf(abs(dm)))}

# pas z reszt
resids = rng.normal(0, 3, 50) + rng.exponential(1.0, 50)
band = {"residuals": fl(resids), "lo": float(np.percentile(resids, 2.5)), "hi": float(np.percentile(resids, 97.5))}


def erlang(lam, mu, c):
    a = lam / mu
    rho = a / c
    top = a**c / math.factorial(c) / (1 - rho)
    bottom = sum(a**k / math.factorial(k) for k in range(c)) + top
    C = top / bottom
    B = (a**c / math.factorial(c)) / sum(a**k / math.factorial(k) for k in range(c + 1))
    wq = C / (c * mu - lam)
    return {"lam": lam, "mu": mu, "c": c, "utilization": rho, "erlangB": B, "waitProbability": C, "meanWait": wq,
            "meanTimeInSystem": wq + 1 / mu, "meanQueueLength": lam * wq, "pAbove": C * math.exp(-(c * mu - lam) * 0.5)}


queues = [erlang(2.0, 1.0, 3), erlang(9.5, 1.0, 10), erlang(30.0, 0.25, 130), erlang(0.5, 2.0, 1)]
# najmniejsza liczba serwerów: szansa czekania ≤ 0,2 przy λ = 30, μ = 0,25
need = None
for c in range(121, 400):
    if erlang(30.0, 0.25, c)["waitProbability"] <= 0.2:
        need = c
        break

forecast = {"trend": trend, "holtWinters": holtwinters, "accuracy": accuracy, "dm": dmres, "band": band, "queues": queues,
            "serversNeeded": {"lam": 30.0, "mu": 0.25, "maxWaitProbability": 0.2, "servers": need}}

OUT.joinpath("experiments.json").write_text(json.dumps({"meta": meta, "experiments": experiments, "forecast": forecast}, indent=1), encoding="utf-8")
print("zapisano experiments.json")
