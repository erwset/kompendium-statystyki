/**
 * Lekcja 1.5 — ściąga: wzory słowne, symbole, terminy PL–EN, Python i SQL (BigQuery), odnośniki. Bez C#.
 * Python uruchomiony w tej postaci (numpy, pandas). SQL przejrzany pod składnię BigQuery
 * (tabela `projekt.stacja.sesje`, kolumny jak w lekcjach 0.2 i 1.1), lokalnie nieuruchamialny.
 */
import { fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { chi2Cdf } from '../../stats/dist';
import type { Sheet } from '../../engine/types';
import { EX, N_BASE, TRIALS, TRUE_MEAN, TRUE_SD, TRUE_VAR, expectedSd, factor, stepNo } from './model';

const LIST = EX.values.map((v) => fmtInt(v)).join(', ');
const py = (x: number): string => fmtNum(x, 2);

export const sheet: Sheet = {
  words: [
    { name: 'wariancja z próby', formula: 'suma kwadratów odchyleń od średniej z próby / (liczba − 1)', note: `Próba z kroku ${fmtInt(stepNo('proba'))}: ${fmtNum(EX.ss)} / ${fmtInt(EX.n - 1)} = ${fmtNum(EX.ss / (EX.n - 1))} ms². Przez liczbę wyszłoby ${fmtNum(EX.ss)} / ${fmtInt(EX.n)} = ${fmtNum(EX.ss / EX.n)} ms².` },
    { name: 'średni wynik przez liczbę', formula: 'prawdziwa wariancja × (liczba − 1) / liczba', note: `Przy ${fmtInt(N_BASE)} sesjach: ${fmtNum(TRUE_VAR)} × ${fmtInt(N_BASE - 1)} / ${fmtInt(N_BASE)} = ${fmtNum(TRUE_VAR * factor(N_BASE))} ms². Zaniżenie = 1 / liczba.` },
    { name: 'suma kwadratów od prawdziwej średniej', formula: 'suma od średniej z próby + liczba × (średnia z próby − prawdziwa średnia)²', note: `Krok ${fmtInt(stepNo('dlaczego'))}: ${fmtNum(EX.ss)} + ${fmtInt(EX.n)} × ${fmtNum(EX.gap * EX.gap)} = ${fmtNum(EX.ssTrue)}.` },
    { name: 'stopnie swobody wariancji', formula: 'liczba − 1', note: 'Odchylenia od średniej sumują się do zera, więc ostatnie wynika z pozostałych.' },
  ],
  symbols: [
    { tex: 's^2 = \\frac{1}{n-1}\\sum (x_i - \\bar{x})^2', words: 'wariancja z próby = suma kwadratów odchyleń od średniej z próby / (liczba − 1)' },
    { tex: '\\sigma^2', words: 'prawdziwa wariancja całości (z generatora)' },
    { tex: '\\mathbb{E}[\\cdot]', words: 'średnio, w wielu powtórzeniach' },
    { tex: '\\mathbb{E}\\!\\left[\\tfrac{1}{n}\\sum (x_i-\\bar{x})^2\\right] = \\tfrac{n-1}{n}\\sigma^2', words: 'średni wynik dzielenia przez liczbę = prawdziwa wariancja × (liczba − 1) / liczba' },
  ],
  english: [
    { pl: 'obciążenie', en: 'bias' },
    { pl: 'stopnie swobody', en: 'degrees of freedom' },
    { pl: 'poprawka Bessela', en: "Bessel's correction" },
    { pl: 'wariancja z próby', en: 'sample variance' },
    { pl: 'wariancja całości', en: 'population variance' },
  ],
  python: [
    {
      title: 'Dwa dzielniki: numpy kontra pandas',
      code:
        'import numpy as np\n' +
        'import pandas as pd\n\n' +
        `czas_klatki_ms = np.array([${LIST}])\n` +
        'print(np.var(czas_klatki_ms))          # przez liczbę (ddof=0)\n' +
        'print(np.var(czas_klatki_ms, ddof=1))  # przez liczbę - 1\n' +
        'print(pd.Series(czas_klatki_ms).var()) # pandas: domyślnie ddof=1',
      note: `Wynik: ${py(EX.ss / EX.n)}, ${py(EX.ss / (EX.n - 1))}, ${py(EX.ss / (EX.n - 1))} (Python pisze z kropką). numpy domyślnie dzieli przez liczbę, pandas przez liczbę − 1.`,
    },
    {
      title: `Eksperyment: ${fmtInt(TRIALS)} prób po ${fmtInt(N_BASE)} sesji`,
      code:
        'import numpy as np\n\n' +
        'rng = np.random.default_rng(1)\n' +
        `proby = rng.normal(${fmtInt(TRUE_MEAN)}, ${fmtInt(TRUE_SD)}, (${TRIALS}, ${N_BASE}))  # wiersz = jedna próba\n` +
        'przez_n = proby.var(axis=1, ddof=0)\n' +
        'przez_n1 = proby.var(axis=1, ddof=1)\n' +
        'print(przez_n.mean(), przez_n1.mean())\n' +
        `print((przez_n < ${fmtInt(TRUE_VAR)}).mean())          # odsetek prób poniżej prawdy\n` +
        'print(proby.std(axis=1, ddof=1).mean())  # średnie odchylenie przez n - 1',
      note: `Rachunek bez losowania: ${fmtNum(TRUE_VAR * factor(N_BASE))} i ${fmtNum(TRUE_VAR)}; średnie odchylenie ${fmtNum(expectedSd(N_BASE), 2)} (nie ${fmtNum(TRUE_SD)}). Symulacja daje liczby blisko tych, z drobnym szumem losowania; odsetek poniżej prawdy wychodzi blisko ${fmtPct(chi2Cdf(N_BASE, N_BASE - 1))}.`,
    },
  ],
  sql: [
    {
      title: 'VAR_POP kontra VAR_SAMP w małych grupach',
      code:
        'SELECT\n' +
        '  strefa,\n' +
        '  EXTRACT(HOUR FROM czas_startu) AS godzina,\n' +
        '  COUNT(czas_klatki_ms) AS liczba_sesji,\n' +
        '  VAR_POP(czas_klatki_ms) AS wariancja_przez_liczbe,\n' +
        '  VAR_SAMP(czas_klatki_ms) AS wariancja_przez_liczbe_minus_1,\n' +
        '  SAFE_DIVIDE(VAR_POP(czas_klatki_ms), VAR_SAMP(czas_klatki_ms)) AS iloraz\n' +
        'FROM `projekt.stacja.sesje`\n' +
        'WHERE klasa_sprzetu = 2  -- mocny (kody z lekcji 0.2: 0 słaby, 1 średni, 2 mocny)\n' +
        "  AND DATE(czas_startu) = DATE '2026-11-10'\n" +
        'GROUP BY strefa, godzina\n' +
        'HAVING COUNT(czas_klatki_ms) >= 2\n' +
        'ORDER BY liczba_sesji;',
      note: '`VAR_POP` dzieli przez liczbę, `VAR_SAMP` (i `VARIANCE`) przez liczbę − 1. Kolumna `iloraz` to dokładnie (liczba − 1) / liczba: w grupach po kilka sesji różnica jest duża, w grupach po tysiąc znika. Przy jednej sesji `VAR_SAMP` daje NULL, stąd `HAVING`. Założenia: jeden wiersz na sesję, `czas_klatki_ms` typu FLOAT64, `czas_startu` typu TIMESTAMP, `klasa_sprzetu` jako kod INT64.',
    },
  ],
  links: [
    { label: 'Rozrzut: wariancja i odchylenie standardowe', lessonId: '1.4' },
    { label: 'Jak bardzo skacze wynik z próby', lessonId: '6.1' },
    { label: 'Przedział ufności dla średniej', lessonId: '6.2' },
    { label: 'Obciążenie i jego poprawianie', lessonId: '6.4' },
    { label: 'Błąd losowy i obciążenie', lessonId: '5.2' },
    { label: 'Stopnie swobody w rozkładach testowych', lessonId: '3.16' },
  ],
};
