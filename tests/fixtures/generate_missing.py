"""
Wartości wzorcowe dla src/stats/missing.ts, src/stats/shrink.ts i src/stats/extremes.ts (lekcje 14.4–14.9, 14.17).

Uruchomienie (z katalogu projektu):   python tests/fixtures/generate_missing.py
Wymaga: numpy, scipy (sprawdzone z Python 3.13, numpy 2.2.5, scipy 1.18.1). statsmodels w środowisku NIE MA,
więc regresję logistyczną liczymy tu Newtonem (IRLS) w numpy, a reguły Rubina i DerSimoniana–Lairda wprost ze wzorów.
Dopasowania największą wiarygodnością: start z scipy.stats.genextreme.fit / genpareto.fit (floc=0),
dociągnięte scipy.optimize.minimize z ciasną tolerancją. Profil wiarygodności: scipy.optimize.minimize + brentq.
Konwencja znaku: TS gevDistribution(loc, scale, xi) == scipy genextreme(c=-xi, loc, scale).
Tworzy obok siebie plik missing.json z sekcjami "missing", "shrink", "extremes". Skrypt deterministyczny (stałe ziarno).
"""
from __future__ import annotations

import json
from pathlib import Path

import numpy as np
from scipy import optimize, stats

OUT = Path(__file__).resolve().parent
rng = np.random.default_rng(20261124)


def fl(a):
    return [None if not np.isfinite(x) else float(x) for x in np.asarray(a, dtype=float).ravel()]


def logistic_irls(X, y, iters=100):
    """Regresja logistyczna metodą Newtona (X z kolumną jedynek)."""
    b = np.zeros(X.shape[1])
    for _ in range(iters):
        p = 1 / (1 + np.exp(-X @ b))
        W = p * (1 - p)
        step = np.linalg.solve(X.T @ (W[:, None] * X), X.T @ (y - p))
        b = b + step
        if np.max(np.abs(step)) < 1e-14:
            break
    return b, 1 / (1 + np.exp(-X @ b))


def num_hessian(f, x):
    x = np.asarray(x, float)
    d = len(x)
    h = 1e-4 * np.maximum(1, np.abs(x))
    H = np.zeros((d, d))
    f0 = f(x)
    for i in range(d):
        e = np.zeros(d); e[i] = h[i]
        H[i, i] = (f(x + e) - 2 * f0 + f(x - e)) / h[i] ** 2
        for j in range(i + 1, d):
            ej = np.zeros(d); ej[j] = h[j]
            v = (f(x + e + ej) - f(x + e - ej) - f(x - e + ej) + f(x - e - ej)) / (4 * h[i] * h[j])
            H[i, j] = H[j, i] = v
    return H


# ═══════════════════════════════ missing ═══════════════════════════════
miss = {}
n = 200
hardware = rng.normal(50, 10, n)
frame = 30 - 0.25 * hardware + rng.normal(0, 3, n)
session = 20 + 0.1 * hardware + rng.normal(0, 4, n)

# missingChances: przesunięcie z brentq
z = (hardware - hardware.mean()) / hardware.std()
for name, rate, strength in [("mar", 0.3, 1.5), ("neg", 0.2, -2.0)]:
    shift = optimize.brentq(lambda c: np.mean(1 / (1 + np.exp(-(c + strength * z)))) - rate, -100, 100, xtol=1e-14)
    miss["chances_" + name] = {"rate": rate, "strength": strength, "chances": fl(1 / (1 + np.exp(-(shift + strength * z))))}
miss["hardware"] = fl(hardware)
miss["frame"] = fl(frame)
miss["session"] = fl(session)

