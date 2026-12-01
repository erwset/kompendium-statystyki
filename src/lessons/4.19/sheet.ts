/**
 * Lekcja 4.19 — ściąga. Fragmenty Pythona uruchomiono w tej postaci (Python 3, numpy 2, scipy); wydruki
 * w `note` są prawdziwe. SQL przejrzany pod składnię BigQuery. Bez C#.
 */
import type { Sheet } from '../../engine/types';

const PY_CHI = [
  'import numpy as np',
  'from scipy import stats',
  '',
  'rng = np.random.default_rng(2026)',
  'u = rng.random(10_000)',
  'koszyki = np.bincount(np.floor(u * 10).astype(int), minlength=10)',
  'wynik = stats.chisquare(koszyki)',
  'print(koszyki)',
  'print(round(wynik.statistic, 2), round(wynik.pvalue, 3))',
  'print(round(stats.chi2.isf(0.05, 9), 2))   # próg 5% dla 9 stopni swobody',
].join('\n');

const PY_TEAM = [
  'import numpy as np',
  '',
  'a, c, m = 1103515245, 12345, 2**31   # LCG z glibc',
  'stan, stany = 2026, []',
  'for _ in range(60_000):',
  '    stan = (a * stan + c) % m',
  '    stany.append(stan)',
  'stany = np.array(stany)',
  '',
  'bity = stany[:10_000] % 2                         # najniższa lampka',
  'print(1 + np.count_nonzero(np.diff(bity)))        # liczba serii',
  'strefa = stany % 6',
  'hol = np.flatnonzero(strefa == 0)',
  'print(np.bincount(np.diff(hol) - 1)[:6])          # odstępy 0–5 między wizytami w Holu',
].join('\n');

const PY_CORR = [
  'import numpy as np',
  '',
  'm, stan, u = 2**31, 2026, []',
  'for _ in range(10_000):',
  '    stan = 3 * stan % m                           # LCG 3 × stan modulo 2^31',
  '    u.append(stan / m)',
  'u = np.array(u)',
  'print(round(np.corrcoef(u[:-1], u[1:])[0, 1], 3)) # korelacja kolejnych',
  'print(round(1 / np.sqrt(len(u)), 3))              # typowy rozrzut u doskonałego',
  'print(512**3 / (4 * 2**24))                       # odstępy urodzinowe: średnio na rok',
  'print(100 * 0.05)                                 # spodziewane przekroczenia na 100 testów',
].join('\n');

const PY_RAW = [
  'import numpy as np',
  '',
  'rng = np.random.default_rng(2026)',
  'surowe = rng.bit_generator.random_raw(1_000_000)  # 64-bitowe słowa PCG64',
  "surowe.astype('<u8').tofile('liczby.bin')",
  'print(surowe.dtype, surowe.size)',
  '# potem w terminalu (PractRand): cat liczby.bin | RNG_test stdin64',
].join('\n');

const SQL_CHI = [
  '-- tabela boty: jeden wiersz = jeden bot; nr = kolejność przydziału, u = liczba z generatora (0–1)',
  'WITH liczebnosci AS (',
  '  SELECT strefa, COUNT(*) AS n',
  '  FROM `projekt.stacja.boty`',
  '  GROUP BY strefa',
  ')',
  'SELECT',
  '  SUM(POW(n - e, 2) / e) AS chi_kwadrat,',
  '  COUNT(*) - 1 AS stopnie_swobody',
  'FROM (',
  '  SELECT n, SUM(n) OVER () / COUNT(*) OVER () AS e',
  '  FROM liczebnosci',
  ');',
].join('\n');

const SQL_CORR = [
  'SELECT CORR(u, u_nastepna) AS korelacja_kolejnych',
  'FROM (',
  '  SELECT u, LEAD(u) OVER (ORDER BY nr) AS u_nastepna',
  '  FROM `projekt.stacja.boty`',
  ')',
  'WHERE u_nastepna IS NOT NULL;',
].join('\n');

const SQL_GAP = [
  '-- odstęp = ile innych przydziałów minęło między kolejnymi wizytami w Holu',
  'SELECT odstep, COUNT(*) AS ile',
  'FROM (',
  '  SELECT nr - LAG(nr) OVER (ORDER BY nr) - 1 AS odstep',
  '  FROM `projekt.stacja.boty`',
  "  WHERE strefa = 'hol'",
  ')',
  'WHERE odstep IS NOT NULL',
  'GROUP BY odstep',
  'ORDER BY odstep;',
].join('\n');

