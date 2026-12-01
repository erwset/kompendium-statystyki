"""
Wartości wzorcowe dla src/stats/models.ts, timeseries.ts i causal.ts (części 9, 10, 11 planu).

Uruchomienie (z katalogu projektu):   python tests/fixtures/generate_models.py
Wymaga: numpy, scipy (sprawdzone z Python 3.13, numpy 2.2.5, scipy 1.18.1). statsmodels w środowisku NIE MA,
więc to, co normalnie liczy statsmodels, jest tu przeliczone NIEZALEŻNIE (inną drogą niż w TypeScript):
  • OLS / WLS — numpy.linalg.lstsq i jawne (X'X)^-1 (TS używa rozkładu QR Grama–Schmidta),
  • błędy HC0/HC1/HC3, grupowe CR1 i Newey–West — wzory statsmodels w pętlach numpy,
  • GLM (logistyczna, Poissona z ekspozycją) — scipy.optimize.minimize na ujemnej log-wiarygodności
    (TS używa IRLS); kowariancja = odwrotność macierzy informacji w punkcie optimum,
  • regresja kwantylowa — dokładny program liniowy scipy.optimize.linprog (HiGHS) (TS: IRLS + domknięcie),
  • lowess — prosta implementacja „wszystkie odległości + argsort" (TS: przesuwane okno),
  • pacf — układ Yule'a–Walkera scipy.linalg.solve_toeplitz (TS: rekurencja Durbina–Levinsona),
  • punkt zmiany — pełne przeliczenie sumy kwadratów dla każdego podziału (TS: sumy narastające),
  • syntetyczna grupa — scipy.optimize.minimize(SLSQP) z ograniczeniami (TS: rzutowany gradient),
  • prognozy (naiwne, Holt, Holt–Winters, AR) — wzory z Hyndman & Athanasopoulos, „Forecasting: Principles and Practice".
Tworzy obok siebie plik models.json. Skrypt jest deterministyczny (stałe ziarna).
"""
from __future__ import annotations

import json
import math
from pathlib import Path

import numpy as np
from scipy import linalg, optimize, stats

OUT = Path(__file__).resolve().parent


def num(v):
    v = float(v)
    if math.isnan(v):
        return "NaN"
    if math.isinf(v):
        return "Infinity" if v > 0 else "-Infinity"
    return v


def fl(a):
    return [num(v) for v in np.asarray(a, dtype=float).ravel()]


def mat(a):
    return [fl(row) for row in np.asarray(a, dtype=float)]


# ═════════════════════════════ dane ═════════════════════════════
rng = np.random.default_rng(20261116)

# regresja prosta: czas wczytywania strefy (s) a liczba obiektów (setki)
n1 = 30
x_simple = np.round(rng.uniform(1, 12, n1), 3)
y_simple = np.round(3 + 0.5 * x_simple + rng.normal(0, 1.2, n1), 3)

# regresja wieloraka: FPS ~ obiekty + gracze + klasa sprzętu (0/1) ; grupy (sesje) po 6 punktów
n2 = 60
x1 = np.round(rng.uniform(0, 10, n2), 3)
x2 = np.round(rng.uniform(0, 5, n2), 3)
x3 = (rng.uniform(size=n2) < 0.4).astype(float)
groups2 = np.repeat(np.arange(10), 6)
group_effect = rng.normal(0, 2, 10)[groups2]
y_multi = np.round(60 - 1.5 * x1 - 2 * x2 + 8 * x3 + group_effect + rng.normal(0, 1 + 0.3 * x1, n2), 3)
w_multi = np.round(rng.uniform(0.5, 2, n2), 3)


def ols(X, y, w=None):
    n, k = X.shape
    W = np.ones(n) if w is None else w
    XtWX = X.T @ (W[:, None] * X)
    bread = np.linalg.inv(XtWX)
    beta = bread @ (X.T @ (W * y))
    resid = y - X @ beta
    rss = float(np.sum(W * resid ** 2))
    df = n - k
    sigma2 = rss / df
    cov = sigma2 * bread
    se = np.sqrt(np.diag(cov))
    tval = beta / se
    p = 2 * stats.t.sf(np.abs(tval), df)
    crit = stats.t.ppf(0.975, df)
    wm = np.sum(W * y) / np.sum(W)
    tss = float(np.sum(W * (y - wm) ** 2))
    r2 = 1 - rss / tss
    adj = 1 - (1 - r2) * (n - 1) / df
    F = ((tss - rss) / (k - 1)) / sigma2
    llf = -0.5 * n * (np.log(2 * np.pi) + np.log(rss / n) + 1) + 0.5 * np.sum(np.log(W))
    hat = np.sum((X @ bread) * (X * W[:, None]), axis=1)
    return dict(beta=beta, se=se, t=tval, p=p, lower=beta - crit * se, upper=beta + crit * se, resid=resid, rss=rss,
                tss=tss, r2=r2, adj=adj, F=F, Fp=stats.f.sf(F, k - 1, df), llf=llf, aic=-2 * llf + 2 * k,
                bic=-2 * llf + np.log(n) * k, sigma=math.sqrt(sigma2), bread=bread, hat=hat, df=df, cov=cov)


X_multi = np.column_stack([np.ones(n2), x1, x2, x3])
fit_m = ols(X_multi, y_multi)
fit_w = ols(X_multi, y_multi, w_multi)
k2 = X_multi.shape[1]
e = fit_m["resid"]
bread = fit_m["bread"]


def sandwich(meat):
    return bread @ meat @ bread