# braki w frame (deterministyczna maska), regresja na hardware i session
mask = rng.random(n) > 0.25
target = np.where(mask, frame, np.nan)
miss["target"] = fl(target)
miss["mask"] = [int(m) for m in mask]
X = np.column_stack([np.ones(mask.sum()), hardware[mask], session[mask]])
coef, rss, *_ = np.linalg.lstsq(X, frame[mask], rcond=None)
resid = frame[mask] - X @ coef
resid_sd = np.sqrt(np.sum(resid ** 2) / (mask.sum() - 3))
filled = target.copy()
filled[~mask] = coef[0] + coef[1] * hardware[~mask] + coef[2] * session[~mask]
miss["regression"] = {"coefficients": fl(coef), "residualSd": float(resid_sd), "filled": fl(filled)}
obs = frame[mask]
miss["meanFill"] = float(obs.mean())
m_ = obs.mean(); s_ = obs.std(ddof=1); k_ = len(obs)
half = stats.t.isf(0.025, k_ - 1) * s_ / np.sqrt(k_)
miss["naiveInterval"] = {"n": k_, "mean": float(m_), "sd": float(s_), "lower": float(m_ - half), "upper": float(m_ + half)}
# naiwny przedział po wstawieniu średniej
mf = np.where(mask, frame, m_)
half2 = stats.t.isf(0.05, n - 1) * mf.std(ddof=1) / np.sqrt(n)
miss["meanFilledInterval90"] = {"mean": float(mf.mean()), "lower": float(mf.mean() - half2), "upper": float(mf.mean() + half2)}

# reguły Rubina (wprost ze wzorów)
est = np.array([12.1, 12.6, 11.8, 12.3, 12.9])
var = np.array([0.30, 0.28, 0.33, 0.31, 0.29])
m = len(est)
qbar = est.mean(); ubar = var.mean(); b = est.var(ddof=1)
t = ubar + (1 + 1 / m) * b
r = (1 + 1 / m) * b / ubar
df_old = (m - 1) * (1 + 1 / r) ** 2
fmi_old = (r + 2 / (df_old + 3)) / (r + 1)
dfc = 40
lam = (1 + 1 / m) * b / t
df_obs = (dfc + 1) / (dfc + 3) * dfc * (1 - lam)
df_br = 1 / (1 / df_old + 1 / df_obs)
fmi_br = (r + 2 / (df_br + 3)) / (r + 1)
miss["rubin"] = {
    "estimates": fl(est), "variances": fl(var), "estimate": float(qbar), "within": float(ubar), "between": float(b), "total": float(t),
    "r": float(r), "df": float(df_old), "fmi": float(fmi_old),
    "lower": float(qbar - stats.t.isf(0.025, df_old) * np.sqrt(t)), "upper": float(qbar + stats.t.isf(0.025, df_old) * np.sqrt(t)),
    "dfc": dfc, "dfBR": float(df_br), "fmiBR": float(fmi_br),
    "lowerBR": float(qbar - stats.t.isf(0.025, df_br) * np.sqrt(t)),
}

# ważenie odwrotnością szansy obserwacji: model maski na hardware
Xo = np.column_stack([np.ones(n), hardware])
bo, po = logistic_irls(Xo, mask.astype(float))
w = 1 / po[mask]
miss["ipw"] = {"coefficients": fl(bo), "chances": fl(po), "mean": float(np.sum(w * frame[mask]) / np.sum(w)),
               "effectiveSize": float(np.sum(w) ** 2 / np.sum(w ** 2)), "naiveMean": float(frame[mask].mean())}

# ═══════════════════════════════ shrink ═══════════════════════════════
sh = {}
def zero_heavy(n, share, mu, sigma):
    pay = rng.random(n) < share
    return np.where(pay, np.round(rng.lognormal(mu, sigma, n), 2), 0.0)

before = zero_heavy(400, 0.08, 2.0, 1.0)
after = zero_heavy(450, 0.11, 1.9, 1.0)
sh["before"] = fl(before)
sh["after"] = fl(after)

def decomposition(v, level=0.95):
    zc = stats.norm.isf((1 - level) / 2)
    nz = v[v != 0]
    p = len(nz) / len(v); mu = nz.mean(); sd = nz.std(ddof=1)
    se_p = np.sqrt(p * (1 - p) / len(v)); se_mu = sd / np.sqrt(len(nz))
    se_m = np.sqrt(mu ** 2 * se_p ** 2 + p ** 2 * se_mu ** 2)
    return {"share": [p, se_p, p - zc * se_p, p + zc * se_p], "meanNonZero": [mu, se_mu, mu - zc * se_mu, mu + zc * se_mu],
            "mean": [v.mean(), se_m, v.mean() - zc * se_m, v.mean() + zc * se_m], "sdNonZero": sd, "largestShare": v.max() / v.sum()}

