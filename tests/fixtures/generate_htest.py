"""
Wartości wzorcowe dla katalogu testów src/stats/htest*.ts (części 7 i 8 planu).

Uruchomienie (z katalogu projektu):   python tests/fixtures/generate_htest.py
Wymaga: numpy, scipy (sprawdzone z Python 3.13, numpy 2.2.5, scipy 1.18.1). statsmodels, pingouin, lifelines
NIE są zainstalowane: testy, których scipy nie ma (Welch ANOVA, Games–Howell, Dunn, Q Cochrana, ANOVA z powtarzanymi
pomiarami, dwuczynnikowa, Cochran–Armitage, Ljung–Box, KPSS, ADF, Mann–Kendall, Pettitt, Chow, Moran, Getis–Ord, Clark–Evans,
Ripley, Hotelling, Rayleigh, Cox, Grubbs, moc odsetków) liczone są TU, osobno napisanym kodem numpy/scipy wprost ze wzorów
(inna droga niż kod TypeScript: macierzowo, przez lstsq / scipy.optimize / scipy.stats.multivariate_normal itp.).
Tworzy obok siebie plik htest.json. Skrypt jest deterministyczny (stałe ziarna).
"""
from __future__ import annotations

import json
import math
from pathlib import Path

import numpy as np
from scipy import optimize, special, stats

OUT = Path(__file__).resolve().parent
ALTS = ["two-sided", "less", "greater"]


def num(v):
    v = float(v)
    if math.isnan(v):
        return "NaN"
    if math.isinf(v):
        return "Infinity" if v > 0 else "-Infinity"
    return v


def fl(a):
    return [num(v) for v in np.asarray(a, dtype=float).ravel()]


rng = np.random.default_rng(20261116)
small = [12.1, 9.8, 11.4, 10.2, 13.5, 8.9, 10.7]
ties = [3.0, 5, 5, 6, 7, 7, 7, 9, 10, 12]
skew = np.round(rng.lognormal(2.0, 0.6, 25), 3).tolist()
grpA = np.round(rng.normal(16.5, 1.2, 15), 2).tolist()
grpB = np.round(rng.normal(17.4, 2.0, 20), 2).tolist()
before = np.round(rng.normal(30, 4, 12), 1)
after = np.round(before + rng.normal(-1.2, 1.5, 12), 1)
before, after = before.tolist(), after.tolist()
tieA = [1.0, 2, 2, 3, 3, 3, 4, 5]
tieB = [2.0, 3, 3, 4, 5, 5, 6, 6, 7]
g3 = [np.round(rng.normal(m, s, n), 1).tolist() for m, s, n in [(10, 1, 8), (11, 1.5, 10), (12.5, 3, 7)]]
DATA = {"small": small, "ties": ties, "skew": skew}

# ═════════════ A i C ═════════════
one = {"t": [], "z": [], "sign": [], "wilcoxon": [], "binomial": [], "proportionZ": [], "poisson": [], "variance": [], "paired": None,
       "signFlip": None, "mcnemar": []}
for name, x in DATA.items():
    x = np.array(x)
    for ref in [10.0, float(np.mean(x)) + 0.3]:
        for alt in ALTS:
            r = stats.ttest_1samp(x, ref, alternative=alt)
            ci = stats.ttest_1samp(x, ref).confidence_interval(0.95)
            one["t"].append({"data": name, "ref": ref, "alt": alt, "t": num(r.statistic), "p": num(r.pvalue), "df": num(r.df), "lo": num(ci.low), "hi": num(ci.high)})
        sigma = 1.5
        zv = (x.mean() - ref) / (sigma / math.sqrt(len(x)))
        one["z"].append({"data": name, "ref": ref, "sigma": sigma, "z": zv, "p": num(2 * stats.norm.sf(abs(zv))), "pGreater": num(stats.norm.sf(zv))})
        above, below = int((x > ref).sum()), int((x < ref).sum())
        for alt in ALTS:
            one["sign"].append({"data": name, "ref": ref, "alt": alt, "above": above, "p": num(stats.binomtest(above, above + below, 0.5, alternative=alt).pvalue)})
        s0 = 1.0
        stat = (len(x) - 1) * x.var(ddof=1) / s0 ** 2
        dfv = len(x) - 1
        one["variance"].append({"data": name, "sigma0": s0, "stat": stat, "pTwo": num(min(1, 2 * min(stats.chi2.cdf(stat, dfv), stats.chi2.sf(stat, dfv)))),
                                "pGreater": num(stats.chi2.sf(stat, dfv)), "lo": stat * s0 ** 2 / stats.chi2.ppf(0.975, dfv), "hi": stat * s0 ** 2 / stats.chi2.ppf(0.025, dfv)})
for alt in ALTS:
    d = np.array(small) - 10.6
    r = stats.wilcoxon(d, alternative=alt, method="exact")
    wplus = float(stats.rankdata(np.abs(d))[d > 0].sum())
    one["wilcoxon"].append({"data": "small", "ref": 10.6, "alt": alt, "method": "exact", "wPlus": wplus, "p": num(r.pvalue)})
    for corr in [False, True]:
        d = np.array(ties) - 6.5
        r = stats.wilcoxon(d, alternative=alt, method="asymptotic", correction=corr)
        wplus = float(stats.rankdata(np.abs(d[d != 0]))[d[d != 0] > 0].sum())
        one["wilcoxon"].append({"data": "ties", "ref": 6.5, "alt": alt, "method": "asymptotic", "correction": corr, "wPlus": wplus, "p": num(r.pvalue)})
d = np.array(ties) - 7.0  # z zerami
r = stats.wilcoxon(d, method="asymptotic", zero_method="wilcox")
one["wilcoxon"].append({"data": "ties", "ref": 7.0, "alt": "two-sided", "method": "asymptotic", "correction": False,
                        "wPlus": float(stats.rankdata(np.abs(d[d != 0]))[d[d != 0] > 0].sum()), "p": num(r.pvalue)})
for k, n, p0 in [(0, 10, 0.3), (10, 10, 0.3), (7, 20, 0.2), (3, 50, 0.1), (45, 100, 0.5), (1, 1000, 0.01), (13, 1000, 0.01), (5, 5, 0.5), (2, 30, 0.05)]:
    for alt in ALTS:
        r = stats.binomtest(k, n, p0, alternative=alt)
        ci = r.proportion_ci(0.95, method="exact")
        one["binomial"].append({"k": k, "n": n, "p0": p0, "alt": alt, "p": num(r.pvalue), "lo": num(ci.low), "hi": num(ci.high)})
    if 0 < p0 < 1:
        zv = (k / n - p0) / math.sqrt(p0 * (1 - p0) / n)
        one["proportionZ"].append({"k": k, "n": n, "p0": p0, "z": zv, "p": num(2 * stats.norm.sf(abs(zv))), "chi2p": num(stats.chisquare([k, n - k], [n * p0, n * (1 - p0)]).pvalue)})