hc0 = sandwich((X_multi * (e ** 2)[:, None]).T @ X_multi)
hc1 = hc0 * n2 / (n2 - k2)
hc3 = sandwich((X_multi * (e ** 2 / (1 - fit_m["hat"]) ** 2)[:, None]).T @ X_multi)
meat_c = np.zeros((k2, k2))
for g in np.unique(groups2):
    s = X_multi[groups2 == g].T @ e[groups2 == g]
    meat_c += np.outer(s, s)
G = len(np.unique(groups2))
cr1 = sandwich(meat_c) * G / (G - 1) * (n2 - 1) / (n2 - k2)
L = 3
scores = X_multi * e[:, None]
meat_nw = scores.T @ scores
for lag in range(1, L + 1):
    wl = 1 - lag / (L + 1)
    gamma = scores[lag:].T @ scores[:-lag]
    meat_nw += wl * (gamma + gamma.T)
nw = sandwich(meat_nw) * n2 / (n2 - k2)

# przewidywanie dla trzech nowych wierszy
new_rows = np.array([[1, 2.0, 1.0, 0], [1, 5.0, 2.5, 1], [1, 9.5, 4.0, 0]])
pred_mean = new_rows @ fit_m["beta"]
q = np.einsum("ij,jk,ik->i", new_rows, bread, new_rows)
crit = stats.t.ppf(0.975, fit_m["df"])
pred = dict(mean=fl(pred_mean),
            meanLower=fl(pred_mean - crit * fit_m["sigma"] * np.sqrt(q)), meanUpper=fl(pred_mean + crit * fit_m["sigma"] * np.sqrt(q)),
            predLower=fl(pred_mean - crit * fit_m["sigma"] * np.sqrt(1 + q)), predUpper=fl(pred_mean + crit * fit_m["sigma"] * np.sqrt(1 + q)))

# diagnostyka
h = fit_m["hat"]
r_int = e / (fit_m["sigma"] * np.sqrt(1 - h))
r_ext = r_int * np.sqrt((n2 - k2 - 1) / (n2 - k2 - r_int ** 2))
cooks = r_int ** 2 / k2 * h / (1 - h)
vif = []
cols = [x1, x2, x3]
for j in range(3):
    others = [c for i, c in enumerate(cols) if i != j]
    Xo = np.column_stack([np.ones(n2)] + others)
    bj = np.linalg.lstsq(Xo, cols[j], rcond=None)[0]
    rj = cols[j] - Xo @ bj
    r2j = 1 - np.sum(rj ** 2) / np.sum((cols[j] - cols[j].mean()) ** 2)
    vif.append(1 / (1 - r2j))
e2 = e ** 2
baux = np.linalg.lstsq(X_multi, e2, rcond=None)[0]
raux = e2 - X_multi @ baux
r2aux = 1 - np.sum(raux ** 2) / np.sum((e2 - e2.mean()) ** 2)
bp = n2 * r2aux
dw = np.sum(np.diff(e) ** 2) / np.sum(e ** 2)

# regresja prosta (scipy linregress) + przewidywanie + miska błędu
lr = stats.linregress(x_simple, y_simple)
res_s = y_simple - (lr.intercept + lr.slope * x_simple)
s_res = math.sqrt(np.sum(res_s ** 2) / (n1 - 2))
sxx = np.sum((x_simple - x_simple.mean()) ** 2)
x0s = np.array([0.0, 5.0, 15.0])
crit_s = stats.t.ppf(0.975, n1 - 2)
mean0 = lr.intercept + lr.slope * x0s
se_m = s_res * np.sqrt(1 / n1 + (x0s - x_simple.mean()) ** 2 / sxx)
se_p = s_res * np.sqrt(1 + 1 / n1 + (x0s - x_simple.mean()) ** 2 / sxx)
bowl_a = np.array([2.0, 3.0, 4.0])
bowl_b = np.array([0.3, 0.5, 0.7])
bowl = [[float(np.sum((y_simple - a - b * x_simple) ** 2)) for b in bowl_b] for a in bowl_a]

# ─── GLM: logistyczna i Poissona (scipy.optimize na log-wiarygodności) ───
n3 = 200
lx1 = np.round(rng.uniform(0, 10, n3), 3)  # minuty pierwszej sesji
lx2 = (rng.uniform(size=n3) < 0.5).astype(float)  # mocny sprzęt
lp = 1 / (1 + np.exp(-(-2 + 0.35 * lx1 + 0.8 * lx2)))
ly = (rng.uniform(size=n3) < lp).astype(float)
LX = np.column_stack([np.ones(n3), lx1, lx2])


def logit_nll(b):
    eta = LX @ b
    return float(np.sum(np.logaddexp(0, eta) - ly * eta))


def logit_grad(b):
    mu = 1 / (1 + np.exp(-(LX @ b)))
    return LX.T @ (mu - ly)


opt = optimize.minimize(logit_nll, np.zeros(3), jac=logit_grad, method="BFGS", options=dict(gtol=1e-12, maxiter=10000))
blog = opt.x
mu_l = 1 / (1 + np.exp(-(LX @ blog)))
cov_l = np.linalg.inv(LX.T @ (LX * (mu_l * (1 - mu_l))[:, None]))
se_l = np.sqrt(np.diag(cov_l))
dev_l = 2 * opt.fun
pbar = ly.mean()
null_dev_l = -2 * np.sum(ly * np.log(pbar) + (1 - ly) * np.log(1 - pbar))
llf_l = -opt.fun
z975 = stats.norm.ppf(0.975)
newL = np.array([[1, 1.0, 0], [1, 5.0, 1], [1, 9.0, 0]])
eta_new = newL @ blog
se_new = np.sqrt(np.einsum("ij,jk,ik->i", newL, cov_l, newL))
inv = lambda z: 1 / (1 + np.exp(-z))