sh["decBefore"] = {k: (fl(vv) if isinstance(vv, list) else float(vv)) for k, vv in decomposition(before).items()}
sh["decAfter90"] = {k: (fl(vv) if isinstance(vv, list) else float(vv)) for k, vv in decomposition(after, 0.9).items()}
la = np.log(before[before > 0]); lb = np.log(after[after > 0])
tt = stats.ttest_ind(lb, la, equal_var=False)
pa = (before > 0).mean(); pb = (after > 0).mean(); pooled = ((before > 0).sum() + (after > 0).sum()) / (len(before) + len(after))
zz = (pb - pa) / np.sqrt(pooled * (1 - pooled) * (1 / len(before) + 1 / len(after)))
va = la.var(ddof=1) / len(la); vb = lb.var(ddof=1) / len(lb)
dfw = (va + vb) ** 2 / (va ** 2 / (len(la) - 1) + vb ** 2 / (len(lb) - 1))
tc = stats.t.isf(0.025, dfw)
diff = lb.mean() - la.mean()
sh["twoPart"] = {"z": float(zz), "pz": float(2 * stats.norm.sf(abs(zz))), "t": float(tt.statistic), "pt": float(tt.pvalue), "df": float(tt.df),
                 "ratio": float(np.exp(diff)), "ratioLower": float(np.exp(diff - tc * np.sqrt(va + vb))), "ratioUpper": float(np.exp(diff + tc * np.sqrt(va + vb)))}

# model dwuczęściowy z jedną cechą (staż)
tenure = rng.uniform(0, 10, 300)
payp = 1 / (1 + np.exp(-(-3 + 0.3 * tenure)))
amount = np.exp(1.5 + 0.1 * tenure + rng.normal(0, 0.8, 300))
spend = np.where(rng.random(300) < payp, np.round(amount, 2), 0.0)
Xh = np.column_stack([np.ones(300), tenure])
bh, ph = logistic_irls(Xh, (spend > 0).astype(float))
pos = spend > 0
Xa = np.column_stack([np.ones(pos.sum()), tenure[pos]])
ba, *_ = np.linalg.lstsq(Xa, np.log(spend[pos]), rcond=None)
smear = np.mean(np.exp(np.log(spend[pos]) - Xa @ ba))
newx = np.array([0.0, 5.0, 10.0])
pn = 1 / (1 + np.exp(-(bh[0] + bh[1] * newx)))
en = np.exp(ba[0] + ba[1] * newx) * smear
sh["twoPartModel"] = {"tenure": fl(tenure), "spend": fl(spend), "hurdle": fl(bh), "amount": fl(ba), "smearing": float(smear),
                      "newX": fl(newx), "prob": fl(pn), "expectedIfPositive": fl(en), "expected": fl(pn * en)}

# tabela kohort
cohort_days = [0, 1, 2, 3, 4, 5]
start = np.repeat(cohort_days, [25, 30, 20, 28, 22, 26])
players = len(start)
last_day = 9
act_p, act_d, act_r = [], [], []
for pl in range(players):
    for day in range(start[pl], last_day + 2):  # część aktywności po lastDay (musi zostać pominięta)
        age = day - start[pl]
        prob = 1.0 if age == 0 else 0.6 * (age ** -0.5)
        if day == 6:
            prob *= 0.5  # zły dzień kalendarza
        if rng.random() < prob:
            reps = 2 if rng.random() < 0.2 else 1  # powtórzenia tego samego dnia
            for _ in range(reps):
                act_p.append(pl); act_d.append(day); act_r.append(float(np.round(rng.exponential(0.5) if rng.random() < 0.3 else 0.0, 2)))
max_age = last_day - min(cohort_days)
C = len(cohort_days)
active = np.full((C, max_age + 1), np.nan); revenue = np.full((C, max_age + 1), np.nan)
sizes = np.array([np.sum(start == d) for d in cohort_days])
for ci, d in enumerate(cohort_days):
    for age in range(max_age + 1):
        if d + age > last_day:
            continue
        seen = set(); rev = 0.0
        for p_, dd, rr in zip(act_p, act_d, act_r):
            if start[p_] == d and dd - d == age:
                seen.add(p_); rev += rr
        active[ci, age] = len(seen); revenue[ci, age] = rev
