/**
 * Lekcja 1.9 — ściąga: wzory słowne, symbole, terminy PL–EN, Python i SQL (BigQuery), odnośniki.
 * Dane w Pythonie: 10 czasów ładowania z kroków (ta sama stała) i mała tabela z dwiema klasami sprzętu; wyniki
 * w uwagach liczone funkcjami ze src/stats. Python uruchomiony w tej postaci. SQL przejrzany pod składnię BigQuery
 * (tabela `projekt.stacja.sesje`, kolumny jak w lekcjach 1.3 i 1.7), lokalnie nieuruchamialny. Bez C#.
 */
import { fmtFixed, fmtNum } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { mean, sd, zScores } from '../../stats/describe';
import { FLAG_LOAD, LOAD, LOAD_REF, Z_ALARM } from './model';

const py = (xs: readonly number[]): string => xs.map((v) => String(v)).join(', ');
const f2 = (x: number): string => fmtFixed(x, 2);
const zl = Array.from(zScores(LOAD_REF, 0));
const zs1 = Array.from(zScores(LOAD_REF, 1));
const ZFLAG = (FLAG_LOAD - LOAD.mean) / LOAD.sd;

/** Druga tabela: dwie klasy sprzętu, czas klatki (ms). */
const WEAK = [23, 25, 25, 27];
const STRONG = [14, 16, 16, 20];
const zStrongTop = (STRONG[3] - mean(STRONG)) / sd(STRONG, 0);
const zAllTop = (STRONG[3] - mean([...WEAK, ...STRONG])) / sd([...WEAK, ...STRONG], 0);

