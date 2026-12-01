"""
Wartości wzorcowe dla tests/stats/generators.test.ts i tests/stats/sequences.test.ts
(moduły src/stats/generators.ts i src/stats/sequences.ts).

Uruchomienie (z katalogu projektu):   python tests/fixtures/generate_generators.py
Wymaga: numpy, scipy (sprawdzone z Python 3.13.5, numpy 2.2.5, scipy 1.18.1). Tworzy generators.json.
Skrypt jest deterministyczny (stałe ziarna) — ponowne uruchomienie daje ten sam plik.

Źródła prawdy:
  * numpy.random.RandomState / MT19937 — Mersenne Twister (niezależna implementacja w C);
  * scipy.stats — chi-kwadrat, Poisson, rozkład wykładniczy, qmc.Halton, qmc.Sobol, qmc.discrepancy;
  * dosłowne przepisanie kodu wzorcowego z C na Pythona (liczby całkowite bez ograniczeń + maski):
      xorshift32/64 (Marsaglia 2003), xoshiro256** i xoroshiro128+ (prng.di.unimi.it, wersje z 2018),
      SplitMix64 (splitmix64.c), PCG32 (pcg_basic.c), MurmurHash3 fmix32, FNV-1a;
  * przegląd zupełny (brute force) i ułamki zwykłe tam, gdzie się da: okresy małych LCG, płaszczyzny,
    obciążenie modulo, dokładne szanse tasowania naiwnego.
"""
from __future__ import annotations

import json
import math
from collections import Counter
from fractions import Fraction
from itertools import product
from pathlib import Path

import numpy as np
import scipy
from scipy import stats
from scipy.stats import qmc

OUT = Path(__file__).resolve().parent
M32 = (1 << 32) - 1
M64 = (1 << 64) - 1


def floats(a) -> list[float]:
    return [float(v) for v in np.asarray(a, dtype=float).ravel()]


def hexs(values) -> list[str]:
    """Liczby 64-bitowe zapisujemy jako napisy szesnastkowe (JSON nie zmieści ich w double)."""
    return [format(int(v), "x") for v in values]


# ───────────────────────────── generatory przepisane z C ─────────────────────────────

def xorshift32(x: int, n: int) -> list[int]:
    out = []
    for _ in range(n):
        x ^= (x << 13) & M32
        x ^= x >> 17
        x ^= (x << 5) & M32
        out.append(x)
    return out


def xorshift64(x: int, n: int) -> list[int]:
    out = []
    for _ in range(n):
        x ^= (x << 13) & M64
        x ^= x >> 7
        x ^= (x << 17) & M64
        out.append(x)
    return out


def rotl(x: int, k: int) -> int:
    return ((x << k) | (x >> (64 - k))) & M64


def splitmix64(state: int, n: int) -> tuple[list[int], int]:
    out = []
    for _ in range(n):
        state = (state + 0x9E3779B97F4A7C15) & M64
        z = state
        z = ((z ^ (z >> 30)) * 0xBF58476D1CE4E5B9) & M64
        z = ((z ^ (z >> 27)) * 0x94D049BB133111EB) & M64
        out.append(z ^ (z >> 31))
    return out, state


def xoshiro256ss(s: list[int], n: int) -> list[int]:
    s = list(s)
    out = []
    for _ in range(n):
        result = (rotl((s[1] * 5) & M64, 7) * 9) & M64
        t = (s[1] << 17) & M64
        s[2] ^= s[0]
        s[3] ^= s[1]
        s[1] ^= s[2]
        s[0] ^= s[3]
        s[2] ^= t
        s[3] = rotl(s[3], 45)
        out.append(result)
    return out


def xoroshiro128p(s0: int, s1: int, n: int) -> list[int]:
    out = []
    for _ in range(n):
        result = (s0 + s1) & M64
        s1 ^= s0
        s0 = rotl(s0, 24) ^ s1 ^ ((s1 << 16) & M64)
        s1 = rotl(s1, 37)
        out.append(result)
    return out


