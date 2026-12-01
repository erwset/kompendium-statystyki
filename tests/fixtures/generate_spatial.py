"""
Wartości wzorcowe dla src/stats/spatial.ts, circular.ts i survival.ts  →  spatial.json
Uruchom:  python tests/fixtures/generate_spatial.py

Źródła:
  - kierunki: scipy.stats.circmean / circvar / circstd / directional_stats / vonmises (pdf, cdf, fit), scipy.special.i0e, i1e, iv;
    Watson–Williams i przedział średniego kierunku — wzory (Mardia i Jupp, Fisher 1993) w numpy;
  - czas do zdarzenia: scipy.stats.ecdf(CensoredData) (krzywa i pasma log-log); kwantyle z pasm regułą Brookmeyera–Crowleya,
    pole pod krzywą, Nelson–Aalen i tablica trwania — niezależny rachunek numpy (lifelines/statsmodels nie są zainstalowane);
  - przestrzeń: chi² Pearsona = scipy.stats.chisquare; Clark–Evans (Donnelly, pas), K Ripleya (translacyjna, brzegowa),
    korelogram, efektywna liczebność, Fréchet, DTW, przepróbkowanie, mapy — niezależny rachunek numpy (pętle wprost ze wzorów).
"""
import json
import math
import os

import numpy as np
from scipy import special, stats

rng = np.random.default_rng(20261116)
out = {}


def f(x):
    x = float(x)
    if math.isnan(x):
        return 'NaN'
    if math.isinf(x):
        return 'Infinity' if x > 0 else '-Infinity'
    return x


def fl(xs):
    return [f(x) for x in xs]


# ═════════════════════════════ kierunki ═════════════════════════════
circ = {}
angle_sets = [
    np.radians([350.0, 10.0]),
    np.radians([10, 20, 30, 340, 355, 15, 5]),
    rng.vonmises(1.0, 2.0, 25),
    rng.vonmises(-2.5, 0.5, 40),
]
circ['sets'] = []
for a in angle_sets:
    mean = stats.circmean(a, high=np.pi, low=-np.pi)
    R = np.hypot(np.mean(np.cos(a)), np.mean(np.sin(a)))
    n = len(a)
    # przedział średniego kierunku (Fisher 1993, 4.21)
    m2 = np.mean(np.cos(2 * (a - mean)))
    delta = (1 - m2) / (2 * R * R)
    sigma = math.sqrt(delta / n)
    zs = stats.norm.ppf(0.975) * sigma
    half = math.asin(zs) if zs <= 1 else float('nan')
    kappa_fit, mu_fit, _ = stats.vonmises.fit(a, fscale=1)
    circ['sets'].append({
        'angles': fl(a), 'mean': f(mean), 'R': f(R),
        'circvar': f(stats.circvar(a)), 'circstd': f(stats.circstd(a)),
        'angularDeviation': f(math.sqrt(2 * (1 - R))), 'halfWidth': f(half),
        'kappaFit': f(kappa_fit), 'muFit': f(mu_fit),
    })

vecs = rng.normal(size=(12, 3)) + np.array([0, 0, -3.0])
vecs_unit = vecs / np.linalg.norm(vecs, axis=1, keepdims=True)
ds = stats.directional_stats(vecs_unit)
circ['sphere'] = {
    'vectors': [fl(v) for v in vecs], 'mean': fl(ds.mean_direction), 'R': f(ds.mean_resultant_length),
    'kappa': f((12 - 1) / (12 - 12 * ds.mean_resultant_length)),
}

circ['bessel'] = [{'x': x, 'i0e': f(special.i0e(x)), 'ratio': f(special.i1e(x) / special.i0e(x))}
                  for x in [0.0, 1e-3, 0.5, 1.0, 2.5, 10.0, 49.0, 51.0, 200.0, 1e4]]
def vm_cdf_quad(x, kappa):
    from scipy import integrate
    if kappa == 0:
        return (x + math.pi) / (2 * math.pi)
    norm = 2 * math.pi * special.i0e(kappa)
    g = lambda y: math.exp(kappa * (math.cos(y) - 1)) / norm  # noqa: E731
    if x <= 0:
        return integrate.quad(g, -math.pi, x, epsabs=1e-15, epsrel=1e-13, limit=400)[0]
    return integrate.quad(g, -math.pi, 0, epsabs=1e-15, epsrel=1e-13, limit=400)[0] + \
        integrate.quad(g, 0, x, epsabs=1e-15, epsrel=1e-13, limit=400)[0]