retention = active / sizes[:, None]
rpp = revenue / sizes[:, None]
cum = np.nancumsum(rpp, axis=1); cum[np.isnan(rpp)] = np.nan
# średnia krzywa i wskaźniki
age_curve = []
for age in range(max_age + 1):
    ok = ~np.isnan(retention[:, age])
    age_curve.append(np.sum(retention[ok, age] * sizes[ok]) / np.sum(sizes[ok]))
age_curve = np.array(age_curve)
idx = retention / age_curve[None, :]
cohort_index = [float(np.nanmean(idx[ci, 1:])) for ci in range(C)]
cal = {}
for ci, d in enumerate(cohort_days):
    for age in range(1, max_age + 1):
        if not np.isnan(idx[ci, age]):
            cal.setdefault(d + age, []).append(idx[ci, age])
cal_days = sorted(cal)
sh["cohort"] = {"start": [int(s) for s in start], "player": act_p, "day": act_d, "revenue": act_r, "lastDay": last_day,
                "sizes": [int(s) for s in sizes], "active": [fl(r) for r in active], "retention": [fl(r) for r in retention],
                "revenuePerPlayer": [fl(r) for r in rpp], "cumulative": [fl(r) for r in cum], "ageCurve": fl(age_curve),
                "cohortIndex": cohort_index, "calendarDays": cal_days, "calendarIndex": [float(np.mean(cal[d])) for d in cal_days]}

# krzywa retencji (MNK ważone na logarytmach; polyfit mnoży reszty przez w, więc w = √waga)
ages = np.arange(1, 15)
ret = 0.45 * ages ** -0.6 * np.exp(rng.normal(0, 0.05, len(ages)))
wts = np.linspace(1000, 300, len(ages))
pw = np.polyfit(np.log(ages), np.log(ret), 1, w=np.sqrt(wts))
ex = np.polyfit(ages, np.log(ret), 1, w=np.sqrt(wts))
ltv_power = 1.0 * 0.8 + sum(min(1, np.exp(pw[1]) * a ** pw[0]) * 0.8 for a in range(1, 90))
sh["retentionFit"] = {"ages": fl(ages), "retention": fl(ret), "weights": fl(wts), "powerA": float(np.exp(pw[1])), "powerB": float(-pw[0]),
                      "expA": float(np.exp(ex[1])), "expB": float(-ex[0]), "ltv90": float(ltv_power)}

# LTV z danych graczy
P = 300
until = rng.integers(5, 40, P)
active_ages, revs = [], []
for p_ in range(P):
    a_ = [0] + [t_ for t_ in range(1, until[p_] + 1) if rng.random() < 0.5 * t_ ** -0.5]
    active_ages.append(a_)
    revs.append(float(np.round(sum(rng.exponential(0.4) if rng.random() < 0.25 else 0 for _ in a_), 2)))
maxa = int(until.max())
at_risk = np.array([np.sum(until >= t_) for t_ in range(maxa + 1)])
act = np.array([sum(1 for p_ in range(P) if t_ <= until[p_] and t_ in active_ages[p_]) for t_ in range(maxa + 1)])
use = [t_ for t_ in range(1, maxa + 1) if at_risk[t_] >= 20]
pf = np.polyfit(np.log(use), np.log(act[use] / at_risk[use]), 1, w=np.sqrt(at_risk[use]))
rpa = sum(revs) / act.sum()
ltv = rpa * (1 + sum(min(1, np.exp(pf[1]) * t_ ** pf[0]) for t_ in range(1, 60)))
sh["ltvPlayers"] = {"activeAges": active_ages, "observedUntil": [int(u) for u in until], "revenue": revs, "atRisk": [int(x) for x in at_risk],
                    "active": [int(x) for x in act], "a": float(np.exp(pf[1])), "b": float(-pf[0]), "revenuePerActiveDay": float(rpa), "ltv60": float(ltv)}

# empiryczny Bayes: beta–dwumianowy
trials = rng.integers(10, 3000, 25)
true_p = rng.beta(8, 40, 25)
succ = rng.binomial(trials, true_p)
def nll(par):
    mean = 1 / (1 + np.exp(-par[0])); s = np.exp(par[1])
    return -np.sum(stats.betabinom.logpmf(succ, trials, mean * s, (1 - mean) * s))
