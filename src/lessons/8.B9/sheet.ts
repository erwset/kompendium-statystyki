/**
 * Lekcja 8.B9 — ściąga (część autora; szablon dopisuje świat bez efektu, założenia i odpowiednik symulacyjny).
 * Kod Python i SQL to przykłady do skopiowania; liczby w nich (buildy, wymaganie, ziarno) to dane przykładu.
 */
import type { CardSheetSpec } from '../../engine/testCard';

export const sheet: CardSheetSpec = {
  words: [
    { name: 'miejsce p95', formula: '1 + (liczba sesji − 1) × 0,95; między sąsiednimi sesjami interpolujemy', note: 'Przy 200 sesjach: 1 + 199 × 0,95 = 190,05 — 190. sesja + 0,05 × (191. sesja − 190. sesja).' },
    { name: 'miara testu dla percentyli', formula: 'p95 po − p95 przed' },
    { name: 'przedział różnicy p95', formula: 'od 2,5. do 97,5. percentyla różnic z bootstrapu dwóch prób (każda grupa losowana osobno ze zwracaniem)' },
    { name: 'wartość p', formula: '(liczba tasowań etykiet z różnicą p95 co najmniej tak daleką od zera jak w danych + 1) / (liczba tasowań + 1)' },
    { name: 'reguła ogona', formula: 'liczba sesji × (1 − percentyl / 100) — tyle sesji średnio przypada na ogon; powinno ich być co najmniej kilka w każdej grupie', note: 'p95 z 200 sesji: 200 × 0,05 = 10; p99 z 60 sesji: 60 × 0,01 = 0,6 — za mało.' },
  ],
  symbols: [
    { tex: '\\hat\\Delta = \\hat Q_{po}(0{,}95) - \\hat Q_{przed}(0{,}95)', words: 'Δ̂ (delta z daszkiem) — różnica p95 z próby; Q̂(0,95) — p95 z próby danej grupy' },
    { tex: 'Q_y(0{,}95 \\mid build) = \\beta_0 + \\beta_1 \\cdot build', words: 'regresja kwantylowa: p95 czasu klatki przy danym buildzie; β₁ (beta jeden) — różnica p95 buildów, build = 1 po zmianie, 0 przed' },
  ],
  english: [
    { pl: 'test dla percentyli', en: 'quantile (percentile) difference test' },
    { pl: 'regresja kwantylowa', en: 'quantile regression' },
    { pl: 'ogon rozkładu', en: 'tail' },
    { pl: 'bootstrap dwóch prób', en: 'two-sample bootstrap' },
  ],
  python: [
    {
      title: 'Różnica p95: przedział z bootstrapu i p z tasowania (scipy)',
      code: [
        'import numpy as np',
        'from scipy import stats',
        '',
        'rng = np.random.default_rng(1)',
        'def arena(n, slaby_ms=0.0):',
        '    klasa = rng.choice(3, size=n, p=[0.25, 0.45, 0.30])  # 0 słaby, 1 średni, 2 mocny',
        '    poziom = np.array([25.0 + slaby_ms, 20.0, 16.0])[klasa]',
        '    return poziom + rng.normal(0, 2, size=n)',
        '',
        'przed = arena(200)',
        'po = arena(200, slaby_ms=2.5)',
        'print(round(np.percentile(przed, 95), 2), round(np.percentile(po, 95), 2))',
        '',
        'def roznica_p95(a, b, axis=-1):',
        '    return np.percentile(b, 95, axis=axis) - np.percentile(a, 95, axis=axis)',
        '',
        "boot = stats.bootstrap((przed, po), roznica_p95, method='percentile',",
        '                       n_resamples=2000, vectorized=True, random_state=rng)',
        'print(np.round(boot.confidence_interval, 2))',
        'perm = stats.permutation_test((przed, po), roznica_p95, n_resamples=2000,',
        '                              vectorized=True, random_state=rng)',
        'print(round(perm.statistic, 2), round(perm.pvalue, 4))',
      ].join('\n'),
      note: 'Wydruk: `25.97 29.25`, potem `[2.3 4.4]`, potem `3.28 0.001`. Kolejność (przed, po) daje różnicę „po − przed”; bootstrap losuje każdą grupę osobno.',
    },
    {
      title: 'Regresja kwantylowa (statsmodels)',
      code: [
        'import pandas as pd',
        'import statsmodels.formula.api as smf',
        '',
        "df = pd.DataFrame({'czas_klatki_ms': np.r_[przed, po],",
        "                   'build': ['1.6'] * len(przed) + ['1.7'] * len(po)})",
        "m = smf.quantreg('czas_klatki_ms ~ C(build)', df).fit(q=0.95)",
        'print(m.params)  # współczynnik przy C(build)[T.1.7] = różnica p95',
        "# z klasą sprzętu: smf.quantreg('czas_klatki_ms ~ C(build) + C(klasa_sprzetu)', df)",
      ].join('\n'),
      note: 'Ciąg dalszy poprzedniego kodu. Współczynnik przy buildzie jest bliski różnicy p95 grup (model bierze percentyl bez interpolacji).',
    },
  ],
  sql: [
    {
      title: 'p95 i odsetek sesji ponad wymaganiem według buildu (BigQuery)',
      code: [
        'SELECT',
        '  build,',
        '  COUNT(*) AS sesje,',
        '  ANY_VALUE(p95) AS p95,',
        '  APPROX_QUANTILES(sredni_czas_klatki_ms, 100)[OFFSET(95)] AS p95_przyblizone,',
        '  COUNTIF(sredni_czas_klatki_ms > 27) / COUNT(*) AS odsetek_ponad_27',
        'FROM (',
        '  SELECT build, sredni_czas_klatki_ms,',
        '    PERCENTILE_CONT(sredni_czas_klatki_ms, 0.95) OVER (PARTITION BY build) AS p95',
        '  FROM `projekt.stacja.sesje`',
        "  WHERE strefa = 'arena' AND build IN ('1.6', '1.7')",
        ')',
        'GROUP BY build;',
      ].join('\n'),
      note: 'Jedna wartość na sesję (sredni_czas_klatki_ms) — klatki najpierw agregujemy do sesji. PERCENTILE_CONT interpoluje jak w lekcji, APPROX_QUANTILES daje przybliżenie. Przedział i p policz w Pythonie (bootstrap, tasowanie).',
    },
  ],
  links: [
    { label: 'Percentyle z interpolacją', lessonId: '1.2' },
    { label: 'Paradoks Simpsona i efekt składu', lessonId: '1.14' },
    { label: 'Przedział dla percentyla', lessonId: '6.7' },
    { label: 'Bootstrap i przedział percentylowy', lessonId: '6.8' },
    { label: 'Bootstrap grupowy', lessonId: '6.9' },
    { label: 'Test a przedział', lessonId: '7.6' },
    { label: 'Test permutacyjny (dwie grupy)', lessonId: '8.B1' },
    { label: 'Test bootstrapowy (dwie grupy)', lessonId: '8.B2' },
    { label: 'Test t Welcha', lessonId: '8.B3' },
    { label: 'Test Kołmogorowa–Smirnowa', lessonId: '8.B8' },
    { label: 'Test dwóch odsetków', lessonId: '8.B10' },
    { label: 'Regresja kwantylowa', lessonId: '9.10' },
  ],
};