for k, expo, rate in [(3, 10.0, 0.5), (12, 10.0, 0.5), (0, 4.0, 1.0), (40, 100.0, 0.3), (7, 2.0, 3.5)]:
    mu = rate * expo
    support = np.arange(0, int(mu + 60 * math.sqrt(mu) + 200))
    pmf = stats.poisson.pmf(support, mu)
    two = float(pmf[pmf <= stats.poisson.pmf(k, mu) * (1 + 1e-7)].sum())
    one["poisson"].append({"k": k, "exposure": expo, "rate": rate, "pTwo": num(min(1.0, two)), "pLess": num(stats.poisson.cdf(k, mu)), "pGreater": num(stats.poisson.sf(k - 1, mu))})
for alt in ALTS:
    r = stats.ttest_rel(after, before, alternative=alt)
    one.setdefault("pairedT", []).append({"alt": alt, "t": num(r.statistic), "p": num(r.pvalue)})
one["paired"] = {"before": before, "after": after}
dd = np.array(after[:10]) - np.array(before[:10])
r = stats.permutation_test((dd,), lambda x: np.mean(x), permutation_type="samples", n_resamples=np.inf, alternative="two-sided")
rg = stats.permutation_test((dd,), lambda x: np.mean(x), permutation_type="samples", n_resamples=np.inf, alternative="greater")
one["signFlip"] = {"diffs": dd.tolist(), "pTwo": num(r.pvalue), "pGreater": num(rg.pvalue)}
for b, c in [(3, 9), (10, 10), (0, 6), (25, 12)]:
    m = b + c
    one["mcnemar"].append({"table": [[20, b], [c, 30]], "pExact": num(min(1, 2 * stats.binom.cdf(min(b, c), m, 0.5))),
                           "chi2": (abs(b - c) - 1) ** 2 / m, "pChi2": num(stats.chi2.sf((abs(b - c) - 1) ** 2 / m, 1))})

# ═════════════ B ═════════════
two = {"a": grpA, "b": grpB, "tieA": tieA, "tieB": tieB, "t": [], "mwu": [], "bm": [], "ks": [], "f": [], "poissonRatio": [], "effects": {}}
for eq in [False, True]:
    for alt in ALTS:
        r = stats.ttest_ind(grpB, grpA, equal_var=eq, alternative=alt)
        ci = stats.ttest_ind(grpB, grpA, equal_var=eq).confidence_interval(0.95)
        two["t"].append({"equalVar": eq, "alt": alt, "t": num(r.statistic), "p": num(r.pvalue), "df": num(r.df), "lo": num(ci.low), "hi": num(ci.high)})
a, b = np.array(grpA), np.array(grpB)
na, nb = len(a), len(b)
sp = math.sqrt(((na - 1) * a.var(ddof=1) + (nb - 1) * b.var(ddof=1)) / (na + nb - 2))
dval = (b.mean() - a.mean()) / sp
dfp = na + nb - 2
J = math.exp(special.gammaln(dfp / 2) - 0.5 * math.log(dfp / 2) - special.gammaln((dfp - 1) / 2))
two["effects"] = {"d": dval, "g": dval * J, "dSe": math.sqrt((na + nb) / (na * nb) + dval ** 2 / (2 * (na + nb))),
                  "ps": float((b[:, None] > a[None, :]).mean() + 0.5 * (b[:, None] == a[None, :]).mean()), "hl": float(np.median((b[:, None] - a[None, :]).ravel()))}
for (x, y, label) in [(small[:5], [11.9, 13.0, 12.4, 14.1, 10.0, 13.3], "smallExact"), (tieA, tieB, "ties"), (grpA, grpB, "large")]:
    for alt in ALTS:
        method = "exact" if label == "smallExact" else "asymptotic"
        r = stats.mannwhitneyu(y, x, alternative=alt, method=method)
        two["mwu"].append({"label": label, "a": list(x), "b": list(y), "alt": alt, "method": method, "U": num(r.statistic), "p": num(r.pvalue)})
for (x, y, label) in [(grpA, grpB, "groups"), (tieA, tieB, "ties")]:
    mine = {"greater": "less", "less": "greater", "two-sided": "two-sided"}
    for alt in ALTS:
        r = stats.brunnermunzel(x, y, alternative=mine[alt])
        two["bm"].append({"label": label, "a": list(x), "b": list(y), "alt": alt, "W": num(r.statistic), "p": num(r.pvalue)})
for (x, y, label) in [(grpA, grpB, "groups"), (tieA, tieB, "ties"), (small, skew, "unequal")]:
    for alt in ALTS:
        r = stats.ks_2samp(x, y, alternative=alt, method="exact")
        ra = stats.ks_2samp(x, y, alternative=alt, method="asymp")
        m_, n_ = len(x), len(y)
        en = m_ * n_ / (m_ + n_)
        two["ks"].append({"label": label, "a": list(x), "b": list(y), "alt": alt, "D": num(r.statistic), "pExact": num(r.pvalue), "pAsymp": num(ra.pvalue),
                          "pKolmogorov": num(stats.kstwobign.sf(math.sqrt(en) * r.statistic))})
for alt in ALTS:
    F = b.var(ddof=1) / a.var(ddof=1)
    lo, hi = stats.f.cdf(F, nb - 1, na - 1), stats.f.sf(F, nb - 1, na - 1)
    two["f"].append({"alt": alt, "F": F, "p": num({"less": lo, "greater": hi, "two-sided": min(1, 2 * min(lo, hi))}[alt]),
                     "lo": F / stats.f.ppf(0.975, nb - 1, na - 1), "hi": F / stats.f.ppf(0.025, nb - 1, na - 1)})
for eA, xA, eB, xB in [(12, 100.0, 25, 120.0), (3, 10.0, 0, 5.0), (40, 50.0, 41, 50.0)]:
    for alt in ALTS:
        p0 = xB / (xA + xB)
        two["poissonRatio"].append({"eA": eA, "xA": xA, "eB": eB, "xB": xB, "alt": alt, "p": num(stats.binomtest(eB, eA + eB, p0, alternative=alt).pvalue)})

