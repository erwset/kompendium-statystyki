/**
 * Lekcja 2.1 — ściąga: wzory słowne, te same wzory w symbolach, terminy PL–EN, kod, odnośniki.
 *
 * Fragmenty kodu są krótkimi, kompletnymi programami. Python i C# zostały uruchomione dokładnie w tej
 * postaci; SQL jest sprawdzony pod składnię BigQuery, ale lokalnie nie da się go uruchomić.
 * Liczby w kodzie (ziarno 7, szansa 0.30, daty) to dane przykładu — nie wyniki pokazywane na scenie.
 */
import { fmtInt } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { MORE_ENTRIES, NARROWER } from './model';

/** Reguła lejka z kroku 5, tymi samymi liczbami co w predykcji. */
const FUNNEL_RULE = `${fmtInt(MORE_ENTRIES)} razy więcej powtórzeń — rozrzut ${fmtInt(NARROWER)} razy mniejszy`;

export const sheet: Sheet = {
  words: [
    {
      name: 'częstość',
      formula: 'liczba powtórzeń z danym wynikiem / liczba wszystkich powtórzeń',
      note: 'W tej lekcji: liczba wejść z przycięciem / liczba wszystkich wejść. Zawsze między 0 a 1; razy 100 daje procent.',
    },
    {
      name: 'częstość do tej pory (narastająco)',
      formula: 'liczba dotychczasowych powtórzeń z danym wynikiem / liczba dotychczasowych powtórzeń',
      note: 'Liczona po każdym kolejnym powtórzeniu (tu: po każdym wejściu) — to linia z wykresu. Na początku skacze, potem się uspokaja.',
    },
    {
      name: 'prawdopodobieństwo (szansa)',
      formula: 'wartość, do której zmierza częstość, gdy powtórzeń jest coraz więcej',
      note: 'To prawo wielkich liczb. Nie mówi nic o pojedynczym powtórzeniu ani o krótkiej serii.',
    },
    {
      name: 'szansa, gdy każdy wynik jest tak samo prawdopodobny',
      formula: 'liczba pasujących wyników / liczba wszystkich wyników',
      note: 'Działa tylko wtedy, gdy każdy wynik jest tak samo prawdopodobny (losowy punkt startowy — tak; przycięcie w Tunelu — nie).',
    },
    {
      name: 'oczekiwana liczba wystąpień',
      formula: 'szansa × liczba powtórzeń',
      note: 'Okolica, w której wynik wypada najczęściej, nie gwarancja: w pojedynczej dziesiątce wejść wychodzi raz mniej, raz więcej.',
    },
    {
      name: 'szansa, że zdarzenie nie wystąpi ani razu',
      formula: '(1 − szansa) do potęgi liczba powtórzeń',
      note: '„Nie” musi się udać w każdym powtórzeniu z osobna. Wzór wymaga niezależnych powtórzeń.',
    },
    {
      name: 'typowy rozrzut częstości',
      formula: 'pierwiastek z (szansa × (1 − szansa) / liczba powtórzeń)',
      note: `Stąd reguła lejka: ${FUNNEL_RULE}. Fachowa nazwa: błąd standardowy; pełne wyjaśnienie w lekcji 6.2.`,
    },
  ],
  symbols: [
    {
      tex: '\\hat{p} = \\frac{k}{n}',
      words: 'częstość (p z daszkiem — „p policzone z próby”) = liczba powtórzeń z danym wynikiem (k) podzielona przez liczbę wszystkich powtórzeń (n)',
    },
    {
      tex: '\\hat{p}_n \\to p \\quad \\text{gdy } n \\to \\infty',
      words: 'częstość z n powtórzeń zmierza do prawdziwej szansy p, gdy n rośnie bez końca (strzałkę czytaj „zmierza do”, leżącą ósemkę — „nieskończoność”)',
    },
    {
      tex: 'P(A) = \\frac{|A|}{|\\Omega|}',
      words: 'szansa zdarzenia A = liczba wyników pasujących do A podzielona przez liczbę wszystkich możliwych wyników (Ω, omega, to zbiór wszystkich wyników; pionowe kreski znaczą „ile elementów”)',
    },
    {
      tex: 'P(\\text{ani razu}) = (1 - p)^n',
      words: 'szansa, że zdarzenie o szansie p nie wystąpi w żadnym z n powtórzeń = (1 − p) pomnożone przez siebie n razy',
    },
    {
      tex: '\\sqrt{\\frac{p\\,(1 - p)}{n}}',
      words: 'typowy rozrzut częstości = pierwiastek z: szansa razy (1 − szansa), podzielone przez liczbę powtórzeń',
    },
  ],
  english: [
    { pl: 'częstość', en: 'relative frequency' },
    { pl: 'częstość narastająco', en: 'running (cumulative) frequency' },
    { pl: 'prawdopodobieństwo, szansa', en: 'probability' },
    { pl: 'prawo wielkich liczb', en: 'law of large numbers' },
    { pl: 'próba (zbiór obserwacji)', en: 'sample' },
    { pl: 'powtórzenie (jedno wykonanie doświadczenia, tu: jedno wejście)', en: 'trial' },
    { pl: 'wynik', en: 'outcome' },
    { pl: 'wyniki tak samo prawdopodobne', en: 'equally likely outcomes' },
    { pl: 'niezależność', en: 'independence' },
    { pl: 'złudzenie gracza', en: "gambler's fallacy" },
    { pl: 'błąd standardowy', en: 'standard error' },
    { pl: 'skala logarytmiczna', en: 'logarithmic scale' },
    { pl: 'symulacja', en: 'simulation' },
    { pl: 'ziarno', en: 'seed' },
  ],
  python: [
    {
      title: 'Symulacja z ziarnem i częstość narastająco (NumPy)',
      code: "import numpy as np\n\nrng = np.random.default_rng(seed=7)        # to samo ziarno -> te same wyniki\nprzyciecie = rng.random(10_000) < 0.30     # True = wejście z przycięciem\n\nczestosc = przyciecie.sum() / przyciecie.size\nprint(f\"częstość = {przyciecie.sum()} / {przyciecie.size} = {czestosc:.4f}\")\n\n# częstość „do tej pory\": po 1, 2, 3, ... wejściach\nnarastajaco = np.cumsum(przyciecie) / np.arange(1, przyciecie.size + 1)\nfor n in (10, 100, 1_000, 10_000):\n    print(f\"po {n:>6} wejściach: {narastajaco[n - 1]:.4f}\")",
      note: '`rng.random(10_000) < 0.30` daje tablicę prawda/fałsz. `np.cumsum` liczy przycięcia do tej pory, a dzielenie przez 1, 2, 3… zamienia je na częstość do tej pory.',
    },
    {
      title: 'Częstość z danych telemetrycznych (pandas)',
      code: "import io\nimport pandas as pd\n\n# W praktyce: wejscia = pd.read_csv(\"wejscia_tunel.csv\", parse_dates=[\"czas\"])\ncsv = io.StringIO(\"\"\"czas,sesja,przyciecie\n2026-11-10 09:00:12,s01,0\n2026-11-10 09:03:40,s02,1\n2026-11-10 09:07:05,s03,0\n2026-11-10 09:15:31,s04,0\n2026-11-10 09:16:02,s05,1\n2026-11-10 09:21:47,s06,0\n\"\"\")\nwejscia = pd.read_csv(csv, parse_dates=[\"czas\"]).sort_values(\"czas\")\n\nz_przycieciem = wejscia[\"przyciecie\"].sum()\nwszystkie = len(wejscia)\nprint(f\"częstość = {z_przycieciem} / {wszystkie} = {z_przycieciem / wszystkie:.2f}\")\n\n# częstość narastająco: średnia z zer i jedynek od początku do bieżącego wiersza\nwejscia[\"czestosc_do_tej_pory\"] = wejscia[\"przyciecie\"].expanding().mean()\nprint(wejscia[[\"czas\", \"przyciecie\", \"czestosc_do_tej_pory\"]].to_string(index=False))",
      note: 'Kolumna zer i jedynek ma wygodną własność: jej średnia to częstość. `expanding().mean()` liczy tę średnią od pierwszego wiersza do bieżącego.',
    },
    {
      title: 'Wiele światów naraz i szerokość lejka',
      code: "import numpy as np\n\nrng = np.random.default_rng(seed=7)\nswiaty = rng.random((20, 10_000)) < 0.30                    # 20 światów po 10 000 wejść\nnarastajaco = swiaty.cumsum(axis=1) / np.arange(1, 10_001)   # częstość do tej pory w każdym świecie\n\nfor n in (100, 400, 1_600, 6_400):                           # za każdym razem 4 razy więcej wejść\n    kolumna = narastajaco[:, n - 1]                          # częstości 20 światów po n wejściach\n    print(f\"po {n:>5} wejściach: szerokość lejka = {kolumna.max() - kolumna.min():.3f}\")",
      note: `Każdy wiersz tablicy to jeden świat. Reguła „${fmtInt(MORE_ENTRIES)} razy więcej wejść, lejek ${fmtInt(NARROWER)} razy węższy” dotyczy średniej z wielu przebiegów. W jednym przebiegu iloraz kolejnych szerokości skacze, bo szerokość lejka wyznaczają tylko dwa skrajne światy.`,
    },
    {
      title: 'Rzadkie zdarzenie: w ilu światach ani razu',
      code: "import numpy as np\n\nszansa, wejsc, swiatow = 0.01, 100, 20\n\n# rachunek: „gładko\" musi się udać przy każdym wejściu\nani_razu = (1 - szansa) ** wejsc\nprint(f\"szansa świata bez przycięć = {ani_razu:.3f}; na {swiatow} światów średnio {swiatow * ani_razu:.1f}\")\n\n# sprawdzenie losowaniem\nrng = np.random.default_rng(seed=7)\nprzyciecia = rng.random((swiatow, wejsc)) < szansa\nprint(\"światów bez przycięć w tym losowaniu:\", int((przyciecia.sum(axis=1) == 0).sum()))",
    },
  ],
  sql: [
    {
      title: 'Częstość przycięć w wybranym tygodniu',
      code: "SELECT\n  COUNTIF(przyciecie) AS z_przycieciem,\n  COUNT(*) AS wszystkie,\n  SAFE_DIVIDE(COUNTIF(przyciecie), COUNT(*)) AS czestosc\nFROM `projekt.stacja.wejscia_tunel`\nWHERE DATE(czas) BETWEEN DATE '2026-11-03' AND DATE '2026-11-09';",
      note: 'Założenia: tabela ma jeden wiersz na wejście do Tunelu, kolumnę `czas` (TIMESTAMP) i `przyciecie` (BOOL). `SAFE_DIVIDE` zwraca NULL zamiast błędu, gdy wejść nie było.',
    },
    {
      title: 'Częstość narastająco (funkcje okna)',
      code: "SELECT\n  czas,\n  przyciecie,\n  COUNT(*) OVER w AS numer_wejscia,\n  SAFE_DIVIDE(COUNTIF(przyciecie) OVER w, COUNT(*) OVER w) AS czestosc_do_tej_pory\nFROM `projekt.stacja.wejscia_tunel`\nWHERE DATE(czas) BETWEEN DATE '2026-11-03' AND DATE '2026-11-09'\nWINDOW w AS (ORDER BY czas, id_wejscia ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW)\nORDER BY czas, id_wejscia;",
      note: 'Okno `w` obejmuje wiersze od pierwszego do bieżącego. Kolumna `id_wejscia` w sortowaniu rozstrzyga kolejność wejść o tym samym czasie. Okno bez `PARTITION BY` sortuje wszystkie wiersze na jednej maszynie, więc na dużej tabeli zawsze ogranicz zakres dat (jak tutaj) albo dodaj `PARTITION BY DATE(czas)` — wtedy częstość narasta osobno w każdym dniu.',
    },
    {
      title: 'Symulacja z „ziarnem” bez tabeli',
      code: "WITH wejscia AS (\n  SELECT\n    n AS numer_wejscia,\n    -- skrót napisu zamieniony na liczbę 0–1: ten sam napis daje zawsze tę samą liczbę\n    ABS(MOD(FARM_FINGERPRINT(CONCAT('ziarno-7:', CAST(n AS STRING))), 1000000)) / 1000000 < 0.30 AS przyciecie\n  FROM UNNEST(GENERATE_ARRAY(1, 10000)) AS n\n),\nnarastajaco AS (\n  SELECT\n    numer_wejscia,\n    SAFE_DIVIDE(COUNTIF(przyciecie) OVER w, COUNT(*) OVER w) AS czestosc_do_tej_pory\n  FROM wejscia\n  WINDOW w AS (ORDER BY numer_wejscia ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW)\n)\nSELECT numer_wejscia, ROUND(czestosc_do_tej_pory, 4) AS czestosc_do_tej_pory\nFROM narastajaco\nWHERE numer_wejscia IN (10, 100, 1000, 10000)\nORDER BY numer_wejscia;",
      note: '`RAND()` w BigQuery nie przyjmuje ziarna, więc zapytanie z `RAND()` za każdym razem daje inny wynik. Skrót `FARM_FINGERPRINT` z napisu „ziarno + numer” daje liczby wyglądające na losowe, ale powtarzalne. Zmiana napisu `ziarno-7` to nowe ziarno.',
    },
  ],
  csharp: [
    {
      title: 'Symulacja z ziarnem i częstość narastająco',
      code: "using System;\nusing System.Linq;\n\nclass Symulacja\n{\n    static void Main()\n    {\n        var rng = new Random(7);                       // to samo ziarno -> te same wyniki\n        bool[] przyciecie = Enumerable.Range(0, 10_000)\n            .Select(_ => rng.NextDouble() < 0.30)      // true = wejście z przycięciem\n            .ToArray();\n\n        int trafienia = 0;                             // przycięcia do tej pory\n        for (int i = 0; i < przyciecie.Length; i++)\n        {\n            if (przyciecie[i]) trafienia++;\n            int n = i + 1;                             // wejścia do tej pory\n            if (n == 10 || n == 100 || n == 1_000 || n == 10_000)\n                Console.WriteLine($\"po {n,6} wejściach: {trafienia} / {n} = {(double)trafienia / n:F4}\");\n        }\n    }\n}",
      note: '`new Random(7)` z podanym ziarnem daje za każdym razem ten sam ciąg. Rzutowanie `(double)` jest konieczne: dzielenie dwóch liczb całkowitych obcina wynik (1 / 4 dałoby 0).',
    },
    {
      title: 'Częstość z rekordów telemetrii (LINQ)',
      code: "using System;\nusing System.Collections.Generic;\nusing System.Linq;\n\nclass Telemetria\n{\n    static void Main()\n    {\n        // w praktyce: rekordy wczytane z logów\n        var wejscia = new List<(DateTime Czas, bool Przyciecie)>\n        {\n            (new DateTime(2026, 11, 10, 9, 0, 12), false),\n            (new DateTime(2026, 11, 10, 9, 3, 40), true),\n            (new DateTime(2026, 11, 10, 9, 7, 5), false),\n            (new DateTime(2026, 11, 10, 9, 15, 31), false),\n        };\n\n        int zPrzycieciem = wejscia.Count(w => w.Przyciecie);\n        double czestosc = (double)zPrzycieciem / wejscia.Count;   // bez (double) wyszłoby 1 / 4 = 0\n        Console.WriteLine($\"częstość = {zPrzycieciem} / {wejscia.Count} = {czestosc:F2}\");\n\n        int doTejPory = 0, n = 0;\n        foreach (var w in wejscia.OrderBy(w => w.Czas))\n        {\n            n++;\n            if (w.Przyciecie) doTejPory++;\n            Console.WriteLine($\"{w.Czas:HH:mm:ss}  częstość do tej pory = {doTejPory} / {n} = {(double)doTejPory / n:F2}\");\n        }\n    }\n}",
    },
  ],
  links: [
    { label: 'Niezależność: kiedy wcześniejszy wynik nic nie zmienia', lessonId: '2.4' },
    { label: 'Rzadkie zdarzenia: szansa, że coś wystąpi choć raz', lessonId: '2.6' },
    { label: 'Kiedy częstość i średnia się nie uspokajają', lessonId: '2.14' },
    { label: 'Ile przycięć w dziesiątce — pełny rozkład wyników', lessonId: '3.2' },
    { label: 'Gdy obserwacje chodzą seriami albo pochodzą z tych samych sesji', lessonId: '5.8' },
    { label: 'Ile wejść trzeba zebrać', lessonId: '5.20' },
    { label: `Skąd reguła „${fmtInt(MORE_ENTRIES)} razy więcej danych, ${fmtInt(NARROWER)} razy węższy lejek”`, lessonId: '6.2' },
  ],
};