circ['vonmises'] = []
for mu, kappa in [(0.0, 0.0), (0.5, 1.0), (-2.0, 4.0), (3.0, 30.0), (1.0, 500.0)]:
    pts = [mu - math.pi + 1e-9, mu - 1.0, mu - 0.1, mu, mu + 0.3, mu + 2.0, mu + math.pi - 1e-9]
    circ['vonmises'].append({
        'mu': mu, 'kappa': kappa, 'theta': pts,
        'pdf': fl(stats.vonmises.pdf(pts, kappa, loc=mu)) if kappa > 0 else fl([1 / (2 * math.pi)] * len(pts)),
        # scipy liczy cdf od loc − π, więc w tym przedziale jest zgodny z naszą definicją — ALE dla κ ≥ 50 scipy używa
        # przybliżenia normalnego (błąd ~2e-8 przy κ = 500), dlatego wzorcem jest całka numeryczna gęstości (scipy.integrate.quad).
        'cdf': fl([vm_cdf_quad(p - mu, kappa) for p in pts]),
        'cdfScipy': fl(stats.vonmises.cdf(pts, kappa, loc=mu)) if kappa > 0 else fl([(p - mu + math.pi) / (2 * math.pi) for p in pts]),
    })
# κ z R̄: rozwiązujemy A(κ) = R̄ metodą Brenta (scipy.optimize) — niezależnie od połowienia w TS
from scipy.optimize import brentq  # noqa: E402
circ['kappaFromR'] = [{'R': r, 'kappa': f(brentq(lambda k: special.i1e(k) / special.i0e(k) - r, 1e-12, 1e6, xtol=1e-14, rtol=1e-14))}
                      for r in [0.05, 0.3, 0.53, 0.8, 0.95, 0.999]]


def watson_williams(a, b):
    def res(x):
        return np.array([np.sum(np.cos(x)), np.sum(np.sin(x))])
    n1, n2 = len(a), len(b)
    n = n1 + n2
    R1 = np.linalg.norm(res(a))
    R2 = np.linalg.norm(res(b))
    R = np.linalg.norm(res(np.concatenate([a, b])))
    rbar = (R1 + R2) / n
    kappa = brentq(lambda k: special.i1e(k) / special.i0e(k) - rbar, 1e-12, 1e6, xtol=1e-14, rtol=1e-14)
    K = 1 + 3 / (8 * kappa)
    F = K * (n - 2) * (R1 + R2 - R) / (n - R1 - R2)
    return F, stats.f.sf(F, 1, n - 2)


wa = rng.vonmises(0.2, 3.0, 15)
wb = rng.vonmises(0.9, 3.0, 18)
F2, p2 = watson_williams(wa, wb)
va = rng.normal(size=(10, 3)) + np.array([0, 0, -2.5])
vb = rng.normal(size=(12, 3)) + np.array([1.0, 0, -2.5])
ua = va / np.linalg.norm(va, axis=1, keepdims=True)
ub = vb / np.linalg.norm(vb, axis=1, keepdims=True)
R1 = np.linalg.norm(ua.sum(0))
R2 = np.linalg.norm(ub.sum(0))
R = np.linalg.norm(np.vstack([ua, ub]).sum(0))
n = 22
F3 = (n - 2) * (R1 + R2 - R) / (n - R1 - R2)
circ['watsonWilliams'] = {
    'a': fl(wa), 'b': fl(wb), 'F': f(F2), 'p': f(p2),
    'a3': [fl(v) for v in va], 'b3': [fl(v) for v in vb], 'F3': f(F3), 'p3': f(stats.f.sf(F3, 2, 2 * (n - 2))),
}
out['circular'] = circ

# ═════════════════════════════ czas do zdarzenia ═════════════════════════════
surv = {}
times = np.round(rng.exponential(10.0, 40), 1)
cens_time = np.round(rng.uniform(2, 25, 40), 1)
obs = np.minimum(times, cens_time)
event = (times <= cens_time).astype(int)
obs[3] = obs[4]  # remis
event[3], event[4] = 1, 0
surv['times'] = fl(obs)
surv['events'] = [int(e) for e in event]

