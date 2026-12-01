"""
Wartości wzorcowe dla lekcji 7.1: test permutacyjny ze scipy na danych domyślnych lekcji.

Użycie:
    python tests/fixtures/lesson-7.1_generate.py WEJSCIE.json

WEJSCIE.json to {"seed": …, "before": […40 liczb…], "after": […40 liczb…]} — wartości (średni czas klatki
sesji) z lekcji 7.1 przy jej ziarnie domyślnym, zapisane z TypeScriptu (lesson.setup(env).sessions.values).
Dane trafiają też do pliku wynikowego, a test lekcji sprawdza, że nadal są takie same jak w lekcji —
po zmianie generatora świata albo ziarna trzeba ten plik wygenerować od nowa.

Wynik: tests/fixtures/lesson-7.1.json. Dla średniej, mediany i 95. percentyla:
  - scipy.stats.permutation_test (wersja losowa, permutation_type='independent', N tasowań):
      less       — wartość p jednostronna „po mniejsze” (ta sama definicja co w lekcji, z „+1”),
      two_sided_scipy — dwustronna w konwencji scipy: 2 × mniejsza z wartości jednostronnych (najwyżej 1),
  - two_sided_lesson — dwustronna w konwencji lekcji, z tych samych tasowań scipy:
      (liczba tasowań z |różnicą| ≥ |prawdziwej| + 1) / (N + 1).
Tasowań jest dużo (N poniżej), więc błąd losowania wartości wzorcowych jest dużo mniejszy niż w lekcji
(10 000 tasowań); test porównuje je z tolerancją liczoną z błędu losowania obu stron.
"""
import json
import os
import sys

import numpy as np
import scipy
from scipy import stats

N = 200_000
SEED = 7


def statistic_for(name):
    if name == 'mean':
        return lambda x, y, axis: np.mean(y, axis=axis) - np.mean(x, axis=axis)
    if name == 'median':
        return lambda x, y, axis: np.median(y, axis=axis) - np.median(x, axis=axis)
    if name == 'p95':
        return lambda x, y, axis: np.percentile(y, 95, axis=axis) - np.percentile(x, 95, axis=axis)
    raise ValueError(name)


def main():
    src = json.load(open(sys.argv[1], encoding='utf-8'))
    before = np.array(src['before'], dtype=float)
    after = np.array(src['after'], dtype=float)
    out = {'seed': src['seed'], 'before': src['before'], 'after': src['after'], 'resamples': N, 'scipy': scipy.__version__, 'measures': {}}
    for name in ('mean', 'median', 'p95'):
        stat = statistic_for(name)
        rng = np.random.default_rng(SEED)
        less = stats.permutation_test((before, after), stat, permutation_type='independent', vectorized=True,
                                      n_resamples=N, alternative='less', rng=rng, batch=20_000)
        rng = np.random.default_rng(SEED)
        two = stats.permutation_test((before, after), stat, permutation_type='independent', vectorized=True,
                                     n_resamples=N, alternative='two-sided', rng=rng, batch=20_000)
        null = two.null_distribution
        observed = float(two.statistic)
        # tolerancja remisów jak w src/stats/permutation.ts: względem większej z |różnicy| i |miar grup|
        level = max(abs(observed), float(np.max(np.abs([np.mean(before), np.mean(after)]))))
        tol = 100 * np.finfo(float).eps * level
        extreme = int(np.sum(np.abs(null) >= abs(observed) - tol))
        out['measures'][name] = {
            'observed': observed,
            'less': float(less.pvalue),
            'two_sided_scipy': float(two.pvalue),
            'two_sided_lesson': (extreme + 1) / (N + 1),
        }
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'lesson-7.1.json')
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(out, f, indent=1)
    print(json.dumps(out['measures'], indent=1))


if __name__ == '__main__':
    main()
