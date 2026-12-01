/**
 * Lekcja 7.14 — ściąga. Fragmenty Pythona uruchomione w tej postaci (numpy 2.2, scipy 1.18, pandas 2.2); `note` = prawdziwy wydruk.
 * SQL przejrzany pod składnię BigQuery (lokalnie nie da się go uruchomić). Nazwy kolumn jak w karcie autora (§7).
 */
import { fmtInt, fmtNum } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { SECOND, SMALL_EXPECTED, expectedCrashes } from './model';

const ALL = 2 * SECOND.perGroup, CR = SECOND.crashesBefore + SECOND.crashesAfter;

export const sheet: Sheet = {
  words: [
    { name: 'drzewo wyboru testu', formula: 'typ danych → co chcemy wiedzieć → grupy i pary → miara i kształt → jednostka → karta testu → zagrożenia przed/po (lekcja 11.4)', note: 'Lista kontrolna: każde pytanie ma sens dopiero po poprzednim.' },
    {
      name: 'oczekiwana liczba awarii w grupie', formula: 'wszystkie awarie × sesje w grupie / wszystkie sesje',
      note: `Poniżej ${fmtInt(SMALL_EXPECTED)}: małe liczby, test dokładny (8.B12). Przykład: ${fmtInt(CR)} × ${fmtInt(SECOND.perGroup)} / ${fmtInt(ALL)} = ${fmtNum(expectedCrashes(CR, SECOND.perGroup, ALL), 1)}.`,
    },
  ],
  symbols: [
    { tex: '\\text{8.B3: } H_0\\colon \\mu_{\\text{po}} = \\mu_{\\text{przed}}', words: 'średni czas klatki po jest taki sam jak przed' },
    { tex: '\\text{8.B5: } H_0\\colon P(X_{\\text{po}} > X_{\\text{przed}}) = 1/2', words: 'losowa sesja po ma dłuższy czas klatki niż losowa sesja przed z szansą jedna druga' },
    { tex: '\\text{8.B8: } H_0\\colon F_{\\text{po}} = F_{\\text{przed}}', words: 'cały rozkład po jest taki sam jak przed (te same schodki dystrybuanty)' },
    { tex: '\\text{8.B10, 8.B12: } H_0\\colon p_{\\text{po}} = p_{\\text{przed}}', words: 'odsetek awarii po jest taki sam jak przed' },
    { tex: '\\text{8.C1: } H_0\\colon \\mu_{\\text{po} - \\text{przed}} = 0', words: 'średnia zmiana w obrębie jednostki (sektora) wynosi zero' },
    { tex: '\\text{8.D1: } H_0\\colon \\mu_1 = \\mu_2 = \\mu_3', words: 'wszystkie trzy grupy mają tę samą średnią' },
  ],
  english: [
    { pl: 'test parametryczny', en: 'parametric test' },
    { pl: 'test nieparametryczny', en: 'nonparametric test' },
    { pl: 'dane sparowane', en: 'paired data' },
    { pl: 'grupy niezależne', en: 'independent samples' },
    { pl: 'drzewo wyboru testu', en: 'statistical test decision tree' },
  ],
  python: [
    {
      title: 'Dwie grupy liczb: 8.B3, 8.B5, 8.B8 na tych samych danych',
      code: `import numpy as np
from scipy import stats

rng = np.random.default_rng(5)
przed = rng.normal(20, 3.9, 300)   # średnie czasy klatki sesji [ms]
po = rng.normal(20, 6.2, 250)
print(round(stats.ttest_ind(po, przed, equal_var=False).pvalue, 3))  # 8.B3 Welch
print(round(stats.mannwhitneyu(po, przed).pvalue, 3))                # 8.B5
print(round(stats.ks_2samp(po, przed).pvalue, 3))                    # 8.B8`,
      note: 'Wydruk: `0.631`, `0.365`, `0.003`. Średnie są równe (20 ms), różni się tylko rozrzut: średnia (8.B3) i „zwykle większe” (8.B5) różnicy nie widzą, cały rozkład (8.B8) widzi.',
    },
    {
      title: 'Odsetki i pary: 8.B10, 8.B12, 8.C1',
      code: `import numpy as np
from scipy import stats

# 8.B10: dwa odsetki (z ze wspólnym odsetkiem)
awarie, sesje = np.array([900, 820]), np.array([6000, 6000])
p = awarie.sum() / sesje.sum()
z = (awarie[1] / sesje[1] - awarie[0] / sesje[0]) / np.sqrt(p * (1 - p) * (1 / sesje[0] + 1 / sesje[1]))
print(round(z, 2), round(2 * stats.norm.sf(abs(z)), 3))
# 8.B12: Fisher, 3 z 12 przed, 0 z 12 po
print(round(stats.fisher_exact([[3, 9], [0, 12]]).pvalue, 3))
# 8.C1: te same sektory przed i po
przed = np.array([21.0, 19.5, 24.2, 18.1, 22.7, 20.3])
po = np.array([20.1, 19.0, 23.0, 17.9, 21.5, 19.8])
print(round(stats.ttest_rel(po, przed).pvalue, 4))`,
      note: 'Wydruk: `-2.08 0.037`, `0.217`, `0.0067`. To samo co 8.B10 liczy statsmodels.stats.proportion.proportions_ztest.',
    },
    {
      title: 'Trzy grupy i znane udziały: 8.D1, 8.E1',
      code: `import numpy as np
from scipy import stats

rng = np.random.default_rng(7)
slaby, sredni, mocny = rng.normal(25, 2, 200), rng.normal(20, 2, 200), rng.normal(16, 2, 200)
print(stats.f_oneway(slaby, sredni, mocny).pvalue < 0.001)   # 8.D1
# 8.E1: starty w sześciu strefach kontra znane udziały Stacji
starty = np.array([130, 95, 80, 60, 75, 60])
udzialy = np.array([0.25, 0.2, 0.15, 0.15, 0.15, 0.1])
print(round(stats.chisquare(starty, udzialy * starty.sum()).pvalue, 3))`,
      note: 'Wydruk: `True`, `0.328`. Czas do porzucenia gry (8.I2): logrank_test z biblioteki lifelines (spoza scipy).',
    },
    {
      title: 'Najpierw jednostka: próbki → sesje, potem 8.B1',
      code: `import numpy as np
import pandas as pd
from scipy import stats

rng = np.random.default_rng(7)
poziom = rng.normal(20, 3.9, 24)                      # 12 + 12 sesji
klatki = pd.DataFrame({
    'sesja_id': np.repeat(np.arange(24), 50),
    'build': np.repeat(['1.4'] * 12 + ['1.5'] * 12, 50),
    'czas_klatki_ms': np.repeat(poziom, 50) + rng.normal(0, 4, 1200),
})
sesje = klatki.groupby(['sesja_id', 'build'])['czas_klatki_ms'].mean().reset_index()
a = sesje.loc[sesje.build == '1.4', 'czas_klatki_ms']
b = sesje.loc[sesje.build == '1.5', 'czas_klatki_ms']
wynik = stats.permutation_test((b, a), lambda x, y: x.mean() - y.mean(),
                               n_resamples=10_000, random_state=7)
print(len(klatki), len(sesje), round(wynik.pvalue, 3))   # 8.B1 na sesjach`,
      note: 'Wydruk: `1200 24 0.141`. Tasujemy 24 sesje, nie 1200 próbek.',
    },
  ],
  sql: [
    {
      title: 'Dwie liczby, które drzewo każe porównać',
      code: "SELECT s.build,\n  COUNT(*) AS probki,\n  COUNT(DISTINCT k.sesja_id) AS sesje\nFROM `projekt.stacja.klatki` AS k\nJOIN `projekt.stacja.sesje` AS s USING (sesja_id)\nWHERE k.strefa = 'arena'\nGROUP BY s.build;",
      note: 'Gdy próbek jest dużo więcej niż sesji, jednostką jest sesja: test liczy się na tabeli z następnego zapytania.',
    },
    {
      title: 'Agregacja do sesji przed eksportem do testu',
      code: "SELECT k.sesja_id, s.build, AVG(k.czas_klatki_ms) AS sredni_czas_klatki_ms\nFROM `projekt.stacja.klatki` AS k\nJOIN `projekt.stacja.sesje` AS s USING (sesja_id)\nWHERE k.strefa = 'arena'\nGROUP BY k.sesja_id, s.build;",
      note: 'Jeden wiersz = jedna sesja.',
    },
    {
      title: 'Agregacja do gracza, gdy gracze mają wiele sesji',
      code: "SELECT uzytkownik, build,\n  COUNT(DISTINCT sesja_id) AS sesje,\n  AVG(sredni_czas_klatki_ms) AS sredni_czas_klatki_ms\nFROM `projekt.stacja.sesje`\nWHERE strefa = 'arena'\nGROUP BY uzytkownik, build;",
      note: 'Sesja to nie gracz: przy wielu sesjach tych samych graczy jednostką jest gracz.',
    },
  ],
  links: [
    { label: 'Rodzaje danych', lessonId: '0.2' },
    { label: 'Co jest jednym wierszem', lessonId: '0.3' },
    { label: 'Ogród rozwidlających się ścieżek', lessonId: '7.9' },
    { label: 'Założenia i ich sprawdzanie', lessonId: '7.11' },
    { label: 'Pary kontra grupy', lessonId: '8.C0' },
    { label: 'Test t Welcha', lessonId: '8.B3' },
    { label: 'Testy normalności: czego nie mówią', lessonId: '8.E4' },
    { label: 'Lista zagrożeń porównania przed/po', lessonId: '11.4' },
  ],
};
