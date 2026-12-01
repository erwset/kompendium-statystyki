"""
Wartości wzorcowe dla funkcji dopisanych do src/stats/describe.ts (części 0 i 1 planu).

Uruchomienie (z katalogu projektu):   python tests/fixtures/generate_describe2.py
Wymaga: numpy, scipy, pandas, matplotlib (sprawdzone z Python 3.13.5, numpy 2.2.5, scipy 1.18.1,
pandas 2.2.3, matplotlib 3.11.2). Tworzy obok siebie plik describe2.json.
Skrypt jest deterministyczny (stałe ziarna) — ponowne uruchomienie daje ten sam plik.

Źródła prawdy:
  * scipy.stats — iqr, median_abs_deviation, zscore, trim_mean, mstats.winsorize, gmean, skew, kurtosis,
    ecdf, mstats.plotting_positions, pearsonr, spearmanr, kendalltau, rankdata, gaussian_kde;
  * numpy — percentyle, cov, average, histogram_bin_edges, linalg.eigh, quantile(method='inverted_cdf');
  * pandas — crosstab, rolling, ewm;
  * matplotlib.cbook.boxplot_stats — wykres pudełkowy;
  * tam, gdzie żadna biblioteka nie ma tej samej definicji (odporny wynik z, okno czasowe, woksele,
    gęstość jądrowa wzdłuż osi, reguła Silvermana z R), wzorzec liczony wprost w numpy.
"""
from __future__ import annotations

import json
import math
from pathlib import Path

import matplotlib
import numpy as np
import pandas as pd
import scipy
from matplotlib import cbook
from scipy import stats
from scipy.stats import mstats

OUT = Path(__file__).resolve().parent


def floats(a) -> list:
    """Lista liczb; NaN i nieskończoności zapisujemy jako napisy (JSON ich nie zna)."""
    out = []
    for v in np.asarray(a, dtype=float).ravel():
        if math.isnan(v):
            out.append("NaN")
        elif math.isinf(v):
            out.append("Infinity" if v > 0 else "-Infinity")
        else:
            out.append(float(v))
    return out


def num(v):
    v = float(v)
    if math.isnan(v):
        return "NaN"
    if math.isinf(v):
        return "Infinity" if v > 0 else "-Infinity"
    return v


# ───────────────────────────── zbiory jednowymiarowe ─────────────────────────────

def datasets_1d(rng) -> dict:
    return {
        "small_odd": [41.0, 38.5, 44.2, 39.9, 47.4],
        "small_even": [12.0, 15.5, 11.25, 19.0, 14.75, 13.5],
        "ties": [3, 5, 5, 5, 7, 8, 8, 2, 3, 5, 5, 6, 7, 10, 10, 0],
        "negative_mixed": [-3.5, 0.0, 2.25, -1.0, 4.5, -7.75, 0.0, 1.5],
        "with_outliers": [16.1, 16.4, 15.9, 16.8, 17.0, 16.2, 15.7, 16.5, 42.0, 16.3, 3.0, 16.6, 16.0, 55.5],
        # czasy ładowania z długim ogonem
        "long_tail": np.round(rng.lognormal(mean=2.6, sigma=0.9, size=200), 3).tolist(),
        # czasy klatek: dzwon
        "frame_times": np.round(rng.normal(loc=16.7, scale=2.4, size=80), 2).tolist(),
        # dwa garby (słaby i mocny sprzęt)
        "two_humps": np.round(np.concatenate([rng.normal(11, 1.2, 70), rng.normal(22, 2.0, 50)]), 2).tolist(),
    }


def boxplot_entry(x, whis):
    s = cbook.boxplot_stats(x, whis=whis)[0]
    return {
        "whis": whis,
        "q1": float(s["q1"]), "median": float(s["med"]), "q3": float(s["q3"]), "iqr": float(s["iqr"]),
        "whiskerLow": float(s["whislo"]), "whiskerHigh": float(s["whishi"]),
        "outliers": floats(np.sort(s["fliers"])),
    }


