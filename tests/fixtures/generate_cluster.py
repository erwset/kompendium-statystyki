"""
Wartości wzorcowe dla src/stats/cluster.ts (lekcje 14.1–14.3).

Uruchomienie (z katalogu projektu):   python tests/fixtures/generate_cluster.py
Wymaga: numpy, scipy (sprawdzone z Python 3.13, numpy 2.2.5, scipy 1.18.1). scikit-learn w środowisku NIE MA,
więc to, co normalnie dałby sklearn, jest tu przeliczone NIEZALEŻNIE (inną drogą niż w TypeScript):
  • k-średnich (Lloyd) od podanych środków startowych — wektorowo przez scipy.spatial.distance.cdist
    (TS: pętle po punktach); ślad sumy kwadratów po każdej iteracji,
  • sylwetka — pełna macierz odległości cdist i maski skupisk (TS: jeden przebieg po parach),
  • indeks Randa — liczenie par wprost po wszystkich parach punktów (TS: tabela krzyżowa),
    ARI — wzór Huberta–Arabie na tabeli krzyżowej przez scipy.special.comb,
  • PCA — numpy.cov / numpy.corrcoef i numpy.linalg.eigh (TS: metoda Jacobiego); znak wektora ujednolicony
    jak w TS: największa co do wartości bezwzględnej współrzędna dodatnia.
Tworzy obok siebie plik cluster.json. Skrypt jest deterministyczny (stałe ziarno).
"""
from __future__ import annotations

import itertools
import json
from pathlib import Path

import numpy as np
from scipy.spatial.distance import cdist
from scipy.special import comb

OUT = Path(__file__).resolve().parent
rng = np.random.default_rng(20261124)


def fl(a):
    return [float(x) for x in np.asarray(a).ravel()]


def mat(a):
    return [fl(r) for r in np.asarray(a)]


# --- dane: trzy skupiska graczy w trzech cechach o różnych skalach ---
centers_true = np.array([[10.0, 2.0, 30.0], [25.0, 8.0, 35.0], [15.0, 5.0, 60.0]])
blobs = np.vstack([c + rng.normal(0, [3.0, 1.0, 5.0], size=(20, 3)) for c in centers_true])
blobs = np.round(blobs, 3)
uniform = np.round(rng.uniform(0, 1, size=(30, 2)), 4)


def lloyd(X, init, max_iter=300):
    centers = np.array(init, dtype=float)
    labels = cdist(X, centers, "sqeuclidean").argmin(axis=1)
    trace = [float(((X - centers[labels]) ** 2).sum())]
    it = 0
    converged = False
    while it < max_iter:
        new_centers = centers.copy()
        for c in range(len(centers)):
            if (labels == c).any():
                new_centers[c] = X[labels == c].mean(axis=0)
        new_labels = cdist(X, new_centers, "sqeuclidean").argmin(axis=1)
        changed = int((new_labels != labels).sum())
        centers, labels = new_centers, new_labels
        it += 1
        trace.append(float(((X - centers[labels]) ** 2).sum()))
        if changed == 0:
            converged = True
            break
    return labels, centers, it, converged, trace


def silhouette(X, labels):
    D = cdist(X, X)
    out = np.zeros(len(X))
    ks = np.unique(labels)
    for i in range(len(X)):
        own = labels == labels[i]
        if own.sum() <= 1:
            out[i] = 0.0
            continue
        a = D[i, own].sum() / (own.sum() - 1)
        b = min(D[i, labels == c].mean() for c in ks if c != labels[i])
        out[i] = (b - a) / max(a, b)
    return out


def rand_index_pairs(a, b):
    agree = 0
    total = 0
    for i, j in itertools.combinations(range(len(a)), 2):
        total += 1
        agree += (a[i] == a[j]) == (b[i] == b[j])
    return agree / total


def ari(a, b):
    ua, ia = np.unique(a, return_inverse=True)
    ub, ib = np.unique(b, return_inverse=True)
    table = np.zeros((len(ua), len(ub)))
    np.add.at(table, (ia, ib), 1)
    n = len(a)
    index = comb(table, 2).sum()
    sa = comb(table.sum(axis=1), 2).sum()
    sb = comb(table.sum(axis=0), 2).sum()
    expected = sa * sb / comb(n, 2)
    maximum = (sa + sb) / 2
    if maximum == expected:
        return 1.0
    return float((index - expected) / (maximum - expected))