n4 = 150
px = np.round(rng.uniform(0, 4, n4), 3)  # liczba graczy (setki)
pexp = np.round(rng.uniform(0.5, 3, n4), 3)  # godziny sesji
pmu = pexp * np.exp(0.2 + 0.4 * px)
py = rng.poisson(pmu).astype(float)
PX = np.column_stack([np.ones(n4), px])
off = np.log(pexp)


def pois_nll(b):
    eta = PX @ b + off
    return float(np.sum(np.exp(eta) - py * eta))


def pois_grad(b):
    return PX.T @ (np.exp(PX @ b + off) - py)


optp = optimize.minimize(pois_nll, np.zeros(2), jac=pois_grad, method="BFGS", options=dict(gtol=1e-12, maxiter=10000))
bpois = optp.x
mu_p = np.exp(PX @ bpois + off)
cov_p = np.linalg.inv(PX.T @ (PX * mu_p[:, None]))
se_p_ = np.sqrt(np.diag(cov_p))
with np.errstate(divide="ignore", invalid="ignore"):
    dev_p = 2 * np.sum(np.where(py > 0, py * np.log(py / mu_p), 0) - (py - mu_p))
    rate0 = py.sum() / pexp.sum()
    mu0 = rate0 * pexp
    null_dev_p = 2 * np.sum(np.where(py > 0, py * np.log(py / mu0), 0) - (py - mu0))
llf_p = float(np.sum(py * np.log(mu_p) - mu_p - np.array([math.lgamma(v + 1) for v in py])))
pearson_p = float(np.sum((py - mu_p) ** 2 / mu_p))

# ─── regresja kwantylowa (linprog) ───
n5 = 80
qx = np.round(rng.uniform(0, 10, n5), 4)
qy = np.round(20 + 2 * qx + rng.exponential(3 + 0.5 * qx, n5), 4)
QX = np.column_stack([np.ones(n5), qx])


def quantreg_lp(X, y, tau):
    n, k = X.shape
    # zmienne: beta+ (k), beta- (k), u+ (n), u- (n); X(b+ − b−) + u+ − u− = y
    c = np.concatenate([np.zeros(2 * k), tau * np.ones(n), (1 - tau) * np.ones(n)])
    A = np.hstack([X, -X, np.eye(n), -np.eye(n)])
    res = optimize.linprog(c, A_eq=A, b_eq=y, bounds=(0, None), method="highs")
    b = res.x[:k] - res.x[k:2 * k]
    return b, res.fun


qr50, loss50 = quantreg_lp(QX, qy, 0.5)
qr90, loss90 = quantreg_lp(QX, qy, 0.9)

# ─── model z losowym poziomem (metoda momentów, grupy nierówne) ───
sizes = [3, 5, 8, 4, 6, 10, 2, 7]
ri_groups = np.concatenate([[g] * m for g, m in enumerate(sizes)])
ri_true = rng.normal(0, 3, len(sizes))
ri_values = np.round(50 + ri_true[ri_groups] + rng.normal(0, 4, len(ri_groups)), 3)


def random_intercept(v, g):
    levels = np.unique(g)
    Gn = len(levels)
    n = len(v)
    m = np.array([np.sum(g == l) for l in levels])
    gm = np.array([v[g == l].mean() for l in levels])
    within = sum(np.sum((v[g == l] - gm[i]) ** 2) for i, l in enumerate(levels)) / (n - Gn)
    msb = np.sum(m * (gm - v.mean()) ** 2) / (Gn - 1)
    n0 = (n - np.sum(m ** 2) / n) / (Gn - 1)
    tau2 = max(0.0, (msb - within) / n0)
    w = 1 / (tau2 + within / m)
    grand = np.sum(w * gm) / np.sum(w)
    shrink = tau2 / (tau2 + within / m)
    icc = tau2 / (tau2 + within)
    de = 1 + (n / Gn - 1) * icc
    naive_se = v.std(ddof=1) / math.sqrt(n)
    tn = stats.t.ppf(0.975, n - 1)
    gse = math.sqrt(1 / np.sum(w))
    tg = stats.t.ppf(0.975, Gn - 1)
    return dict(groupMeans=fl(gm), shrunkenMeans=fl(grand + shrink * (gm - grand)), grandMean=num(grand), betweenVariance=num(tau2),
                withinVariance=num(within), icc=num(icc), designEffect=num(de),
                naiveCI=fl([v.mean() - tn * naive_se, v.mean() + tn * naive_se]), groupedCI=fl([grand - tg * gse, grand + tg * gse]))


# ─── lowess (wszystkie odległości + argsort) i krzywa sklejana ───
n6 = 50
sx = np.round(np.sort(rng.uniform(0, 10, n6)), 4)
sy = np.round(np.sin(sx) * 3 + rng.normal(0, 0.6, n6), 4)


def lowess_ref(x, y, frac, at):
    n = len(x)
    k = int(frac * n + 1e-5)
    out = []
    for x0 in at:
        d = np.abs(x - x0)
        idx = np.argsort(d, kind="stable")[:k]
        h = d[idx].max()
        u = d[idx] / h
        w = np.where(u < 1, (1 - u ** 3) ** 3, 0)
        xs, ys = x[idx], y[idx]
        mx = np.sum(w * xs) / np.sum(w)
        my = np.sum(w * ys) / np.sum(w)
        vx = np.sum(w * (xs - mx) ** 2) / np.sum(w)
        cxy = np.sum(w * (xs - mx) * (ys - my)) / np.sum(w)
        out.append(my + cxy / vx * (x0 - mx))
    return np.array(out)