def one_d_fixture(rng) -> dict:
    out = {}
    for name, values in datasets_1d(rng).items():
        x = np.asarray(values, dtype=float)
        n = len(x)
        q1, q3 = np.percentile(x, [25, 75])
        mad = stats.median_abs_deviation(x)
        entry = {
            "values": floats(x),
            "range": float(np.ptp(x)),
            "q1": float(q1), "median": float(np.median(x)), "q3": float(q3),
            "iqr": float(stats.iqr(x)),
            "mad": float(mad),
            "mad_normal": float(stats.median_abs_deviation(x, scale="normal")),
            "zscores_ddof0": floats(stats.zscore(x, ddof=0)),
            "zscores_ddof1": floats(stats.zscore(x, ddof=1)),
            # odporny wynik z — wprost ze wzoru (scipy go nie ma)
            "robust_z": floats((x - np.median(x)) / stats.median_abs_deviation(x, scale="normal")),
            "trimmed": [{"p": p, "value": float(stats.trim_mean(x, p))} for p in [0.0, 0.05, 0.1, 0.2, 0.25, 0.4]],
            "winsorized": [{"p": p,
                            "values": floats(np.asarray(mstats.winsorize(x, limits=(p, p)))),
                            "mean": float(np.mean(np.asarray(mstats.winsorize(x, limits=(p, p)))))}
                           for p in [0.0, 0.05, 0.1, 0.2, 0.25]],
            "skew": float(stats.skew(x)),
            "skew_adjusted": float(stats.skew(x, bias=False)),
            "kurtosis_excess": float(stats.kurtosis(x)),
            "kurtosis_excess_adjusted": float(stats.kurtosis(x, bias=False)),
            "kurtosis_pearson": float(stats.kurtosis(x, fisher=False)),
            "kurtosis_pearson_adjusted": float(stats.kurtosis(x, fisher=False, bias=False)),
            "boxplot": [boxplot_entry(x, 1.5), boxplot_entry(x, 3.0)],
            "ranks": floats(stats.rankdata(x)),
            "ecdf_values": floats(stats.ecdf(x).cdf.quantiles),
            "ecdf_probabilities": floats(stats.ecdf(x).cdf.probabilities),
            "inverted_cdf": [{"p": p, "value": float(np.quantile(x, p, method="inverted_cdf"))}
                             for p in [0.0, 0.01, 0.05, 0.1, 0.25, 0.5, 0.75, 0.9, 0.95, 0.99, 1.0]],
            "sturges_bins": int(len(np.histogram_bin_edges(x, bins="sturges")) - 1),
            "fd_bins": int(len(np.histogram_bin_edges(x, bins="fd")) - 1),
            "fd_width": float(2 * stats.iqr(x) / n ** (1 / 3)),
            # reguła Silvermana w wersji z R (bw.nrd0): 0,9 · min(sd, IQR/1,34) · n^(−1/5)
            "silverman_r": float(0.9 * min(np.std(x, ddof=1), stats.iqr(x) / 1.34) * n ** (-0.2)),
            # mnożnik 'silverman' ze scipy × odchylenie (to samo co reguła „z założenia dzwonu")
            "normal_reference": float(stats.gaussian_kde(x, bw_method="silverman").factor * np.std(x, ddof=1)),
            "geometric_mean": float(stats.gmean(x)) if np.all(x > 0) else None,
        }
        # gęstość jądrowa 1D: scipy z bw_method = h / sd
        sd1 = np.std(x, ddof=1)
        grid = np.linspace(x.min() - 3, x.max() + 3, 25)
        entry["kde"] = []
        for h in [0.5, 2.0, float(entry["silverman_r"])]:
            kde = stats.gaussian_kde(x, bw_method=h / sd1)
            entry["kde"].append({"h": h, "at": floats(grid), "density": floats(kde(grid))})
        out[name] = entry
    return out


# ───────────────────────────── dwie zmienne ─────────────────────────────