# ═════════════ tabele ═════════════
tables = {"twoProp": [], "chi2": [], "fisher": [], "mood": None, "trend": None, "or": [], "rr": [], "cramer": []}
for kA, nA, kB, nB in [(30, 200, 45, 210), (5, 40, 1, 38), (120, 1000, 150, 1000)]:
    t = np.array([[kB, nB - kB], [kA, nA - kA]])
    c = stats.chi2_contingency(t, correction=False)
    zv = (kB / nB - kA / nA) / math.sqrt(((kA + kB) / (nA + nB)) * (1 - (kA + kB) / (nA + nB)) * (1 / nA + 1 / nB))
    tables["twoProp"].append({"kA": kA, "nA": nA, "kB": kB, "nB": nB, "z": zv, "z2": num(c.statistic), "p": num(c.pvalue)})
    rr = stats.contingency.relative_risk(kB, nB, kA, nA)
    ci = rr.confidence_interval(0.95)
    tables["rr"].append({"kA": kA, "nA": nA, "kB": kB, "nB": nB, "rr": num(rr.relative_risk), "lo": num(ci.low), "hi": num(ci.high)})
for t in [[[12, 5], [3, 10]], [[20, 15, 5], [10, 25, 15], [5, 10, 20]], [[2, 8], [7, 3]], [[50, 30], [40, 60]]]:
    for corr in [True, False]:
        c = stats.chi2_contingency(t, correction=corr)
        tables["chi2"].append({"table": t, "correction": corr, "stat": num(c.statistic), "p": num(c.pvalue), "df": int(c.dof), "expected": fl(c.expected_freq)})
    tables["cramer"].append({"table": t, "v": num(stats.contingency.association(np.array(t), method="cramer"))})
for t in [[[12, 5], [3, 10]], [[2, 8], [7, 3]], [[0, 5], [6, 4]], [[1, 0], [0, 1]], [[10, 10], [10, 10]]]:
    for alt in ALTS:
        r = stats.fisher_exact(t, alternative=alt)
        tables["fisher"].append({"table": t, "alt": alt, "or": num(r.statistic), "p": num(r.pvalue)})
    if min(min(r_) for r_ in t) > 0:
        o = stats.contingency.odds_ratio(t, kind="sample")
        ci = o.confidence_interval(0.95)
        tables["or"].append({"table": t, "or": num(o.statistic), "lo": num(ci.low), "hi": num(ci.high)})
md = stats.median_test(*g3)
tables["mood"] = {"groups": g3, "stat": num(md.statistic), "p": num(md.pvalue), "median": num(md.median)}
ev, tot, sc = np.array([4, 9, 15, 22]), np.array([50, 52, 48, 51]), np.array([0, 1, 2, 3])
pbar = ev.sum() / tot.sum()
T = (sc * (ev - tot * pbar)).sum()
V = pbar * (1 - pbar) * ((tot * sc ** 2).sum() - (tot * sc).sum() ** 2 / tot.sum())
tables["trend"] = {"events": ev.tolist(), "totals": tot.tolist(), "z": T / math.sqrt(V), "p": num(2 * stats.norm.sf(abs(T / math.sqrt(V))))}

# ═════════════ D ═════════════
groups = {"g3": g3, "anova": None, "kruskal": [], "levene": [], "tukey": None, "welch": None, "gamesHowell": [], "dunn": [], "friedman": None,
          "cochranQ": None, "rm": None, "twoWay": [], "srange": [], "nct": []}
fo = stats.f_oneway(*g3)
groups["anova"] = {"F": num(fo.statistic), "p": num(fo.pvalue)}
gt = [[1.0, 2, 2, 3], [2.0, 3, 3, 3, 4], [4.0, 4, 5, 6, 6]]
for gg, label in [(g3, "g3"), (gt, "ties")]:
    kw = stats.kruskal(*gg)
    groups["kruskal"].append({"label": label, "groups": gg, "H": num(kw.statistic), "p": num(kw.pvalue)})
for center in ["mean", "median"]:
    lv = stats.levene(*g3, center=center)
    groups["levene"].append({"center": center, "W": num(lv.statistic), "p": num(lv.pvalue)})
th = stats.tukey_hsd(*g3)
ci = th.confidence_interval(0.95)
groups["tukey"] = {"pairs": [{"i": i, "j": j, "diff": num(-th.statistic[i, j]), "p": num(th.pvalue[i, j]), "lo": num(-ci.high[i, j]), "hi": num(-ci.low[i, j])}
                             for i in range(3) for j in range(i + 1, 3)]}
k = len(g3)
ns = np.array([len(g) for g in g3]); ms = np.array([np.mean(g) for g in g3]); vs = np.array([np.var(g, ddof=1) for g in g3])
w = ns / vs; W = w.sum(); mw = (w * ms).sum() / W
A = (w * (ms - mw) ** 2).sum() / (k - 1); h = ((1 - w / W) ** 2 / (ns - 1)).sum()
Fw = A / (1 + 2 * (k - 2) / (k ** 2 - 1) * h); df2 = (k ** 2 - 1) / (3 * h)
groups["welch"] = {"F": Fw, "df2": df2, "p": num(stats.f.sf(Fw, k - 1, df2))}
for i in range(k):
    for j in range(i + 1, k):
        vi, vj = vs[i] / ns[i], vs[j] / ns[j]
        q = abs(ms[j] - ms[i]) / math.sqrt((vi + vj) / 2)
        dfg = (vi + vj) ** 2 / (vi ** 2 / (ns[i] - 1) + vj ** 2 / (ns[j] - 1))
        groups["gamesHowell"].append({"i": i, "j": j, "q": q, "df": dfg, "p": num(stats.studentized_range.sf(q, k, dfg))})
allv = np.concatenate([np.array(g) for g in gt]); rk = stats.rankdata(allv); N = len(allv)
_, cnt = np.unique(allv, return_counts=True)
S = N * (N + 1) / 12 - (cnt ** 3 - cnt).sum() / (12 * (N - 1))
starts = np.cumsum([0] + [len(g) for g in gt])
mr = [rk[starts[i]:starts[i + 1]].mean() for i in range(len(gt))]
raw = []
for i in range(len(gt)):
    for j in range(i + 1, len(gt)):
        zz = (mr[j] - mr[i]) / math.sqrt(S * (1 / len(gt[i]) + 1 / len(gt[j])))
        raw.append((i, j, zz, 2 * stats.norm.sf(abs(zz))))
ps = np.array([r_[3] for r_ in raw]); order = np.argsort(ps); m = len(ps)
holm = np.empty(m); run = 0
for rank_, idx in enumerate(order):
    run = max(run, min(1, (m - rank_) * ps[idx])); holm[idx] = run
for (i, j, zz, p), hp in zip(raw, holm):
    groups["dunn"].append({"i": i, "j": j, "z": zz, "pHolm": num(hp)})