low = lowess_ref(sx, sy, 0.3, sx)
low_at = np.array([0.5, 3.3, 7.77])
low2 = lowess_ref(sx, sy, 0.3, low_at)
knots = np.array([2.5, 5.0, 7.5])
SB = np.column_stack([np.ones(n6), sx, sx ** 2, sx ** 3] + [np.where(sx > kn, (sx - kn) ** 3, 0) for kn in knots])
spline_beta = np.linalg.lstsq(SB, sy, rcond=None)[0]
spline_fit = SB @ spline_beta
poly3 = np.polyfit(sx, sy, 3)

models = dict(
    simple=dict(x=fl(x_simple), y=fl(y_simple), slope=num(lr.slope), intercept=num(lr.intercept), r=num(lr.rvalue), p=num(lr.pvalue),
                seSlope=num(lr.stderr), seIntercept=num(lr.intercept_stderr), residualSd=num(s_res),
                slopeCI=fl([lr.slope - crit_s * lr.stderr, lr.slope + crit_s * lr.stderr]),
                x0=fl(x0s), predMean=fl(mean0), meanLower=fl(mean0 - crit_s * se_m), meanUpper=fl(mean0 + crit_s * se_m),
                predLower=fl(mean0 - crit_s * se_p), predUpper=fl(mean0 + crit_s * se_p),
                bowlIntercepts=fl(bowl_a), bowlSlopes=fl(bowl_b), bowl=mat(bowl)),
    multi=dict(x1=fl(x1), x2=fl(x2), x3=fl(x3), y=fl(y_multi), groups=[int(g) for g in groups2], weights=fl(w_multi),
               beta=fl(fit_m["beta"]), se=fl(fit_m["se"]), t=fl(fit_m["t"]), p=fl(fit_m["p"]), lower=fl(fit_m["lower"]), upper=fl(fit_m["upper"]),
               rss=num(fit_m["rss"]), r2=num(fit_m["r2"]), adjR2=num(fit_m["adj"]), F=num(fit_m["F"]), Fp=num(fit_m["Fp"]),
               llf=num(fit_m["llf"]), aic=num(fit_m["aic"]), bic=num(fit_m["bic"]), sigma=num(fit_m["sigma"]),
               newRows=mat(new_rows[:, 1:]), prediction=pred,
               hc0=fl(np.sqrt(np.diag(hc0))), hc1=fl(np.sqrt(np.diag(hc1))), hc3=fl(np.sqrt(np.diag(hc3))),
               cr1=fl(np.sqrt(np.diag(cr1))), nw3=fl(np.sqrt(np.diag(nw))),
               leverage=fl(h), rInternal=fl(r_int), rExternal=fl(r_ext), cooks=fl(cooks), vif=fl(vif),
               bp=num(bp), bpP=num(stats.chi2.sf(bp, k2 - 1)), dw=num(dw),
               wls=dict(beta=fl(fit_w["beta"]), se=fl(fit_w["se"]), r2=num(fit_w["r2"]), llf=num(fit_w["llf"]))),
    logistic=dict(x1=fl(lx1), x2=fl(lx2), y=fl(ly), beta=fl(blog), se=fl(se_l), deviance=num(dev_l), nullDeviance=num(null_dev_l),
                  llf=num(llf_l), aic=num(-2 * llf_l + 6), oddsRatios=fl(np.exp(blog)),
                  orLower=fl(np.exp(blog - z975 * se_l)), orUpper=fl(np.exp(blog + z975 * se_l)),
                  newRows=mat(newL[:, 1:]), predMean=fl(inv(eta_new)), predLower=fl(inv(eta_new - z975 * se_new)), predUpper=fl(inv(eta_new + z975 * se_new))),
    poisson=dict(x=fl(px), exposure=fl(pexp), y=fl(py), beta=fl(bpois), se=fl(se_p_), deviance=num(dev_p), nullDeviance=num(null_dev_p),
                 llf=num(llf_p), pearsonChi2=num(pearson_p), rateRatios=fl(np.exp(bpois))),
    quantile=dict(x=fl(qx), y=fl(qy), beta50=fl(qr50), loss50=num(loss50), beta90=fl(qr90), loss90=num(loss90)),
    randomIntercept=dict(values=fl(ri_values), groups=[int(g) for g in ri_groups], **random_intercept(ri_values, ri_groups)),
    smooth=dict(x=fl(sx), y=fl(sy), lowess30=fl(low), lowessAt=fl(low_at), lowessAtValues=fl(low2), knots=fl(knots),
                splineFitted=fl(spline_fit), poly3At=fl(np.polyval(poly3, low_at))),
)

# ═════════════════════════════ szeregi czasowe ═════════════════════════════
n7 = 200
ar = np.zeros(n7)
ar[0] = rng.normal(0, 1)
for t in range(1, n7):
    ar[t] = 0.6 * ar[t - 1] + rng.normal(0, 1)
ar = np.round(ar + 10, 4)
yseas = np.round(100 + 0.3 * np.arange(84) + np.tile([5, 3, 0, -1, -2, -6, 1], 12) + rng.normal(0, 1.5, 84), 3)
ywalk = np.round(np.cumsum(rng.normal(0, 1, 60)), 4)
ywalk2 = np.round(np.cumsum(rng.normal(0, 1, 60)), 4)


def acf_ref(x, K):
    x = np.asarray(x) - np.mean(x)
    d = np.sum(x * x)
    return np.array([np.sum(x[k:] * x[:len(x) - k]) / d for k in range(K + 1)])


