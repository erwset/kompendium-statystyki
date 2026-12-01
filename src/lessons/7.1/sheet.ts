/**
 * Lekcja 7.1 — ściąga: wzory słowne, te same wzory w symbolach, terminy PL–EN, kod, odnośniki.
 *
 * Fragmenty kodu to krótkie, kompletne programy. Python (numpy, scipy, pandas) i C# (kompilator Roslyn,
 * C# 9) zostały uruchomione dokładnie w tej postaci. SQL jest sprawdzony pod składnię BigQuery, ale
 * lokalnie nie da się go uruchomić. Liczby w kodzie (ziarna, 20 ms, 4 ms, daty) to dane przykładu —
 * nie wyniki pokazywane na scenie.
 */
import { fmtInt, fmtNum } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { CONFOUND_PRESETS } from '../../world';
import { ALPHA, CI_LEVEL, PERCENTILE, PER_GROUP, RESAMPLES } from './model';
import { Z2_ANSWER, Z2_EXTREME, Z2_RESAMPLES, Z3_FACTOR } from './tasks';

const TAIL = (100 - CI_LEVEL) / 2;
/** Liczby z przykładów w kodzie (muszą zgadzać się z kodem poniżej). */
const SCIPY_RESAMPLES = 9_999;
const SQL_SHUFFLES = 1000;
const BIG_SHUFFLES = 10_000;
const BIG_SESSIONS = 100_000;
const SAMPLE_SESSIONS = 2 * (CONFOUND_PRESETS.manySamples.sessionsPerGroup ?? 0);
const SAMPLES_PER_SESSION = CONFOUND_PRESETS.manySamples.samplesPerSession ?? 0;