groups["dunnGroups"] = gt
rm = np.round(rng.normal(20, 3, (8, 4)) + np.array([0, 0.8, 1.5, 0.3]) + rng.normal(0, 2, (8, 1)), 1)
rm[2, 1] = rm[2, 0]  # remis w wierszu
fr = stats.friedmanchisquare(*rm.T)
groups["friedman"] = {"rows": rm.tolist(), "stat": num(fr.statistic), "p": num(fr.pvalue)}
n_, k_ = rm.shape; G = rm.mean()
ssc = n_ * ((rm.mean(0) - G) ** 2).sum(); sss = k_ * ((rm.mean(1) - G) ** 2).sum(); sst = ((rm - G) ** 2).sum(); sse = sst - ssc - sss
Frm = (ssc / (k_ - 1)) / (sse / ((k_ - 1) * (n_ - 1)))
C = np.eye(k_) - 1 / k_; Sc = C @ np.cov(rm.T) @ C
eps = min(1.0, np.trace(Sc) ** 2 / ((k_ - 1) * (Sc ** 2).sum()))
groups["rm"] = {"F": Frm, "p": num(stats.f.sf(Frm, k_ - 1, (k_ - 1) * (n_ - 1))), "epsilon": eps, "pGG": num(stats.f.sf(Frm, eps * (k_ - 1), eps * (k_ - 1) * (n_ - 1)))}
cq = (rng.random((12, 3)) < np.array([0.3, 0.5, 0.7])).astype(int)
Cj = cq.sum(0); Ri = cq.sum(1); Nn = cq.sum(); kk = 3
Q = (kk - 1) * (kk * (Cj ** 2).sum() - Nn ** 2) / (kk * Nn - (Ri ** 2).sum())
groups["cochranQ"] = {"rows": cq.tolist(), "Q": Q, "p": num(stats.chi2.sf(Q, kk - 1))}


def two_way(y, fa, fb):
    la, lb = sorted(set(fa), key=fa.index), sorted(set(fb), key=fb.index)
    A_ = np.array([[1.0 * (v == l) for l in la[1:]] for v in fa]); B_ = np.array([[1.0 * (v == l) for l in lb[1:]] for v in fb])
    AB = np.array([[a_ * b_ for a_ in ra for b_ in rb] for ra, rb in zip(A_, B_)])
    one_ = np.ones((len(y), 1))
    rss = lambda X: float(((y - X @ np.linalg.lstsq(X, y, rcond=None)[0]) ** 2).sum())
    r_ab, r_a, r_b = rss(np.hstack([one_, A_, B_])), rss(np.hstack([one_, A_])), rss(np.hstack([one_, B_]))
    r_full = rss(np.hstack([one_, A_, B_, AB]))
    dfr = len(y) - len(la) * len(lb); ms_ = r_full / dfr
    out = []
    for src, ss, d_ in [("A", r_b - r_ab, len(la) - 1), ("B", r_a - r_ab, len(lb) - 1), ("A×B", r_ab - r_full, (len(la) - 1) * (len(lb) - 1))]:
        Fv = ss / d_ / ms_
        out.append({"source": src, "ss": ss, "df": d_, "F": Fv, "p": num(stats.f.sf(Fv, d_, dfr))})
    return out


for nper, label in [(4, "balanced"), (None, "unbalanced")]:
    fa, fb, y = [], [], []
    sizes = [[4, 4, 4], [4, 4, 4]] if nper else [[3, 5, 4], [6, 2, 4]]
    for i, a_ in enumerate(["gpuA", "gpuB"]):
        for j, b_ in enumerate(["low", "mid", "high"]):
            for _ in range(sizes[i][j]):
                fa.append(a_); fb.append(b_); y.append(round(float(rng.normal(30 + 3 * i + 2 * j + (2.5 if i == 1 and j == 2 else 0), 1.5)), 2))
    groups["twoWay"].append({"label": label, "y": y, "a": fa, "b": fb, "rows": two_way(np.array(y), fa, fb)})
for q, k3, dfv in [(3.5, 3, 20), (2.0, 4, 10), (4.2, 5, 5), (3.0, 2, 1000), (5.5, 3, 2.5), (1.0, 6, 30)]:
    groups["srange"].append({"q": q, "k": k3, "df": dfv, "cdf": num(stats.studentized_range.cdf(q, k3, dfv)), "ppf95": num(stats.studentized_range.ppf(0.95, k3, dfv))})
for t_, dfv, nc in [(2.0, 10, 1.5), (-1.0, 5, 0.5), (2.1, 38, 2.8), (0.0, 3, -1.0), (1.7, 100, 3.0), (3.0, 1.5, 2.0)]:
    groups["nct"].append({"t": t_, "df": dfv, "nc": nc, "cdf": num(stats.nct.cdf(t_, dfv, nc)), "sf": num(stats.nct.sf(t_, dfv, nc))})

# ═════════════ E ═════════════
fit = {"chi2": [], "ks": [], "kstwo": [], "ksone": [], "anderson": [], "shapiro": [], "lilliefors": []}
obs = [18, 25, 22, 15, 20]
fit["chi2"].append({"obs": obs, "exp": None, "ddof": 0, "stat": num(stats.chisquare(obs).statistic), "p": num(stats.chisquare(obs).pvalue)})
r = stats.chisquare(obs, f_exp=np.array([0.1, 0.3, 0.2, 0.2, 0.2]) * sum(obs), ddof=1)
fit["chi2"].append({"obs": obs, "exp": [0.1, 0.3, 0.2, 0.2, 0.2], "ddof": 1, "stat": num(r.statistic), "p": num(r.pvalue)})
xs_norm = np.round(rng.normal(0.2, 1.1, 30), 3)
for xx, label in [(xs_norm, "norm30"), (np.array(skew), "skew")]:
    cdf = (lambda v: stats.norm.cdf(v, 0, 1)) if label == "norm30" else (lambda v: stats.norm.cdf(v, 7.5, 4))
    loc, sc_ = (0, 1) if label == "norm30" else (7.5, 4)
    for alt in ALTS:
        re = stats.ks_1samp(xx, stats.norm.cdf, args=(loc, sc_), alternative=alt, method="exact")
        ra = stats.ks_1samp(xx, stats.norm.cdf, args=(loc, sc_), alternative=alt, method="asymp")
        fit["ks"].append({"label": label, "x": xx.tolist(), "loc": loc, "scale": sc_, "alt": alt, "D": num(re.statistic), "pExact": num(re.pvalue), "pAsymp": num(ra.pvalue)})
def kstwo_mp(n, d):
    """Dokładna dystrybuanta KS algorytmem Marsaglii–Tsanga–Wanga w arytmetyce mpmath (40 cyfr) — scipy.kstwo traci ok. 1e-7 przy n = 400."""
    import mpmath as mp
    mp.mp.dps = 40
    d = mp.mpf(repr(d)); k = int(n * d) + 1; m = 2 * k - 1; h = k - n * d
    H = mp.matrix(m, m)
    for i in range(m):
        for j in range(m):
            H[i, j] = 0 if i - j + 1 < 0 else 1
    for i in range(m):
        H[i, 0] -= h ** (i + 1); H[m - 1, i] -= h ** (m - i)
    if 2 * h - 1 > 0:
        H[m - 1, 0] += (2 * h - 1) ** m
    for i in range(m):
        for j in range(m):
            if i - j + 1 > 0:
                H[i, j] /= mp.factorial(i - j + 1)
    s = (H ** n)[k - 1, k - 1]
    for i in range(1, n + 1):
        s = s * i / n
    return float(s)