def pairs_fixture(rng) -> dict:
    x = rng.normal(0, 1, 60)
    pairs = {
        "linear": (np.round(x, 3), np.round(2 * x + rng.normal(0, 1, 60), 3)),
        "curved_monotone": (np.round(np.linspace(0.1, 5, 40), 3), np.round(np.exp(np.linspace(0.1, 5, 40)), 3)),
        "ties_both": ([1, 2, 2, 3, 3, 3, 4, 5, 5, 6], [2, 1, 3, 3, 5, 4, 4, 6, 6, 5]),
        "negative": ([10.5, 12.0, 13.25, 15.0, 18.5, 21.0, 22.75], [33.0, 31.5, 30.0, 26.5, 27.0, 21.0, 19.5]),
        # czwórka Anscombe'a I (ta sama korelacja co pozostałe trzy)
        "anscombe_1": ([10, 8, 13, 9, 11, 14, 6, 4, 12, 7, 5],
                       [8.04, 6.95, 7.58, 8.81, 8.33, 9.96, 7.24, 4.26, 10.84, 4.82, 5.68]),
        "anscombe_4": ([8, 8, 8, 8, 8, 8, 8, 19, 8, 8, 8],
                       [6.58, 5.76, 7.71, 8.84, 8.47, 7.04, 5.25, 12.50, 5.56, 7.91, 6.89]),
    }
    out = {}
    for name, (a, b) in pairs.items():
        a = np.asarray(a, dtype=float)
        b = np.asarray(b, dtype=float)
        out[name] = {
            "x": floats(a), "y": floats(b),
            "cov_ddof1": float(np.cov(a, b, ddof=1)[0, 1]),
            "cov_ddof0": float(np.cov(a, b, ddof=0)[0, 1]),
            "pearson": float(stats.pearsonr(a, b).statistic),
            "spearman": float(stats.spearmanr(a, b).statistic),
            "kendall_b": float(stats.kendalltau(a, b, variant="b").statistic),
            "weighted_mean_x_by_y": float(np.average(a, weights=np.abs(b))),
        }
    return out


# ───────────────────────────── kwantyl–kwantyl ─────────────────────────────

def r_qq(a, b):
    """qqplot z R: z większego zbioru m percentyli k/(m−1)·100 (interpolacja liniowa)."""
    sa, sb = np.sort(a), np.sort(b)
    m = min(len(sa), len(sb))

    def at(s):
        if len(s) == m:
            return s
        if m == 1:
            return np.array([np.median(s)])
        return np.percentile(s, np.arange(m) / (m - 1) * 100)

    return at(sa), at(sb)


def qq_fixture(rng) -> dict:
    a = np.round(rng.lognormal(2.5, 0.6, 37), 3)
    b = np.round(rng.normal(14, 4, 23), 3)
    c = np.round(rng.normal(14, 4, 37), 3)
    out = {"two_samples": []}
    for name, (p, q) in {"different_sizes": (a, b), "equal_sizes": (a, c), "one_value": (np.array([5.0]), b)}.items():
        x, y = r_qq(p, q)
        out["two_samples"].append({"name": name, "a": floats(p), "b": floats(q), "x": floats(x), "y": floats(y)})
    out["plotting_positions"] = []
    for n, alpha in [(1, 0.5), (5, 0.5), (10, 0.0), (10, 0.375), (37, 0.5)]:
        pp = mstats.plotting_positions(np.arange(n, dtype=float), alpha=alpha, beta=alpha)
        out["plotting_positions"].append({"n": n, "a": alpha, "positions": floats(pp)})
    # dane kontra rozkład wykładniczy (kwantyl w zamkniętej postaci: −ln(1 − p) / tempo)
    data = np.round(rng.exponential(3.0, 30), 3)
    pp = mstats.plotting_positions(data, alpha=0.5, beta=0.5)
    out["theoretical_exponential"] = {
        "values": floats(data), "rate": 1 / 3.0,
        "x": floats(stats.expon.ppf(np.sort(pp), scale=3.0)), "y": floats(np.sort(data)),
    }
    return out


# ───────────────────────────── tabela krzyżowa, średnie grup ─────────────────────────────

