/** Ściąga 9.11: wzory słowne, symbole, PL–EN, Python (numpy, scipy, statsmodels) i SQL (BigQuery). Bez C#. */
import { fmtFixed, fmtInt } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { G0, M0, MU0, P17_DENOM, PLAYER_17, SIGMA2_0, TAU2_0, confidenceOf, levelOf, refFit } from './model';

const F = refFit(G0, M0);

const FROM_SCRATCH = `import numpy as np
from scipy import stats

G, M = ${G0}, ${M0}                                   # gracze, sesji na gracza
rng = np.random.default_rng(7)
poziom = stats.norm.ppf((np.arange(G) + 0.5) / G)
poziom = poziom / poziom.std(ddof=1) * np.sqrt(1 + 4 / M)    # poziomy graczy
szum = stats.norm.ppf((np.arange(M) + 0.5) / M)
szum = szum / szum.std(ddof=1) * 2                           # szum sesji
czas = np.array([${MU0.toFixed(1)} + p + rng.permutation(szum) for p in poziom])   # wiersz = gracz

n = G * M
srednia = czas.mean()
srednie_graczy = czas.mean(axis=1)
wewnatrz = ((czas - srednie_graczy[:, None]) ** 2).sum() / (n - G)
sr_kw_miedzy = M * srednie_graczy.var(ddof=1)
miedzy = (sr_kw_miedzy - wewnatrz) / M
icc = miedzy / (miedzy + wewnatrz)
efekt_schematu = 1 + (M - 1) * icc
print(round(srednia, 2), round(wewnatrz, 2), round(miedzy, 2), round(icc, 2), round(efekt_schematu, 1), round(n / efekt_schematu))

blad_naiwny = czas.std(ddof=1) / np.sqrt(n)
blad_grupowy = np.sqrt((miedzy + wewnatrz / M) / G)
for nazwa, blad, df in (("naiwny", blad_naiwny, n - 1), ("grupowy", blad_grupowy, G - 1)):
    polowa = stats.t.ppf(0.975, df) * blad
    print(nazwa, round(blad, 4), round(srednia - polowa, 2), round(srednia + polowa, 2))

ufnosc = miedzy / (miedzy + wewnatrz / 2)     # gracz z 2 sesjami
print(round(ufnosc, 2), round(srednia + ufnosc * (21.1 - srednia), 2))`;

const T_TEST = `import numpy as np
from scipy import stats

G, M = ${G0}, ${M0}
rng = np.random.default_rng(7)
poziom = stats.norm.ppf((np.arange(G) + 0.5) / G)
poziom = poziom / poziom.std(ddof=1) * np.sqrt(1 + 4 / M)
szum = stats.norm.ppf((np.arange(M) + 0.5) / M)
szum = szum / szum.std(ddof=1) * 2
czas = np.array([${MU0.toFixed(1)} + p + rng.permutation(szum) for p in poziom])

srednie_graczy = czas.mean(axis=1)                      # ${G0} liczb zamiast ${fmtInt(G0 * M0)}
wynik = stats.ttest_1samp(srednie_graczy, 18)           # test t dla średnich graczy
przedzial = wynik.confidence_interval(0.95)
print(round(wynik.statistic, 2), round(wynik.pvalue, 3), round(przedzial.low, 2), round(przedzial.high, 2))

# naiwnie: wszystkie sesje jak niezależne
naiwny = stats.ttest_1samp(czas.ravel(), 18).confidence_interval(0.95)
print(round(naiwny.low, 2), round(naiwny.high, 2))`;

const STATSMODELS = `import pandas as pd
import statsmodels.formula.api as smf

# df: jeden wiersz = jedna sesja; kolumny: gracz, sprzet (0 słaby, 1 mocny), czas_klatki_ms
fit = smf.mixedlm("czas_klatki_ms ~ 1", df, groups=df["gracz"]).fit()
print(fit.params["Intercept"], fit.conf_int().loc["Intercept"])   # średnia ogólna i jej przedział
print(fit.cov_re.iloc[0, 0], fit.scale)                           # rozrzut między graczami i wewnątrz gracza
print(fit.random_effects)                                         # poziomy graczy (ściągnięte do średniej)

# regresja ze sprzętem: zwykłe i grupowe błędy standardowe
ols = smf.ols("czas_klatki_ms ~ sprzet", df)
zwykla = ols.fit()
grupowa = ols.fit(cov_type="cluster", cov_kwds={"groups": df["gracz"]})
print(zwykla.bse["sprzet"], grupowa.bse["sprzet"])`;