data = stats.CensoredData(uncensored=obs[event == 1], right=obs[event == 0])
res = stats.ecdf(data)
band = res.sf.confidence_interval(0.95, method='log-log')
checkpoints = [0.0, 1.0, 3.5, 7.0, 12.0, 20.0, 30.0]
surv['checkpoints'] = checkpoints
surv['sfAt'] = fl(res.sf.evaluate(checkpoints))
surv['lowerAt'] = fl(band.low.evaluate(checkpoints))
surv['upperAt'] = fl(band.high.evaluate(checkpoints))

# kwantyle: pierwsza chwila zdarzenia, w której krzywa / pasmo ≤ 1 − q
ev_times = np.unique(obs[event == 1])
sf_ev = res.sf.evaluate(ev_times)
lo_ev = band.low.evaluate(ev_times)
hi_ev = band.high.evaluate(ev_times)


def first_at_or_below(values, target):
    idx = np.where(values <= target + 1e-12)[0]
    return float(ev_times[idx[0]]) if len(idx) else float('nan')


surv['quantiles'] = []
for q in [0.25, 0.5, 0.75]:
    t = 1 - q
    lo_v = np.where(sf_ev == 0, 0, lo_ev)
    hi_v = np.where(sf_ev == 0, 0, hi_ev)
    surv['quantiles'].append({'q': q, 'time': f(first_at_or_below(sf_ev, t)), 'lower': f(first_at_or_below(lo_v, t)),
                              'upper': f(first_at_or_below(hi_v, t))})


# pole pod krzywą do horyzontu i jego błąd (Klein–Moeschberger 4.5)
def rmst(tt, ee, horizon):
    order = np.argsort(tt, kind='stable')
    tt, ee = tt[order], ee[order]
    uniq = np.unique(tt[ee == 1])
    uniq = uniq[uniq <= horizon]
    S = 1.0
    surv_vals = []
    rows = []
    for u in uniq:
        n_risk = np.sum(tt >= u)
        d = np.sum((tt == u) & (ee == 1))
        S *= 1 - d / n_risk
        surv_vals.append(S)
        rows.append((u, n_risk, d))
    knots = [0.0] + list(uniq) + [horizon]
    heights = [1.0] + surv_vals
    area = sum(heights[k] * (knots[k + 1] - knots[k]) for k in range(len(heights)))
    var = 0.0
    for i, (u, nr, d) in enumerate(rows):
        A = sum(heights[k] * (knots[k + 1] - knots[k]) for k in range(i + 1, len(heights)))
        if nr > d:
            var += A * A * d / (nr * (nr - d))
    return area, math.sqrt(var)


surv['rmst'] = []
for h in [5.0, 15.0, 40.0]:
    a, se = rmst(obs, event, h)
    surv['rmst'].append({'horizon': h, 'estimate': f(a), 'se': f(se)})

# Nelson–Aalen
na = []
H = 0.0
V = 0.0
for u in np.unique(obs[event == 1]):
    nr = np.sum(obs >= u)
    d = np.sum((obs == u) & (event == 1))
    H += d / nr
    V += d / nr ** 2
    se = math.sqrt(V)
    z = stats.norm.ppf(0.975)
    na.append({'time': f(u), 'H': f(H), 'se': f(se), 'lower': f(H * math.exp(-z * se / H)), 'upper': f(H * math.exp(z * se / H))})
surv['nelsonAalen'] = na

# tablica trwania
edges = [0.0, 5.0, 10.0, 20.0, 40.0]
lt = []
S = 1.0
for k in range(len(edges) - 1):
    s0, s1 = edges[k], edges[k + 1]
    inside = obs >= s0
    at_start = int(np.sum(inside))
    d = int(np.sum(inside & (obs < s1) & (event == 1)))
    c = int(np.sum(inside & (obs < s1) & (event == 0)))
    pt = float(np.sum(np.minimum(obs[inside], s1) - s0))
    eff = at_start - c / 2
    qk = d / eff
    S *= 1 - qk
    lo = 0.0 if d == 0 else stats.chi2.ppf(0.025, 2 * d) / 2 / pt
    hi = stats.chi2.ppf(0.975, 2 * d + 2) / 2 / pt
    lt.append({'atStart': at_start, 'events': d, 'censored': c, 'q': f(qk), 'S': f(S), 'personTime': f(pt), 'hazard': f(d / pt),
               'hLower': f(lo), 'hUpper': f(hi)})
surv['lifeTable'] = {'edges': edges, 'rows': lt}