def categories_fixture(rng) -> dict:
    hardware = rng.choice(["słaby", "średni", "mocny"], size=90, p=[0.3, 0.5, 0.2])
    crash_p = {"słaby": 0.3, "średni": 0.1, "mocny": 0.05}
    crashed = np.array(["awaria" if rng.random() < crash_p[h] else "ok" for h in hardware])
    row_labels = ["słaby", "średni", "mocny"]
    col_labels = ["awaria", "ok"]
    ct = pd.crosstab(pd.Categorical(hardware, categories=row_labels), pd.Categorical(crashed, categories=col_labels))
    def table(normalize):
        t = pd.crosstab(pd.Categorical(hardware, categories=row_labels), pd.Categorical(crashed, categories=col_labels),
                        normalize=normalize)
        return [[float(v) for v in row] for row in t.to_numpy()]
    cross = {
        "rows": hardware.tolist(), "columns": crashed.tolist(),
        "row_labels": row_labels, "column_labels": col_labels,
        "counts": [[int(v) for v in row] for row in ct.to_numpy()],
        "share_of_total": table("all"), "share_of_row": table("index"), "share_of_column": table("columns"),
    }

    # próbki czasu klatki w sesjach o różnej długości
    sessions = []
    values = []
    for s in range(12):
        size = int(rng.integers(2, 40))
        level = rng.normal(17, 3)
        values.extend(np.round(rng.normal(level, 1.0, size), 2).tolist())
        sessions.extend([f"s{s:02d}"] * size)
    values = np.asarray(values)
    df = pd.DataFrame({"v": values, "g": sessions})
    order = list(dict.fromkeys(sessions))  # kolejność pierwszego wystąpienia
    g = df.groupby("g", sort=False)["v"]
    groups = {
        "values": floats(values), "groups": sessions, "labels": order,
        "counts": [int(g.size()[k]) for k in order], "sums": [float(g.sum()[k]) for k in order],
        "means": [float(g.mean()[k]) for k in order],
        "mean_per_sample": float(values.mean()),
        "mean_of_means": float(g.mean().mean()),
        "weights": floats(np.round(rng.uniform(0.5, 3, len(values)), 2)),
    }
    groups["weighted_mean"] = float(np.average(values, weights=np.asarray(groups["weights"])))
    return {"cross": cross, "groups": groups}


# ───────────────────────────── czas ─────────────────────────────

def time_fixture(rng) -> dict:
    t = np.arange(60)
    series = np.round(20 + 3 * np.sin(2 * np.pi * t / 7) + rng.normal(0, 1, 60) + (t >= 40) * 4, 2)
    s = pd.Series(series)
    moving = []
    for w in [1, 2, 3, 4, 7, 60]:
        moving.append({"window": w,
                       "trailing": floats(s.rolling(w).mean()),
                       "centered": floats(s.rolling(w, center=True).mean())})
    ewm = [{"alpha": a, "values": floats(s.ewm(alpha=a, adjust=False).mean())} for a in [1.0, 0.5, 0.2, 0.05]]

    # nierówne odstępy (zapis „przy zmianie"), w sekundach; okno w sekundach — wzorzec wprost
    times = np.round(np.cumsum(rng.exponential(1.3, 50)), 3)
    times[10] = times[9]  # dwa zapisy w tej samej chwili
    vals = np.round(rng.normal(60, 8, 50), 2)
    windows = []
    for w in [0.5, 2.0, 5.0, 1000.0]:
        # wiersze do bieżącego włącznie (przy równych czasach późniejszy wiersz jeszcze nie wchodzi — jak pandas)
        out = [float(np.mean(vals[: i + 1][times[: i + 1] > ti - w])) for i, ti in enumerate(times)]
        windows.append({"window": w, "means": out})
    # sprawdzenie z pandas na indeksie czasowym (okno całkowite w sekundach)
    ps = pd.Series(vals, index=pd.to_datetime(np.round(times * 1000).astype("int64"), unit="ms"))
    pandas_2s = floats(ps.rolling("2s").mean())

    # przedziały czasu i rytm
    hours = np.round(rng.uniform(0, 24 * 5, 300), 3)
    load = np.round(10 + 5 * np.sin(2 * np.pi * hours / 24) + rng.normal(0, 1, 300), 2)
    first = math.floor(hours.min() / 6)
    last = math.floor(hours.max() / 6)
    bins = []
    for b in range(first, last + 1):
        mask = np.floor(hours / 6) == b
        bins.append({"start": b * 6.0, "count": int(mask.sum()), "mean": num(load[mask].mean()) if mask.any() else "NaN"})
    phase = np.mod(hours, 24)
    part = np.minimum(23, np.floor(phase / 1.0)).astype(int)
    cyclic = [{"count": int((part == k).sum()), "mean": num(load[part == k].mean()) if (part == k).any() else "NaN"}
              for k in range(24)]
    return {
        "series": floats(series), "moving": moving, "ewm": ewm,
        "times": floats(times), "values": floats(vals), "windows": windows, "pandas_2s": pandas_2s,
        "hours": floats(hours), "load": floats(load), "bins_6h": bins, "cyclic_24": cyclic,
    }