export const sheet: Sheet = {
  words: [
    { name: 'różnica', formula: 'miara „po” − miara „przed”', note: `Miara to średnia, mediana, ${fmtInt(PERCENTILE)}. percentyl — cokolwiek, co da się policzyć w grupie. Ujemna różnica czasu klatki znaczy: po zmianie szybciej.` },
    {
      name: 'tasowanie',
      formula: 'połącz obie grupy w jedną pulę → losowo wybierz tyle „przed”, ile było naprawdę → resztę nazwij „po” → policz różnicę',
      note: 'To jeden świat bez efektu: etykiety przydzielone na ślepo. Tasuje się jednostki, które naprawdę trafiały do grup (sesje, użytkowników, dni), nie pojedyncze próbki.',
    },
    {
      name: 'wartość p',
      formula: '(liczba tasowań co najmniej tak skrajnych + 1) / (liczba tasowań + 1)',
      note: `Przykład: ${fmtInt(Z2_EXTREME)} skrajnych na ${fmtInt(Z2_RESAMPLES)} tasowań → (${fmtInt(Z2_EXTREME)} + 1) / (${fmtInt(Z2_RESAMPLES)} + 1) = ${fmtNum(Z2_ANSWER, 3)}. W lekcji ${fmtInt(RESAMPLES)} tasowań.`,
    },
    {
      name: 'co najmniej tak skrajne — pytanie „inaczej” (dwustronne)',
      formula: 'odległość różnicy z tasowania od zera ≥ odległość prawdziwej różnicy od zera',
      note: 'Liczą się oba ogony histogramu. Domyślny wybór, gdy zmiana mogła pójść w obie strony.',
    },
    {
      name: 'co najmniej tak skrajne — pytanie „lepiej” (jednostronne)',
      formula: 'różnica z tasowania ≤ prawdziwa różnica (gdy „lepiej” znaczy „mniej”, jak przy czasie klatki)',
      note: 'Liczy się jeden ogon, więc wartość p wychodzi mniej więcej o połowę mniejsza. Stronę wybiera się przed spojrzeniem w dane.',
    },
    {
      name: 'co mówi wartość p',
      formula: 'gdyby zmiana nic nie robiła, taka lub większa różnica zdarzałaby się w (wartość p × 100)% przypadków',
      note: 'To nie jest szansa, że zmiana działa, ani szansa, że wynik jest przypadkowy.',
    },
    {
      name: 'typowa różnica z tasowań (na skróty)',
      formula: 'rozrzut sesji × pierwiastek z (1 / liczba sesji przed + 1 / liczba sesji po)',
      note: `Szerokość histogramu tasowań. ${fmtInt(Z3_FACTOR)} razy więcej sesji — histogram ${fmtNum(Math.sqrt(Z3_FACTOR))} razy węższy.`,
    },
    {
      name: `przedział ${fmtInt(CI_LEVEL)}% z bootstrapu`,
      formula: `od ${fmtNum(TAIL, 1)}. do ${fmtNum(100 - TAIL, 1)}. percentyla różnic z losowań ze zwracaniem (osobno w każdej grupie)`,
      note: 'Mówi, jak duża może być zmiana. Histogram tasowań stoi wokół zera, przedział — wokół prawdziwej różnicy.',
    },
    {
      name: 'odsetek fałszywych alarmów',
      formula: `liczba eksperymentów z p < ${fmtNum(ALPHA)} przy zerowym efekcie / liczba eksperymentów`,
      note: `Dla poprawnego testu wychodzi około ${fmtNum(ALPHA)}. Wyraźnie więcej znaczy, że założenie testu jest złamane (trend, dzień tygodnia, skład, próbki zamiast sesji).`,
    },
  ],
  symbols: [
    {
      tex: 'd = \\bar{x}_{\\text{po}} - \\bar{x}_{\\text{przed}}',
      words: 'różnica d = średnia grupy „po” minus średnia grupy „przed” (kreska nad x znaczy „średnia”)',
    },
    {
      tex: 'p = \\frac{\\#\\{\\, b : |d^{*}_{b}| \\ge |d| \\,\\} + 1}{B + 1}',
      words: 'wartość p = (liczba tasowań b, w których różnica z tasowania d* jest co najmniej tak daleko od zera jak prawdziwa różnica d, plus 1) podzielona przez (liczbę tasowań B plus 1); # czytaj „ile jest”, pionowe kreski — „odległość od zera”',
    },
    {
      tex: 'p_{\\text{jednostronna}} = \\frac{\\#\\{\\, b : d^{*}_{b} \\le d \\,\\} + 1}{B + 1}',
      words: 'wartość p dla pytania „lepiej” (czas klatki „po” mniejszy) = (liczba tasowań z różnicą nie większą niż prawdziwa, plus 1) podzielona przez (liczbę tasowań plus 1)',
    },
    {
      tex: 's \\sqrt{\\tfrac{1}{n_{\\text{przed}}} + \\tfrac{1}{n_{\\text{po}}}}',
      words: 'typowa różnica z tasowań = rozrzut sesji s razy pierwiastek z (1 przez liczbę sesji przed plus 1 przez liczbę sesji po)',
    },
  ],
  english: [
    { pl: 'test permutacyjny', en: 'permutation test (randomization test)' },
    { pl: 'tasowanie etykiet', en: 'label shuffling, permutation' },
    { pl: 'hipoteza zerowa', en: 'null hypothesis' },
    { pl: 'wartość p', en: 'p-value' },
    { pl: 'test jednostronny / dwustronny', en: 'one-sided / two-sided test' },
    { pl: 'wymienialność', en: 'exchangeability' },
    { pl: 'rozkład różnic z tasowań', en: 'permutation (null) distribution' },
    { pl: 'istotny statystycznie', en: 'statistically significant' },
    { pl: 'przedział ufności', en: 'confidence interval' },
    { pl: 'bootstrap (losowanie ze zwracaniem)', en: 'bootstrap (resampling with replacement)' },
    { pl: 'moc testu', en: 'statistical power' },
    { pl: 'fałszywy alarm', en: 'false positive (type I error)' },
    { pl: 'zmienna zakłócająca', en: 'confounder' },
    { pl: 'mediana', en: 'median' },
    { pl: 'percentyl', en: 'percentile' },
  ],
  python: [
    {
      title: 'scipy.stats.permutation_test',
      code: "import numpy as np\nfrom scipy import stats\n\nrng = np.random.default_rng(seed=42)\nprzed = rng.normal(20.0, 4.0, size=40)   # średni czas klatki 40 sesji przed wdrożeniem (ms)\npo = rng.normal(18.2, 4.0, size=40)      # 40 sesji po wdrożeniu\n\ndef roznica_srednich(x, y, axis):\n    return np.mean(y, axis=axis) - np.mean(x, axis=axis)   # po − przed\n\nwynik = stats.permutation_test(\n    (przed, po), roznica_srednich,\n    permutation_type=\"independent\",   # tasujemy etykiety „przed/po”\n    vectorized=True, n_resamples=9_999,\n    alternative=\"two-sided\", rng=rng,\n)\nprint(f\"różnica = {wynik.statistic:.2f} ms, wartość p (scipy) = {wynik.pvalue:.4f}\")\n\n# wartość p w konwencji lekcji: |różnica z tasowania| >= |prawdziwa|, z „+1”\nskrajne = np.sum(np.abs(wynik.null_distribution) >= abs(wynik.statistic))\nprint(f\"wartość p (lekcja) = ({skrajne} + 1) / ({wynik.null_distribution.size} + 1) = {(skrajne + 1) / (wynik.null_distribution.size + 1):.4f}\")",
      note: `Uwaga na dwie różnice konwencji. Dwustronnie scipy bierze dwukrotność mniejszej z dwóch wartości jednostronnych (najwyżej 1), a lekcja liczy tasowania z odległością od zera co najmniej taką jak prawdziwa różnica. Przy równych grupach i symetrycznych danych obie liczby są bliskie, przy nierównych grupach i skośnych danych mogą się różnić — drugi wydruk liczy wersję z lekcji z tych samych tasowań (\`null_distribution\`). „+1”: scipy w wersji losowej też dodaje jedynkę w liczniku i mianowniku, dlatego ${fmtInt(SCIPY_RESAMPLES)} tasowań (\`n_resamples\`) daje mianownik ${fmtInt(SCIPY_RESAMPLES + 1)}; w wersji dokładnej (wszystkie podziały) jedynki nie ma.`,
    },
    {
      title: 'Ręcznie w numpy: tasowanie, histogram, wartość p',
      code: "import numpy as np\n\nrng = np.random.default_rng(seed=42)\nprzed = rng.normal(20.0, 4.0, size=40)\npo = rng.normal(18.2, 4.0, size=40)\n\nprawdziwa = po.mean() - przed.mean()        # różnica = średnia po − średnia przed\nwszystkie = np.concatenate([przed, po])     # świat sceptyka: jedna pula\nile_przed = przed.size\n\ntasowan = 10_000\nroznice = np.empty(tasowan)\nfor i in range(tasowan):\n    pula = rng.permutation(wszystkie)       # nowy, losowy przydział etykiet\n    roznice[i] = pula[ile_przed:].mean() - pula[:ile_przed].mean()\n\nskrajne = np.sum(np.abs(roznice) >= abs(prawdziwa))\np = (skrajne + 1) / (tasowan + 1)\nprint(f\"różnica = {prawdziwa:.2f} ms\")\nprint(f\"wartość p = ({skrajne} + 1) / ({tasowan} + 1) = {p:.4f}\")\nprint(f\"środkowe 95% różnic z tasowań: od {np.percentile(roznice, 2.5):.2f} do {np.percentile(roznice, 97.5):.2f} ms\")",
      note: '`rng.permutation` miesza całą pulę; pierwsze miejsca to nowa grupa „przed”. Ziarno w `default_rng` sprawia, że wynik jest powtarzalny.',
    },
    {
      title: 'Tasowanie po sesjach, nie po próbkach',
      code: "import numpy as np\nimport pandas as pd\n\nrng = np.random.default_rng(seed=7)\n# 8 sesji (4 przed, 4 po), po 50 próbek czasu klatki; build NIC nie zmienia\nwiersze = []\nfor sesja in range(8):\n    poziom = rng.normal(20.0, 4.0)                  # każda sesja ma własny poziom\n    for czas in rng.normal(poziom, 4.0, size=50):   # próbki wokół poziomu sesji\n        wiersze.append({\"sesja\": sesja, \"po\": int(sesja >= 4), \"czas_klatki_ms\": czas})\nprobki = pd.DataFrame(wiersze)\n\ndef test(wartosci, etykiety, tasowan, rng):\n    prawdziwa = wartosci[etykiety == 1].mean() - wartosci[etykiety == 0].mean()\n    skrajne = 0\n    for _ in range(tasowan):\n        e = rng.permutation(etykiety)\n        skrajne += abs(wartosci[e == 1].mean() - wartosci[e == 0].mean()) >= abs(prawdziwa)\n    return prawdziwa, (skrajne + 1) / (tasowan + 1)\n\n# ŹLE: tasujemy 400 pojedynczych próbek, jakby każda była niezależna\nr, p = test(probki[\"czas_klatki_ms\"].to_numpy(), probki[\"po\"].to_numpy(), 5_000, rng)\nprint(f\"tasowanie próbek: różnica = {r:.2f} ms, p = {p:.4f}\")\n\n# DOBRZE: najpierw jedna liczba na sesję, potem tasujemy sesje\nsesje = probki.groupby(\"sesja\").agg(po=(\"po\", \"first\"), czas_klatki_ms=(\"czas_klatki_ms\", \"mean\"))\nr, p = test(sesje[\"czas_klatki_ms\"].to_numpy(), sesje[\"po\"].to_numpy(), 5_000, rng)\nprint(f\"tasowanie sesji:  różnica = {r:.2f} ms, p = {p:.4f}\")",
      note: `Te same dane, dwa testy: tasowanie ${fmtInt(SAMPLE_SESSIONS * SAMPLES_PER_SESSION)} próbek daje p bliskie zera, tasowanie ${fmtInt(SAMPLE_SESSIONS)} sesji — nie. Przydzielano całe sesje, więc tasuje się sesje: najpierw \`groupby\` do jednej liczby na sesję, potem test.`,
    },
    {
      title: 'Dane z BigQuery: tasowanie w Pythonie',
      code: "import numpy as np\nimport pandas as pd\n\n# W praktyce:\n#   from google.cloud import bigquery\n#   # zapytanie „Agregacja do poziomu sesji” z zakładki SQL\n#   sesje = bigquery.Client().query(ZAPYTANIE_AGREGUJACE_Z_ZAKLADKI_SQL).to_dataframe()\n# Tu: kilka wierszy w tym samym kształcie, żeby kod dało się uruchomić.\nsesje = pd.DataFrame({\n    \"sesja_id\": [\"a1\", \"a2\", \"a3\", \"a4\", \"b1\", \"b2\", \"b3\", \"b4\"],\n    \"build\": [\"1.4\", \"1.4\", \"1.4\", \"1.4\", \"1.5\", \"1.5\", \"1.5\", \"1.5\"],\n    \"sredni_czas_klatki_ms\": [21.3, 19.8, 23.1, 20.4, 18.9, 20.1, 17.6, 19.2],\n})\n\nwartosci = sesje[\"sredni_czas_klatki_ms\"].to_numpy()\npo = (sesje[\"build\"] == \"1.5\").to_numpy()\nprawdziwa = wartosci[po].mean() - wartosci[~po].mean()\n\nrng = np.random.default_rng(seed=7)\ntasowan = 10_000\nskrajne = 0\nfor _ in range(tasowan):\n    e = rng.permutation(po)                  # tasujemy etykiety SESJI\n    skrajne += abs(wartosci[e].mean() - wartosci[~e].mean()) >= abs(prawdziwa)\nprint(f\"różnica = {prawdziwa:.2f} ms, wartość p = ({skrajne} + 1) / ({tasowan} + 1) = {(skrajne + 1) / (tasowan + 1):.4f}\")",
      note: 'Zapytanie z sekcji SQL zwraca jedną liczbę na sesję; tasowanie robi Python. To tańsze i powtarzalne (stałe [[ziarno]], seed), w przeciwieństwie do wersji w czystym SQL.',
    },
  ],
  sql: [
    {
      title: 'Agregacja do poziomu sesji (BigQuery)',
      code: "-- jedna liczba na sesję: średni czas klatki w Arenie (tabela ma jeden wiersz na próbkę)\nSELECT\n  sesja_id,\n  build,\n  AVG(czas_klatki_ms) AS sredni_czas_klatki_ms,\n  COUNT(*) AS liczba_probek\nFROM `projekt.stacja.klatki`\nWHERE strefa = 'arena'\n  AND build IN ('1.4', '1.5')\n  AND DATE(czas) BETWEEN DATE '2026-10-26' AND DATE '2026-11-08'\nGROUP BY sesja_id, build\nORDER BY build, sesja_id;",
      note: 'Założenia: jeden wiersz na próbkę czasu klatki, kolumny `sesja_id`, `build`, `strefa`, `czas` (TIMESTAMP), `czas_klatki_ms`. Sesja, która ma próbki z obu buildów, pojawi się dwa razy — wtedy zdecyduj, do której grupy należy (np. według buildu na starcie sesji). Wynik trafia do Pythona (przykład obok) i tam się go tasuje.',
    },
    {
      title: 'Test permutacyjny w czystym SQL (GENERATE_ARRAY i RAND())',
      code: "-- skrypt BigQuery: najpierw jedna liczba na sesję (tabela czytana raz), potem tasowania w SQL\nDECLARE tasowan INT64 DEFAULT 1000;\n\nCREATE TEMP TABLE sesje AS\nSELECT sesja_id, build = '1.5' AS po, AVG(czas_klatki_ms) AS wartosc\nFROM `projekt.stacja.klatki`\nWHERE strefa = 'arena'\n  AND build IN ('1.4', '1.5')\n  AND DATE(czas) BETWEEN DATE '2026-10-26' AND DATE '2026-11-08'\nGROUP BY sesja_id, build;\n\nWITH losowanie AS (\n  -- w każdym tasowaniu każda sesja dostaje losową liczbę\n  SELECT t, s.wartosc, RAND() AS los\n  FROM UNNEST(GENERATE_ARRAY(1, tasowan)) AS t\n  CROSS JOIN sesje AS s\n),\nprzydzial AS (\n  -- w losowej kolejności pierwsze „tyle, ile było sesji po” dostaje etykietę „po”\n  SELECT\n    t,\n    wartosc,\n    ROW_NUMBER() OVER (PARTITION BY t ORDER BY los) <= (SELECT COUNTIF(po) FROM sesje) AS po\n  FROM losowanie\n),\nroznice AS (\n  SELECT t, AVG(IF(po, wartosc, NULL)) - AVG(IF(NOT po, wartosc, NULL)) AS roznica\n  FROM przydzial\n  GROUP BY t\n),\nprawdziwa AS (\n  SELECT AVG(IF(po, wartosc, NULL)) - AVG(IF(NOT po, wartosc, NULL)) AS roznica\n  FROM sesje\n)\nSELECT\n  ANY_VALUE(p.roznica) AS prawdziwa_roznica,\n  COUNTIF(ABS(r.roznica) >= ABS(p.roznica)) AS skrajne,\n  (COUNTIF(ABS(r.roznica) >= ABS(p.roznica)) + 1) / (COUNT(*) + 1) AS wartosc_p\nFROM roznice AS r\nCROSS JOIN prawdziwa AS p;",
      note: `Każde tasowanie powiela wszystkie sesje: ${fmtInt(SQL_SHUFFLES)} tasowań × ${fmtInt(2 * PER_GROUP)} sesji to ${fmtInt(SQL_SHUFFLES * 2 * PER_GROUP)} wierszy — drobiazg, ale ${fmtInt(BIG_SHUFFLES)} tasowań × ${fmtInt(BIG_SESSIONS)} sesji to ${fmtInt(BIG_SHUFFLES * BIG_SESSIONS)} wierszy i sortowanie w każdym tasowaniu, czyli długie i kosztowne zapytanie. Tabela źródłowa jest czytana raz (do tabeli tymczasowej), więc opłata za przeczytane dane się nie mnoży, ale czas obliczeń rośnie z liczbą wierszy. \`RAND()\` nie przyjmuje ziarna: każde uruchomienie daje trochę inną wartość p. Do pracy na co dzień lepsza jest agregacja w SQL i tasowanie w Pythonie.`,
    },
  ],
  csharp: [
    {
      title: 'Pętla z Fisherem–Yatesem i jawnym ziarnem',
      code: "using System;\nusing System.Linq;\n\nclass TestPermutacyjny\n{\n    // liczba z dzwonu (rozkład normalny) metodą Boxa–Mullera\n    static double Normalna(Random los, double srednia, double odchylenie)\n    {\n        double u1 = 1.0 - los.NextDouble();\n        double u2 = los.NextDouble();\n        return srednia + odchylenie * Math.Sqrt(-2.0 * Math.Log(u1)) * Math.Cos(2.0 * Math.PI * u2);\n    }\n\n    // wartość p = (liczba tasowań co najmniej tak skrajnych + 1) / (liczba tasowań + 1)\n    static double WartoscP(double[] przed, double[] po, int tasowan, Random los, out double prawdziwa)\n    {\n        prawdziwa = po.Average() - przed.Average();           // różnica = średnia po − średnia przed\n        double[] pula = przed.Concat(po).ToArray();          // świat sceptyka: jedna pula\n        int skrajne = 0;\n        for (int t = 0; t < tasowan; t++)\n        {\n            // Fisher–Yates: od końca, każdy element zamieniamy z losowym spośród jeszcze nieustalonych\n            for (int i = pula.Length - 1; i > 0; i--)\n            {\n                int j = los.Next(i + 1);                      // 0…i włącznie\n                (pula[i], pula[j]) = (pula[j], pula[i]);\n            }\n            double sumaPrzed = 0, sumaPo = 0;\n            for (int i = 0; i < pula.Length; i++)\n            {\n                if (i < przed.Length) sumaPrzed += pula[i];  // pierwsze miejsca dostają etykietę „przed”\n                else sumaPo += pula[i];\n            }\n            double roznica = sumaPo / po.Length - sumaPrzed / przed.Length;\n            if (Math.Abs(roznica) >= Math.Abs(prawdziwa)) skrajne++;\n        }\n        return (skrajne + 1.0) / (tasowan + 1.0);\n    }\n\n    static void Main()\n    {\n        Console.OutputEncoding = System.Text.Encoding.UTF8;\n        var los = new Random(7);                              // jawne ziarno -> ten sam wynik przy każdym uruchomieniu\n        double[] przed = Enumerable.Range(0, 40).Select(_ => Normalna(los, 20.0, 4.0)).ToArray();\n        double[] po = Enumerable.Range(0, 40).Select(_ => Normalna(los, 18.2, 4.0)).ToArray();\n\n        double p = WartoscP(przed, po, 10_000, los, out double prawdziwa);\n        Console.WriteLine($\"różnica = {prawdziwa:F2} ms, wartość p = {p:F4}\");\n    }\n}",
      note: '`new Random(7)` z podanym ziarnem daje za każdym razem ten sam ciąg. Fisher–Yates idzie od końca tablicy i każdy element zamienia z losowym spośród jeszcze nieustalonych — każde ułożenie jest równie prawdopodobne. `los.Next(i + 1)` losuje liczbę od 0 do i włącznie.',
    },
    {
      title: 'Najpierw średnia sesji, potem tasowanie sesji (LINQ)',
      code: "using System;\nusing System.Collections.Generic;\nusing System.Linq;\n\nclass TasowanieSesji\n{\n    static double Normalna(Random los, double srednia, double odchylenie)\n    {\n        double u1 = 1.0 - los.NextDouble();\n        double u2 = los.NextDouble();\n        return srednia + odchylenie * Math.Sqrt(-2.0 * Math.Log(u1)) * Math.Cos(2.0 * Math.PI * u2);\n    }\n\n    static void Main()\n    {\n        Console.OutputEncoding = System.Text.Encoding.UTF8;\n        // w praktyce: próbki wczytane z logów — (sesja, czy po wdrożeniu, czas klatki w ms);\n        // tu: 8 sesji po 50 próbek, build NIC nie zmienia\n        var los = new Random(7);\n        var probki = new List<(int Sesja, bool Po, double CzasMs)>();\n        for (int sesja = 0; sesja < 8; sesja++)\n        {\n            double poziom = Normalna(los, 20.0, 4.0);                     // każda sesja ma własny poziom\n            for (int k = 0; k < 50; k++) probki.Add((sesja, sesja >= 4, Normalna(los, poziom, 4.0)));\n        }\n\n        // jedna liczba na sesję: średni czas klatki — tasować będziemy SESJE, nie próbki\n        var sesje = probki.GroupBy(x => x.Sesja)\n                          .Select(g => (Po: g.First().Po, Srednia: g.Average(x => x.CzasMs)))\n                          .ToArray();\n        double[] wartosci = sesje.Select(s => s.Srednia).ToArray();\n        bool[] etykiety = sesje.Select(s => s.Po).ToArray();\n\n        double Roznica(bool[] e) =>\n            wartosci.Where((_, i) => e[i]).Average() - wartosci.Where((_, i) => !e[i]).Average();\n\n        double prawdziwa = Roznica(etykiety);\n        const int tasowan = 10_000;\n        int skrajne = 0;\n        var e2 = (bool[])etykiety.Clone();\n        for (int t = 0; t < tasowan; t++)\n        {\n            for (int i = e2.Length - 1; i > 0; i--)            // Fisher–Yates na etykietach sesji\n            {\n                int j = los.Next(i + 1);\n                (e2[i], e2[j]) = (e2[j], e2[i]);\n            }\n            if (Math.Abs(Roznica(e2)) >= Math.Abs(prawdziwa)) skrajne++;\n        }\n        Console.WriteLine($\"sesji: {wartosci.Length}, różnica = {prawdziwa:F2} ms, wartość p = {(skrajne + 1.0) / (tasowan + 1.0):F4}\");\n    }\n}",
      note: `\`GroupBy\` sprowadza ${fmtInt(SAMPLES_PER_SESSION)} próbek każdej sesji do jednej liczby; tasujemy etykiety ${fmtInt(SAMPLE_SESSIONS)} sesji. Tasowanie próbek dałoby fałszywie małe p.`,
    },
  ],
  links: [
    { label: 'Dlaczego wartość p to nie „szansa, że build działa” — wzór Bayesa', lessonId: '2.7' },
    { label: 'Wartość p — czym jest, a czym nie', lessonId: '7.2' },
    { label: 'Dwa rodzaje błędów i moc', lessonId: '7.3' },
    { label: 'Jednostronnie czy dwustronnie', lessonId: '7.4' },
    { label: 'Wielkość efektu', lessonId: '7.5' },
    { label: 'Przedział ufności — co znaczy', lessonId: '6.5' },
    { label: 'Bootstrap', lessonId: '6.8' },
    { label: 'Bootstrap dla danych zależnych (po sesjach, po dniach)', lessonId: '6.9' },
    { label: 'Ile sesji przed i po: planowanie mocy', lessonId: '7.7' },
    { label: 'Lista zagrożeń porównania przed/po', lessonId: '11.4' },
    { label: 'Przerwany szereg czasowy (trend)', lessonId: '11.7' },
    { label: 'Wyrównywanie składu', lessonId: '11.11' },
    { label: 'Jak wdrażać, żeby dało się wnioskować', lessonId: '11.15' },
  ],
};