# druga grupa do porównania w chwili t (Greenwood z pasm scipy: SE odczytane z kowariancji nie jest wystawione — liczymy Greenwooda wprost)
times_b = np.round(rng.exponential(14.0, 35), 1)
cens_b = np.round(rng.uniform(2, 25, 35), 1)
obs_b = np.minimum(times_b, cens_b)
event_b = (times_b <= cens_b).astype(int)
surv['timesB'] = fl(obs_b)
surv['eventsB'] = [int(e) for e in event_b]


def km_greenwood(tt, ee, t):
    S = 1.0
    g = 0.0
    for u in np.unique(tt[ee == 1]):
        if u > t:
            break
        nr = np.sum(tt >= u)
        d = np.sum((tt == u) & (ee == 1))
        S *= 1 - d / nr
        if nr > d:
            g += d / (nr * (nr - d))
    return S, S * math.sqrt(g)


Sa, sea = km_greenwood(obs, event, 8.0)
Sb, seb = km_greenwood(obs_b, event_b, 8.0)
diff = Sb - Sa
se = math.sqrt(sea ** 2 + seb ** 2)
surv['compare'] = {'time': 8.0, 'Sa': f(Sa), 'Sb': f(Sb), 'diff': f(diff), 'se': f(se), 'p': f(2 * stats.norm.sf(abs(diff / se)))}
out['survival'] = surv

# ═════════════════════════════ przestrzeń ═════════════════════════════
sp = {}
counts = [3, 7, 2, 0, 5, 9, 4, 1]
vols = [1.0, 2.0, 1.0, 0.5, 1.0, 2.0, 1.0, 0.5]
exp_eq = stats.chisquare(counts)
tot = sum(counts)
expected = [tot * v / sum(vols) for v in vols]
exp_vol = stats.chisquare(counts, expected)
sp['quadrat'] = {'counts': counts, 'volumes': vols, 'chi2': f(exp_eq.statistic), 'p': f(exp_eq.pvalue),
                 'chi2Vol': f(exp_vol.statistic), 'pVol': f(exp_vol.pvalue)}


def nn_dist(P):
    D = np.sqrt(((P[:, None, :] - P[None, :, :]) ** 2).sum(-1))
    np.fill_diagonal(D, np.inf)
    return D.min(1), D


pts2 = rng.uniform(0, 1, (60, 2)) * np.array([20.0, 10.0])
pts3 = rng.uniform(0, 1, (80, 3)) * np.array([10.0, 6.0, 8.0])
box2 = {'min': [0.0, 0.0], 'max': [20.0, 10.0]}
box3 = {'min': [0.0, 0.0, 0.0], 'max': [10.0, 6.0, 8.0]}


def donnelly(P, box):
    n = len(P)
    nn, _ = nn_dist(P)
    A = (box['max'][0] - box['min'][0]) * (box['max'][1] - box['min'][1])
    Per = 2 * ((box['max'][0] - box['min'][0]) + (box['max'][1] - box['min'][1]))
    obs_m = nn.mean()
    e = 0.5 * math.sqrt(A / n) + (0.0514 + 0.041 / math.sqrt(n)) * Per / n
    s = math.sqrt(0.0703 * A / n ** 2 + 0.037 * Per * math.sqrt(A / n ** 5))
    z = (obs_m - e) / s
    return obs_m / e, z, 2 * stats.norm.sf(abs(z))


def border_ce(P, box, buffer=None):
    n, dim = P.shape
    V = np.prod(np.array(box['max']) - np.array(box['min']))
    lam = n / V
    ub = math.pi if dim == 2 else 4 * math.pi / 3
    scale = lam * ub
    m1 = math.gamma(1 + 1 / dim) * scale ** (-1 / dim)
    m2 = math.gamma(1 + 2 / dim) * scale ** (-2 / dim)
    if buffer is None:
        buffer = 2 * m1
    nn, _ = nn_dist(P)
    edge = np.minimum(P - np.array(box['min']), np.array(box['max']) - P).min(1)
    keep = edge >= buffer
    obs_m = nn[keep].mean()
    se = math.sqrt(m2 - m1 * m1) / math.sqrt(keep.sum())
    z = (obs_m - m1) / se
    return obs_m / m1, z, 2 * stats.norm.sf(abs(z)), int(keep.sum())