for n_, d_ in [(5, 0.3), (10, 0.25), (30, 0.2), (100, 0.1), (400, 0.05), (20, 0.5)]:
    fit["kstwo"].append({"n": n_, "d": d_, "cdf": num(stats.kstwo.cdf(d_, n_)), "cdfMp": kstwo_mp(n_, d_)})
    fit["ksone"].append({"n": n_, "d": d_, "sf": num(stats.ksone.sf(d_, n_))})
for xx, label in [(xs_norm, "norm30"), (np.array(skew), "skew"), (np.array(small), "small")]:
    ad = stats.anderson(xx, dist="norm")
    n_ = len(xx); A2 = float(ad.statistic); As = A2 * (1 + 0.75 / n_ + 2.25 / n_ ** 2)
    if As >= 0.6: p = math.exp(1.2937 - 5.709 * As + 0.0186 * As ** 2)
    elif As >= 0.34: p = math.exp(0.9177 - 4.279 * As - 1.38 * As ** 2)
    elif As >= 0.2: p = 1 - math.exp(-8.318 + 42.796 * As - 59.938 * As ** 2)
    else: p = 1 - math.exp(-13.436 + 101.14 * As - 223.73 * As ** 2)
    fit["anderson"].append({"label": label, "x": xx.tolist(), "A2": A2, "crit": fl(ad.critical_values), "p": p})
for xx in [[1.0, 2.5, 2.7], [3.1, 4.4, 2.0, 5.9, 4.0], [2.0, 3, 3, 4, 7, 8, 8.5, 12], ties, small, skew, xs_norm.tolist(), np.round(rng.exponential(2, 60), 3).tolist(),
           np.round(rng.normal(0, 1, 400), 4).tolist()]:
    sh = stats.shapiro(xx)
    fit["shapiro"].append({"x": list(map(float, xx)), "W": num(sh.statistic), "p": num(sh.pvalue)})
for xx, label in [(xs_norm, "norm30"), (np.array(skew), "skew"), (np.round(rng.normal(0, 1, 150), 3), "norm150")]:
    s_ = np.sort(xx); n_ = len(s_); zz = stats.norm.cdf((s_ - s_.mean()) / s_.std(ddof=1)); i_ = np.arange(1, n_ + 1)
    D = max((i_ / n_ - zz).max(), (zz - (i_ - 1) / n_).max())
    dd_, nn_ = (D * (n_ / 100) ** 0.49, 100) if n_ > 100 else (D, n_)
    pdw = math.exp(-7.01256 * dd_ ** 2 * (nn_ + 2.78019) + 2.99587 * dd_ * math.sqrt(nn_ + 2.78019) - 0.122119 + 0.974598 / math.sqrt(nn_) + 1.67997 / nn_)
    mc = stats.goodness_of_fit(stats.norm, xx, statistic="ks", n_mc_samples=4000, rng=np.random.default_rng(1))
    fit["lilliefors"].append({"label": label, "x": xx.tolist(), "D": D, "pDW": min(1.0, pdw), "pMC": num(mc.pvalue)})

# ═════════════ F i G ═════════════
assoc = {"pearson": [], "spearman": [], "kendall": [], "pb": None, "runs": [], "ljung": None, "dw": None, "mk": [], "kpss": [], "adf": [], "pettitt": None, "chow": None}
xc = np.round(rng.normal(0, 1, 18), 2); yc = np.round(0.5 * xc + rng.normal(0, 1, 18), 2)
for alt in ALTS:
    r = stats.pearsonr(xc, yc, alternative=alt); ci = r.confidence_interval(0.95)
    assoc["pearson"].append({"x": xc.tolist(), "y": yc.tolist(), "alt": alt, "r": num(r.statistic), "p": num(r.pvalue), "lo": num(ci.low), "hi": num(ci.high)})
    s_ = stats.spearmanr(xc, yc, alternative=alt)
    assoc["spearman"].append({"alt": alt, "rho": num(s_.statistic), "p": num(s_.pvalue)})
xk = [1.0, 2, 3, 4, 5, 6, 7, 8, 9, 10]; yk = [2.0, 1, 4, 3, 6, 5, 8, 10, 7, 9]
xt = [1.0, 2, 2, 3, 4, 4, 4, 5, 6, 7, 8]; yt = [1.0, 3, 2, 2, 5, 4, 6, 6, 8, 7, 7]
for xx, yy, method in [(xk, yk, "exact"), (xt, yt, "asymptotic"), (xc.tolist(), yc.tolist(), "asymptotic")]:
    for alt in ALTS:
        kt = stats.kendalltau(xx, yy, alternative=alt, method=method)
        assoc["kendall"].append({"x": xx, "y": yy, "alt": alt, "method": method, "tau": num(kt.statistic), "p": num(kt.pvalue)})
g01 = (rng.random(20) < 0.5).astype(int); vals = np.round(rng.normal(5, 1, 20) + 0.8 * g01, 2)
pb = stats.pointbiserialr(g01, vals)
assoc["pb"] = {"g": g01.tolist(), "v": vals.tolist(), "r": num(pb.statistic), "p": num(pb.pvalue)}


def runs_exact(signs):
    n1 = sum(signs); n2 = len(signs) - n1; N = n1 + n2
    R = 1 + sum(1 for i in range(1, N) if signs[i] != signs[i - 1])
    def prob(r):
        if r % 2 == 0:
            kk_ = r // 2
            return 2 * math.comb(n1 - 1, kk_ - 1) * math.comb(n2 - 1, kk_ - 1) / math.comb(N, n1)
        kk_ = (r - 1) // 2
        c = lambda n, k: math.comb(n, k) if 0 <= k <= n else 0
        return (c(n1 - 1, kk_ - 1) * c(n2 - 1, kk_) + c(n1 - 1, kk_) * c(n2 - 1, kk_ - 1)) / math.comb(N, n1)
    lo = sum(prob(r) for r in range(2, R + 1)); hi = sum(prob(r) for r in range(R, N + 1))
    mu = 2 * n1 * n2 / N + 1; var = 2 * n1 * n2 * (2 * n1 * n2 - N) / (N ** 2 * (N - 1))
    z = (R - mu) / math.sqrt(var)
    return {"R": R, "pExactTwo": min(1, 2 * min(lo, hi)), "pExactLess": lo, "z": z, "pNormal": 2 * stats.norm.sf(abs(z))}