# ───────────────────────────── przestrzeń ─────────────────────────────

def eigh_sorted(m):
    w, v = np.linalg.eigh(m)
    order = np.argsort(w)[::-1]
    w = w[order]
    v = v[:, order]
    vectors = []
    for k in range(v.shape[1]):
        vec = v[:, k]
        biggest = int(np.argmax(np.abs(vec)))
        if vec[biggest] < 0:
            vec = -vec
        vectors.append(floats(vec))
    return floats(w), vectors


def spatial_fixture(rng) -> dict:
    out = {}
    cov3 = np.array([[9.0, 4.0, 1.5], [4.0, 6.0, -1.0], [1.5, -1.0, 2.0]])
    clouds = {
        "cloud2d": np.round(rng.multivariate_normal([5, -2], [[4.0, 2.4], [2.4, 3.0]], 150), 3),
        "cloud3d": np.round(rng.multivariate_normal([12, 3, -4], cov3, 200), 3),
        "flat3d": np.round(np.column_stack([rng.normal(0, 3, 50), rng.normal(0, 1, 50), np.full(50, 2.0)]), 3),
    }
    for name, pts in clouds.items():
        cov = np.cov(pts.T, ddof=1)
        w, vecs = eigh_sorted(cov)
        out[name] = {
            "points": [floats(p) for p in pts],
            "centroid": floats(pts.mean(axis=0)),
            "cov_ddof1": [floats(r) for r in cov],
            "cov_ddof0": [floats(r) for r in np.cov(pts.T, ddof=0)],
            "eigenvalues": w, "eigenvectors": vecs,
        }
    matrices = {
        "diag": [[3.0, 0.0], [0.0, 1.0]],
        "equal": [[2.0, 0.0, 0.0], [0.0, 2.0, 0.0], [0.0, 0.0, 2.0]],
        "general3": cov3.tolist(),
        "repeated": [[2.0, 1.0, 1.0], [1.0, 2.0, 1.0], [1.0, 1.0, 2.0]],
        "negative": [[1.0, 2.0], [2.0, 1.0]],
    }
    out["matrices"] = []
    for name, m in matrices.items():
        w, vecs = eigh_sorted(np.asarray(m))
        out["matrices"].append({"name": name, "matrix": m, "eigenvalues": w, "eigenvectors": vecs})

    # woksele: zliczenia wprost (floor) — porównanie z numpy.unique
    pts = clouds["cloud3d"]
    voxels = []
    for size, offset in [(2.0, 0.0), (2.0, 1.0), (5.0, [0.5, -0.25, 0.0]), ([1.0, 2.0, 4.0], 0.0)]:
        sz = np.broadcast_to(np.asarray(size, float), (3,))
        off = np.broadcast_to(np.asarray(offset, float), (3,))
        idx = np.floor((pts - off) / sz).astype(int)
        uniq, counts = np.unique(idx, axis=0, return_counts=True)  # uporządkowane leksykograficznie
        voxels.append({"size": size, "offset": offset,
                       "cells": [{"index": [int(v) for v in u], "count": int(c)} for u, c in zip(uniq, counts)]})
    out["voxels"] = voxels

    # gęstość jądrowa 2D/3D wzdłuż osi — wzór wprost; plus porównanie z scipy dla jądra kołowego
    def kde_axes(data, h, at):
        h = np.broadcast_to(np.asarray(h, float), (data.shape[1],))
        u = (at[:, None, :] - data[None, :, :]) / h
        k = np.exp(-0.5 * np.sum(u * u, axis=2)) / np.prod(h) / (2 * np.pi) ** (data.shape[1] / 2)
        return k.mean(axis=1)

    p2 = clouds["cloud2d"]
    at2 = np.round(rng.uniform([0, -6], [10, 2], (20, 2)), 3)
    p3 = clouds["cloud3d"]
    at3 = np.round(rng.uniform([6, -2, -8], [18, 8, 0], (15, 3)), 3)
    out["kde_nd"] = [
        {"points": "cloud2d", "h": 1.0, "at": [floats(a) for a in at2], "density": floats(kde_axes(p2, 1.0, at2))},
        {"points": "cloud2d", "h": [0.5, 1.5], "at": [floats(a) for a in at2], "density": floats(kde_axes(p2, [0.5, 1.5], at2))},
        {"points": "cloud3d", "h": 1.5, "at": [floats(a) for a in at3], "density": floats(kde_axes(p3, 1.5, at3))},
    ]
    # Ten sam rachunek co scipy, gdy macierz kowariancji jądra jest jednostkowa × h²: scipy kształtuje jądro kowariancją
    # danych, więc „oszukujemy" go danymi przeskalowanymi — tu tylko kontrola, że wzór wprost zgadza się z biblioteką.
    white = np.round(rng.normal(0, 1, (40, 2)), 3)
    kd = stats.gaussian_kde(white.T)
    kd.set_bandwidth(1.0)
    kd.covariance = np.eye(2) * 0.7 ** 2
    kd.cho_cov = np.linalg.cholesky(kd.covariance)
    kd.log_det = 2 * np.log(np.diag(kd.cho_cov)).sum()
    at_w = np.round(rng.uniform(-2, 2, (10, 2)), 3)
    out["kde_scipy_check"] = {"points": [floats(p) for p in white], "h": 0.7, "at": [floats(a) for a in at_w],
                              "density_scipy": floats(kd(at_w.T)), "density_formula": floats(kde_axes(white, 0.7, at_w))}
    out["normal_reference_3d"] = floats(
        stats.gaussian_kde(p3.T, bw_method="silverman").factor * np.std(p3, axis=0, ddof=1))
    return out