R, z, p = donnelly(pts2, box2)
Rb2, zb2, pb2, used2 = border_ce(pts2, box2)
Rb3, zb3, pb3, used3 = border_ce(pts3, box3)
sp['clark'] = {
    'points2': [fl(p_) for p_ in pts2], 'box2': box2, 'donnellyR': f(R), 'donnellyZ': f(z), 'donnellyP': f(p),
    'borderR2': f(Rb2), 'borderZ2': f(zb2), 'borderP2': f(pb2), 'used2': used2,
    'points3': [fl(p_) for p_ in pts3], 'box3': box3, 'borderR3': f(Rb3), 'borderZ3': f(zb3), 'borderP3': f(pb3), 'used3': used3,
}


def ripley(P, box, radii, corr):
    n, dim = P.shape
    lo = np.array(box['min'])
    hi = np.array(box['max'])
    sides = hi - lo
    V = np.prod(sides)
    K = []
    for r in radii:
        if corr == 'border':
            edge = np.minimum(P - lo, hi - P).min(1)
            centres = 0
            pairs = 0
            for i in range(n):
                if edge[i] < r:
                    continue
                centres += 1
                for j in range(n):
                    if j != i and np.linalg.norm(P[i] - P[j]) <= r:
                        pairs += 1
            K.append(V / n * pairs / centres if centres else float('nan'))
        else:
            s = 0.0
            for i in range(n):
                for j in range(n):
                    if i == j:
                        continue
                    delta = P[i] - P[j]
                    if np.linalg.norm(delta) <= r:
                        w = V / np.prod(sides - np.abs(delta)) if corr == 'translation' else 1.0
                        s += w
            K.append(V * s / (n * (n - 1)))
    ub = math.pi if dim == 2 else 4 * math.pi / 3
    L = [(k / ub) ** (1 / dim) for k in K]
    return K, L


rp2 = pts2[:40]
rp3 = pts3[:40]
radii2 = [0.5, 1.0, 2.0, 3.0]
radii3 = [0.8, 1.5, 2.5]
sp['ripley'] = []
for P, box, radii in [(rp2, box2, radii2), (rp3, box3, radii3)]:
    entry = {'points': [fl(p_) for p_ in P], 'box': box, 'radii': radii}
    for corr in ['translation', 'border', 'none']:
        K, L = ripley(P, box, radii, corr)
        entry[corr] = {'K': fl(K), 'L': fl(L)}
    sp['ripley'].append(entry)