for xx in [skew, np.round(np.cumsum(rng.normal(0, 1, 40)), 2).tolist(), [1.0, 9, 2, 8, 3, 7, 4, 6, 5, 10, 0, 11]]:
    med = float(np.median(xx)); sg = [v > med for v in xx if v != med]
    assoc["runs"].append({"x": list(map(float, xx)), **runs_exact(sg)})
ts = np.zeros(80)
for t_ in range(1, 80):
    ts[t_] = 0.6 * ts[t_ - 1] + rng.normal()
ts = np.round(ts, 3); m_ = ts.mean(); den = ((ts - m_) ** 2).sum()
acf = np.array([((ts[:80 - k] - m_) * (ts[k:] - m_)).sum() / den for k in range(0, 11)])
Qlb = 80 * 82 * (acf[1:11] ** 2 / (80 - np.arange(1, 11))).sum(); Qbp = 80 * (acf[1:11] ** 2).sum()
assoc["ljung"] = {"x": ts.tolist(), "acf": acf.tolist(), "Q": Qlb, "p": num(stats.chi2.sf(Qlb, 10)), "Qbp": Qbp}
resid = np.round(rng.normal(0, 1, 30), 3)
assoc["dw"] = {"e": resid.tolist(), "dw": float((np.diff(resid) ** 2).sum() / (resid ** 2).sum())}
for xx in [np.round(np.arange(25) * 0.1 + rng.normal(0, 1, 25), 2), np.array([3.0, 3, 4, 3, 5, 5, 6, 5, 7, 7, 7, 8])]:
    n_ = len(xx); S_ = sum(np.sign(xx[j] - xx[i]) for i in range(n_) for j in range(i + 1, n_))
    _, cnt = np.unique(xx, return_counts=True)
    var = (n_ * (n_ - 1) * (2 * n_ + 5) - (cnt * (cnt - 1) * (2 * cnt + 5)).sum()) / 18
    z = (S_ - np.sign(S_)) / math.sqrt(var)
    sen = np.median([(xx[j] - xx[i]) / (j - i) for i in range(n_) for j in range(i + 1, n_)])
    assoc["mk"].append({"x": xx.tolist(), "S": float(S_), "var": var, "z": z, "p": num(2 * stats.norm.sf(abs(z))), "sen": float(sen)})
for xx, reg in [(ts, "c"), (np.round(np.cumsum(rng.normal(0, 1, 120)), 3), "c"), (np.round(np.arange(100) * 0.05 + rng.normal(0, 1, 100), 3), "ct")]:
    n_ = len(xx); X = np.ones((n_, 1)) if reg == "c" else np.column_stack([np.ones(n_), np.arange(1, n_ + 1)])
    e = xx - X @ np.linalg.lstsq(X, xx, rcond=None)[0]; L = int(math.ceil(12 * (n_ / 100) ** 0.25))
    lr = (e ** 2).sum() + 2 * sum((1 - l / (L + 1)) * (e[l:] * e[:-l]).sum() for l in range(1, L + 1))
    eta = (np.cumsum(e) ** 2).sum() / (n_ ** 2 * (lr / n_))
    assoc["kpss"].append({"x": xx.tolist(), "regression": reg, "lags": L, "eta": eta})
    lags = 2
    dy = np.diff(xx)
    rows = []; tgt = []
    for t_ in range(lags, n_ - 1):
        row = [xx[t_], 1.0] + ([t_ + 1.0] if reg == "ct" else []) + [dy[t_ - l] for l in range(1, lags + 1)]
        rows.append(row); tgt.append(dy[t_])
    Xa = np.array(rows); ya = np.array(tgt); beta, *_ = np.linalg.lstsq(Xa, ya, rcond=None)
    res = ya - Xa @ beta; s2 = (res ** 2).sum() / (len(ya) - Xa.shape[1]); cov = s2 * np.linalg.inv(Xa.T @ Xa)
    assoc["adf"].append({"x": xx.tolist(), "regression": reg, "lags": lags, "tau": float(beta[0] / math.sqrt(cov[0, 0])), "nobs": len(ya)})
pt = np.round(np.concatenate([rng.normal(10, 1, 20), rng.normal(11.5, 1, 15)]), 2); n_ = len(pt)
U = [sum(np.sign(pt[i] - pt[j]) for i in range(t_ + 1) for j in range(t_ + 1, n_)) for t_ in range(n_ - 1)]
K = max(abs(u) for u in U)
assoc["pettitt"] = {"x": pt.tolist(), "K": float(K), "at": int(np.argmax(np.abs(U))), "p": min(1.0, 2 * math.exp(-6 * K ** 2 / (n_ ** 3 + n_ ** 2)))}
xch = np.arange(40.0); ych = np.round(np.where(xch < 25, 2 + 0.3 * xch, 2 + 0.3 * 25 + 0.8 * (xch - 25)) + rng.normal(0, 1, 40), 2)
rss = lambda X, y: float(((y - X @ np.linalg.lstsq(X, y, rcond=None)[0]) ** 2).sum())
Xf = lambda s: np.column_stack([np.ones(len(s)), s])
r_p, r_1, r_2 = rss(Xf(xch), ych), rss(Xf(xch[:25]), ych[:25]), rss(Xf(xch[25:]), ych[25:])
Fc = ((r_p - r_1 - r_2) / 2) / ((r_1 + r_2) / (40 - 4))
assoc["chow"] = {"x": xch.tolist(), "y": ych.tolist(), "break": 25, "F": Fc, "p": num(stats.f.sf(Fc, 2, 36))}

# ═════════════ H ═════════════
spatial = {}
counts = rng.poisson(rng.gamma(2, 2, 30)).tolist()
cm, cv = np.mean(counts), np.var(counts, ddof=1); chi = (len(counts) - 1) * cv / cm
spatial["quadrat"] = {"counts": counts, "chi2": chi, "pGreater": num(stats.chi2.sf(chi, len(counts) - 1))}
pts3 = np.round(rng.random((40, 3)) * 10, 3); pts2 = np.round(np.concatenate([rng.normal(3, 0.5, (15, 2)), rng.random((15, 2)) * 10]), 3)
for pts, vol, label in [(pts3, 1000.0, "uniform3d"), (pts2, 100.0, "clustered2d")]:
    Dm = np.sqrt(((pts[:, None, :] - pts[None, :, :]) ** 2).sum(-1)); np.fill_diagonal(Dm, np.inf)
    nn = Dm.min(1); n_ = len(pts); dim = pts.shape[1]; lam = n_ / vol; ub = math.pi if dim == 2 else 4 * math.pi / 3
    mom = lambda k_: math.gamma(1 + k_ / dim) * (lam * ub) ** (-k_ / dim)
    E1 = mom(1); se = math.sqrt(mom(2) - E1 ** 2) / math.sqrt(n_); z = (nn.mean() - E1) / se
    np.fill_diagonal(Dm, 0)
    radii = [0.5, 1.0, 2.0, 3.0]
    Kr = [vol * ((Dm <= r_) .sum() - n_) / (n_ * (n_ - 1)) for r_ in radii]
    spatial.setdefault("clark", []).append({"label": label, "points": pts.tolist(), "volume": vol, "R": nn.mean() / E1, "z": z, "p": num(2 * stats.norm.sf(abs(z))),
                                            "radii": radii, "K": Kr, "L": [(k_ / ub) ** (1 / dim) for k_ in Kr]})