def eig_sorted(M):
    values, vectors = np.linalg.eigh(M)
    order = np.argsort(values)[::-1]
    values = values[order]
    vectors = vectors[:, order].T.copy()
    for v in vectors:
        if v[np.argmax(np.abs(v))] < 0:
            v *= -1
    return values, vectors


def pca_ref(X, standardize):
    means = X.mean(axis=0)
    scales = X.std(axis=0, ddof=1) if standardize else np.ones(X.shape[1])
    Z = (X - means) / scales
    M = np.cov(Z, rowvar=False, ddof=1)
    values, vectors = eig_sorted(M)
    ratio = values / values.sum()
    return {
        "matrix": mat(M),
        "eigenvalues": fl(values),
        "components": mat(vectors),
        "explainedRatio": fl(ratio),
        "cumulativeRatio": fl(np.cumsum(ratio)),
        "loadings": mat(vectors * np.sqrt(values)[:, None]),
        "scores": mat(Z @ vectors.T),
    }


out = {}
out["blobs"] = mat(blobs)
out["uniform"] = mat(uniform)

std = (blobs - blobs.mean(axis=0)) / blobs.std(axis=0, ddof=1)
out["standardize"] = {"means": fl(blobs.mean(axis=0)), "sds": fl(blobs.std(axis=0, ddof=1)), "rows": mat(std), "sds0": fl(blobs.std(axis=0, ddof=0))}

init_idx = [0, 1, 2]  # celowo złe środki startowe: trzy punkty z jednego skupiska
labels, centers, it, conv, trace = lloyd(blobs, blobs[init_idx])
out["kmeans"] = {"initIndex": init_idx, "labels": [int(x) for x in labels], "centers": mat(centers), "iterations": it, "converged": conv, "wcssTrace": trace, "wcss": trace[-1]}

init_idx_u = [0, 1, 2, 3]
labels_u, centers_u, it_u, conv_u, trace_u = lloyd(uniform, uniform[init_idx_u])
out["kmeansUniform"] = {"initIndex": init_idx_u, "labels": [int(x) for x in labels_u], "centers": mat(centers_u), "iterations": it_u, "wcssTrace": trace_u}

sil = silhouette(blobs, labels)
out["silhouette"] = {"samples": fl(sil), "score": float(sil.mean())}
sil_u = silhouette(uniform, labels_u)
out["silhouetteUniform"] = {"samples": fl(sil_u), "score": float(sil_u.mean())}
# skupisko jednoelementowe
lab_single = np.array([0] * 10 + [1] * 9 + [2])
pts_single = blobs[:20, :2]
out["silhouetteSingleton"] = {"rows": mat(pts_single), "labels": [int(x) for x in lab_single], "samples": fl(silhouette(pts_single, lab_single))}

la = [0, 0, 0, 1, 1, 1, 2, 2, 2, 2, 0, 1]
lb = [1, 1, 0, 0, 2, 2, 2, 2, 2, 1, 1, 0]
out["rand"] = {"a": la, "b": lb, "rand": rand_index_pairs(la, lb), "ari": ari(np.array(la), np.array(lb))}
lb2 = [int(x) for x in rng.integers(0, 3, size=60)]
out["rand2"] = {"b": lb2, "ari": ari(labels, np.array(lb2)), "rand": rand_index_pairs(list(labels), lb2)}

out["pcaCov"] = pca_ref(blobs, False)
out["pcaCorr"] = pca_ref(blobs, True)
out["corr"] = mat(np.corrcoef(blobs, rowvar=False))
A = rng.normal(size=(5, 5))
S = np.round(A + A.T, 4)
vals, vecs = eig_sorted(S)
out["eigen"] = {"matrix": mat(S), "values": fl(vals), "vectors": mat(vecs)}

(OUT / "cluster.json").write_text(json.dumps({"cluster": out}, indent=1), encoding="utf-8")
print("zapisano cluster.json; iteracje k-średnich:", it, "ARI:", out["rand"]["ari"])