# korelogram i efektywna liczebność
cp = rng.uniform(0, 10, (30, 2))
cv = np.sin(cp[:, 0] / 2) + rng.normal(0, 0.3, 30)
edges = [0.0, 1.0, 2.5, 5.0, 15.0]
z_ = cv - cv.mean()
ssz = np.sum(z_ ** 2)
rows = []
for k in range(len(edges) - 1):
    pairs = 0
    cross = 0.0
    for i in range(30):
        for j in range(30):
            if i == j:
                continue
            d = np.linalg.norm(cp[i] - cp[j])
            if edges[k] < d <= edges[k + 1]:
                pairs += 1
                cross += z_[i] * z_[j]
    rows.append({'pairs': pairs // 2, 'I': f(30 / pairs * cross / ssz) if pairs else 'NaN'})
D = np.sqrt(((cp[:, None, :] - cp[None, :, :]) ** 2).sum(-1))
neff = 30 ** 2 / np.exp(-D / 2.0).sum()
sp['correlogram'] = {'points': [fl(p_) for p_ in cp], 'values': fl(cv), 'edges': edges, 'rows': rows, 'neffRange2': f(neff)}

# trajektorie
tt = np.cumsum(np.concatenate([[0.0], rng.uniform(0.05, 0.3, 24)]))
pos = np.cumsum(rng.normal(0, 0.4, (25, 3)), axis=0)
step_ = 0.25
grid_t = tt[0] + step_ * np.arange(int(math.floor((tt[-1] - tt[0]) / step_ + 1e-9)) + 1)
res_pos = np.stack([np.interp(grid_t, tt, pos[:, d]) for d in range(3)], axis=1)
seglen = np.linalg.norm(np.diff(res_pos, axis=0), axis=1)
speeds = seglen / step_
sp['track'] = {
    'times': fl(tt), 'positions': [fl(p_) for p_ in pos], 'step': step_, 'resampledTimes': fl(grid_t),
    'resampled': [fl(p_) for p_ in res_pos], 'pathLength': f(seglen.sum()), 'net': f(np.linalg.norm(res_pos[-1] - res_pos[0])),
    'stopTime': f(step_ * np.sum(speeds < 1.0)), 'stopSpeed': 1.0,
}
# punkty co stałą odległość (niezależnie: odwrotna interpolacja po długości łuku)
cum = np.concatenate([[0.0], np.cumsum(np.linalg.norm(np.diff(pos, axis=0), axis=1))])
spacing = 0.7
targets = np.arange(0, cum[-1] + 1e-12, spacing)
by_dist = np.stack([np.interp(targets, cum, pos[:, d]) for d in range(3)], axis=1)
if np.linalg.norm(by_dist[-1] - pos[-1]) > 1e-9:
    by_dist = np.vstack([by_dist, pos[-1]])
sp['track']['spacing'] = spacing
sp['track']['byDistance'] = [fl(p_) for p_ in by_dist]


def frechet(a, b):
    n, m = len(a), len(b)
    c = np.full((n, m), np.inf)
    for i in range(n):
        for j in range(m):
            d = np.linalg.norm(a[i] - b[j])
            if i == 0 and j == 0:
                c[i, j] = d
            elif i == 0:
                c[i, j] = max(d, c[i, j - 1])
            elif j == 0:
                c[i, j] = max(d, c[i - 1, j])
            else:
                c[i, j] = max(d, min(c[i - 1, j], c[i - 1, j - 1], c[i, j - 1]))
    return c[-1, -1]


def dtw(a, b):
    n, m = len(a), len(b)
    D = np.full((n + 1, m + 1), np.inf)
    L = np.zeros((n + 1, m + 1), dtype=int)
    D[0, 0] = 0
    for i in range(1, n + 1):
        for j in range(1, m + 1):
            d = np.linalg.norm(a[i - 1] - b[j - 1])
            # remis: przekątna, potem krok w a, potem w b
            options = [(D[i - 1, j - 1], L[i - 1, j - 1]), (D[i - 1, j], L[i - 1, j]), (D[i, j - 1], L[i, j - 1])]
            best = min(options, key=lambda o: o[0])
            D[i, j] = d + best[0]
            L[i, j] = best[1] + 1
    return D[n, m], L[n, m]


ta = np.cumsum(rng.normal(0, 1, (9, 2)), axis=0)
tb = ta[::1][:7] + rng.normal(0, 0.3, (7, 2))
dd, ll = dtw(ta, tb)
sp['similarity'] = {'a': [fl(p_) for p_ in ta], 'b': [fl(p_) for p_ in tb], 'frechet': f(frechet(ta, tb)), 'dtw': f(dd), 'dtwPath': int(ll)}

# mapy: 3 sesje × 6 komórek
maps = np.array([[4, 0, 1, 0, 0, 5], [40, 2, 0, 0, 0, 8], [0, 1, 3, 2, 0, 4]], dtype=float)
cap = 6.0
capped = np.minimum(maps, cap)
sp['maps'] = {
    'maps': [fl(m) for m in maps], 'total': fl(maps.sum(0)), 'perSession': fl(maps.mean(0)),
    'equal': fl((maps / maps.sum(1, keepdims=True)).mean(0)), 'presence': fl((maps > 0).mean(0)),
    'cap': cap, 'cappedPerSession': fl(capped.mean(0)), 'cappedEqual': fl((capped / capped.sum(1, keepdims=True)).mean(0)),
}
ev = [0, 3, 1, 12]
ex = [10.0, 30.0, 0.5, 60.0]
sp['exposure'] = {'events': ev, 'exposure': ex, 'rate': fl([e / x for e, x in zip(ev, ex)]),
                  'lower': fl([0.0 if e == 0 else stats.chi2.ppf(0.025, 2 * e) / 2 / x for e, x in zip(ev, ex)]),
                  'upper': fl([stats.chi2.ppf(0.975, 2 * e + 2) / 2 / x for e, x in zip(ev, ex)])}

# wygładzanie siatki 4 × 3 promieniem 1 (średnia z istniejących sąsiadów w kostce 3 × 3)
vals = rng.uniform(0, 10, (3, 4))  # [y][x]
sm = np.zeros_like(vals)
for y in range(3):
    for x in range(4):
        sm[y, x] = vals[max(0, y - 1):y + 2, max(0, x - 1):x + 2].mean()
sp['smooth'] = {'values': fl(vals.reshape(-1)), 'smoothed': fl(sm.reshape(-1))}

out['spatial'] = sp

path = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'spatial.json')
with open(path, 'w', encoding='utf-8') as fh:
    json.dump(out, fh, ensure_ascii=False, indent=1)
print('zapisano', path)