def pcg32_output(old: int) -> int:
    xorshifted = (((old >> 18) ^ old) >> 27) & M32
    rot = old >> 59
    return ((xorshifted >> rot) | (xorshifted << ((-rot) & 31))) & M32


def fmix32(h: int) -> int:
    h ^= h >> 16
    h = (h * 0x85EBCA6B) & M32
    h ^= h >> 13
    h = (h * 0xC2B2AE35) & M32
    h ^= h >> 16
    return h


def hash_pair32(key: int, counter: int) -> int:
    return fmix32(fmix32(key) ^ counter)


def hash_string32(text: str) -> int:
    h = 2166136261
    for b in text.encode("utf-8"):
        h ^= b
        h = (h * 16777619) & M32
    return fmix32(h)


def generators_fixture() -> dict:
    out: dict = {}
    out["xorshift32"] = [{"seed": s, "outputs": xorshift32(s, 20)} for s in [1, 2463534242, 0xDEADBEEF]]
    out["xorshift64"] = [{"seed": format(s, "x"), "outputs": hexs(xorshift64(s, 20))} for s in [88172645463325252, 1, M64]]

    sm = []
    for seed in [0, 1, 1234567, M64]:
        values, final = splitmix64(seed, 20)
        sm.append({"seed": format(seed, "x"), "outputs": hexs(values), "final_state": format(final, "x")})
    out["splitmix64"] = sm

    xo = []
    for seed in [0, 1, 42, 123456789]:
        state, _ = splitmix64(seed, 4)
        xo.append({"seed": seed, "state": hexs(state), "outputs": hexs(xoshiro256ss(state, 30))})
    # stan podany wprost (jak w testach wzorcowych: 1, 2, 3, 4)
    xo.append({"seed": None, "state": hexs([1, 2, 3, 4]), "outputs": hexs(xoshiro256ss([1, 2, 3, 4], 30))})
    out["xoshiro256ss"] = xo

    xr = []
    for seed in [0, 1, 42]:
        state, _ = splitmix64(seed, 2)
        xr.append({"seed": seed, "state": hexs(state), "outputs": hexs(xoroshiro128p(state[0], state[1], 30))})
    xr.append({"seed": None, "state": hexs([1, 2]), "outputs": hexs(xoroshiro128p(1, 2, 30))})
    out["xoroshiro128p"] = xr

    # PCG32: etap wyjścia dla kilku stanów
    pcg_states = [0, 1, 0x853C49E6748FEA9B, 0xFFFFFFFFFFFFFFFF, 0x0123456789ABCDEF, 1 << 63]
    out["pcg_output"] = [{"state": format(s, "x"), "output": pcg32_output(s),
                          "next_state": format((s * 6364136223846793005 + 0xDA3E39CB94B95BDB) & M64, "x")}
                         for s in pcg_states]
    out["pcg_increment"] = format(0xDA3E39CB94B95BDB, "x")

    # Mersenne Twister — numpy (niezależna implementacja)
    mt = []
    for seed in [5489, 0, 1, 42, 2**32 - 1, 20261111]:
        rs = np.random.RandomState(seed)
        key = rs.get_state()[1]
        bg = np.random.MT19937()
        bg.state = {"bit_generator": "MT19937", "state": {"key": key, "pos": 624}}
        raw = bg.random_raw(1300)  # przez dwa „przekręcenia"
        mt.append({
            "seed": seed,
            "key_head": [int(v) for v in key[:5]],
            "key_tail": int(key[623]),
            "first": [int(v) for v in raw[:20]],
            "at_1000": int(raw[999]),
            "at_1299": int(raw[1299]),
            "random_sample": floats(np.random.RandomState(seed).random_sample(10)),
        })
    out["mt19937"] = mt
    arr_seed = [0x123, 0x234, 0x345, 0x456]
    rs = np.random.RandomState(arr_seed)
    key = rs.get_state()[1]
    bg = np.random.MT19937()
    bg.state = {"bit_generator": "MT19937", "state": {"key": key, "pos": 624}}
    out["mt19937_array"] = {"key": arr_seed, "first": [int(v) for v in bg.random_raw(20)]}

    # LCG — ciągi stanów (liczby całkowite Pythona, bez ograniczeń)
    presets = {
        "clock16": (5, 3, 16), "clock64": (21, 7, 64), "randu": (65539, 0, 2**31),
        "minstd": (16807, 0, 2**31 - 1), "minstd2": (48271, 0, 2**31 - 1),
        "glibc": (1103515245, 12345, 2**31), "numericalRecipes": (1664525, 1013904223, 2**32),
        "java": (25214903917, 11, 2**48),
    }
    lcg = {}
    for name, (a, c, m) in presets.items():
        seqs = []
        for seed in [1, 12345, m - 1]:
            x = seed % m
            states = []
            for _ in range(25):
                x = (a * x + c) % m
                states.append(x)
            seqs.append({"seed": seed % m, "states": states})
        lcg[name] = {"a": a, "c": c, "m": m, "sequences": seqs}
    out["lcg"] = lcg
    # okres minstd z teorii liczb (Park–Miller): 16807 jest pierwiastkiem pierwotnym modulo 2^31 − 1
    m = 2**31 - 1
    phi = m - 1
    assert all(pow(16807, phi // q, m) != 1 for q in [2, 3, 7, 11, 31, 151, 331])
    assert pow(65539, 2**29, 2**31) == 1 and pow(65539, 2**28, 2**31) != 1
    out["known_orders"] = [{"a": 16807, "m": m, "order": phi}, {"a": 48271, "m": m, "order": phi},
                           {"a": 65539, "m": 2**31, "order": 2**29}]

    # Małe LCG: okres z przejścia po pętli (od każdego ziarna) i czy pełny
    small = []
    rng = np.random.default_rng(4)
    combos = [(5, 3, 16), (5, 2, 16), (3, 3, 16), (21, 7, 64), (13, 7, 64), (1, 1, 10), (11, 3, 30), (31, 7, 30),
              (7, 0, 31), (3, 0, 31), (5, 0, 32), (3, 0, 32), (6, 1, 9), (4, 1, 9), (1, 0, 7), (0, 1, 1)]
    for _ in range(40):
        mm = int(rng.integers(2, 130))
        combos.append((int(rng.integers(0, mm)), int(rng.integers(0, mm)), mm))
    for a, c, mm in combos:
        tails, cycles = [], []
        for seed in range(mm):
            seen = {}
            x, i = seed, 0
            while x not in seen:
                seen[x] = i
                x = (a * x + c) % mm
                i += 1
            tails.append(seen[x])
            cycles.append(i - seen[x])
        full = all(cl == mm for cl in cycles)
        # rząd mnożnika (gdy względnie pierwszy z m)
        order = None
        if math.gcd(a, mm) == 1 and mm > 1:
            k, v = 1, a % mm
            while v != 1:
                v = (v * a) % mm
                k += 1
            order = k
        small.append({"a": a, "c": c, "m": mm, "full": full, "tails": tails, "cycles": cycles, "order": order})
    out["small_lcg"] = small

    # Środek kwadratu
    def ms_step(x: int, digits: int) -> int:
        return (x * x // 10 ** (digits // 2)) % 10 ** digits

    ms = []
    for seed, digits in [(1234, 4), (2916, 4), (4100, 4), (540, 4), (3792, 4), (7, 2), (24, 2)]:
        seq = [seed]
        seen = {seed: 0}
        x = seed
        while True:
            x = ms_step(x, digits)
            if x in seen:
                break
            seen[x] = len(seq)
            seq.append(x)
        ms.append({"seed": seed, "digits": digits, "sequence": seq, "tail": seen[x], "cycle": len(seq) - seen[x], "repeat": x})
    # graf dla 2 cyfr: wszystkie pętle i dobiegi
    nxt = [ms_step(x, 2) for x in range(100)]
    tails, cycles = [], []
    for s in range(100):
        seen = {}
        x, i = s, 0
        while x not in seen:
            seen[x] = i
            x = nxt[x]
            i += 1
        tails.append(seen[x])
        cycles.append(i - seen[x])
    # długie liczby (10 cyfr: kwadrat ma do 20 cyfr — w JS potrzebny BigInt) — tylko pierwsze kroki
    long_steps = []
    for seed, digits in [(1234567890, 10), (9999999999, 10), (675248, 6), (99999999, 8)]:
        seq, x = [seed], seed
        for _ in range(15):
            x = ms_step(x, digits)
            seq.append(x)
        long_steps.append({"seed": seed, "digits": digits, "sequence": seq})
    out["middle_square"] = {"orbits": ms, "long": long_steps, "graph2": {"next": nxt, "tails": tails, "cycles": cycles}}

    # Płaszczyzny: małe LCG — wszystkie wektory h (|h_i| ≤ 12) spełniające relację na CAŁYM okresie
    planes = []
    for a, c, mm in [(5, 1, 256), (29, 7, 256), (137, 187, 256), (65539, 0, 2**31)]:
        if mm <= 4096:
            x, states = 0, []
            for _ in range(mm + 2):
                x = (a * x + c) % mm
                states.append(x)
        else:
            x, states = 1, []
            for _ in range(20002):
                x = (a * x + c) % mm
                states.append(x)
        triples = [(states[i], states[i + 1], states[i + 2]) for i in range(len(states) - 2)]
        found = []
        lim = 12
        for h in product(range(-lim, lim + 1), repeat=3):
            if h == (0, 0, 0):
                continue
            first = next(v for v in h if v != 0)
            if first < 0:
                continue
            # najpierw szybki odsiew na 30 trójkach, potem sprawdzenie na wszystkich
            if len({(h[0] * p[0] + h[1] * p[1] + h[2] * p[2]) % mm for p in triples[:30]}) != 1:
                continue
            residues = {(h[0] * p[0] + h[1] * p[1] + h[2] * p[2]) % mm for p in triples}
            if len(residues) == 1:
                ks = {(h[0] * p[0] + h[1] * p[1] + h[2] * p[2]) // mm for p in triples}
                found.append({"h": list(h), "planes": len(ks)})
        found.sort(key=lambda e: (e["planes"], sum(abs(v) for v in e["h"])))
        planes.append({"a": a, "c": c, "m": mm, "maxCoef": lim, "vectors": found, "triples_used": len(triples)})
    out["planes"] = planes
    # RANDU: relacja 9x − 6y + z ≡ 0 (mod 2^31) dla 10 000 kolejnych trójek
    x, randu = 1, []
    for _ in range(10002):
        x = (65539 * x) % 2**31
        randu.append(x)
    out["randu_relation_holds"] = all((9 * randu[i] - 6 * randu[i + 1] + randu[i + 2]) % 2**31 == 0 for i in range(10000))

    # Skróty
    keys = [0, 1, 2, 42, 0xDEADBEEF, M32, 123456789]
    out["fmix32"] = [{"x": k, "value": fmix32(k)} for k in keys]
    out["hash_pair32"] = [{"key": k, "counter": c, "value": hash_pair32(k, c)} for k in keys for c in [0, 1, 7, M32]]
    strings = ["", "a", "user-42", "Zażółć gęślą jaźń", "sesja/2026-11-11/0001"]
    out["hash_string32"] = [{"text": s, "value": hash_string32(s)} for s in strings]
    out["hash_bucket"] = [{"id": i, "salt": salt, "bucket": hash_pair32(i, salt) % 100} for i in range(0, 50, 7) for salt in [0, 1]]

    # Obciążenie modulo — przegląd zupełny
    bias = []
    for size, n in [(8, 3), (16, 5), (256, 3), (256, 100), (10, 10), (7, 10), (2**16, 1000)]:
        counts = Counter(u % n for u in range(size))
        bias.append({"sourceSize": size, "n": n, "sources": [counts.get(v, 0) for v in range(n)]})
    out["modulo_bias"] = bias

    # Dokładne szanse tasowania naiwnego (ułamki zwykłe): wszystkie ścieżki, potem macierz pozycji i rozkład permutacji
    naive = []
    for n in [3, 4]:
        perm_counts: Counter = Counter()
        for path in product(range(n), repeat=n):
            arr = list(range(n))
            for i, j in enumerate(path):
                arr[i], arr[j] = arr[j], arr[i]
            perm_counts[tuple(arr)] += 1
        total = n ** n
        matrix = [[0] * n for _ in range(n)]
        for perm, cnt in perm_counts.items():
            for pos, el in enumerate(perm):
                matrix[el][pos] += cnt
        naive.append({"n": n, "total": total, "matrix_counts": matrix,
                      "permutation_counts": sorted(perm_counts.values())})
    out["naive_shuffle"] = naive

    # Rozkłady z jednostajnego
    us = [0.0, 1e-12, 0.1, 0.25, 0.5, 0.75, 0.9, 0.999999]
    out["exponential"] = [{"u": u, "rate": r, "value": float(stats.expon.ppf(u, scale=1 / r))} for u in us for r in [1.0, 0.25, 3.0]]
    out["box_muller"] = [{"u1": u1, "u2": u2,
                          "z0": float(math.sqrt(-2 * math.log(u1)) * math.cos(2 * math.pi * u2)),
                          "z1": float(math.sqrt(-2 * math.log(u1)) * math.sin(2 * math.pi * u2))}
                         for u1, u2 in [(1.0, 0.3), (0.5, 0.0), (0.5, 0.25), (0.01, 0.6), (0.9, 0.9)]]

    # Wartości p: chi-kwadrat i Poisson
    out["chi2_sf"] = [{"x": x, "df": df, "value": float(stats.chi2.sf(x, df))}
                      for df in [1, 2, 3, 9, 30, 99, 4095] for x in [0.5, 1.0, 3.84, 10.0, 30.0, 100.0, 4000.0, 4300.0]]
    out["poisson_sf"] = [{"k": k, "lambda": lam, "at_least": float(stats.poisson.sf(k - 1, lam))}
                         for lam in [0.5, 2.0, 40.0] for k in [0, 1, 2, 5, 40, 60]]

    # Testy losowości na stałych danych
    rng = np.random.default_rng(20261111)
    data = rng.random(500)
    counts = np.histogram(data, bins=10, range=(0, 1))[0]
    cs = stats.chisquare(counts)
    fixed_counts = [12, 7, 9, 15, 3, 10, 8, 11]
    exp_w = [1, 1, 1, 2, 0.5, 1, 1, 1.5]
    cs2 = stats.chisquare(fixed_counts, f_exp=np.array(exp_w) / sum(exp_w) * sum(fixed_counts))
    out["chi_square"] = {
        "data": floats(data), "bins": 10, "counts": [int(c) for c in counts],
        "statistic": float(cs.statistic), "pvalue": float(cs.pvalue),
        "fixed": {"observed": fixed_counts, "weights": exp_w, "statistic": float(cs2.statistic), "pvalue": float(cs2.pvalue)},
    }

    def runs_test(x, cutoff):
        signs = [1 if v > cutoff else -1 for v in x if v != cutoff]
        n1 = signs.count(1)
        n2 = signs.count(-1)
        runs = 1 + sum(1 for i in range(1, len(signs)) if signs[i] != signs[i - 1])
        n = n1 + n2
        mean = 2 * n1 * n2 / n + 1
        var = 2 * n1 * n2 * (2 * n1 * n2 - n) / (n * n * (n - 1))
        z = (runs - mean) / math.sqrt(var)
        return {"above": n1, "below": n2, "runs": runs, "expected": mean, "z": z, "pvalue": float(2 * stats.norm.sf(abs(z)))}

    sticky = np.cumsum(rng.normal(size=200))  # błądzenie losowe: za mało serii
    alternating = [(-1) ** i * (1 + 0.01 * i) for i in range(60)]  # za dużo serii
    out["runs"] = [
        {"data": floats(data), "cutoff": 0.5, **runs_test(data, 0.5)},
        {"data": floats(data), "cutoff": "median", **runs_test(data, float(np.median(data)))},
        {"data": floats(sticky), "cutoff": "median", **runs_test(sticky, float(np.median(sticky)))},
        {"data": floats(alternating), "cutoff": 0.0, **runs_test(alternating, 0.0)},
    ]

    def gap_test(x, lo, hi, t):
        counts = [0] * (t + 1)
        gap = 0
        for v in x:
            if lo <= v < hi:
                counts[min(gap, t)] += 1
                gap = 0
            else:
                gap += 1
        p = hi - lo
        probs = [p * (1 - p) ** r for r in range(t)] + [(1 - p) ** t]
        total = sum(counts)
        res = stats.chisquare(counts, f_exp=np.array(probs) * total)
        return {"counts": counts, "statistic": float(res.statistic), "pvalue": float(res.pvalue)}

    out["gap"] = [
        {"lower": 0.0, "upper": 0.5, "maxGap": 6, **gap_test(data, 0.0, 0.5, 6)},
        {"lower": 0.2, "upper": 0.3, "maxGap": 15, **gap_test(data, 0.2, 0.3, 15)},
    ]

    ar = [0.0]
    for _ in range(399):
        ar.append(0.6 * ar[-1] + rng.normal())
    corr = []
    for series, name in [(data, "uniform"), (np.array(ar), "ar1")]:
        lags = []
        for lag in [1, 2, 5]:
            lags.append({"lag": lag, "r": float(np.corrcoef(series[:-lag], series[lag:])[0, 1])})
        corr.append({"name": name, "data": floats(series), "lags": lags})
    out["serial_correlation"] = corr

    bdays = [int(v) for v in rng.integers(0, 1000, size=40)]
    srt = sorted(bdays)
    spac = sorted([srt[0]] + [srt[i] - srt[i - 1] for i in range(1, len(srt))])
    out["birthday"] = {"days": bdays, "repeats": sum(1 for i in range(1, len(spac)) if spac[i] == spac[i - 1])}

    return out


# ───────────────────────────── ciągi o niskiej rozbieżności ─────────────────────────────

def sequences_fixture() -> dict:
    out: dict = {}
    halton = qmc.Halton(d=5, scramble=False).random(64)
    out["halton"] = {"bases": [2, 3, 5, 7, 11], "points": [floats(p) for p in halton]}
    far = []
    for idx in [1000, 123456, 10**6 + 7]:
        h = qmc.Halton(d=5, scramble=False)
        h.fast_forward(idx)
        far.append({"index": idx, "point": floats(h.random(1)[0])})
    out["halton_far"] = far

    sob = qmc.Sobol(d=10, scramble=False).random(256)
    out["sobol"] = {"dims": 10, "points": [floats(p) for p in sob]}
    far = []
    for idx in [1000, 4095, 65537, 2**20 + 12345, 2**25 - 1, 2**29 + 3]:
        s = qmc.Sobol(d=10, scramble=False)
        s.fast_forward(idx)
        far.append({"index": idx, "point": floats(s.random(1)[0])})
    out["sobol_far"] = far

    rng = np.random.default_rng(99)
    sets = {
        "halton_2d_32": qmc.Halton(d=2, scramble=False).random(32),
        "sobol_3d_64": qmc.Sobol(d=3, scramble=False).random(64),
        "random_2d_50": rng.random((50, 2)),
        "random_3d_40": rng.random((40, 3)),
        "three_points": np.array([[0.1, 0.2], [0.5, 0.7], [0.9, 0.4]]),
    }
    disc = {}
    for name, pts in sets.items():
        disc[name] = {
            "points": [floats(p) for p in pts],
            "L2-star": float(qmc.discrepancy(pts, method="L2-star")),
            "CD": float(qmc.discrepancy(pts, method="CD")),
        }
    out["discrepancy"] = disc
    return out


if __name__ == "__main__":
    data = {
        "_info": {
            "generator": "tests/fixtures/generate_generators.py",
            "numpy": np.__version__,
            "scipy": scipy.__version__,
        },
        "generators": generators_fixture(),
        "sequences": sequences_fixture(),
    }
    path = OUT / "generators.json"
    path.write_text(json.dumps(data, indent=None, separators=(",", ":"), ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"zapisano {path.name}: {path.stat().st_size} bajtów")