export const sheet: Sheet = {
  words: [
    { name: 'pomiar', formula: 'średnia ogólna + poziom gracza + szum sesji', note: 'Poziom gracza to przesunięcie wszystkich jego sesji (komputer, ustawienia), szum sesji to wahania od sesji do sesji.' },
    { name: 'wewnątrz gracza', formula: 'suma kwadratów odchyleń sesji od średnich ich graczy / (liczba sesji − liczba graczy)', note: `W lekcji: ${fmtInt(F.within * (F.n - F.G))} / ${fmtInt(F.n - F.G)} = ${fmtFixed(F.within, 2)}.` },
    { name: 'między graczami', formula: '(średni kwadrat między graczami − wewnątrz gracza) / sesji na gracza', note: `W lekcji: (${fmtFixed(F.msb, 2)} − ${fmtFixed(F.within, 2)}) / ${fmtInt(M0)} = ${fmtFixed(F.between, 2)}. Średni kwadrat między graczami = sesji na gracza × rozrzut średnich graczy (liczony przez liczbę graczy − 1).` },
    { name: 'korelacja wewnątrzgrupowa', formula: 'między graczami / (między graczami + wewnątrz gracza)', note: `${fmtFixed(F.between, 2)} / ${fmtFixed(F.between + F.within, 2)} = ${fmtFixed(F.icc, 2)}.` },
    { name: 'efekt schematu', formula: '1 + (sesji na gracza − 1) × korelacja wewnątrzgrupowa', note: `1 + ${fmtInt(M0 - 1)} × ${fmtFixed(F.icc, 2)} = ${fmtFixed(F.deff, 1)}.` },
    { name: 'efektywna liczebność', formula: 'liczba sesji / efekt schematu', note: `${fmtInt(F.n)} / ${fmtFixed(F.deff, 1)} = ${fmtInt(F.effN)} niezależnych sesji.` },
    { name: 'błąd grupowy średniej', formula: 'pierwiastek z ((między graczami + wewnątrz gracza / sesji na gracza) / liczba graczy)', note: `Pierwiastek z ((${fmtFixed(F.between, 2)} + ${fmtFixed(F.within, 2)} / ${fmtInt(M0)}) / ${fmtInt(G0)}) = ${fmtFixed(F.groupedSe, 3)}. Równe grupy: to samo co odchylenie średnich graczy / pierwiastek z liczby graczy.` },
    { name: 'przedział grupowy', formula: 'średnia ± mnożnik t × błąd grupowy', note: `Mnożnik t dla (liczba graczy − 1) = ${fmtInt(G0 - 1)} stopni swobody: ${fmtFixed(F.groupedMult, 3)}. Tu ${fmtFixed(F.mean, 2)} ± ${fmtFixed(F.groupedMult, 3)} × ${fmtFixed(F.groupedSe, 3)}.` },
    { name: 'ufność w średnią gracza', formula: 'między graczami / (między graczami + wewnątrz gracza / liczba sesji gracza)', note: `Gracz z ${fmtInt(PLAYER_17.sessions)} sesjami: ${fmtFixed(TAU2_0, 2)} / (${fmtFixed(TAU2_0, 2)} + ${fmtFixed(SIGMA2_0, 2)} / ${fmtInt(PLAYER_17.sessions)}) = 1/${fmtInt(P17_DENOM)}.` },
    { name: 'poziom gracza z modelu', formula: 'średnia ogólna + ufność × (średnia gracza − średnia ogólna)', note: `${fmtFixed(MU0, 1)} + 1/${fmtInt(P17_DENOM)} × (${fmtFixed(PLAYER_17.mean, 1)} − ${fmtFixed(MU0, 1)}) = ${fmtFixed(levelOf(MU0, confidenceOf(TAU2_0, SIGMA2_0, PLAYER_17.sessions), PLAYER_17.mean), 2)}. Model ściąga średnią w stronę średniej ogólnej tym mocniej, im mniej sesji ma gracz.` },
  ],
  symbols: [
    { tex: 'y_{ij} = \\mu + u_j + e_{ij}', words: 'pomiar i-tej sesji gracza j = średnia ogólna μ + poziom gracza uⱼ + szum sesji eᵢⱼ' },
    { tex: 'u_j \\sim N(0, \\tau^2),\\quad e_{ij} \\sim N(0, \\sigma^2)', words: 'poziom gracza ma rozkład normalny o średniej 0 i wariancji τ² (między graczami), szum sesji o wariancji σ² (wewnątrz gracza)' },
    { tex: '\\mathrm{SE}(\\hat\\mu) = \\sqrt{(\\tau^2 + \\sigma^2/m)/G}', words: 'błąd grupowy średniej: m — sesji na gracza, G — liczba graczy' },
    { tex: '\\hat u_j = \\frac{\\tau^2}{\\tau^2 + \\sigma^2/n_j}\\,(\\bar y_j - \\hat\\mu)', words: 'poziom gracza j z modelu = ufność × (średnia gracza − średnia ogólna); nⱼ — liczba sesji gracza j' },
  ],
  english: [
    { pl: 'model wielopoziomowy', en: 'multilevel (mixed-effects, hierarchical) model' },
    { pl: 'losowy poziom grupy', en: 'random intercept' },
    { pl: 'błąd standardowy grupowy', en: 'cluster-robust standard error' },
    { pl: 'korelacja wewnątrzgrupowa', en: 'intraclass correlation (ICC)' },
    { pl: 'efekt schematu', en: 'design effect' },
    { pl: 'efektywna liczebność', en: 'effective sample size' },
    { pl: 'częściowe łączenie', en: 'partial pooling' },
    { pl: 'ściąganie do średniej', en: 'shrinkage' },
  ],
  python: [
    {
      title: 'Rozkład rozrzutu i przedział grupowy od zera (numpy, scipy)',
      code: FROM_SCRATCH,
      note: 'Wydruk: `17.7 4.0 1.0 0.2 6.8 88`, potem `naiwny 0.0908 17.52 17.88`, `grupowy 0.238 17.2 18.2` i `0.33 18.83`. Kolumny pierwszej linii: średnia, wewnątrz, między, korelacja, efekt schematu, efektywna liczebność.',
    },
    {
      title: 'Szybki sprawdzian przy równych grupach: test t na średnich graczy',
      code: T_TEST,
      note: `Wydruk: \`-1.26 0.223 17.2 18.2\` (statystyka t, wartość p, przedział) i \`17.52 17.88\` (przedział naiwny). Przy równej liczbie sesji przedział z ${fmtInt(G0)} średnich graczy to dokładnie przedział grupowy.`,
    },
    {
      title: 'Model wielopoziomowy i błędy grupowe w statsmodels',
      code: STATSMODELS,
      note: 'Wymaga pakietu statsmodels (nie ma go w numpy ani scipy); ten fragment wymaga też tabeli `df` z kolumnami gracz, sprzet i czas_klatki_ms. `mixedlm` szacuje rozrzuty metodą REML, która przy równych grupach daje te same wartości co rachunek z analizy wariancji, jeśli rozrzut między graczami jest dodatni.',
    },
  ],
  sql: [
    {
      title: 'Przedział grupowy: najpierw średnie graczy',
      code: "WITH g AS (\n  SELECT\n    uzytkownik,\n    AVG(sredni_czas_klatki_ms) AS sr,\n    COUNT(*) AS n,                               -- sesje gracza\n    VAR_SAMP(sredni_czas_klatki_ms) AS war\n  FROM `projekt.stacja.sesje`\n  WHERE build = '1.6'\n  GROUP BY uzytkownik\n)\nSELECT\n  AVG(sr) AS srednia_graczy_ms,\n  STDDEV_SAMP(sr) / SQRT(COUNT(*)) AS blad_grupowy,   -- COUNT(*) liczy graczy, bo wiersz = gracz\n  AVG(war) AS wewnatrz,\n  VAR_SAMP(sr) - AVG(war / n) AS miedzy\nFROM g;",
      note: 'Rachunek jak w lekcji przy równych grupach: błąd = odchylenie średnich graczy / pierwiastek z liczby graczy, a `miedzy` = rozrzut średnich graczy − średnia z (wewnątrz / sesji). `VAR_SAMP` dla gracza z jedną sesją daje NULL, więc taki gracz wypada z `wewnatrz` i z odejmowanej części `miedzy`, ale zostaje w `srednia_graczy_ms` i w `blad_grupowy`. Przedział = średnia ± mnożnik t × błąd, a mnożnik t dla liczby graczy − 1 stopni swobody weź z Pythona (`scipy.stats.t.ppf(0.975, G - 1)`), bo BigQuery go nie ma.',
    },
    {
      title: 'Dla porównania: błąd naiwny z sesji',
      code: "SELECT\n  AVG(sredni_czas_klatki_ms) AS srednia_ms,\n  STDDEV_SAMP(sredni_czas_klatki_ms) / SQRT(COUNT(*)) AS blad_naiwny,\n  COUNT(*) AS sesje,\n  COUNT(DISTINCT uzytkownik) AS gracze\nFROM `projekt.stacja.sesje`\nWHERE build = '1.6';",
      note: 'Każdy wiersz to sesja, więc `COUNT(*)` liczy sesje, a graczy liczy `COUNT(DISTINCT uzytkownik)`. Ten błąd udaje, że wszystkie sesje są niezależne.',
    },
  ],
  links: [
    { label: 'Próbkowanie grupowe, korelacja wewnątrzgrupowa i efekt schematu', lessonId: '5.8' },
    { label: 'Przedział ufności', lessonId: '6.5' },
    { label: 'Bootstrap grupowy', lessonId: '6.9' },
    { label: 'Analiza wariancji', lessonId: '8.D1' },
    { label: 'Niepewność w regresji', lessonId: '9.3' },
    { label: 'Regresja do średniej', lessonId: '9.7' },
    { label: 'Regresja Poissona i GLM', lessonId: '9.9' },
    { label: 'Pseudoreplikacja', lessonId: '12.1' },
    { label: 'Ranking małych grup i ściąganie do średniej', lessonId: '14.9' },
  ],
};