grid = np.array([[i, j] for i in range(6) for j in range(6)], dtype=float)
val = np.round(grid[:, 0] * 0.5 + rng.normal(0, 1, 36), 2)
Wm = (np.sqrt(((grid[:, None] - grid[None]) ** 2).sum(-1)) <= 1.0).astype(float); np.fill_diagonal(Wm, 0)
n_ = 36; z_ = val - val.mean(); S0 = Wm.sum(); I = n_ / S0 * (z_ @ Wm @ z_) / (z_ @ z_)
S1 = 0.5 * ((Wm + Wm.T) ** 2).sum(); S2 = ((Wm.sum(1) + Wm.sum(0)) ** 2).sum(); b2 = n_ * (z_ ** 4).sum() / (z_ @ z_) ** 2; EI = -1 / (n_ - 1)
VI = (n_ * ((n_ ** 2 - 3 * n_ + 3) * S1 - n_ * S2 + 3 * S0 ** 2) - b2 * ((n_ ** 2 - n_) * S1 - 2 * n_ * S2 + 6 * S0 ** 2)) / ((n_ - 1) * (n_ - 2) * (n_ - 3) * S0 ** 2) - EI ** 2
zI = (I - EI) / math.sqrt(VI)
Ws = Wm + np.eye(n_); Wi = Ws.sum(1); Sg = math.sqrt((val ** 2).mean() - val.mean() ** 2)
Gi = (Ws @ val - val.mean() * Wi) / (Sg * np.sqrt((n_ * (Ws ** 2).sum(1) - Wi ** 2) / (n_ - 1)))
spatial["moran"] = {"grid": grid.tolist(), "values": val.tolist(), "radius": 1.0, "I": I, "z": zI, "p": num(2 * stats.norm.sf(abs(zI))), "Gi": Gi.tolist()}
A3 = np.round(rng.normal([0, 0, 0], [1, 1, 2], (20, 3)), 3); B3 = np.round(rng.normal([0.8, 0, 0.5], [1, 1, 2], (25, 3)), 3)
d_ = B3.mean(0) - A3.mean(0); Sp = ((len(A3) - 1) * np.cov(A3.T) + (len(B3) - 1) * np.cov(B3.T)) / (len(A3) + len(B3) - 2)
T2 = len(A3) * len(B3) / (len(A3) + len(B3)) * d_ @ np.linalg.solve(Sp, d_); p_ = 3; dfd = len(A3) + len(B3) - p_ - 1
Fh = dfd / (p_ * (len(A3) + len(B3) - 2)) * T2
mean_d = lambda X, Y: np.sqrt(((X[:, None] - Y[None]) ** 2).sum(-1)).mean()
E3 = 2 * mean_d(A3, B3) - mean_d(A3, A3) - mean_d(B3, B3)
spatial["hotelling"] = {"a": A3.tolist(), "b": B3.tolist(), "T2": T2, "F": Fh, "p": num(stats.f.sf(Fh, p_, dfd)), "energy": E3,
                        "energy1d": float(stats.energy_distance(A3[:, 2], B3[:, 2]) ** 2), "a1d": A3[:, 2].tolist(), "b1d": B3[:, 2].tolist()}
ang = np.round(rng.vonmises(0.7, 1.2, 25), 4); Rn = math.hypot(np.cos(ang).sum(), np.sin(ang).sum()); n_ = 25
vec = rng.normal([0.3, 0.2, 1.0], 1, (30, 3)); u = vec / np.linalg.norm(vec, axis=1)[:, None]; Rb3 = np.linalg.norm(u.sum(0)) / 30
spatial["rayleigh"] = {"angles": ang.tolist(), "Z": Rn ** 2 / n_, "p": min(1.0, math.exp(math.sqrt(1 + 4 * n_ + 4 * (n_ ** 2 - Rn ** 2)) - (1 + 2 * n_))),
                       "vectors": np.round(vec, 6).tolist(), "S3": 3 * 30 * Rb3 ** 2, "p3": num(stats.chi2.sf(3 * 30 * Rb3 ** 2, 3))}

# ═════════════ I i J ═════════════
surv = {}
tA = np.round(rng.exponential(10, 25), 1); eA = (rng.random(25) < 0.75).astype(int)
tB = np.round(rng.exponential(16, 22), 1); eB = (rng.random(22) < 0.7).astype(int)
tA[3] = tA[5]; eA[3] = 1; eA[5] = 0  # remis zdarzenie/cenzura
cd = stats.CensoredData(uncensored=tA[eA == 1], right=tA[eA == 0]); res = stats.ecdf(cd)
evt = np.unique(tA[eA == 1])
cil = res.sf.confidence_interval(0.95, method="linear"); cll = res.sf.confidence_interval(0.95, method="log-log")
surv["km"] = {"times": tA.tolist(), "events": eA.tolist(), "at": evt.tolist(), "S": fl(res.sf.evaluate(evt)), "linLo": fl(cil.low.evaluate(evt)), "linHi": fl(cil.high.evaluate(evt)),
              "llLo": fl(cll.low.evaluate(evt)), "llHi": fl(cll.high.evaluate(evt))}
cdB = stats.CensoredData(uncensored=tB[eB == 1], right=tB[eB == 0])
surv["logrank"] = {"timesB": tB.tolist(), "eventsB": eB.tolist(), "tests": []}
for alt in ALTS:  # scipy 'greater' = przetrwanie w drugiej grupie (b) lepsze — tak jak u nas
    lr = stats.logrank(cd, cdB, alternative=alt)
    surv["logrank"]["tests"].append({"alt": alt, "z": num(lr.statistic), "p": num(lr.pvalue)})
Xc = np.column_stack([np.round(rng.normal(0, 1, 47), 2), (rng.random(47) < 0.5).astype(float)])
tc = np.concatenate([tA, tB]); ec = np.concatenate([eA, eB])


