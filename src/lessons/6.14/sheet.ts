/**
 * Lekcja 6.14 — ściąga. Fragmenty Pythona uruchomione (numpy, scipy); wydruki w `note` pochodzą z tych uruchomień.
 * SQL: BigQuery, tabela `sesje` jak w ustaleniach spójności kompendium.
 */
import { fmtFixed, fmtInt } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { COV, LEVEL, N, Z95, kOf, minPosN } from './model';
import { f3 } from './scene';

const MIN59 = minPosN();
const kList = [N, 100].map((n) => `${fmtInt(n)} sesji → ${f3(kOf(n))}`).join(', ');
const p = fmtFixed(COV, 2);
const q = fmtFixed(1 - LEVEL, 2);

export const sheet: Sheet = {
  words: [
    { name: 'górna granica dla średniej (przedział ufności)', formula: 'średnia + mnożnik t (jednostronny) × odchylenie / pierwiastek z liczebności', note: 'Mówi o średniej, nie o sesjach.' },
    { name: 'granica dla następnej sesji (przedział predykcji)', formula: 'średnia + mnożnik t (jednostronny) × odchylenie × pierwiastek z (1 + 1 / liczebność)', note: 'Pod pierwiastkiem: rozrzut samej sesji (1) plus niepewność średniej (1 / liczebność). Gdy próba rośnie, granica nie schodzi poniżej szacunku p95.' },
    { name: 'szacunek p95 dla dzwonu', formula: `średnia + ${f3(Z95)} × odchylenie`, note: 'Bez zapasu na niepewność: w ok. połowie prób wychodzi za niski. Tylko dla danych w kształcie dzwonu.' },
    { name: `granica dla ${fmtInt(COV * 100)}% sesji z ufnością ${fmtInt(LEVEL * 100)}% (przedział tolerancji, dzwon)`, formula: 'średnia + k × odchylenie', note: `k bierzemy z tabeli albo z Pythona: ${kList}, przy bardzo wielu sesjach ${f3(Z95)}.` },
    { name: 'najmniejsza liczba sesji dla granicy z pozycji', formula: `najmniejsza liczba sesji, przy której ${p} do potęgi liczby sesji ≤ ${q}`, note: `Dla ${fmtInt(COV * 100)}% sesji i ufności ${fmtInt(LEVEL * 100)}%: ${fmtInt(MIN59)} sesji, granicą jest wtedy największy pomiar.` },
    { name: 'granica z pozycji (bez dzwonu)', formula: 'pomiar o numerze r (od najmniejszego), gdzie r to najmniejszy numer z szansą „pod prawdziwym percentylem leży mniej pomiarów niż r” nie mniejszą niż ufność', note: 'Szansa z rozkładu dwumianowego (lekcja 6.7). Działa dla każdego kształtu danych.' },
  ],
  symbols: [
    { tex: '\\bar{x} + t_{0{,}95;\\,n-1} \\cdot s/\\sqrt{n}', words: 'średnia z próby + mnożnik t (jednostronny, liczba sesji − 1 stopni swobody) × odchylenie z próby / pierwiastek z liczebności' },
    { tex: '\\bar{x} + t_{0{,}95;\\,n-1} \\cdot s \\cdot \\sqrt{1 + 1/n}', words: 'średnia z próby + mnożnik t × odchylenie z próby × pierwiastek z (1 + 1 / liczebność)' },
    { tex: '\\bar{x} + k \\cdot s', words: 'średnia z próby + k × odchylenie z próby; k to taki mnożnik, przy którym w 95 próbach na 100 granica leży nad prawdziwym p95' },
    { tex: 'x_{(n)}', words: 'największy pomiar w próbie, gdzie n to liczba sesji (statystyka pozycyjna, lekcja 6.7)' },
  ],
  english: [
    { pl: 'przedział ufności', en: 'confidence interval' },
    { pl: 'przedział predykcji', en: 'prediction interval' },
    { pl: 'przedział tolerancji', en: 'tolerance interval' },
    { pl: 'granica tolerancji', en: 'tolerance bound / upper tolerance limit' },
    { pl: 'odsetek sesji pod granicą (pokrycie populacji)', en: 'coverage (proportion) of the population' },
    { pl: 'przedział jednostronny', en: 'one-sided interval' },
    { pl: 'granica tolerancji z pozycji', en: 'distribution-free (nonparametric) tolerance bound' },
    { pl: 'mnożnik k', en: 'tolerance factor (k-factor)' },
  ],
  python: [
    {
      title: 'Granice ufności i predykcji dla próby',
      code: 'import numpy as np\nfrom scipy import stats\n\nrng = np.random.default_rng(14)\nx = rng.normal(16, 2, 40)  # 40 sesji mocnego sprzętu (symulacja)\nn, m, s = len(x), x.mean(), x.std(ddof=1)\n\nt = stats.t.ppf(0.95, n - 1)  # mnożnik t, jednostronny\nufnosc = m + t * s / np.sqrt(n)\npredykcja = m + t * s * np.sqrt(1 + 1 / n)\nprint(round(m, 2), round(s, 2), round(t, 3))\nprint(round(ufnosc, 2), round(predykcja, 2))',
      note: 'Wydruk: `16.06 2.32 1.685`, potem `16.68 20.02`. Odchylenie liczone przez (liczba sesji − 1): `ddof=1`.',
    },
    {
      title: 'Mnożnik k granicy tolerancji (95% sesji, ufność 95%)',
      code: 'import numpy as np\nfrom scipy import stats\n\ndef k_tolerancji(n, pokrycie=0.95, ufnosc=0.95):\n    przesuniecie = stats.norm.ppf(pokrycie) * np.sqrt(n)\n    return stats.nct.ppf(ufnosc, n - 1, przesuniecie) / np.sqrt(n)\n\nfor n in (10, 40, 100, 1000):\n    print(n, round(k_tolerancji(n), 3))\n\nsrednia, odchylenie = 16.2, 2.0\nprint(round(srednia + k_tolerancji(40) * odchylenie, 2))',
      note: 'Wydruk: `10 2.911`, `40 2.125`, `100 1.927`, `1000 1.727`, na końcu `20.45`.',
    },
    {
      title: 'Granica z pozycji bez założenia dzwonu',
      code: 'import numpy as np\nfrom scipy import stats\n\ndef numer_granicy(n, pokrycie=0.95, ufnosc=0.95):\n    for r in range(1, n + 1):\n        if stats.binom.cdf(r - 1, n, pokrycie) >= ufnosc:\n            return r\n    return None  # za mało sesji\n\nfor n in (40, 59, 100, 200):\n    print(n, numer_granicy(n))\n\nrng = np.random.default_rng(3)\nczas_ladowania_s = rng.lognormal(np.log(3), 0.4, 100)  # 100 sesji z długim ogonem (symulacja)\nr = numer_granicy(len(czas_ladowania_s))\nprint(round(np.sort(czas_ladowania_s)[r - 1], 2))',
      note: 'Wydruk: `40 None`, `59 59`, `100 99`, `200 196`, na końcu `6.79`. Pomiar nr 99 ze 100 to drugi największy.',
    },
  ],
  sql: [
    {
      title: 'Granica tolerancji dla czasu klatki mocnego sprzętu w Arenie',
      code: "SELECT\n  COUNT(sredni_czas_klatki_ms) AS n,\n  AVG(sredni_czas_klatki_ms) AS sr,\n  STDDEV_SAMP(sredni_czas_klatki_ms) AS odch,\n  AVG(sredni_czas_klatki_ms) + 2.125 * STDDEV_SAMP(sredni_czas_klatki_ms) AS granica_tolerancji_ms\nFROM `projekt.stacja.sesje`\nWHERE strefa = 'arena'\n  AND klasa_sprzetu = 2;  -- 0 słaby, 1 średni, 2 mocny",
      note: 'Mnożnik 2,125 pasuje do 40 sesji; dla innej liczby weź k z tabeli albo z Pythona, bo BigQuery nie ma rozkładu t ani niecentralnego t. Odchylenie z próby: `STDDEV_SAMP`.',
    },
    {
      title: 'Granica z pozycji: druga największa ze 100 sesji',
      code: "SELECT ARRAY_AGG(czas_ladowania_s ORDER BY czas_ladowania_s DESC LIMIT 2)[OFFSET(1)] AS granica_z_pozycji_s\nFROM (\n  SELECT czas_ladowania_s\n  FROM `projekt.stacja.sesje`\n  WHERE strefa = 'arena'\n    AND klasa_sprzetu = 2\n    AND czas_ladowania_s IS NOT NULL\n  ORDER BY RAND()\n  LIMIT 100\n);",
      note: 'Losowa próba 100 sesji; przy każdym uruchomieniu inna. Nie używaj `APPROX_QUANTILES` jako granicy: to przybliżony szacunek percentyla, bez zapasu.',
    },
    {
      title: 'Najmniejsza liczba sesji dla największego pomiaru',
      code: 'SELECT CEIL(LOG(0.05) / LOG(0.95)) AS najmniej_sesji;',
      note: 'W BigQuery `LOG` z jednym argumentem to logarytm naturalny; iloraz logarytmów nie zależy od podstawy. Wynik: 59.',
    },
  ],
  links: [
    { label: 'Wariancja sumy niezależnych wielkości', lessonId: '2.10' },
    { label: 'Dzwon i percentyle', lessonId: '3.9' },
    { label: 'Czas ładowania — rozkład logarytmiczno-normalny', lessonId: '3.12' },
    { label: 'Przekształcenie logarytmem', lessonId: '3.20' },
    { label: 'Ile próbek potrzeba', lessonId: '5.20' },
    { label: 'Błąd standardowy', lessonId: '6.2' },
    { label: 'Przedział ufności — co znaczy', lessonId: '6.5' },
    { label: 'Przedziały: średnia, odsetek, różnica, tempo', lessonId: '6.6' },
    { label: 'Przedziały dla mediany i percentyli', lessonId: '6.7' },
  ],
};
