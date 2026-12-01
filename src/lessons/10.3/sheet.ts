// Lekcja 10.3 — ściąga.
import type { Sheet } from '../../engine/types';

const PY_LINE = `import numpy as np
import pandas as pd

rng = np.random.default_rng(7)
minuty = 240
s = pd.Series(20 + rng.normal(0, 1, minuty))   # minutowy czas klatki [ms]
s[120:] += 1.5                                 # wdrożenie w minucie 120

srednia_kroczaca = s.rolling(16).mean()
wykladnicze = s.ewm(alpha=2 / 17, adjust=False).mean()   # span=16 daje to samo α
prog = 20 + 3 * 0.25
print(round(srednia_kroczaca[20:111].std(ddof=0), 3))
print((srednia_kroczaca[120:] > prog).idxmax(), (wykladnicze[120:] > prog).idxmax())`;

const PY_STEP = `import numpy as np
import pandas as pd

step = pd.Series(np.r_[np.zeros(20), np.ones(40)])   # skok w minucie 20
ma = step.rolling(16).mean()
ew = step.ewm(alpha=2 / 17, adjust=False).mean()
po = lambda linia, czesc: (linia[20:] >= czesc).idxmax() - 20   # minuty po skoku
print(po(ma, 0.5), po(ma, 0.9), po(ew, 0.5), po(ew, 0.9))`;

const SQL_MA = `-- średnia krocząca z 16 minut (bieżąca + 15 poprzednich)
WITH minuty AS (
  SELECT TIMESTAMP_TRUNC(czas, MINUTE) AS minuta, AVG(czas_klatki_ms) AS ms
  FROM \`projekt.stacja.klatki\`
  WHERE strefa = 'arena' AND DATE(czas) = '2026-03-02'
  GROUP BY minuta
)
SELECT
  minuta,
  ms,
  AVG(ms) OVER (ORDER BY minuta ROWS BETWEEN 15 PRECEDING AND CURRENT ROW) AS srednia_kroczaca_ms
FROM minuty
ORDER BY minuta;`;

const SQL_EW = `-- wygładzanie wykładnicze (α = 0,118) przybliżone sumą ważoną 60 ostatnich minut
WITH minuty AS (
  SELECT TIMESTAMP_TRUNC(czas, MINUTE) AS minuta, AVG(czas_klatki_ms) AS ms
  FROM \`projekt.stacja.klatki\`
  WHERE strefa = 'arena' AND DATE(czas) = '2026-03-02'
  GROUP BY minuta
)
SELECT
  a.minuta,
  SUM(POW(1 - 0.118, TIMESTAMP_DIFF(a.minuta, b.minuta, MINUTE)) * b.ms)
    / SUM(POW(1 - 0.118, TIMESTAMP_DIFF(a.minuta, b.minuta, MINUTE))) AS wykladnicze_ms
FROM minuty AS a
JOIN minuty AS b
  ON b.minuta BETWEEN TIMESTAMP_SUB(a.minuta, INTERVAL 59 MINUTE) AND a.minuta
GROUP BY a.minuta
ORDER BY a.minuta;`;

export const sheet: Sheet = {
  words: [
    { name: 'odchylenie linii (średnia krocząca)', formula: 'odchylenie surowe / pierwiastek z okna', note: 'Tylko przy niezależnych minutach.' },
    { name: 'odchylenie linii (wykładnicze)', formula: 'odchylenie surowe × pierwiastek z (α / (2 − α))' },
    { name: 'α o tym samym spokoju co okno', formula: '2 / (okno + 1)' },
    { name: 'średnie opóźnienie wygładzenia (średnia krocząca)', formula: '(okno − 1) / 2' },
    { name: 'średnie opóźnienie wygładzenia (wykładnicze)', formula: '(1 − α) / α' },
    { name: 'część skoku po j minutach (średnia krocząca)', formula: '(j + 1) / okno', note: 'Minuta skoku to j = 0; całość po (okno − 1) minutach.' },
    { name: 'część skoku po j minutach (wykładnicze)', formula: '1 − (1 − α) do potęgi (j + 1)' },
    { name: 'średnie opóźnienie na krzywej kompromisu', formula: '(1 / spokój² − 1) / 2', note: 'Spokój = odchylenie linii przy odchyleniu surowym 1; ta sama krzywa dla obu metod.' },
    { name: 'próg „widać zmianę”', formula: 'poziom + 3 × odchylenie linii' },
  ],
  symbols: [
    { tex: '\\sigma_{\\text{MA}} = \\sigma/\\sqrt{w}', words: 'odchylenie po średniej z w punktów = odchylenie surowe przez pierwiastek z okna' },
    { tex: '\\sigma_{\\text{EWMA}} = \\sigma\\sqrt{\\alpha/(2-\\alpha)}', words: 'odchylenie po wygładzaniu wykładniczym = odchylenie surowe razy pierwiastek z (α / (2 − α))' },
    { tex: '\\bar L = (w-1)/2 = (1-\\alpha)/\\alpha', words: 'średnie opóźnienie wygładzenia' },
    { tex: '\\alpha = 2/(w+1)', words: 'α o tym samym spokoju co okno w' },
  ],
  english: [
    { pl: 'opóźnienie wygładzenia', en: 'smoothing lag' },
    { pl: 'odpowiedź na skok', en: 'step response' },
    { pl: 'średnia krocząca', en: 'moving average' },
    { pl: 'wygładzanie wykładnicze', en: 'exponential smoothing (EWMA)' },
    { pl: 'spokój linii (odchylenie po wygładzeniu)', en: 'noise reduction' },
    { pl: 'efekt Słuckiego (fale z wygładzonego szumu)', en: 'Slutsky effect' },
  ],
  python: [
    { title: 'Dwie linie i minuta przekroczenia progu', code: PY_LINE, note: 'Pierwszy wiersz to odchylenie linii przed wdrożeniem (0,273 ms), drugi — minuty przekroczenia progu: w tym przebiegu obie linie przekraczają próg w minucie 131.' },
    { title: 'Odpowiedź na skok', code: PY_STEP, note: 'Wydruk: 7 14 5 18 (połowa i 90% skoku: średnia krocząca, potem wykładnicze).' },
  ],
  sql: [
    { title: 'Średnia krocząca w BigQuery', code: SQL_MA },
    { title: 'Wygładzanie wykładnicze w BigQuery (przybliżenie)', code: SQL_EW, note: 'Rekurencji BigQuery nie liczy w oknie; waga minuty sprzed 60 minut to ok. 0,0005, więc ucięcie nic nie zmienia. Dokładnie — w Pythonie.' },
  ],
  links: [
    { label: 'Szeregi czasowe i wygładzanie', lessonId: '1.16' },
    { label: 'Błąd standardowy', lessonId: '6.2' },
    { label: 'Autokorelacja', lessonId: '10.2' },
    { label: 'Wykrywanie anomalii', lessonId: '10.6' },
    { label: 'Wykrywanie punktu zmiany', lessonId: '10.7' },
    { label: 'Przerwany szereg czasowy', lessonId: '11.7' },
  ],
};
