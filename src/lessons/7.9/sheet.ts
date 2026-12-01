/**
 * Lekcja 7.9 — ściąga. Python uruchomiony w tej postaci (numpy, pandas 2.2, scipy 1.18); wydruki w `note`.
 * SQL przejrzany pod składnię BigQuery.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { ALPHA, ANCHOR_RATES, NH, NM, NW, PATHS, bonferroni, independentChance, reportPaths } from './model';

export const sheet: Sheet = {
  words: [
    { name: 'liczba ścieżek', formula: 'liczba opcji miary × liczba opcji podgrupy × liczba opcji okna × …', note: `Przykład z lekcji: ${fmtInt(NM)} × ${fmtInt(NH)} × ${fmtInt(NW)} = ${fmtInt(PATHS)}; ze strefami (cała Stacja + sześć stref): ${fmtInt(reportPaths())}.` },
    { name: 'szansa choć jednego „odkrycia” przy zerowym efekcie', formula: `najwyżej 1 − ${fmtNum(1 - ALPHA)} do potęgi liczby ścieżek`, note: `Równość tylko dla niezależnych ścieżek (${fmtInt(PATHS)} ścieżek: ${fmtPct(independentChance(PATHS), 1)}). Ścieżki z tych samych sesji dają mniej, ale wciąż dużo: w symulacji lekcji ok. ${fmtPct(ANCHOR_RATES[3].rate)}.` },
    { name: 'próg Bonferroniego na wszystkie możliwe ścieżki', formula: `${fmtNum(ALPHA)} / liczba ścieżek`, note: `${fmtNum(ALPHA)} / ${fmtInt(PATHS)} = ${fmtFixed(bonferroni(PATHS), 5)}. Liczą się ścieżki, które mogły trafić do raportu, nie tylko ta, która trafiła.` },
  ],
  symbols: [
    { tex: 'k = \\prod_i m_i', words: 'liczba ścieżek to iloczyn liczby opcji w każdym wyborze' },
    { tex: 'P(\\min p < \\alpha \\mid H_0)', words: 'szansa, że najmniejsza z wartości p spadnie pod próg, gdy efektu nie ma' },
  ],
  english: [
    { pl: 'ogród rozwidlających się ścieżek', en: 'garden of forking paths' },
    { pl: 'łowienie wartości p', en: 'p-hacking' },
    { pl: 'plan analizy ustalony z góry', en: 'pre-registration (pre-registered analysis plan)' },
    { pl: 'analiza eksploracyjna', en: 'exploratory analysis' },
    { pl: 'analiza potwierdzająca', en: 'confirmatory analysis' },
    { pl: 'dane odłożone do sprawdzenia', en: 'holdout data' },
  ],
  python: [
    {
      title: 'Ile ścieżek daje kilka wyborów',
      code: String.raw`import itertools

miary = ['mean', 'median', 'p95', 'p99']
sprzet = ['wszystkie', 'slaby', 'sredni', 'mocny']
okna = ['tydzien', 'robocze', 'weekend']
strefy = ['stacja', 'hol', 'galeria', 'warsztat', 'taras', 'tunel', 'arena']

sciezki = list(itertools.product(miary, sprzet, okna, strefy))
print(len(sciezki))
print(round(1 - 0.95 ** 48, 3), round(1 - 0.95 ** len(sciezki), 6))
print(0.05 / len(sciezki))`,
      note: 'Wydruk (po polsku): 336; 0,915 i 1,0 (przy 336 niezależnych ścieżkach „odkrycie” byłoby praktycznie pewne); próg Bonferroniego 0,000149.',
    },
    {
      title: '200 tygodni bez efektu, 48 ścieżek w każdym',
      code: String.raw`import itertools
import numpy as np
import pandas as pd
from scipy import stats

rng = np.random.default_rng(7)
POZIOM = np.array([25.0, 20.0, 16.0])          # słaby, średni, mocny
UDZIAL = [0.25, 0.45, 0.30]
RYTM = np.array([1, 1, 1, 1, 1.2, 1.6, 1.5])   # poniedziałek … niedziela
MIARY = {'mean': np.mean, 'median': np.median,
         'p95': lambda x, axis: np.percentile(x, 95, axis=axis),
         'wolne': lambda x, axis: np.mean(x > 25, axis=axis)}

def tydzien(n=120):                            # build nic nie zmienia
    sprzet = rng.choice(3, 2 * n, p=UDZIAL)
    dzien = rng.choice(7, 2 * n, p=RYTM / RYTM.sum())
    return pd.DataFrame({'build': ['1.4'] * n + ['1.5'] * n, 'sprzet': sprzet,
                         'weekend': dzien >= 5,
                         'czas_ms': POZIOM[sprzet] + rng.normal(0, 2, 2 * n)})

def sciezki(df):                               # 4 × 4 × 3 = 48 ścieżek
    for miara, sprz, okno in itertools.product(MIARY, ['wszystkie', 0, 1, 2],
                                               ['tydzien', 'robocze', 'weekend']):
        d = df if sprz == 'wszystkie' else df[df.sprzet == sprz]
        if okno != 'tydzien':
            d = d[d.weekend == (okno == 'weekend')]
        yield miara, d[d.build == '1.4'].czas_ms.to_numpy(), d[d.build == '1.5'].czas_ms.to_numpy()

def p_sciezki(miara, przed, po):
    f = MIARY[miara]
    def roznica(a, b, axis):
        return f(b, axis=axis) - f(a, axis=axis)
    return stats.permutation_test((przed, po), roznica, n_resamples=99,
                                  vectorized=True, rng=rng).pvalue

min_p = np.array([min(p_sciezki(*s) for s in sciezki(tydzien())) for _ in range(200)])
print(np.mean(min_p < 0.05))`,
      note: 'Wydruk (po polsku): 0,6 — w 60% tygodni bez efektu któraś ścieżka dała p < 0,05 (w tym losowaniu; liczy ok. 40 s). scipy tasuje każdą ścieżkę osobno i liczy p dwustronne jako 2 × mniejsza strona, więc liczby różnią się trochę od lekcji.',
    },
    {
      title: 'Plan zapisany w repozytorium i pilnowany asercją',
      code: String.raw`PLAN = {'metryka': 'mean', 'sprzet': 'wszystkie', 'okno': 'tydzien',
        'strefa': 'arena', 'test': 'permutacyjny, dwustronny', 'prog': 0.05}

def raport(wynik):
    klucz = (wynik['metryka'], wynik['sprzet'], wynik['okno'])
    assert klucz == (PLAN['metryka'], PLAN['sprzet'], PLAN['okno']), \
        'Wynik spoza planu: oznacz jako eksploracyjny i sprawdź na nowym tygodniu'
    return f"{wynik['metryka']}: p = {wynik['p']:.3f}"

print(raport({'metryka': 'mean', 'sprzet': 'wszystkie', 'okno': 'tydzien', 'p': 0.473}))
raport({'metryka': 'p95', 'sprzet': 'slaby', 'okno': 'weekend', 'p': 0.030})`,
      note: 'Wydruk (po polsku): mean: p = 0,473; drugie wywołanie kończy się błędem AssertionError — ścieżki spoza planu nie da się po cichu wpisać do raportu.',
    },
  ],
  sql: [
    {
      title: 'Cały ogród jedną kwerendą',
      code: `-- to jest 24 analizy, nie jedna: (1 + 3 + 2 + 6) podgrup × 2 miary
WITH s AS (
  SELECT
    build,
    klasa_sprzetu,  -- 0 słaby, 1 średni, 2 mocny
    sesja_id,
    sredni_czas_klatki_ms,
    EXTRACT(DAYOFWEEK FROM dzien) IN (1, 7) AS weekend  -- niedziela = 1, sobota = 7
  FROM \`projekt.stacja.sesje\`
  WHERE strefa = 'arena' AND build IN ('1.4', '1.5')
)
SELECT
  build, klasa_sprzetu, weekend,
  COUNT(DISTINCT sesja_id) AS sesje,
  AVG(sredni_czas_klatki_ms) AS srednia_ms,
  APPROX_QUANTILES(sredni_czas_klatki_ms, 100)[OFFSET(95)] AS p95_ms
FROM s
GROUP BY GROUPING SETS ((build), (build, klasa_sprzetu), (build, weekend), (build, klasa_sprzetu, weekend))
ORDER BY klasa_sprzetu, weekend, build;`,
      note: 'Wiersz = sesja. NULL w kolumnie klasa_sprzetu albo weekend znaczy „wszystkie”. Tak tanio powstaje ogród: każda para wierszy „przed” i „po” to osobna ścieżka.',
    },
  ],
  links: [
    { label: 'Jednostronnie czy dwustronnie', lessonId: '7.4' },
    { label: 'Wiele porównań naraz', lessonId: '7.8' },
    { label: 'Podglądanie wyników', lessonId: '7.10' },
    { label: 'Zmienne kategoryczne i interakcje', lessonId: '9.6' },
    { label: 'Sprawdziany wiarygodności', lessonId: '11.14' },
    { label: 'Jak pisać wniosek', lessonId: '11.17' },
    { label: 'Plan analizy przed spojrzeniem w dane', lessonId: '13.2' },
  ],
};