export const sheet: Sheet = {
  words: [
    {
      name: 'wynik z',
      formula: '(wartość − średnia) / odchylenie',
      note: `Ile odchyleń dzieli wartość od średniej grupy odniesienia. Ładowanie ${fmtNum(FLAG_LOAD)} s z lekcji: (${fmtNum(FLAG_LOAD)} − ${fmtNum(LOAD.mean)}) / ${fmtNum(LOAD.sd)} = ${fmtNum(FLAG_LOAD - LOAD.mean)} / ${fmtNum(LOAD.sd)} = ${f2(ZFLAG)}.`,
    },
    {
      name: 'wartość z wyniku z',
      formula: 'średnia + wynik z × odchylenie',
      note: `Próg z = ${fmtNum(Z_ALARM)} dla ładowań z lekcji: ${fmtNum(LOAD.mean)} + ${fmtNum(Z_ALARM)} × ${fmtNum(LOAD.sd)} = ${fmtNum(LOAD.mean + Z_ALARM * LOAD.sd)} s.`,
    },
    { name: 'po standaryzacji', formula: 'średnia = 0, odchylenie = 1, kształt bez zmian', note: `Skośność i długi ogon zostają: wynik z = ${fmtNum(Z_ALARM)} znaczy w każdej kolumnie inny odsetek sesji.` },
  ],
  symbols: [
    { tex: 'z_i = \\frac{x_i - \\bar{x}}{s}', words: 'wynik z wartości numer i: odległość od średniej x̄ w odchyleniach s (odchylenie dzielone przez liczbę wartości)' },
    { tex: 'x_i = \\bar{x} + z_i \\cdot s', words: 'z wyniku z z powrotem na jednostki: średnia plus wynik z razy odchylenie' },
    { tex: '\\bar{z} = 0,\\ s_z = 1', words: 'po standaryzacji średnia wyników z wynosi 0, a ich odchylenie 1' },
  ],
  english: [
    { pl: 'standaryzacja', en: 'standardization (z-score normalization)' },
    { pl: 'wynik z', en: 'z-score (standard score)' },
    { pl: 'grupa odniesienia', en: 'reference group' },
    { pl: 'przesunięcie', en: 'shift (centering)' },
    { pl: 'rozciągnięcie', en: 'scaling' },
  ],
  python: [
    {
      title: 'Wyniki z w scipy i pułapka pandas',
      code:
        'import numpy as np\n' +
        'import pandas as pd\n' +
        'from scipy import stats\n\n' +
        `ladowanie_s = np.array([${py(LOAD_REF)}])  # 10 sesji odniesienia z lekcji\n` +
        'z = stats.zscore(ladowanie_s)  # ddof=0: odchylenie przez liczbę, jak w lekcji\n' +
        'print("wyniki z:", np.round(z, 2))\n' +
        'print("średnia:", round(z.mean(), 10), "odchylenie:", z.std())\n' +
        's = pd.Series(ladowanie_s)\n' +
        'print("pandas (n - 1):", np.round(((s - s.mean()) / s.std()).to_numpy(), 2))\n' +
        `print("próg z = ${fmtNum(Z_ALARM)} w sekundach:", ladowanie_s.mean() + ${fmtNum(Z_ALARM)} * ladowanie_s.std())`,
      note: `Wynik: wyniki z od ${f2(Math.min(...zl))} do ${f2(Math.max(...zl))}, średnia 0, odchylenie 1; pandas dzieli przez n − 1, więc daje mniejsze liczby (największa ${f2(Math.max(...zs1))} zamiast ${f2(Math.max(...zl))}); próg ${fmtNum(LOAD.mean + Z_ALARM * LOAD.sd)} s. Python pisze liczby z kropką. \`sklearn.preprocessing.StandardScaler\` też dzieli przez liczbę (ddof = 0).`,
    },
    {
      title: 'Wynik z w grupach odniesienia',
      code:
        'import pandas as pd\n' +
        'from scipy import stats\n\n' +
        'df = pd.DataFrame({\n' +
        `    "klasa_sprzetu": ["slaby"] * ${WEAK.length} + ["mocny"] * ${STRONG.length},\n` +
        `    "czas_klatki_ms": [${py(WEAK)}, ${py(STRONG)}],\n` +
        '})\n' +
        'df["z_w_grupie"] = df.groupby("klasa_sprzetu")["czas_klatki_ms"].transform(stats.zscore)\n' +
        'df["z_calosc"] = stats.zscore(df["czas_klatki_ms"])\n' +
        'print(df.round(2))',
      note: `Sesja ${fmtNum(STRONG[3])} ms na mocnym sprzęcie: względem całości z = ${f2(zAllTop)} (zwyczajna), względem swojej klasy sprzętu z = ${f2(zStrongTop)}. Wynik z zależy od grupy odniesienia.`,
    },
  ],
  sql: [
    {
      title: 'Wynik z w oknie: strefa i klasa sprzętu',
      code:
        'SELECT\n' +
        '  uzytkownik,\n' +
        '  strefa,\n' +
        '  klasa_sprzetu,\n' +
        '  czas_klatki_ms,\n' +
        '  SAFE_DIVIDE(\n' +
        '    czas_klatki_ms - AVG(czas_klatki_ms) OVER w,\n' +
        '    STDDEV_POP(czas_klatki_ms) OVER w\n' +
        '  ) AS wynik_z\n' +
        'FROM `projekt.stacja.sesje`\n' +
        "WHERE DATE(czas_startu) = DATE '2026-11-10'\n" +
        'WINDOW w AS (PARTITION BY strefa, klasa_sprzetu)\n' +
        'ORDER BY wynik_z DESC;',
      note: '`STDDEV_POP` dzieli przez liczbę (jak w lekcji), `STDDEV` — przez liczbę − 1. Okno `w` to grupa odniesienia: ta sama strefa i ten sam sprzęt. `SAFE_DIVIDE` daje NULL, gdy odchylenie w grupie wynosi 0. Założenia: jeden wiersz na sesję, `czas_startu` typu TIMESTAMP.',
    },
    {
      title: 'Próg z wyniku z w milisekundach',
      code:
        'WITH miary AS (\n' +
        '  SELECT\n' +
        '    strefa,\n' +
        '    klasa_sprzetu,\n' +
        '    AVG(czas_klatki_ms) AS srednia,\n' +
        '    STDDEV_POP(czas_klatki_ms) AS odchylenie\n' +
        '  FROM `projekt.stacja.sesje`\n' +
        "  WHERE DATE(czas_startu) = DATE '2026-11-10'\n" +
        '  GROUP BY strefa, klasa_sprzetu\n' +
        ')\n' +
        'SELECT\n' +
        '  strefa,\n' +
        '  klasa_sprzetu,\n' +
        '  srednia,\n' +
        '  odchylenie,\n' +
        `  srednia + ${fmtNum(Z_ALARM)} * odchylenie AS prog_ms\n` +
        'FROM miary\n' +
        'ORDER BY strefa, klasa_sprzetu;',
      note: 'Próg ustalasz w wynikach z, a do alarmu wpisujesz `prog_ms` swojej grupy. Przy długim ogonie (czas ładowania) próg licz raczej z odsetka: `APPROX_QUANTILES(x, 100)[OFFSET(99)]` to p99.',
    },
  ],
  links: [
    { label: 'Odchylenie standardowe', lessonId: '1.4' },
    { label: 'Wynik z i wartości odstające', lessonId: '1.6' },
    { label: 'Kształt rozkładu: skośność i długi ogon', lessonId: '1.7' },
    { label: 'Położenie w szeregu: dystrybuanta empiryczna', lessonId: '1.8' },
    { label: 'Korelacja jako średni iloczyn wyników z', lessonId: '1.10' },
    { label: 'Paradoks Simpsona: skład grup', lessonId: '1.14' },
    { label: 'Rozkład normalny', lessonId: '3.9' },
    { label: 'Przekształcenia: logarytm i inne', lessonId: '3.20' },
    { label: 'Progi anomalii', lessonId: '10.6' },
  ],
};