# ───────────────────────────── przekształcenia ─────────────────────────────

def transforms_fixture() -> dict:
    ref = np.array([12.0, 3.5, 7.0, 7.0, 19.25, 1.0, 7.0, 30.0, 3.5])
    queries = [0.0, 1.0, 2.0, 3.5, 5.0, 7.0, 10.0, 19.25, 25.0, 30.0, 40.0]
    # rangi średnie różnych wartości, interpolacja liniowa między nimi (np.interp przycina na końcach)
    distinct = np.unique(ref)
    rank_of = stats.rankdata(ref)
    distinct_ranks = np.array([rank_of[ref == d][0] for d in distinct])
    forward = np.interp(queries, distinct, distinct_ranks)
    rank_queries = [1, 1.5, 2, 3.25, 5, 7.5, 9]
    sorted_ref = np.sort(ref)
    inverse = np.interp(np.asarray(rank_queries) - 1, np.arange(len(ref)), sorted_ref)
    return {"reference": floats(ref), "queries": queries, "forward": floats(forward),
            "rank_queries": rank_queries, "inverse": floats(inverse), "ranks": floats(rank_of)}


if __name__ == "__main__":
    rng = np.random.default_rng(20261111)
    data = {
        "_info": {
            "generator": "tests/fixtures/generate_describe2.py",
            "numpy": np.__version__, "scipy": scipy.__version__,
            "pandas": pd.__version__, "matplotlib": matplotlib.__version__,
        },
        "one_d": one_d_fixture(rng),
        "pairs": pairs_fixture(rng),
        "qq": qq_fixture(rng),
        "categories": categories_fixture(rng),
        "time": time_fixture(rng),
        "spatial": spatial_fixture(rng),
        "transforms": transforms_fixture(),
    }
    path = OUT / "describe2.json"
    path.write_text(json.dumps(data, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"zapisano {path.name}: {path.stat().st_size} bajtów")