res = optimize.minimize(nll, [np.log(succ.sum() / (trials.sum() - succ.sum())), np.log(40)], method="Nelder-Mead",
                        options={"xatol": 1e-11, "fatol": 1e-13, "maxiter": 4000})
res = optimize.minimize(nll, res.x, method="Nelder-Mead", options={"xatol": 1e-12, "fatol": 1e-14, "maxiter": 4000})
mean_mle = 1 / (1 + np.exp(-res.x[0])); s_mle = np.exp(res.x[1])
a_mle, b_mle = mean_mle * s_mle, (1 - mean_mle) * s_mle
rates = succ / trials
mr = rates.mean(); vr = rates.var(ddof=1); noise = mr * (1 - mr) * np.mean(1 / trials)
s_mom = mr * (1 - mr) / (vr - noise) - 1
post_lo = stats.beta.ppf(0.025, succ + a_mle, trials - succ + b_mle)
post_hi = stats.beta.isf(0.025, succ + a_mle, trials - succ + b_mle)
sh["betaBinomial"] = {"successes": [int(x) for x in succ], "trials": [int(x) for x in trials], "alpha": float(a_mle), "beta": float(b_mle),
                      "logLik": float(-res.fun), "logLikAt": float(np.sum(stats.betabinom.logpmf(succ, trials, 5.0, 30.0))),
                      "momentsMean": float(mr), "momentsStrength": float(s_mom),
                      "shrunk": fl((succ + a_mle) / (trials + a_mle + b_mle)), "weight": fl(trials / (trials + s_mle)),
                      "lower": fl(post_lo), "upper": fl(post_hi)}

# normalny–normalny
gm = rng.normal(16.7, 1.0, 15)
gse = rng.uniform(0.3, 2.5, 15)
obs_means = gm + rng.normal(0, gse)
wv = 1 / gse ** 2
fixed = np.sum(wv * obs_means) / np.sum(wv)
Q = np.sum(wv * (obs_means - fixed) ** 2)
tau2_dl = max(0, (Q - 14) / (np.sum(wv) - np.sum(wv ** 2) / np.sum(wv)))
def pwm(t2):
    ww = 1 / (gse ** 2 + t2); return np.sum(ww * obs_means) / np.sum(ww)
def nll_n(tau):
    v = gse ** 2 + tau ** 2; mu = pwm(tau ** 2)
    return 0.5 * np.sum(np.log(v) + (obs_means - mu) ** 2 / v)
rn = optimize.minimize_scalar(nll_n, bounds=(0, 20), method="bounded", options={"xatol": 1e-12})
tau2_ml = rn.x ** 2 if nll_n(rn.x) < nll_n(0) else 0.0
mu_dl = pwm(tau2_dl)
wdl = tau2_dl / (tau2_dl + gse ** 2)
shr = wdl * obs_means + (1 - wdl) * mu_dl
psd = np.sqrt(wdl * gse ** 2)
sh["normalNormal"] = {"means": fl(obs_means), "ses": fl(gse), "tau2DL": float(tau2_dl), "muDL": float(mu_dl), "tau2ML": float(tau2_ml), "muML": float(pwm(tau2_ml)),
                      "weight": fl(wdl), "shrunk": fl(shr), "lower": fl(shr - 1.959963984540054 * psd), "upper": fl(shr + 1.959963984540054 * psd)}

nn = np.array([20, 100, 1000, 20000])
sh["funnel"] = {"center": 0.18, "trials": fl(nn), "exactLower": fl(stats.binom.ppf(0.025, nn, 0.18) / nn), "exactUpper": fl(stats.binom.ppf(0.975, nn, 0.18) / nn),
                "normalLower": fl(np.maximum(0, 0.18 - 1.959963984540054 * np.sqrt(0.18 * 0.82 / nn))),
                "normalUpper": fl(0.18 + 1.959963984540054 * np.sqrt(0.18 * 0.82 / nn))}