export const sheet: Sheet = {
  words: [
    { name: 'statystyka chi-kwadrat', formula: 'suma po koszykach (obserwowane − oczekiwane)² / oczekiwane', note: 'Duża: liczebności za nierówne. Bliska 0: za równe, też podejrzane.' },
    { name: 'stopnie swobody', formula: 'liczba koszyków − 1', note: 'Doskonały generator daje średnio tyle, ile stopni swobody.' },
    { name: 'liczba serii', formula: 'liczba zmian + 1', note: 'Dla dwóch równie częstych wartości doskonale średnio ok. n / 2 + 1, z typowym rozrzutem ok. pierwiastek z n / 2.' },
    { name: 'szansa odstępu u doskonałego', formula: 'szansa trafienia × (1 − szansa trafienia) do potęgi długość odstępu', note: 'Jak czekanie na pierwszy sukces (rozkład geometryczny).' },
    { name: 'korelacja kolejnych wyników', formula: 'korelacja par (liczba n, liczba n + 1)', note: 'Doskonale ok. 0 z typowym rozrzutem 1 / pierwiastek z n.' },
    { name: 'średnia liczba powtórzonych odstępów', formula: 'urodziny³ / (4 × długość roku)', note: '512³ / (4 × 2^24) = 2.' },
    { name: 'spodziewane przekroczenia', formula: 'liczba testów × próg', note: '100 testów z progiem 5%: średnio 5, nawet u doskonałego generatora.' },
  ],
  symbols: [
    { tex: '\\chi^2 = \\sum_i \\dfrac{(O_i - E_i)^2}{E_i}', words: 'O — obserwowane, E — oczekiwane w koszyku i; suma po koszykach' },
    { tex: '\\rho_1 = \\operatorname{corr}(u_n, u_{n+1})', words: 'korelacja z przesunięciem o 1: każda liczba z następną' },
    { tex: '\\lambda = \\dfrac{m^3}{4n}', words: 'średnia liczba powtórzonych odstępów: m urodzin w roku długości n' },
  ],
  english: [
    { pl: 'test generatora', en: 'randomness test (statistical test of a PRNG)' },
    { pl: 'statystyka chi-kwadrat', en: 'chi-squared statistic' },
    { pl: 'test serii', en: 'runs test' },
    { pl: 'test odstępów', en: 'gap test' },
    { pl: 'korelacja kolejnych wyników', en: 'serial correlation' },
    { pl: 'test par i trójek', en: 'serial test (overlapping tuples)' },
    { pl: 'test odstępów urodzinowych', en: 'birthday spacings test' },
    { pl: 'bateria testów', en: 'test battery / suite (TestU01: SmallCrush, Crush, BigCrush; PractRand; Dieharder)' },
  ],
  python: [
    { title: 'Chi-kwadrat równomierności (10 koszyków)', code: PY_CHI, note: 'Wydruk: liczebności koszyków od 932 do 1 077, statystyka 13,91, szansa tak dużej niezgodności u doskonałego generatora 0,125 i próg 16,92.' },
    { title: 'Generator zespołu: serie i odstępy Holu', code: PY_TEAM, note: 'Wydruk: 10 000 serii na 10 000 liczb, potem liczby odstępów 0–5 w Holu: 0, 3 352, 0, 2 157, 0, 1 453. Odstępów parzystych nie ma wcale.' },
    { title: 'Korelacja kolejnych, odstępy urodzinowe, wiele testów', code: PY_CORR, note: 'Wydruk: korelacja 0,335, typowy rozrzut 0,01, średnio 2 powtórzone odstępy na rok i 5 spodziewanych przekroczeń.' },
    { title: 'Surowe liczby dla baterii poza Pythonem', code: PY_RAW, note: 'Wydruk: typ uint64 i 1 000 000 słów. Baterie uruchamia się poza Pythonem: TestU01 to biblioteka w C, PractRand czyta liczby ze standardowego wejścia.' },
  ],
  sql: [
    { title: 'Chi-kwadrat stref z logu przydziałów', code: SQL_CHI, note: 'Wynik porównaj z progiem dla (liczba stref − 1) stopni swobody: przy 6 strefach 11,07.' },
    { title: 'Korelacja kolejnych wyników', code: SQL_CORR },
    { title: 'Odstępy między wizytami w Holu', code: SQL_GAP, note: 'U doskonałego generatora najczęstszy jest odstęp 0 (ok. 16,7% przy 6 strefach), a każdy następny rzadszy.' },
  ],
  links: [
    { label: 'Korelacja', lessonId: '1.10' },
    { label: 'Paradoks urodzin', lessonId: '2.15' },
    { label: 'Czekanie na pierwszy sukces', lessonId: '3.3' },
    { label: 'Rozkład chi-kwadrat', lessonId: '3.16' },
    { label: 'Generator-zabawka', lessonId: '4.1' },
    { label: 'Płaszczyzny LCG i RANDU', lessonId: '4.5' },
    { label: 'Słabe niskie bity', lessonId: '4.6' },
    { label: 'Mersenne Twister i przewidywalność', lessonId: '4.10' },
    { label: 'Obciążenie modulo', lessonId: '4.13' },
    { label: 'Który generator do czego', lessonId: '4.20' },
    { label: 'Chi-kwadrat dla reprezentatywności próby', lessonId: '5.23' },
    { label: 'Wartość p', lessonId: '7.2' },
    { label: 'Moc testu', lessonId: '7.3' },
    { label: 'Wiele porównań naraz', lessonId: '7.8' },
  ],
};
