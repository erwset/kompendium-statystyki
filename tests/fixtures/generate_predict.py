"""
Wartości wzorcowe dla src/stats/predict.ts (lekcje 14.11–14.16).

Uruchomienie (z katalogu projektu):   python tests/fixtures/generate_predict.py
Wymaga: numpy, scipy (sprawdzone z Python 3.13, numpy 2.2.5, scipy 1.18.1). scikit-learn w środowisku NIE MA,
więc wzorce policzone są NIEZALEŻNIE (inną drogą niż w TypeScript):
  • regresja logistyczna z karą — ta sama funkcja celu (średnia strata logarytmiczna + λ × kara, cechy
    standaryzowane ddof = 0, przesunięcie bez kary) minimalizowana scipy.optimize.minimize(L-BFGS-B);
    lasso przepisane na zadanie gładkie β = β⁺ − β⁻ z ograniczeniami β⁺, β⁻ ≥ 0 (TS: spadek po współrzędnych),
  • tabela pomyłek, koszty, ROC, precyzja–czułość — liczenie wprost dla każdego progu osobno (TS: jeden przebieg
    po posortowanych wynikach); AUC — statystyka U z scipy.stats.mannwhitneyu / (n₁ × n₀),
  • koszyki kalibracji — logika sklearn.calibration.calibration_curve (np.searchsorted), z pustymi koszykami,
  • Platt — scipy.optimize.minimize na stracie logarytmicznej (TS: metoda Newtona),
  • izotoniczna — scipy.optimize.isotonic_regression z wagami po scaleniu remisów (TS: własny PAV), np.interp,
  • CART — rekurencja z maskami numpy, każdy próg liczony od nowa (TS: przesuwanie liczników po sortowaniu).
Tworzy obok siebie plik predict.json. Skrypt jest deterministyczny (stałe ziarno).
"""
from __future__ import annotations

import json
import math
from pathlib import Path

import numpy as np
from scipy import optimize, stats

OUT = Path(__file__).resolve().parent
rng = np.random.default_rng(14112026)


def fl(a):
    return [float(x) for x in np.asarray(a).ravel()]


def num(v):
    v = float(v)
    if math.isnan(v):
        return "NaN"
    if math.isinf(v):
        return "Infinity" if v > 0 else "-Infinity"
    return v


out = {}

# --- dane „odejście gracza": 5 cech, dwie bez związku, dwie skorelowane ---
n = 120
sessions = rng.poisson(8, n).astype(float)
days_since = np.round(rng.exponential(5, n), 2)
noise1 = np.round(rng.normal(0, 1, n), 3)
playtime = np.round(sessions * 0.5 + rng.normal(0, 1, n), 3)  # skorelowana z sessions
noise2 = np.round(rng.uniform(0, 10, n), 3)
eta = -0.5 - 0.25 * (sessions - 8) + 0.3 * (days_since - 5)
y = (rng.uniform(size=n) < 1 / (1 + np.exp(-eta))).astype(int)
X = np.column_stack([sessions, days_since, noise1, playtime, noise2])
out["columns"] = [fl(X[:, j]) for j in range(X.shape[1])]
out["y"] = [int(v) for v in y]

means = X.mean(axis=0)
sds = X.std(axis=0, ddof=0)
Z = (X - means) / sds


def mean_logloss(b0, beta):
    e = b0 + Z @ beta
    return float(np.mean(np.logaddexp(0, e) - y * e))


def fit_ridge(lam):
    def f(t):
        b0, beta = t[0], t[1:]
        e = b0 + Z @ beta
        p = 1 / (1 + np.exp(-e))
        val = np.mean(np.logaddexp(0, e) - y * e) + lam * 0.5 * np.sum(beta ** 2)
        g0 = np.mean(p - y)
        g = Z.T @ (p - y) / n + lam * beta
        return val, np.concatenate([[g0], g])
    r = optimize.minimize(f, np.zeros(1 + Z.shape[1]), jac=True, method="L-BFGS-B", options={"ftol": 1e-16, "gtol": 1e-13, "maxiter": 20000})
    return r.x[0], r.x[1:]


def fit_lasso(lam):
    p_ = Z.shape[1]

    def f(t):
        b0, bp, bm = t[0], t[1:1 + p_], t[1 + p_:]
        beta = bp - bm
        e = b0 + Z @ beta
        p = 1 / (1 + np.exp(-e))
        val = np.mean(np.logaddexp(0, e) - y * e) + lam * np.sum(bp + bm)
        g = Z.T @ (p - y) / n
        return val, np.concatenate([[np.mean(p - y)], g + lam, -g + lam])
    bounds = [(None, None)] + [(0, None)] * (2 * p_)
    r = optimize.minimize(f, np.zeros(1 + 2 * p_), jac=True, method="L-BFGS-B", bounds=bounds, options={"ftol": 1e-16, "gtol": 1e-13, "maxiter": 20000})
    return r.x[0], r.x[1:1 + p_] - r.x[1 + p_:]


