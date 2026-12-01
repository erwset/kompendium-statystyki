/**
 * Lekcja 3.13 — ściąga: wzory słowne, symbole, PL–EN, Python i SQL (BigQuery), odnośniki. Bez C#.
 * Python uruchomiony w tej postaci (scipy, numpy, matplotlib); wydruki losowania (numpy, ziarno 1) wpisane po uruchomieniu.
 * SQL przejrzany pod składnię BigQuery (lokalnie nieuruchamialny); tabele `projekt.stacja.zdarzenia` (typ = 'interakcja') i `sesje`.
 */
import { fmtNum } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { ALPHA, MIN } from './model';

const a = String(ALPHA);
const m = String(MIN);
const alphaText = fmtNum(ALPHA, 2);

const PY_THEORY = `from scipy import stats

alfa, minimum = ${a}, ${m}
pareto = stats.pareto(b=alfa, scale=minimum)   # b = wykładnik ogona, scale = minimum
print(round(pareto.sf(200), 4))                # odsetek powyżej 200
print(round(pareto.mean(), 1))                 # średnia (tylko gdy wykładnik > 1)
print(round(pareto.median(), 2))               # mediana
print(round(0.01 ** (1 - 1 / alfa), 3))        # udział najaktywniejszego 1%`;

const PY_DATA = `import numpy as np

rng = np.random.default_rng(1)
x = ${m} * (1 - rng.random(1000)) ** (-1 / ${a})      # 1 000 użytkowników, wykładnik ${alphaText}
s = np.sort(x)[::-1]                               # od najaktywniejszego
udzial = s[: len(s) // 100].sum() / s.sum()        # udział najaktywniejszego 1%
alfa_dane = len(x) / np.log(x / ${m}).sum()          # wykładnik z danych
print(round(udzial, 3), round(alfa_dane, 3))`;

const PY_PLOT = `import matplotlib.pyplot as plt

xs = np.sort(x)
plt.loglog(xs, 1 - np.arange(len(xs)) / len(xs), ".")   # odsetek co najmniej x, obie osie logarytmiczne
plt.xlabel("aktywność")
plt.ylabel("odsetek użytkowników")`;

const SQL_ACTIVITY = `WITH aktywnosc AS (
  SELECT s.uzytkownik, COUNT(*) AS n
  FROM \`projekt.stacja.zdarzenia\` AS z
  JOIN \`projekt.stacja.sesje\` AS s USING (sesja_id)
  WHERE z.typ = 'interakcja'
    AND z.czas >= TIMESTAMP('2026-03-02') AND z.czas < TIMESTAMP('2026-03-09')
  GROUP BY s.uzytkownik
)`;