def neg_pll(beta):
    eta = Xc @ beta; ll = 0.0
    for t_ in np.unique(tc[ec == 1]):
        risk = tc >= t_; dead = (tc == t_) & (ec == 1)
        ll += eta[dead].sum() - dead.sum() * np.log(np.exp(eta[risk]).sum())
    return -ll


opt = optimize.minimize(neg_pll, np.zeros(2), method="BFGS", options={"gtol": 1e-10})
hstep = 1e-4; Hm = np.zeros((2, 2))
for i in range(2):
    for j in range(2):
        e_i = np.eye(2)[i] * hstep; e_j = np.eye(2)[j] * hstep
        Hm[i, j] = (neg_pll(opt.x + e_i + e_j) - neg_pll(opt.x + e_i - e_j) - neg_pll(opt.x - e_i + e_j) + neg_pll(opt.x - e_i - e_j)) / (4 * hstep ** 2)
surv["cox"] = {"times": tc.tolist(), "events": ec.tolist(), "X": Xc.tolist(), "beta": opt.x.tolist(), "se": np.sqrt(np.diag(np.linalg.inv(Hm))).tolist(),
               "lr": 2 * (neg_pll(np.zeros(2)) - opt.fun)}
gx = np.array([9.8, 10.1, 10.4, 9.9, 10.0, 10.2, 9.7, 10.3, 12.6, 10.1])
G = abs(gx - gx.mean()).max() / gx.std(ddof=1); n_ = len(gx); tg = math.sqrt(n_ * (n_ - 2) * G ** 2 / ((n_ - 1) ** 2 - n_ * G ** 2))
surv["grubbs"] = {"x": gx.tolist(), "G": G, "p": min(1.0, 2 * n_ * stats.t.sf(tg, n_ - 2)), "pMax": min(1.0, n_ * stats.t.sf(tg, n_ - 2))}

# ═════════════ część 7 ═════════════
plan = {"powerT": [], "sampleSize": [], "powerProp": [], "adjust": None, "tost": [], "sequential": [], "pocock": {}, "obf": {}, "effects": None}
for d_, n_, design, alt in [(0.5, 64, "two-sample", "two-sided"), (0.3, 20, "one-sample", "greater"), (0.8, 15, "paired", "two-sided"), (-0.4, 50, "two-sample", "less"), (0.2, 200, "two-sample", "two-sided")]:
    dfv = 2 * n_ - 2 if design == "two-sample" else n_ - 1
    ncp = d_ * (math.sqrt(n_ / 2) if design == "two-sample" else math.sqrt(n_))
    if alt == "two-sided":
        c = stats.t.ppf(0.975, dfv); pw = stats.nct.sf(c, dfv, ncp) + stats.nct.cdf(-c, dfv, ncp)
    elif alt == "greater":
        pw = stats.nct.sf(stats.t.ppf(0.95, dfv), dfv, ncp)
    else:
        pw = stats.nct.cdf(-stats.t.ppf(0.95, dfv), dfv, ncp)
    plan["powerT"].append({"effect": d_, "n": n_, "design": design, "alt": alt, "power": float(pw)})


def power_two(d_, n_):
    dfv = 2 * n_ - 2; ncp = d_ * math.sqrt(n_ / 2); c = stats.t.ppf(0.975, dfv)
    return stats.nct.sf(c, dfv, ncp) + stats.nct.cdf(-c, dfv, ncp)


for d_ in [0.5, 0.8, 0.2]:
    n_ = 2
    while power_two(d_, n_) < 0.8:
        n_ += 1
    plan["sampleSize"].append({"effect": d_, "n": n_})
for pA, pB, n_ in [(0.1, 0.15, 500), (0.3, 0.25, 800), (0.02, 0.04, 2000)]:
    pbar = (pA + pB) / 2; se0 = math.sqrt(2 * pbar * (1 - pbar) / n_); se1 = math.sqrt((pA * (1 - pA) + pB * (1 - pB)) / n_); z = stats.norm.ppf(0.975); dl = pB - pA
    zb = stats.norm.ppf(0.8)
    nreq = math.ceil((z * math.sqrt(2 * pbar * (1 - pbar)) + zb * math.sqrt(pA * (1 - pA) + pB * (1 - pB))) ** 2 / dl ** 2)
    plan["powerProp"].append({"pA": pA, "pB": pB, "n": n_, "power": stats.norm.cdf((dl - z * se0) / se1) + stats.norm.cdf((-dl - z * se0) / se1), "nRequired": nreq})
pv = [0.001, 0.008, 0.039, 0.041, 0.042, 0.06, 0.074, 0.205, 0.5, 0.012]
m = len(pv); o = np.argsort(pv, kind="stable"); holm = np.empty(m); run = 0
for r_, i in enumerate(o):
    run = max(run, min(1, (m - r_) * pv[i])); holm[i] = run
plan["adjust"] = {"p": pv, "bh": fl(stats.false_discovery_control(pv, method="bh")), "holm": holm.tolist(), "bonf": [min(1, p * m) for p in pv]}
for low, high in [(-1.0, 1.0), (-2.0, 2.5), (0.5, 3.0)]:
    lowp = stats.ttest_ind(np.array(grpB) - low, grpA, equal_var=False, alternative="greater").pvalue
    highp = stats.ttest_ind(np.array(grpB) - high, grpA, equal_var=False, alternative="less").pvalue
    ci90 = stats.ttest_ind(grpB, grpA, equal_var=False).confidence_interval(0.9)
    plan["tost"].append({"low": low, "high": high, "p": float(max(lowp, highp)), "lo": float(ci90.low), "hi": float(ci90.high)})
for bnd in [[2.5, 2.5], [2.289, 2.289, 2.289], [4.562, 3.226, 2.634, 2.281, 2.040], [1.96] * 4]:
    K_ = len(bnd); corr = np.array([[math.sqrt(min(i, j) / max(i, j)) for j in range(1, K_ + 1)] for i in range(1, K_ + 1)])
    inside = stats.multivariate_normal(mean=np.zeros(K_), cov=corr, allow_singular=False).cdf(np.array(bnd), lower_limit=-np.array(bnd), rng=np.random.default_rng(3))
    plan["sequential"].append({"boundaries": bnd, "total": float(1 - inside)})
plan["pocock"] = {"2": 2.178, "3": 2.289, "4": 2.361, "5": 2.413}
plan["obf"] = {"2": 1.977, "3": 2.004, "4": 2.024, "5": 2.040}

fixture = {"meta": {"numpy": np.__version__, "scipy": __import__("scipy").__version__}, "one": one, "two": two, "tables": tables, "groups": groups,
           "fit": fit, "assoc": assoc, "spatial": spatial, "surv": surv, "plan": plan}
(OUT / "htest.json").write_text(json.dumps(fixture, indent=1, ensure_ascii=False, default=float) + "\n", encoding="utf-8")
print("zapisano", OUT / "htest.json")