fits = []
for pen, lam in [("ridge", 0.05), ("ridge", 0.5), ("lasso", 0.02), ("lasso", 0.06)]:
    b0, beta = fit_ridge(lam) if pen == "ridge" else fit_lasso(lam)
    orig = beta / sds
    fits.append({
        "penalty": pen, "lambda": lam, "intercept": float(b0), "coefficients": fl(beta),
        "originalIntercept": float(b0 - orig @ means), "originalCoefficients": fl(orig),
        "meanLogLoss": mean_logloss(b0, beta),
    })
out["penalized"] = fits
out["lambdaMax"] = float(np.max(np.abs(Z.T @ (y - y.mean()) / n)))

# --- wyniki modelu (z remisami) ---
scores = np.round(1 / (1 + np.exp(-(eta + rng.normal(0, 0.8, n)))), 2)
out["scores"] = fl(scores)

def cm_at(t):
    pred = scores >= t
    return int(np.sum(pred & (y == 1))), int(np.sum(pred & (y == 0))), int(np.sum(~pred & (y == 0))), int(np.sum(~pred & (y == 1)))

tp, fp, tn, fn = cm_at(0.5)
out["confusion05"] = {"tp": tp, "fp": fp, "tn": tn, "fn": fn,
                      "precision": tp / (tp + fp), "recall": tp / (tp + fn), "specificity": tn / (tn + fp),
                      "f1": 2 * tp / (2 * tp + fp + fn), "accuracy": (tp + tn) / n}

thresholds = np.concatenate([[np.inf], np.sort(np.unique(scores))[::-1]])
fpr, tpr, prec, costs = [], [], [], []
P, N = y.sum(), n - y.sum()
for t in thresholds:
    tp, fp, tn, fn = cm_at(t)
    fpr.append(fp / N)
    tpr.append(tp / P)
    prec.append(tp / (tp + fp) if tp + fp else float("nan"))
    costs.append(fp * 1.0 + fn * 5.0)
costs = np.array(costs)
best = int(np.argmin(costs))  # pierwszy = najwyższy próg przy remisie
out["roc"] = {"thresholds": [num(t) for t in thresholds], "fpr": fl(fpr), "tpr": fl(tpr), "trapezoid": float(np.trapezoid(tpr, fpr))}
u = stats.mannwhitneyu(scores[y == 1], scores[y == 0]).statistic
out["auc"] = float(u / (P * N))
rec = np.array(tpr[1:])
pr = np.array(prec[1:])
out["pr"] = {"precision": fl(pr), "recall": fl(rec), "thresholds": fl(thresholds[1:]),
             "averagePrecision": float(np.sum(np.diff(np.concatenate([[0], rec])) * pr))}
out["cost"] = {"falsePositive": 1.0, "falseNegative": 5.0, "costs": fl(costs), "bestThreshold": num(thresholds[best]), "bestCost": float(costs[best])}

# --- kalibracja ---
probs = np.clip(scores, 0, 1)
out["logLoss"] = float(-np.mean(y * np.log(np.clip(probs, 1e-15, 1 - 1e-15)) + (1 - y) * np.log(np.clip(1 - probs, 1e-15, 1 - 1e-15))))
out["brier"] = float(np.mean((probs - y) ** 2))


def calib(prob, n_bins, strategy):
    if strategy == "quantile":
        bins = np.percentile(prob, np.linspace(0, 1, n_bins + 1) * 100)
    else:
        bins = np.linspace(0.0, 1.0, n_bins + 1)
    binids = np.searchsorted(bins[1:-1], prob)
    sums = np.bincount(binids, weights=prob, minlength=n_bins)
    trues = np.bincount(binids, weights=y, minlength=n_bins)
    total = np.bincount(binids, minlength=n_bins)
    with np.errstate(invalid="ignore", divide="ignore"):
        return {"edges": fl(bins), "count": fl(total), "meanPredicted": [num(v) for v in sums / total], "observedRate": [num(v) for v in trues / total]}

out["calibUniform"] = calib(probs, 10, "uniform")
out["calibQuantile"] = calib(probs, 5, "quantile")
ok = out["calibUniform"]["count"]
ece = sum(c * abs(float(o) - float(m)) for c, o, m in zip(ok, out["calibUniform"]["observedRate"], out["calibUniform"]["meanPredicted"]) if c > 0) / n
out["ece"] = ece

# Platt na „surowych" wynikach (logit przesunięty — model zbyt pewny)
raw = np.round(3 * (eta + rng.normal(0, 0.8, n)), 3)
out["rawScores"] = fl(raw)