K = 10
r = acf_ref(ar, K)
pac = [1.0] + [linalg.solve_toeplitz(r[:k], r[1:k + 1])[-1] for k in range(1, K + 1)]
bart = [0.0] + [z975 * math.sqrt((1 + 2 * np.sum(r[1:k] ** 2)) / n7) for k in range(1, K + 1)]
q_lb = np.cumsum([n7 * (n7 + 2) * r[k] ** 2 / (n7 - k) for k in range(1, K + 1)])
p_lb = [stats.chi2.sf(qv, k) for k, qv in enumerate(q_lb, start=1)]
pos = 0.0
for k in range(1, n7 // 4 + 1):
    rk = acf_ref(ar, k)[k]
    if not rk > 0:
        break
    pos += rk
ess = n7 / (1 + 2 * pos)
mx_, my_ = ywalk.mean(), ywalk2.mean()
sx_, sy_ = ywalk.std(), ywalk2.std()
ccf = []
for k in range(-5, 6):
    s = 0.0
    for t in range(60):
        if 0 <= t + k < 60:
            s += (ywalk[t] - mx_) * (ywalk2[t + k] - my_)
    ccf.append(s / (60 * sx_ * sy_))

# dekompozycja klasyczna (okres 7, nieparzysty) i okres 4 (parzysty)
def classical(x, m):
    n = len(x)
    if m % 2 == 1:
        filt = np.ones(m) / m
    else:
        filt = np.r_[0.5, np.ones(m - 1), 0.5] / m
    half = len(filt) // 2
    trend = np.full(n, np.nan)
    for t in range(half, n - half):
        trend[t] = np.sum(filt * x[t - half:t + half + 1])
    det = x - trend
    pat = np.array([np.nanmean(det[i::m]) for i in range(m)])
    pat -= pat.mean()
    seas = np.tile(pat, n // m + 1)[:n]
    return trend, seas, x - trend - seas, pat


tr7, se7, re7, pat7 = classical(yseas, 7)
tr4, se4, re4, pat4 = classical(yseas[:40], 4)


def stl_ref(x, m, iterations=3):
    n = len(x)
    tw = math.ceil(1.5 * m)
    if tw % 2 == 0:
        tw += 1
    tt = np.arange(n, dtype=float)
    seas = np.zeros(n)
    for _ in range(iterations):
        trend = lowess_ref(tt, x - seas, min(1, tw / n), tt)
        pat = np.array([np.mean((x - trend)[i::m]) for i in range(m)])
        pat -= pat.mean()
        seas = np.tile(pat, n // m + 1)[:n]
    return trend, seas, pat


stl_tr, stl_se, stl_pat = stl_ref(yseas, 7)


# prognozy (fpp)
def onestep_sd(x, fitted):
    msk = ~np.isnan(fitted)
    return math.sqrt(np.mean((x[msk] - fitted[msk]) ** 2))


H = 10
hh = np.arange(1, H + 1)
x = yseas
n = len(x)
fc = {}
# naive
f_naive = np.r_[np.nan, x[:-1]]
s = onestep_sd(x, f_naive)
fc["naive"] = dict(mean=fl(np.full(H, x[-1])), half=fl(z975 * s * np.sqrt(hh)), sd=num(s))
# seasonal naive
f_sn = np.r_[np.full(7, np.nan), x[:-7]]
s = onestep_sd(x, f_sn)
fc["snaive"] = dict(mean=fl([x[n - 7 + (h - 1) % 7] for h in hh]), half=fl(z975 * s * np.sqrt(np.floor((hh - 1) / 7) + 1)), sd=num(s))
# drift
slope = (x[-1] - x[0]) / (n - 1)
f_dr = np.r_[np.nan, x[:-1] + slope]
s = onestep_sd(x, f_dr)
fc["drift"] = dict(mean=fl(x[-1] + hh * slope), half=fl(z975 * s * np.sqrt(hh * (1 + hh / (n - 1)))), sd=num(s))
# mean
s = x.std(ddof=1)
fc["mean"] = dict(mean=fl(np.full(H, x.mean())), half=fl(np.full(H, z975 * s * math.sqrt(1 + 1 / n))), sd=num(s))
# SES alpha 0.3
alpha = 0.3
lvl = x[0]
fit_ses = []
for t in range(n):
    fit_ses.append(lvl)
    lvl = alpha * x[t] + (1 - alpha) * lvl
s = onestep_sd(x, np.array(fit_ses))
fc["ses"] = dict(mean=fl(np.full(H, lvl)), half=fl(z975 * s * np.sqrt(1 + (hh - 1) * alpha ** 2)), sd=num(s))
# Holt alpha 0.4 beta 0.1
a_, b_ = 0.4, 0.1
lvl, tr = x[0], x[1] - x[0]
fit_h = [np.nan]
for t in range(1, n):
    fit_h.append(lvl + tr)
    nl = a_ * x[t] + (1 - a_) * (lvl + tr)
    tr = b_ * (nl - lvl) + (1 - b_) * tr
    lvl = nl
s = onestep_sd(x, np.array(fit_h))
fc["holt"] = dict(mean=fl(lvl + hh * tr), half=fl(z975 * s * np.sqrt(1 + (hh - 1) * (a_ ** 2 + a_ * b_ * hh + b_ ** 2 * hh * (2 * hh - 1) / 6))), sd=num(s))
# Holt–Winters additive m=7 alpha .3 beta .05 gamma .2
m, a_, b_, g_ = 7, 0.3, 0.05, 0.2
lvl = x[:m].mean()
tr = (x[m:2 * m].mean() - x[:m].mean()) / m
season = list(x[:m] - lvl)
fit_hw = [np.nan] * m
for t in range(m, n):
    s_old = season[t - m]
    fit_hw.append(lvl + tr + s_old)
    nl = a_ * (x[t] - s_old) + (1 - a_) * (lvl + tr)
    season.append(g_ * (x[t] - lvl - tr) + (1 - g_) * s_old)
    tr = b_ * (nl - lvl) + (1 - b_) * tr
    lvl = nl
s = onestep_sd(x, np.array(fit_hw))
cj = lambda j: a_ * (1 + j * b_) + (g_ if j % m == 0 else 0)
half_hw = [z975 * s * math.sqrt(1 + sum(cj(j) ** 2 for j in range(1, h))) for h in hh]
fc["hw"] = dict(mean=fl([lvl + h * tr + season[n - m + (h - 1) % m] for h in hh]), half=fl(half_hw), sd=num(s))
# AR(2) na szeregu ar
p_ = 2
Y = ar[p_:]
XA = np.column_stack([np.ones(n7 - p_)] + [ar[p_ - i:n7 - i] for i in range(1, p_ + 1)])
bA = np.linalg.lstsq(XA, Y, rcond=None)[0]
resA = Y - XA @ bA
sA = math.sqrt(np.sum(resA ** 2) / (len(Y) - p_ - 1))
hist = list(ar)
ptsA = []
for _ in range(H):
    v = bA[0] + bA[1] * hist[-1] + bA[2] * hist[-2]
    hist.append(v)
    ptsA.append(v)
psi = [1.0]
for j in range(1, H):
    psi.append(sum(bA[i] * psi[j - i] for i in range(1, min(p_, j) + 1)))
fc["ar2"] = dict(beta=fl(bA), sd=num(sA), mean=fl(ptsA), half=fl(z975 * sA * np.sqrt(np.cumsum(np.square(psi)))))

# karty kontrolne na szeregu ar (baza = 100 pierwszych)
base = ar[:100]
mr = np.mean(np.abs(np.diff(base))) / 1.128
lam, Lc = 0.2, 3
z = base.mean()
ew, up_, lo_ = [], [], []
for t in range(n7):
    z = lam * ar[t] + (1 - lam) * z
    ew.append(z)
    hw = Lc * base.std(ddof=1) * math.sqrt(lam / (2 - lam) * (1 - (1 - lam) ** (2 * (t + 1))))
    up_.append(base.mean() + hw)
    lo_.append(base.mean() - hw)
# CUSUM tabelaryczny bez resetu
cs_up, cs_dn = [], []
u_, d_ = 0.0, 0.0
for t in range(n7):
    uu = (ar[t] - 10) / 1.25
    u_ = max(0, u_ + uu - 0.5)
    d_ = max(0, d_ - uu - 0.5)
    cs_up.append(u_)
    cs_dn.append(d_)

# punkt zmiany: pełne przeliczenie
ycp = np.round(np.r_[rng.normal(10, 1, 40), rng.normal(12, 1, 30)], 4)
costs = np.full(len(ycp), np.nan)
for tau in range(2, len(ycp) - 1):
    a, b = ycp[:tau], ycp[tau:]
    costs[tau] = np.sum((a - a.mean()) ** 2) + np.sum((b - b.mean()) ** 2)
best = int(np.nanargmin(costs))
sig2 = costs[best] / (len(ycp) - 2)
pr = np.where(np.isnan(costs), 0, np.exp(-(np.nan_to_num(costs, nan=np.inf) - costs[best]) / (2 * sig2)))
pr /= pr.sum()

timeseries = dict(
    ar=fl(ar), seasonal=fl(yseas), walk1=fl(ywalk), walk2=fl(ywalk2),
    acf=fl(r), pacf=fl(pac), bartlett=fl(bart), ljungQ=fl(q_lb), ljungP=fl(p_lb), ess=num(ess), essAR1=num(n7 * (1 - r[1]) / (1 + r[1])),
    ccf=fl(ccf),
    classical7=dict(trend=fl(tr7), seasonal=fl(se7), residual=fl(re7), pattern=fl(pat7)),
    classical4=dict(trend=fl(tr4), pattern=fl(pat4)),
    stl=dict(trend=fl(stl_tr), pattern=fl(stl_pat)),
    forecasts=fc,
    control=dict(mrSigma=num(mr), sdSigma=num(base.std(ddof=1)), center=num(base.mean()), ewma=fl(ew), ewmaUpper=fl(up_), ewmaLower=fl(lo_),
                 cusumUp=fl(cs_up), cusumDown=fl(cs_dn)),
    changePoint=dict(y=fl(ycp), cost=fl(costs), best=best, prob=fl(pr)),
    diffSeasonal=fl(yseas[7:] - yseas[:-7]),
)

# ═════════════════════════════ przyczynowość ═════════════════════════════
nT, t0 = 90, 60
tt = np.arange(nT)
its_y = np.round(200 + 0.5 * tt + np.where(tt >= t0, 15 + 0.3 * (tt - t0), 0) + np.tile([4, 2, 0, -1, -3, -5, 3], 13)[:nT] + rng.normal(0, 3, nT), 3)
cols_its = [np.ones(nT), tt, (tt >= t0).astype(float), np.where(tt >= t0, tt - t0, 0)]
cols_its_s = cols_its + [(tt % 7 == p).astype(float) for p in range(1, 7)]


def its_ref(X, y, lag):
    f = ols(X, y)
    if lag > 0:
        e_ = f["resid"]
        sc = X * e_[:, None]
        meat = sc.T @ sc
        for l_ in range(1, lag + 1):
            gm_ = sc[l_:].T @ sc[:-l_]
            meat += (1 - l_ / (lag + 1)) * (gm_ + gm_.T)
        cov = f["bread"] @ meat @ f["bread"] * len(y) / (len(y) - X.shape[1])
    else:
        cov = f["cov"]
    c = np.zeros(X.shape[1])
    c[2] = 1
    c[3] = np.mean(np.arange(len(y) - t0))
    avg = c @ f["beta"]
    return dict(beta=fl(f["beta"]), se=fl(np.sqrt(np.diag(cov))), avg=num(avg), avgSe=num(math.sqrt(c @ cov @ c)))


its_plain = its_ref(np.column_stack(cols_its), its_y, 0)
its_season = its_ref(np.column_stack(cols_its_s), its_y, 0)
its_hac = its_ref(np.column_stack(cols_its_s), its_y, 2)

# różnica w różnicach
ctrl = np.round(150 + 0.5 * tt + np.tile([4, 2, 0, -1, -3, -5, 3], 13)[:nT] + rng.normal(0, 3, nT), 3)
treat = np.round(160 + 0.5 * tt + np.tile([4, 2, 0, -1, -3, -5, 3], 13)[:nT] + np.where(tt >= t0, 8, 0) + rng.normal(0, 3, nT), 3)
gap = treat - ctrl
did_fit = ols(np.column_stack([np.ones(nT), (tt >= t0).astype(float)]), gap)
pt = stats.linregress(tt[:t0], gap[:t0])
did_placebo = gap[30:t0].mean() - gap[:30].mean()

# syntetyczna grupa: 4 dawców
donors = np.array([np.round(100 + 0.2 * tt * (j + 1) + 5 * np.sin(tt / (5 + j)) + rng.normal(0, 1, nT), 3) for j in range(4)])
w_true = np.array([0.5, 0.3, 0.2, 0.0])
synth_y = np.round(w_true @ donors + np.where(tt >= t0, 6, 0) + rng.normal(0, 0.5, nT), 3)


def sc_obj(w):
    return float(np.sum((synth_y[:t0] - w @ donors[:, :t0]) ** 2))


cons = ({"type": "eq", "fun": lambda w: np.sum(w) - 1},)
sc = optimize.minimize(sc_obj, np.full(4, 0.25), method="SLSQP", bounds=[(0, 1)] * 4, constraints=cons, options=dict(ftol=1e-15, maxiter=2000))
w_sc = sc.x
syn = w_sc @ donors
gap_sc = synth_y - syn

# skład: FPS przed/po w trzech klasach sprzętu
cls_b = np.array(["mocny"] * 30 + ["sredni"] * 50 + ["slaby"] * 20)
cls_a = np.array(["mocny"] * 20 + ["sredni"] * 45 + ["slaby"] * 35)
base_fps = {"mocny": 90, "sredni": 60, "slaby": 35}
fps_b = np.round(np.array([base_fps[c] for c in cls_b]) + rng.normal(0, 5, len(cls_b)), 3)
fps_a = np.round(np.array([base_fps[c] for c in cls_a]) + 2 + rng.normal(0, 5, len(cls_a)), 3)
lv = ["mocny", "slaby", "sredni"]
sh_b = {l: np.mean(cls_b == l) for l in lv}
sh_a = {l: np.mean(cls_a == l) for l in lv}
mb_ = {l: fps_b[cls_b == l].mean() for l in lv}
ma_ = {l: fps_a[cls_a == l].mean() for l in lv}
std_after = sum(sh_b[l] * ma_[l] for l in lv)
comp = sum((sh_a[l] - sh_b[l]) * (mb_[l] + ma_[l]) / 2 for l in lv)
within = sum((ma_[l] - mb_[l]) * (sh_b[l] + sh_a[l]) / 2 for l in lv)
# IPW z warstwami: leczeni = po
all_y = np.r_[fps_b, fps_a]
all_c = np.r_[cls_b, cls_a]
T = np.r_[np.zeros(len(fps_b)), np.ones(len(fps_a))]
e_ps = np.array([T[all_c == c].mean() for c in all_c])
wt = np.where(T == 1, 1 / e_ps, 1 / (1 - e_ps))
ipw_t = np.sum(wt * all_y * T) / np.sum(wt * T)
ipw_c = np.sum(wt * all_y * (1 - T)) / np.sum(wt * (1 - T))
vt = np.sum((wt * T) ** 2 * (all_y - ipw_t) ** 2) / np.sum(wt * T) ** 2
vc = np.sum((wt * (1 - T)) ** 2 * (all_y - ipw_c) ** 2) / np.sum(wt * (1 - T)) ** 2

# dopasowanie par (2 zmienne)
mt1 = np.round(rng.uniform(0, 10, 15), 3)
mt2 = np.round(rng.uniform(0, 5, 15), 3)
mc1 = np.round(rng.uniform(0, 10, 40), 3)
mc2 = np.round(rng.uniform(0, 5, 40), 3)
myt = np.round(5 + mt1 + 2 * mt2 + 3 + rng.normal(0, 1, 15), 3)
myc = np.round(5 + mc1 + 2 * mc2 + rng.normal(0, 1, 40), 3)
s1 = np.r_[mt1, mc1].std(ddof=1)
s2 = np.r_[mt2, mc2].std(ddof=1)
pairs = []
for i in range(15):
    d = ((mt1[i] - mc1) / s1) ** 2 + ((mt2[i] - mc2) / s2) ** 2
    pairs.append(int(np.argmin(d)))
mdiff = myt - myc[pairs]

# pary i CUPED
pb = np.round(rng.normal(50, 10, 40), 3)
pa = np.round(pb + 2 + rng.normal(0, 4, 40), 3)
rel = stats.ttest_rel(pa, pb)
ci_rel = rel.confidence_interval(0.95)
ind = stats.ttest_ind(pa, pb, equal_var=False)
ci_ind = ind.confidence_interval(0.95)
cxA = np.round(rng.normal(30, 6, 50), 3)
cyA = np.round(cxA * 0.9 + rng.normal(0, 3, 50), 3)
cxB = np.round(rng.normal(30, 6, 60), 3)
cyB = np.round(cxB * 0.9 + 1.5 + rng.normal(0, 3, 60), 3)
ay = np.r_[cyA, cyB]
ax = np.r_[cxA, cxB]
theta = np.cov(ay, ax, ddof=1)[0, 1] / ax.var(ddof=1)
adj = ay - theta * (ax - ax.mean())
cu_raw = stats.ttest_ind(cyB, cyA, equal_var=False).confidence_interval(0.95)
cu_adj = stats.ttest_ind(adj[50:], adj[:50], equal_var=False).confidence_interval(0.95)

# regresja do średniej: 30 stref, dwa tygodnie
zt = rng.normal(100, 10, 30)
w1 = np.round(zt + rng.normal(0, 10, 30), 3)
w2 = np.round(zt + rng.normal(0, 10, 30), 3)
sel = np.argsort(w1, kind="stable")[:5]
rel_r = np.corrcoef(w1, w2)[0, 1]

# IV
nz = 120
zi = (rng.uniform(size=nz) < 0.5).astype(float)
u_ = rng.normal(0, 1, nz)
xi = np.round(0.8 * zi + u_ + rng.normal(0, 0.5, nz), 4)
yi = np.round(2 + 1.5 * xi + 2 * u_ + rng.normal(0, 1, nz), 4)
szx = np.sum((zi - zi.mean()) * (xi - xi.mean()))
szy = np.sum((zi - zi.mean()) * (yi - yi.mean()))
szz = np.sum((zi - zi.mean()) ** 2)
biv = szy / szx
# niezależnie: 2SLS przez lstsq
Z = np.column_stack([np.ones(nz), zi])
xhat = Z @ np.linalg.lstsq(Z, xi, rcond=None)[0]
b2s = np.linalg.lstsq(np.column_stack([np.ones(nz), xhat]), yi, rcond=None)[0]
ui = yi - b2s[0] - b2s[1] * xi
se_iv = math.sqrt(np.sum(ui ** 2) / (nz - 2)) * math.sqrt(szz) / abs(szx)
fs = stats.linregress(zi, xi)

causal = dict(
    its=dict(y=fl(its_y), t0=t0, plain=its_plain, season=its_season, hac2=its_hac),
    did=dict(treated=fl(treat), control=fl(ctrl), effect=num(did_fit["beta"][1]), se=num(did_fit["se"][1]),
             tb=num(treat[:t0].mean()), ta=num(treat[t0:].mean()), cb=num(ctrl[:t0].mean()), ca=num(ctrl[t0:].mean()),
             gapSlope=num(pt.slope), gapSlopeP=num(pt.pvalue), placebo30=num(did_placebo)),
    synth=dict(treated=fl(synth_y), donors=mat(donors), weights=fl(w_sc), objective=num(sc.fun),
               preRmspe=num(math.sqrt(np.mean(gap_sc[:t0] ** 2))), avgEffect=num(gap_sc[t0:].mean())),
    composition=dict(before=fl(fps_b), groupsBefore=list(cls_b), after=fl(fps_a), groupsAfter=list(cls_a),
                     standardizedAfter=num(std_after), rawEffect=num(fps_a.mean() - fps_b.mean()), composition=num(comp), within=num(within),
                     ipw=num(ipw_t - ipw_c), ipwSe=num(math.sqrt(vt + vc))),
    matching=dict(t1=fl(mt1), t2=fl(mt2), c1=fl(mc1), c2=fl(mc2), yt=fl(myt), yc=fl(myc), pairs=pairs, att=num(mdiff.mean()),
                  se=num(mdiff.std(ddof=1) / math.sqrt(15))),
    paired=dict(before=fl(pb), after=fl(pa), pairedCI=fl([ci_rel.low, ci_rel.high]), unpairedCI=fl([ci_ind.low, ci_ind.high])),
    cuped=dict(xA=fl(cxA), yA=fl(cyA), xB=fl(cxB), yB=fl(cyB), theta=num(theta), rawCI=fl([cu_raw.low, cu_raw.high]), adjCI=fl([cu_adj.low, cu_adj.high]),
               adjDiff=num(adj[50:].mean() - adj[:50].mean())),
    rtm=dict(first=fl(w1), second=fl(w2), selected=[int(i) for i in sel], meanFirst=num(w1[sel].mean()), meanSecond=num(w2[sel].mean()),
             reliability=num(rel_r), expected=num((1 - rel_r) * (w1.mean() - w1[sel].mean()))),
    iv=dict(y=fl(yi), x=fl(xi), z=fl(zi), effect=num(biv), effect2sls=num(b2s[1]), se=num(se_iv), firstF=num((fs.slope / fs.stderr) ** 2),
            ols=num(stats.linregress(xi, yi).slope)),
)

with open(OUT / "models.json", "w", encoding="utf-8") as f:
    json.dump(dict(models=models, timeseries=timeseries, causal=causal), f, ensure_ascii=False)
print("zapisano models.json")
