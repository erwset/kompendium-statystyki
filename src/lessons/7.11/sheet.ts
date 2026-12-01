/**
 * Lekcja 7.11 — ściąga. Fragmenty Pythona uruchomione dokładnie w tej postaci (numpy 2, scipy, pandas); `note` = prawdziwy wydruk.
 * SQL przejrzany pod składnię BigQuery (lokalnie nie da się go uruchomić).
 */
import { fmtNum } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { ICC_SHOWN, PROBKI } from './model';

const DEFF = 1 + (PROBKI.samples - 1) * ICC_SHOWN;

export const sheet: Sheet = {
  words: [
    { name: 'rzeczywisty odsetek fałszywych alarmów', formula: 'alarmy w eksperymentach bez efektu / liczba takich eksperymentów', note: 'Sprawdzian symulacją: świat bez efektu, dane takie jak naprawdę, liczymy alarmy.' },
    { name: 'efekt schematu', formula: '1 + (obserwacje w grupie − 1) × korelacja w grupie', note: `Przykład: ${fmtNum(PROBKI.samples)} próbek w sesji, korelacja ${fmtNum(ICC_SHOWN)}: 1 + ${fmtNum(PROBKI.samples - 1)} × ${fmtNum(ICC_SHOWN)} = ${fmtNum(DEFF)}.` },
    { name: 'efektywna liczebność', formula: 'liczba obserwacji / efekt schematu', note: `Przykład: ${fmtNum(PROBKI.sessions * PROBKI.samples)} / ${fmtNum(DEFF)} = ${fmtNum((PROBKI.sessions * PROBKI.samples) / DEFF, 1)}.` },
    { name: 'błąd standardowy różnicy przy nierównych grupach', formula: '√(odchylenie przed² / sesje przed + odchylenie po² / sesje po)', note: 'Każda grupa ze swoim odchyleniem, nie jedno wspólne.' },
  ],
  symbols: [
    { tex: '\\alpha_{\\text{rzecz}} = P(\\text{alarm} \\mid H_0,\\ \\text{dane łamią założenie})', words: 'szansa alarmu, gdy efektu nie ma, a założenie jest złamane' },
    { tex: '\\text{DEFF} = 1 + (m - 1)\\rho', words: 'efekt schematu: jeden plus (liczba obserwacji w grupie minus jeden) razy korelacja wewnątrz grupy' },
  ],
  english: [
    { pl: 'założenie testu', en: 'test assumption' },
    { pl: 'rzeczywisty odsetek fałszywych alarmów', en: 'actual (empirical) type I error rate' },
    { pl: 'odporność testu', en: 'robustness' },
    { pl: 'niezależność', en: 'independence' },
    { pl: 'równość rozrzutów', en: 'homogeneity of variance' },
    { pl: 'efektywna liczebność', en: 'effective sample size' },
  ],
  python: [
    {
      title: 'Rzeczywisty odsetek fałszywych alarmów: próbki kontra średnie sesji',
      code: "import numpy as np\nfrom scipy import stats\n\nrng = np.random.default_rng(7)\nsesje, probki = 20, 10            # na grupę\np_probki, p_sesje = [], []\nfor _ in range(1000):             # 1000 światów bez efektu\n    poziom = rng.normal(20, 3.9, (2, sesje))                     # poziom każdej sesji\n    x = poziom[:, :, None] + rng.normal(0, 4, (2, sesje, probki))\n    p_probki.append(stats.ttest_ind(x[0].ravel(), x[1].ravel()).pvalue)\n    p_sesje.append(stats.ttest_ind(x[0].mean(1), x[1].mean(1)).pvalue)\nprint(np.mean(np.array(p_probki) < 0.05), np.mean(np.array(p_sesje) < 0.05))",
      note: 'Wydruk: `0.393 0.037` — na próbkach ok. 39% alarmów, na średnich sesji ok. 4%.',
    },
    {
      title: 'Najpierw do jednostki: próbki → sesje',
      code: "import pandas as pd\n\nklatki = pd.DataFrame({\n    'sesja_id': [1, 1, 1, 2, 2, 3, 3, 3],\n    'build': ['1.4', '1.4', '1.4', '1.4', '1.4', '1.5', '1.5', '1.5'],\n    'czas_klatki_ms': [18.0, 19.5, 18.4, 24.1, 25.3, 16.2, 15.8, 17.1],\n})\nsesje = klatki.groupby(['sesja_id', 'build'])['czas_klatki_ms'].mean().reset_index()\nprint(sesje)",
      note: 'Wynik: trzy wiersze (po jednym na sesję) ze średnimi `18.633333`, `24.700000` i `16.366667`. Test liczy się na tej tabeli.',
    },
    {
      title: 'Wspólne odchylenie kontra osobne błędy standardowe (80 + 20 sesji)',
      code: "import numpy as np\nfrom scipy import stats\n\nrng = np.random.default_rng(7)\nwspolne, osobne = [], []\nfor _ in range(1000):\n    przed = rng.normal(20, 3.9, 80)\n    po = rng.normal(20, 11.6, 20)      # mała grupa, rozrzut 3 razy większy\n    wspolne.append(stats.ttest_ind(przed, po, equal_var=True).pvalue)\n    osobne.append(stats.ttest_ind(przed, po, equal_var=False).pvalue)  # Welch, 8.B3\nprint(np.mean(np.array(wspolne) < 0.05), np.mean(np.array(osobne) < 0.05))",
      note: 'Wydruk: `0.278 0.046` — wspólne odchylenie alarmuje w ok. 28% światów bez efektu, osobne błędy w ok. 5%.',
    },
    {
      title: 'Kształt z wykresu kwantyl–kwantyl, nie z testu',
      code: "import numpy as np\nfrom scipy import stats\n\nrng = np.random.default_rng(7)\ndlugosc_min = 12 * np.exp(0.9 * rng.normal(size=500))   # długi ogon\n(_, _), (_, _, r) = stats.probplot(dlugosc_min)\n(_, _), (_, _, r_log) = stats.probplot(np.log(dlugosc_min))\nprint(round(r, 3), round(r_log, 3))  # 1 = punkty idealnie na prostej",
      note: 'Wydruk: `0.864 0.999` — długości wyraźnie odbiegają od prostej, ich logarytmy prawie nie. Wykres rysuje stats.probplot(x, plot=plt).',
    },
  ],
  sql: [
    {
      title: 'Agregacja do jednostki przed testem',
      code: "SELECT sesja_id, build, AVG(czas_klatki_ms) AS wartosc\nFROM `projekt.stacja.klatki`\nWHERE strefa = 'arena'\nGROUP BY sesja_id, build;",
      note: 'Jeden wiersz = jedna sesja. Na tej tabeli liczy się test, nie na surowych próbkach.',
    },
    {
      title: 'Korelacja w sesjach jako udział rozrzutu między sesjami',
      code: "WITH s AS (\n  SELECT sesja_id, AVG(czas_klatki_ms) AS srednia_sesji\n  FROM `projekt.stacja.klatki`\n  WHERE strefa = 'arena'\n  GROUP BY sesja_id\n)\nSELECT\n  (SELECT VAR_SAMP(srednia_sesji) FROM s)\n  / (SELECT VAR_SAMP(czas_klatki_ms) FROM `projekt.stacja.klatki` WHERE strefa = 'arena') AS korelacja_w_sesji;",
      note: 'Przybliżenie, gdy sesje mają dużo próbek: wtedy rozrzut średnich sesji to prawie sam rozrzut między sesjami.',
    },
    {
      title: 'Porównanie rozrzutów i liczebności grup',
      code: "SELECT build, COUNT(DISTINCT sesja_id) AS sesje,\n  AVG(sredni_czas_klatki_ms) AS srednia_ms,\n  STDDEV_SAMP(sredni_czas_klatki_ms) AS odchylenie_ms\nFROM `projekt.stacja.sesje`\nWHERE strefa = 'arena'\nGROUP BY build;",
      note: 'Nierówne liczebności i wyraźnie różne odchylenia: z góry błąd standardowy osobno dla grup.',
    },
  ],
  links: [
    { label: 'Jednostka analizy', lessonId: '0.3' },
    { label: 'Wykres kwantyl–kwantyl', lessonId: '1.8' },
    { label: 'Efekt schematu', lessonId: '5.8' },
    { label: 'Dzwon średnich i długie ogony', lessonId: '6.3' },
    { label: 'Bootstrap dla danych zależnych', lessonId: '6.9' },
    { label: 'Test permutacyjny', lessonId: '7.1' },
    { label: 'Test z osobnymi błędami standardowymi (Welch)', lessonId: '8.B3' },
    { label: 'Test normalności: czego nie mówi', lessonId: '8.E4' },
    { label: 'Szereg z pamięcią (autokorelacja)', lessonId: '10.2' },
    { label: 'Przerwany szereg czasowy', lessonId: '11.7' },
    { label: 'Pseudoreplikacja', lessonId: '12.1' },
  ],
};
