"""
Wartości wzorcowe dla testów src/stats/ (describe.ts, prob.ts, permutation.ts).

Uruchomienie (z katalogu projektu):   python tests/fixtures/generate_fixtures.py
Wymaga: numpy, scipy (sprawdzone z Python 3.13.5, numpy 2.2.5, scipy 1.18.1).
Tworzy obok siebie pliki: describe.json, prob.json, permutation.json.
Skrypt jest deterministyczny (stałe ziarna) — ponowne uruchomienie daje te same pliki.

Dwa niezależne źródła prawdy:
  * numpy / scipy — te same funkcje, których użytkownik użyje w Pythonie;
  * arytmetyka na ułamkach zwykłych (fractions.Fraction) — bez błędów zaokrągleń; używana tam,
    gdzie liczy się dokładność remisów (test permutacyjny) i przy rachunku Bayesa.
"""
from __future__ import annotations

import json
import math
from fractions import Fraction
from itertools import combinations
from pathlib import Path

import numpy as np
import scipy
from scipy import special, stats

OUT = Path(__file__).resolve().parent


def dump(name: str, data: dict) -> None:
    data = {
        "_info": {
            "generator": "tests/fixtures/generate_fixtures.py",
            "numpy": np.__version__,
            "scipy": scipy.__version__,
        },
        **data,
    }
    path = OUT / name
    path.write_text(json.dumps(data, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"zapisano {path.name}: {path.stat().st_size} bajtów")


def floats(a) -> list[float]:
    return [float(v) for v in np.asarray(a, dtype=float).ravel()]


# ───────────────────────────── describe ─────────────────────────────

def describe_fixture() -> dict:
    rng = np.random.default_rng(20261110)
    datasets = {
        # nazwa: (wartości, konfiguracje histogramu (min, max, koszyki))
        "small_odd": ([41.0, 38.5, 44.2, 39.9, 47.4], [(35, 50, 5), (38.5, 47.4, 3)]),
        "small_even": ([12.0, 15.5, 11.25, 19.0, 14.75, 13.5], [(10, 20, 4), (11.25, 19.0, 7)]),
        "single": ([7.25], [(0, 10, 5)]),
        "ties": ([3, 5, 5, 5, 7, 8, 8, 2, 3, 5, 5, 6, 7, 10, 10, 0], [(0, 10, 10), (0, 10, 4), (2, 8, 3), (3, 7, 4)]),
        "negative_mixed": ([-3.5, 0.0, 2.25, -1.0, 4.5, -7.75, 0.0, 1.5], [(-8, 5, 13), (-4, 4, 8)]),
        "decimal_edges": ([0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1.0, 0.0, 0.35], [(0, 1, 10), (0, 1, 20), (0.1, 0.9, 8)]),
        # długi ogon: czasy ładowania (rozkład logarytmiczno-normalny)
        "long_tail": (np.round(rng.lognormal(mean=2.6, sigma=0.9, size=200), 3), [(0, 200, 20), (0, 50, 25)]),
        # czasy klatek: dzwon
        "frame_times": (np.round(rng.normal(loc=16.7, scale=2.4, size=80), 2), [(8, 26, 18), (10, 24, 7)]),
    }
    percentiles = [0, 1, 5, 10, 25, 33.3, 50, 75, 90, 95, 99, 100]
    out = {}
    for name, (values, hist_configs) in datasets.items():
        x = np.asarray(values, dtype=float)
        n = len(x)
        entry = {
            "values": floats(x),
            "sum": float(np.sum(x)),
            "mean": float(np.mean(x)),
            "median": float(np.median(x)),
            "min": float(np.min(x)),
            "max": float(np.max(x)),
            "variance_ddof0": float(np.var(x, ddof=0)),
            "sd_ddof0": float(np.std(x, ddof=0)),
            # dla jednej wartości wariancja z n−1 nie istnieje (numpy daje nan) — w JSON zapisujemy null
            "variance_ddof1": float(np.var(x, ddof=1)) if n > 1 else None,
            "sd_ddof1": float(np.std(x, ddof=1)) if n > 1 else None,
            "percentiles": [{"p": p, "value": float(np.percentile(x, p))} for p in percentiles],
            "running_mean": floats(np.cumsum(x) / np.arange(1, n + 1)),
            "histograms": [],
        }
        for lo, hi, bins in hist_configs:
            counts, edges = np.histogram(x, bins=bins, range=(lo, hi))
            entry["histograms"].append({
                "min": lo, "max": hi, "bins": bins,
                "edges": floats(edges),
                "counts": [int(c) for c in counts],
                "below": int(np.sum(x < lo)),
                "above": int(np.sum(x > hi)),
            })
        out[name] = entry

    # częstość narastająco: wyniki prób 0/1 (szansa 0,3)
    hits = (rng.random(60) < 0.3).astype(int)
    running = {
        "hits": [int(h) for h in hits],
        "running_count": [int(c) for c in np.cumsum(hits)],
        "running_frequency": floats(np.cumsum(hits) / np.arange(1, len(hits) + 1)),
    }
    return {"datasets": out, "running": running}


# ───────────────────────────── prob ─────────────────────────────

def round_half_up(x: Fraction) -> int:
    return math.floor(x + Fraction(1, 2))


def prob_fixture() -> dict:
    # rozkład dwumianowy
    binomial = []
    for n, p in [(1, 0.3), (10, 0.3), (10, 0.5), (20, 0.01), (20, 0.25), (60, 0.3), (100, 0.01), (100, 0.3),
                 (100, 0.99), (1000, 0.3), (1000, 0.003), (10000, 0.3), (10000, 0.5), (5000, 0.001)]:
        m = n * p
        s = math.sqrt(n * p * (1 - p))
        ks = sorted({0, 1, n, n - 1, int(round(m)), int(m - s), int(m + s) + 1, int(m - 3 * s), int(m + 3 * s) + 1,
                     int(m - 6 * s), int(m + 6 * s) + 1, int(m + 12 * s) + 1})
        for k in ks:
            if 0 <= k <= n:
                binomial.append({
                    "k": k, "n": n, "p": p,
                    "exactly": float(stats.binom.pmf(k, n, p)),
                    "at_most": float(stats.binom.cdf(k, n, p)),
                    "at_least": float(stats.binom.sf(k - 1, n, p)),
                })
    between = []
    for lo, hi, n, p in [(3, 7, 10, 0.3), (25, 35, 100, 0.3), (250, 350, 1000, 0.3), (2500, 3500, 10000, 0.3),
                         (0, 0, 100, 0.01), (15, 21, 60, 0.3), (40, 60, 100, 0.3), (5, 4, 10, 0.3)]:
        ks = np.arange(lo, hi + 1)
        between.append({"from": lo, "to": hi, "n": n, "p": p, "value": float(np.sum(stats.binom.pmf(ks, n, p)))})

    choose = [{"n": n, "k": k, "value": int(special.comb(n, k, exact=True))}
              for n, k in [(0, 0), (5, 0), (5, 5), (6, 2), (8, 4), (12, 6), (13, 5), (14, 7), (20, 10), (52, 5), (56, 28)]]
    choose_large = [{"n": n, "k": k, "value": float(special.comb(n, k, exact=True))}
                    for n, k in [(80, 40), (100, 50), (200, 10)]]

    at_least_once = []
    for p, n in [(0.01, 100), (0.01, 1), (0.001, 5000), (0.3, 10), (1e-9, 1000), (1e-12, 3), (0.5, 60), (0.05, 1200),
                 (0.0, 10), (1.0, 3), (0.25, 0)]:
        at_least_once.append({
            "p": p, "n": n,
            "none": float(stats.binom.pmf(0, n, p)) if n > 0 else 1.0,
            "at_least_once": float(stats.binom.sf(0, n, p)) if n > 0 else 0.0,
        })

    zs = [-38.0, -20.0, -10.0, -8.0, -6.0, -5.0, -4.0, -3.5, -3.0001, -3.0, -2.9999, -2.5, -2.0, -1.96, -1.5, -1.0,
          -0.5, -0.1, -1e-8, 0.0, 1e-8, 0.1, 0.5, 1.0, 1.5, 1.644853626951472, 1.96, 2.0, 2.5, 2.9999, 3.0, 3.0001,
          3.5, 4.0, 5.0, 6.0, 8.0, 10.0]
    normal = [{"x": z, "mean": 0.0, "sd": 1.0, "cdf": float(stats.norm.cdf(z)), "pdf": float(stats.norm.pdf(z))} for z in zs]
    for x, mu, sd in [(0.35, 0.30, 0.0458257569495584), (0.25, 0.30, 0.0458257569495584), (16.0, 16.7, 2.4),
                      (20.0, 16.7, 2.4), (0.31, 0.30, 0.00458257569495584), (-2.0, 1.0, 0.5)]:
        normal.append({"x": x, "mean": mu, "sd": sd,
                       "cdf": float(stats.norm.cdf(x, loc=mu, scale=sd)), "pdf": float(stats.norm.pdf(x, loc=mu, scale=sd))})

    standard_error = [{"p": p, "n": n, "value": math.sqrt(p * (1 - p) / n)}
                      for p, n in [(0.3, 10), (0.3, 100), (0.3, 400), (0.3, 10000), (0.5, 1), (0.01, 100), (0.0, 50), (1.0, 50)]]

    # Bayes — dokładnie, na ułamkach zwykłych (szanse podane jako napisy dziesiętne)
    bayes = []
    for prior, sens, far in [("0.01", "0.95", "0.05"), ("0.1", "0.95", "0.05"), ("0.5", "0.95", "0.05"),
                             ("0.02", "0.9", "0.03"), ("0.01", "0.99", "0.05"), ("0.01", "0.95", "0.01"),
                             ("0.01", "0.95", "0.0024"), ("0.161016949152542", "0.95", "0.05"), ("0.3", "0.6", "0.6"),
                             ("0", "0.95", "0.05"), ("1", "0.95", "0.05"), ("0.25", "1", "0")]:
        pr, se, fa = Fraction(prior), Fraction(sens), Fraction(far)
        true_alarm = pr * se
        false_alarm = (1 - pr) * fa
        alarm = true_alarm + false_alarm
        missed = pr * (1 - se)
        true_quiet = (1 - pr) * (1 - fa)
        no_alarm = missed + true_quiet
        bayes.append({
            "prior": float(pr), "sensitivity": float(se), "falseAlarmRate": float(fa),
            "pTrueAlarm": float(true_alarm), "pFalseAlarm": float(false_alarm), "pAlarm": float(alarm),
            "posterior": float(true_alarm / alarm) if alarm else None,
            "pMissed": float(missed), "pTrueQuiet": float(true_quiet), "pNoAlarm": float(no_alarm),
            "posteriorNoAlarm": float(missed / no_alarm) if no_alarm else None,
        })

    natural = []
    for n, prior, sens, far in [(2000, "0.01", "0.95", "0.05"), (2000, "0.1", "0.95", "0.05"), (2000, "0.5", "0.95", "0.05"),
                                (2000, "0.02", "0.9", "0.03"), (1000, "0.01", "0.95", "0.05"), (500, "0.01", "0.95", "0.05"),
                                (100, "0.01", "0.95", "0.05"), (50, "0.01", "0.95", "0.05"), (200, "0.025", "0.5", "0.05"),
                                (4000, "0.003", "0.99", "0.012"), (2000, "0", "0.95", "0.05"), (2000, "0.01", "0.95", "0"),
                                (10, "0.3", "0.7", "0.2"), (3000, "0.07", "0.83", "0.11")]:
        pr, se, fa = Fraction(prior), Fraction(sens), Fraction(far)
        sick = round_half_up(n * pr)
        healthy = n - sick
        tp = round_half_up(sick * se)
        fp = round_half_up(healthy * fa)
        fn = sick - tp
        tn = healthy - fp
        natural.append({
            "n": n, "prior": float(pr), "sensitivity": float(se), "falseAlarmRate": float(fa),
            "sick": sick, "healthy": healthy, "truePositives": tp, "falseNegatives": fn,
            "falsePositives": fp, "trueNegatives": tn, "alarms": tp + fp, "quiet": fn + tn,
            "posterior": float(Fraction(tp, tp + fp)) if tp + fp else None,
            "posteriorNoAlarm": float(Fraction(fn, fn + tn)) if fn + tn else None,
        })

    # tabela 2×2 — na ułamkach
    tables = []
    for both, only_a, only_b, neither in [(30, 70, 70, 830), (12, 28, 88, 872), (25, 75, 225, 675), (0, 10, 20, 70),
                                          (5, 0, 0, 95), (18, 42, 7, 33), (1, 2, 3, 4)]:
        total = both + only_a + only_b + neither
        count_a, count_b = both + only_a, both + only_b
        frac = lambda a, b: float(Fraction(a, b)) if b else None
        tables.append({
            "both": both, "onlyA": only_a, "onlyB": only_b, "neither": neither,
            "total": total, "countA": count_a, "countB": count_b,
            "pA": frac(count_a, total), "pB": frac(count_b, total),
            "pNotA": frac(total - count_a, total), "pNotB": frac(total - count_b, total),
            "pAandB": frac(both, total), "pAorB": frac(both + only_a + only_b, total),
            "pAgivenB": frac(both, count_b), "pBgivenA": frac(both, count_a),
            "pAgivenNotB": frac(only_a, total - count_b), "pBgivenNotA": frac(only_b, total - count_a),
            "pAandBIfIndependent": float(Fraction(count_a, total) * Fraction(count_b, total)),
        })

    return {
        "binomial": binomial, "binomial_between": between, "choose": choose, "choose_large": choose_large,
        "at_least_once": at_least_once, "normal": normal, "standard_error": standard_error,
        "bayes": bayes, "natural_frequencies": natural, "tables": tables,
    }


# ───────────────────────────── test permutacyjny ─────────────────────────────

def stat_mean(x, y, axis=-1):
    return np.mean(y, axis=axis) - np.mean(x, axis=axis)


def stat_median(x, y, axis=-1):
    return np.median(y, axis=axis) - np.median(x, axis=axis)


def stat_p95(x, y, axis=-1):
    return np.percentile(y, 95, axis=axis) - np.percentile(x, 95, axis=axis)


SCIPY_STATS = {"mean": stat_mean, "median": stat_median, "p95": stat_p95}


def frac_mean(v):
    return sum(v) / len(v)


def frac_percentile(v, p):
    s = sorted(v)
    position = Fraction((len(s) - 1) * p, 100)
    left = position.numerator // position.denominator
    fraction = position - left
    if fraction == 0:
        return s[left]
    return s[left] + (s[left + 1] - s[left]) * fraction


FRAC_STATS = {"mean": frac_mean, "median": lambda v: frac_percentile(v, 50), "p95": lambda v: frac_percentile(v, 95)}


def rational_counts(units_before, units_after, stat):
    """Wszystkie podziały jednostek, arytmetyka dokładna. Jednostka = lista wartości (Fraction)."""
    units = units_before + units_after
    k = len(units_before)
    f = FRAC_STATS[stat]

    def diff(chosen):
        chosen = set(chosen)
        a = [v for i, u in enumerate(units) if i in chosen for v in u]
        b = [v for i, u in enumerate(units) if i not in chosen for v in u]
        return f(b) - f(a)

    observed = diff(range(k))
    less = greater = two_sided = total = 0
    for chosen in combinations(range(len(units)), k):
        d = diff(chosen)
        total += 1
        less += d <= observed
        greater += d >= observed
        two_sided += abs(d) >= abs(observed)
    doubled = min(Fraction(1), 2 * Fraction(min(less, greater), total))
    return {
        "observed": float(observed), "partitions": total,
        "less": less, "greater": greater, "two_sided": two_sided,
        # czy definicja „|różnica| ≥ |zaobserwowana|" daje to samo co „2 × mniejsza jednostronna" (scipy)
        "two_sided_equals_doubled": Fraction(two_sided, total) == doubled,
        "doubled_p": float(doubled),
    }


def scipy_exact(a, b, stat, store_null):
    out = {}
    null = None
    for alt in ["less", "greater", "two-sided"]:
        res = stats.permutation_test((np.asarray(a, float), np.asarray(b, float)), SCIPY_STATS[stat],
                                     permutation_type="independent", vectorized=True,
                                     n_resamples=np.inf, alternative=alt)
        out[alt] = float(res.pvalue)
        out["observed"] = float(res.statistic)
        null = np.asarray(res.null_distribution, float)
    out["partitions"] = int(len(null))
    out["null_min"] = float(np.min(null))
    out["null_max"] = float(np.max(null))
    out["null_mean"] = float(np.mean(null))
    out["null_sd"] = float(np.std(null))
    if store_null:
        out["null_sorted"] = floats(np.sort(null))
    return out


def permutation_fixture() -> dict:
    exact_sets = {
        # czasy klatek z dwoma miejscami po przecinku, 6 i 6 → 924 podziały
        "frame_6v6": ([18.42, 17.95, 19.10, 18.77, 17.60, 18.31], [17.20, 16.85, 17.96, 16.40, 17.51, 16.93]),
        # liczby całkowite z remisami (np. liczba błędów w sesji)
        "ties_int_6v6": ([3, 5, 5, 7, 8, 8], [2, 3, 5, 5, 6, 7]),
        # nierówne grupy, długi ogon → 1287 podziałów; tu definicje dwustronności się rozchodzą
        "long_tail_5v8": ([12.1, 14.3, 13.2, 55.0, 12.8], [11.9, 12.4, 13.0, 12.2, 31.5, 12.7, 11.5, 12.0]),
        # wyraźny efekt, 7 i 7 → 3432 podziały
        "clear_effect_7v7": ([21.5, 22.25, 20.75, 23.0, 21.0, 22.5, 24.25], [19.5, 20.0, 18.75, 20.5, 19.25, 21.25, 18.5]),
        # mała grupa „przed", skośne dane, 4 i 9 → 715 podziałów
        "skew_4v9": ([40.5, 12.0, 13.5, 95.0], [11.0, 12.5, 10.5, 14.0, 13.0, 60.5, 11.5, 12.0, 10.0]),
        # zaobserwowana różnica średnich dokładnie 0 (te same wartości w obu grupach)
        "zero_diff_5v5": ([1, 2, 3, 4, 5], [5, 4, 3, 2, 1]),
    }
    store_null_for = {("frame_6v6", "mean"), ("frame_6v6", "median"), ("frame_6v6", "p95"), ("long_tail_5v8", "mean")}
    exact = {}
    print("test dokładny: scipy kontra ułamki zwykłe (liczba podziałów co najmniej tak skrajnych)")
    for name, (a, b) in exact_sets.items():
        entry = {"before": floats(a), "after": floats(b), "statistics": {}}
        fa = [[Fraction(str(v))] for v in a]
        fb = [[Fraction(str(v))] for v in b]
        for stat in ["mean", "median", "p95"]:
            sc = scipy_exact(a, b, stat, (name, stat) in store_null_for)
            ra = rational_counts(fa, fb, stat)
            n = ra["partitions"]
            agree = (round(sc["less"] * n) == ra["less"] and round(sc["greater"] * n) == ra["greater"]
                     and abs(sc["two-sided"] - ra["doubled_p"]) < 1e-12 and sc["partitions"] == n)
            print(f"  {name:18s} {stat:6s} N={n:5d} scipy less/greater = {sc['less'] * n:8.2f}/{sc['greater'] * n:8.2f}"
                  f"  ułamki = {ra['less']}/{ra['greater']}  dwustronne zgodne: {ra['two_sided_equals_doubled']}"
                  f"  {'OK' if agree else 'ROZBIEŻNOŚĆ'}")
            entry["statistics"][stat] = {"scipy": sc, "rational": ra, "scipy_agrees_with_rational": bool(agree)}
        exact[name] = entry

    # Przypadek, w którym reguła remisów scipy zawodzi: średnie obu grup są równe (różnica 0),
    # więc tolerancja scipy = 100·eps·|0| = 0 i remisy różniące się błędem zaokrągleń przepadają.
    a = [16.1, 16.3, 16.7, 16.9, 17.2, 16.4]
    b = [16.2, 16.4, 16.8, 16.6, 17.1, 16.5]
    sc = scipy_exact(a, b, "mean", False)
    ra = rational_counts([[Fraction(str(v))] for v in a], [[Fraction(str(v))] for v in b], "mean")
    print(f"  remisy przy różnicy 0: scipy less = {sc['less'] * ra['partitions']:.2f}, ułamki = {ra['less']}")
    tie_failure = {"before": a, "after": b, "scipy": sc, "rational": ra}

    # Tasowanie całych jednostek (sesji): scipy tego nie ma — wzorzec z wyliczenia na ułamkach.
    sessions_before = [[16.2, 16.9, 17.4], [18.1, 18.6, 17.9, 18.3, 18.8], [15.5, 15.9, 16.4, 15.2], [17.0, 17.7, 16.8, 17.3, 17.1, 16.6]]
    sessions_after = [[15.1, 15.6, 14.9, 15.3], [16.8, 17.2, 16.5], [14.2, 14.8, 15.0, 14.5, 14.1, 14.6], [16.0, 15.7, 16.3, 15.8, 16.1]]
    grouped = {
        "before": [v for s in sessions_before for v in s],
        "after": [v for s in sessions_after for v in s],
        "units_before": [100 + i for i, s in enumerate(sessions_before) for _ in s],
        "units_after": [200 + i for i, s in enumerate(sessions_after) for _ in s],
        "statistics": {},
    }
    fsb = [[Fraction(str(v)) for v in s] for s in sessions_before]
    fsa = [[Fraction(str(v)) for v in s] for s in sessions_after]
    for stat in ["mean", "median", "p95"]:
        grouped["statistics"][stat] = rational_counts(fsb, fsa, stat)
    # te same wartości tasowane POJEDYNCZO (błędnie): tylko wersja losowa scipy, dla porównania skali
    res = stats.permutation_test((np.array(grouped["before"]), np.array(grouped["after"])), stat_mean,
                                 permutation_type="independent", vectorized=True, n_resamples=99999,
                                 alternative="less", rng=np.random.default_rng(7))
    grouped["scipy_samples_shuffled_less_p"] = float(res.pvalue)

    # Wersja losowa na większych grupach (40 i 40) — porównanie w granicach błędu Monte Carlo.
    # Ziarno i efekt dobrane tak, żeby wartości p nie były bliskie zera (średnia ≈ 0,02, mediana ≈ 0,04,
    # 95. percentyl ≈ 0,13) — wtedy porównanie dwóch wersji losowych naprawdę coś sprawdza.
    rng = np.random.default_rng(72)
    before = rng.normal(18.5, 2.5, 40)
    after = rng.normal(17.9, 2.5, 40)
    monte_carlo = {"before": floats(before), "after": floats(after), "resamples": 99999, "statistics": {}}
    for stat in ["mean", "median", "p95"]:
        entry = {}
        for alt in ["less", "greater", "two-sided"]:
            res = stats.permutation_test((before, after), SCIPY_STATS[stat], permutation_type="independent",
                                         vectorized=True, n_resamples=99999, alternative=alt,
                                         rng=np.random.default_rng(1234))
            entry[alt] = float(res.pvalue)
            entry["observed"] = float(res.statistic)
        monte_carlo["statistics"][stat] = entry

    return {"exact": exact, "tie_failure": tie_failure, "grouped": grouped, "monte_carlo": monte_carlo}


if __name__ == "__main__":
    dump("describe.json", describe_fixture())
    dump("prob.json", prob_fixture())
    dump("permutation.json", permutation_fixture())