def platt(smooth):
    npos, nneg = y.sum(), n - y.sum()
    t = np.where(y == 1, (npos + 1) / (npos + 2), 1 / (nneg + 2)) if smooth else y.astype(float)

    def f(ab):
        e = ab[0] * raw + ab[1]
        p = 1 / (1 + np.exp(-e))
        return np.sum(np.logaddexp(0, e) - t * e), np.array([np.sum((p - t) * raw), np.sum(p - t)])
    r = optimize.minimize(f, np.zeros(2), jac=True, method="BFGS", options={"gtol": 1e-12, "maxiter": 10000})
    return {"slope": float(r.x[0]), "intercept": float(r.x[1])}

out["platt"] = platt(True)
out["plattRaw"] = platt(False)

# izotoniczna: scalenie remisów + scipy
ux, inv = np.unique(scores, return_inverse=True)
w = np.bincount(inv).astype(float)
ym = np.bincount(inv, weights=y) / w
iso = optimize.isotonic_regression(ym, weights=w, increasing=True).x
newpts = np.array([-1.0, 0.0, 0.123, 0.5, 0.505, 0.777, 0.99, 2.0])
out["isotonic"] = {"x": fl(ux), "fitted": fl(iso), "newPoints": fl(newpts), "predicted": fl(np.interp(newpts, ux, iso))}

# --- CART ---
def impurity(counts, crit):
    tot = counts.sum()
    if tot == 0:
        return 0.0
    s = counts / tot
    if crit == "gini":
        return float(1 - np.sum(s ** 2))
    s = s[s > 0]
    return float(-np.sum(s * np.log2(s)))


def cart(Xc, yc, crit, max_depth, min_leaf):
    classes = np.unique(yc)
    nodes = []

    def counts_of(mask):
        return np.array([np.sum(yc[mask] == c) for c in classes], dtype=float)

    def build(mask, depth):
        cnt = counts_of(mask)
        imp = impurity(cnt, crit)
        node = {"depth": depth, "samples": int(mask.sum()), "counts": fl(cnt), "impurity": imp}
        nodes.append(node)
        if depth >= max_depth or mask.sum() < 2 or imp <= 1e-15:
            return
        best = None
        nm = mask.sum()
        for f in range(Xc.shape[1]):
            vals = np.unique(Xc[mask, f])
            for a, b in zip(vals[:-1], vals[1:]):
                t = (a + b) / 2
                left = mask & (Xc[:, f] <= t)
                right = mask & (Xc[:, f] > t)
                nl, nr = left.sum(), right.sum()
                if nl < min_leaf or nr < min_leaf:
                    continue
                gain = imp - nl / nm * impurity(counts_of(left), crit) - nr / nm * impurity(counts_of(right), crit)
                if best is None or gain > best[0] + 1e-12:
                    best = (gain, f, t, left, right)
        if best is None:
            return
        node.update({"feature": best[1], "threshold": float(best[2]), "gain": float(best[0])})
        build(best[3], depth + 1)
        build(best[4], depth + 1)

    build(np.ones(len(yc), bool), 0)
    imp = np.zeros(Xc.shape[1])
    for nd in nodes:
        if "feature" in nd:
            imp[nd["feature"]] += nd["samples"] / len(yc) * nd["gain"]
    if imp.sum() > 0:
        imp = imp / imp.sum()
    return nodes, fl(imp)

Xt = X[:, [0, 1, 2]]
nodes_g, imp_g = cart(Xt, y, "gini", 3, 5)
nodes_e, imp_e = cart(Xt, y, "entropy", 4, 8)
out["treeGini"] = {"nodes": nodes_g, "importance": imp_g, "maxDepth": 3, "minLeaf": 5}
out["treeEntropy"] = {"nodes": nodes_e, "importance": imp_e, "maxDepth": 4, "minLeaf": 8}

# 12 graczy do drzewa „ręcznie": teleporty i godziny, wynik 0/1
small_x = np.array([2, 5, 1, 7, 3, 8, 6, 2, 9, 4, 7, 1], dtype=float)
small_y = np.array([0, 1, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1])
cands = []
vals = np.unique(small_x)
for a, b in zip(vals[:-1], vals[1:]):
    t = (a + b) / 2
    l, r = small_y[small_x <= t], small_y[small_x > t]
    cl = np.array([np.sum(l == 0), np.sum(l == 1)], float)
    cr = np.array([np.sum(r == 0), np.sum(r == 1)], float)
    gain = impurity(np.array([np.sum(small_y == 0), np.sum(small_y == 1)], float), "gini") - len(l) / 12 * impurity(cl, "gini") - len(r) / 12 * impurity(cr, "gini")
    cands.append({"threshold": float(t), "gain": float(gain)})
out["small"] = {"x": fl(small_x), "y": [int(v) for v in small_y], "candidates": cands}

(OUT / "predict.json").write_text(json.dumps({"predict": out}, indent=1), encoding="utf-8")
print("zapisano predict.json; odejść:", int(y.sum()), "AUC:", out["auc"], "węzły drzewa:", len(nodes_g))