# ═══════════════════════════════ extremes ═══════════════════════════════
xt = {}
gev_cases = []
for loc, scale, shape in [(10.0, 2.0, 0.2), (0.0, 1.0, 0.0), (5.0, 1.5, -0.3)]:
    d = stats.genextreme(c=-shape, loc=loc, scale=scale)
    xs = d.ppf([0.001, 0.05, 0.3, 0.5, 0.8, 0.99, 0.9999])
    ps = [1e-6, 0.01, 0.25, 0.5, 0.75, 0.99]
    qs = [0.5, 1e-3, 1e-8, 1e-12]
    gev_cases.append({"loc": loc, "scale": scale, "shape": shape, "x": fl(xs), "pdf": fl(d.pdf(xs)), "logpdf": fl(d.logpdf(xs)), "cdf": fl(d.cdf(xs)),
                      "sf": fl(d.sf(xs)), "p": ps, "ppf": fl(d.ppf(ps)), "q": qs, "isf": fl(d.isf(qs)), "mean": float(d.mean()), "var": float(d.var())})
xt["gev"] = gev_cases
gpd_cases = []
for scale, shape, thr in [(2.0, 0.3, 1.0), (1.0, 0.0, 0.0), (1.5, -0.4, 0.0)]:
    d = stats.genpareto(c=shape, loc=thr, scale=scale)
    xs = d.ppf([0.0, 0.1, 0.5, 0.9, 0.999])
    qs = [0.5, 1e-3, 1e-9]
    gpd_cases.append({"scale": scale, "shape": shape, "threshold": thr, "x": fl(xs), "pdf": fl(d.pdf(xs)), "logpdf": fl(d.logpdf(xs)), "cdf": fl(d.cdf(xs)),
                      "sf": fl(d.sf(xs)), "p": [0.1, 0.5, 0.99], "ppf": fl(d.ppf([0.1, 0.5, 0.99])), "q": qs, "isf": fl(d.isf(qs)),
                      "mean": float(d.mean()), "var": float(d.var())})
xt["gpd"] = gpd_cases

# czasy klatek: podstawa + rzadkie ciężkie przycięcia
N = 6000
frames = 16.7 + rng.gamma(2.0, 1.2, N)
spike = rng.random(N) < 0.04
frames[spike] += stats.genpareto(c=0.25, scale=6.0).rvs(size=spike.sum(), random_state=rng)
frames = np.round(frames, 3)
xt["frames"] = fl(frames)
maxima = frames.reshape(-1, 100).max(axis=1)
xt["maxima"] = fl(maxima)

def gev_nll(p):
    loc, scale, shape = p
    if scale <= 0 or shape <= -1:
        return 1e10
    v = -np.sum(stats.genextreme.logpdf(maxima, c=-shape, loc=loc, scale=scale))
    return v if np.isfinite(v) else 1e10
c0, l0, s0 = stats.genextreme.fit(maxima)
r1 = optimize.minimize(gev_nll, [l0, s0, -c0], method="Nelder-Mead", options={"xatol": 1e-11, "fatol": 1e-13, "maxiter": 4000})
r1 = optimize.minimize(gev_nll, r1.x, method="Nelder-Mead", options={"xatol": 1e-12, "fatol": 1e-14, "maxiter": 4000})
gl, gs, gx = r1.x
Hg = num_hessian(gev_nll, r1.x)
seg = np.sqrt(np.diag(np.linalg.inv(Hg)))
period = 50
rl = stats.genextreme(c=-gx, loc=gl, scale=gs).isf(1 / period)
logy = np.log(-np.log1p(-1 / period))
cut = stats.chi2.ppf(0.95, 1) / 2
warm = [np.log(gs), gx]
def gev_profile(zp):
    global warm
    def f(q):
        scale = np.exp(q[0]); shape = q[1]
        if shape <= -1:
            return 1e10
        loc = zp - scale * (np.expm1(-shape * logy) / shape if abs(shape) > 1e-12 else -logy)
        return gev_nll([loc, scale, shape])
    # profil liczony INACZEJ niż w TS: zewnętrznie po kształcie (siatka + minimize_scalar), wewnętrznie po ln skali
    def g(shape):
        r = optimize.minimize_scalar(lambda ls: f([ls, shape]), bounds=(np.log(gs) - 3, np.log(gs) + 3), method="bounded", options={"xatol": 1e-11})
        return r.fun
    grid = np.linspace(-0.9, 1.5, 31)
    vals = [g(s_) for s_ in grid]
    i = int(np.argmin(vals))
    r = optimize.minimize_scalar(g, bounds=(grid[max(0, i - 1)], grid[min(30, i + 1)]), method="bounded", options={"xatol": 1e-10})
    return min(r.fun, vals[i]) - r1.fun - cut