export const sheet: Sheet = {
  words: [
    { name: 'odsetek powyżej x', formula: '(minimum / x) do potęgi wykładnik', note: 'To samo co szansa, że użytkownik ma aktywność większą niż x.' },
    { name: 'udział najaktywniejszego ułamka', formula: 'ułamek do potęgi (1 − 1 / wykładnik)', note: 'Wzór dla wykładnika większego niż 1; to wartość dla bardzo wielu użytkowników, w małej grupie udział wychodzi zwykle niższy. Klasyczna krzywa Lorenza zaczyna od najmniej aktywnych; krzywa z lekcji zaczyna od najaktywniejszych (ta sama informacja, obrócona).' },
    { name: 'średnia', formula: 'wykładnik × minimum / (wykładnik − 1)', note: 'Tylko gdy wykładnik jest większy niż 1; odchylenie standardowe istnieje dopiero przy wykładniku większym niż 2.' },
    { name: 'mediana', formula: 'minimum × 2 do potęgi (1 / wykładnik)' },
    { name: 'wykładnik z danych', formula: 'liczba użytkowników / suma ln(aktywność / minimum)', note: 'ln to logarytm naturalny; liczymy tylko użytkowników z aktywnością co najmniej równą minimum. Wzór Hilla.' },
    { name: 'wykładnik ogona (mechanizm)', formula: '1 / (tempo wzrostu × średni staż)', note: 'Wzrost mnożony przez czas trwania bez pamięci daje prawo potęgowe.' },
  ],
  symbols: [
    { tex: 'X \\sim \\mathrm{Pareto}(\\alpha, x_m)', words: 'aktywność X ma rozkład Pareto z wykładnikiem ogona alfa i minimum x_m' },
    { tex: 'P(X > x) = (x_m / x)^{\\alpha}', words: 'szansa, że aktywność przekroczy x, to minimum podzielone przez x, podniesione do potęgi wykładnik' },
    { tex: '\\hat\\alpha = n / \\sum \\ln(x_i / x_m)', words: 'oszacowanie wykładnika z danych (daszek oznacza „oszacowanie”): liczba użytkowników podzielona przez sumę logarytmów' },
  ],
  english: [
    { pl: 'rozkład Pareto', en: 'Pareto distribution' },
    { pl: 'prawo potęgowe', en: 'power law' },
    { pl: 'wykładnik ogona', en: 'tail index (shape)' },
    { pl: 'krzywa Lorenza', en: 'Lorenz curve' },
    { pl: 'udział czołówki', en: 'top share' },
    { pl: 'wzór Hilla', en: 'Hill estimator' },
  ],
  python: [
    { title: 'Rozkład Pareto: odsetek powyżej x, średnia, mediana, udział czołówki', code: PY_THEORY, note: 'Wydruk: odsetek powyżej 200 to 0,0692; średnia 145,0; mediana 36,35; udział czołówki 0,53.' },
    { title: 'Udział czołówki i wykładnik z danych', code: PY_DATA, note: 'Wydruk przy ziarnie 1: udział czołówki 0,356, wykładnik z danych 1,141. Przy innym ziarnie wyjdą inne liczby.' },
    { title: 'Wykres log–log: prosta oznacza prawo potęgowe', code: PY_PLOT, note: 'Wymaga danych `x` z poprzedniego fragmentu; punkty układają się w prostą.' },
  ],
  sql: [
    { title: 'Aktywność na użytkownika w tygodniu', code: `${SQL_ACTIVITY}\nSELECT uzytkownik, n FROM aktywnosc ORDER BY n DESC;`, note: 'Jedna sesja to nie jeden użytkownik: liczymy zdarzenia po użytkowniku.' },
    {
      title: 'Udział najaktywniejszego 1% w ruchu',
      code: `${SQL_ACTIVITY},\npercentyle AS (\n  SELECT n, NTILE(100) OVER (ORDER BY n DESC) AS centyl\n  FROM aktywnosc\n)\nSELECT SAFE_DIVIDE(SUM(IF(centyl = 1, n, 0)), SUM(n)) AS udzial_czolowki\nFROM percentyle;`,
      note: 'NTILE dzieli użytkowników na sto grup po kolei; przy mniej niż stu użytkownikach część grup jest pusta.',
    },
    {
      title: 'Wykładnik z danych',
      code: `${SQL_ACTIVITY}\nSELECT SAFE_DIVIDE(COUNT(*), SUM(LN(n / ${m}))) AS wykladnik\nFROM aktywnosc\nWHERE n >= ${m};`,
      note: `Minimum ${m} interakcji; SAFE_DIVIDE zwraca NULL, gdy suma logarytmów wynosi zero.`,
    },
  ],
  links: [
    { label: 'Prawo wielkich liczb i jego granice', lessonId: '2.14' },
    { label: 'Rozkład wykładniczy', lessonId: '3.10' },
    { label: 'Rozkład logarytmiczno-normalny', lessonId: '3.12' },
    { label: 'Mieszanki', lessonId: '3.17' },
    { label: 'Mapa pokrewieństw', lessonId: '3.19' },
    { label: 'Przekształcenia', lessonId: '3.20' },
    { label: 'Skala liniowa i logarytmiczna', lessonId: '0.5' },
    { label: 'Jakość danych', lessonId: '12.11' },
  ],
};