def side(f, est, step, direction):
    a = est
    for _ in range(80):
        b = a + direction * step
        if f(b) > 0:
            return optimize.brentq(f, a, b, xtol=1e-10) if direction > 0 else optimize.brentq(f, b, a, xtol=1e-10)
        a = b; step *= 1.6
warm = [np.log(gs), gx]
gl_lo = side(gev_profile, rl, 0.5 * seg[0], -1)
warm = [np.log(gs), gx]
gl_hi = side(gev_profile, rl, 0.5 * seg[0], 1)
xt["gevFit"] = {"loc": float(gl), "scale": float(gs), "shape": float(gx), "logLik": float(-r1.fun), "se": fl(seg), "period": period,
                "returnLevel": float(rl), "profileLower": float(gl_lo), "profileUpper": float(gl_hi),
                "logLikAt": float(np.sum(stats.genextreme.logpdf(maxima, c=-0.1, loc=30.0, scale=4.0)))}

thr = float(np.percentile(frames, 95))
exc = frames[frames > thr] - thr
zeta = len(exc) / N
def gpd_nll(p):
    scale, shape = p
    if scale <= 0 or shape <= -1:
        return 1e10
    v = -np.sum(stats.genpareto.logpdf(exc, c=shape, scale=scale))
    return v if np.isfinite(v) else 1e10
cg, _, sg = stats.genpareto.fit(exc, floc=0)
r2 = optimize.minimize(gpd_nll, [sg, cg], method="Nelder-Mead", options={"xatol": 1e-12, "fatol": 1e-14, "maxiter": 4000})
r2 = optimize.minimize(gpd_nll, r2.x, method="Nelder-Mead", options={"xatol": 1e-12, "fatol": 1e-14, "maxiter": 4000})
ps_, px_ = r2.x
seP = np.sqrt(np.diag(np.linalg.inv(num_hessian(gpd_nll, r2.x))))
p999 = 0.999
q999 = thr + ps_ / px_ * (((1 - p999) / zeta) ** (-px_) - 1)
x200 = thr + 2 * ps_
prob = zeta * stats.genpareto(c=px_, scale=ps_).sf(x200 - thr)
lc = np.log((1 - p999) / zeta)
def tail_profile(xq):
    h = xq - thr
    if h <= 0:
        return 1e10
    def f(shape):
        scale = h * shape / np.expm1(-shape * lc) if abs(shape) > 1e-12 else h / (-lc)
        v = gpd_nll([scale, shape])
        return v if np.isfinite(v) else 1e300
    grid = np.linspace(-0.95, 2, 41)
    vals = [f(g) for g in grid]
    i = int(np.argmin(vals))
    r = optimize.minimize_scalar(f, bounds=(grid[max(0, i - 1)], grid[min(40, i + 1)]), method="bounded", options={"xatol": 1e-11})
    return min(r.fun, vals[i]) - r2.fun - cut
tq_lo = side(tail_profile, q999, 0.05 * ps_, -1)
tq_hi = side(tail_profile, q999, 0.05 * ps_, 1)
thresholds = np.percentile(frames, [80, 90, 95, 98])
me = []
for u in thresholds:
    e = frames[frames > u] - u
    me.append([float(u), float(e.mean()), int(len(e)), float(e.mean() - 1.959963984540054 * e.std(ddof=1) / np.sqrt(len(e)))])
xt["gpdFit"] = {"threshold": thr, "count": int(len(exc)), "rate": zeta, "scale": float(ps_), "shape": float(px_), "logLik": float(-r2.fun), "se": fl(seP),
                "q999": float(q999), "x200": float(x200), "prob": float(prob), "profileLower": float(tq_lo), "profileUpper": float(tq_hi),
                "logLikAt": float(np.sum(stats.genpareto.logpdf(exc, c=0.2, scale=3.0))), "meanExcess": me}

(OUT / "missing.json").write_text(json.dumps({"missing": miss, "shrink": sh, "extremes": xt}, indent=None), encoding="utf-8")
print("zapisano missing.json; GEV:", gl, gs, gx, "GPD:", ps_, px_, "prog", thr, "q999", q999, tq_lo, tq_hi, "RL", rl, gl_lo, gl_hi)
