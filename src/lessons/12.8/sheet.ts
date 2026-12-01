/** Lekcja 12.8 — ściąga (Python i SQL BigQuery). */
import type { Sheet } from '../../engine/types';

const PY_SREDNIE = `import numpy as np
from scipy import stats

# przelot: Taras 120 s po 10 ms, Hol 60 s po 12,5 ms, Arena 60 s po 20 ms
ms = np.concatenate([np.full(12000, 10.0), np.full(4800, 12.5), np.full(3000, 20.0)])

fps = len(ms) / (ms.sum() / 1000)       # dobra: klatki / czas
zla = (1000 / ms).mean()                # zła: średnia chwilowych FPS
harm = stats.hmean(1000 / ms)           # średnia harmoniczna = dobra
odcinki = np.mean([100, 80, 50])        # zła: średnia FPS odcinków
print(round(fps, 1), round(zla, 1), round(harm, 1), round(odcinki, 1))`;

const PY_PLYNNOSC = `import numpy as np

rng = np.random.default_rng(1)
n = 3100
ms = 20 * np.exp(rng.normal(0, 0.1, n) - 0.1**2 / 2)   # Arena, średni sprzęt, drganie ±10%
ms = ms + 100 * (rng.random(n) < 0.01)                   # przycięcia: 1 klatka na 100, +100 ms
ms = ms[np.cumsum(ms) <= 60000]                          # jedna minuta

print('klatki:', len(ms), '| średni FPS:', round(len(ms) / (ms.sum() / 1000), 1))
print('mediana, p95, p99 [ms]:', np.percentile(ms, [50, 95, 99]).round(1))
worst = np.sort(ms)[-int(np.ceil(len(ms) / 100)):]
print('1% najgorszych:', round(1000 / worst.mean(), 1), 'FPS')
print('przycięcia na minutę:', round((ms > 50).sum() / (ms.sum() / 60000), 1))`;

const PY_WARSTWY = `import numpy as np

fps_przed = np.array([40, 50, 62.5])     # Arena: słaby, średni, mocny
fps_po = fps_przed + 2                   # build 1.6: +2 FPS w każdej klasie
udz_przed = np.array([0.25, 0.45, 0.30]) # udział czasu gry
udz_po = np.array([0.40, 0.40, 0.20])
print(udz_przed @ fps_przed, udz_po @ fps_po, udz_przed @ fps_po)`;

const SQL_WARSTWY = `-- średni FPS i płynność w warstwach strefa × sprzęt
SELECT k.strefa, s.klasa_sprzetu,  -- 0 słaby, 1 średni, 2 mocny
  COUNT(*) / (SUM(k.czas_klatki_ms) / 1000) AS sredni_fps,
  APPROX_QUANTILES(k.czas_klatki_ms, 100)[OFFSET(50)] AS mediana_ms,
  APPROX_QUANTILES(k.czas_klatki_ms, 100)[OFFSET(95)] AS p95_ms,
  COUNTIF(k.czas_klatki_ms > 50) / (SUM(k.czas_klatki_ms) / 60000) AS przyciecia_na_min,
  SUM(k.czas_klatki_ms) / 60000 AS minuty_gry
FROM \`projekt.stacja.klatki\` AS k
JOIN \`projekt.stacja.sesje\` AS s USING (sesja_id)
GROUP BY k.strefa, s.klasa_sprzetu
ORDER BY k.strefa, s.klasa_sprzetu;`;

const SQL_NAJGORSZE = `-- „1% najgorszych”: najdłuższy 1% klatek w każdej strefie
WITH r AS (
  SELECT strefa, czas_klatki_ms,
    PERCENT_RANK() OVER (PARTITION BY strefa ORDER BY czas_klatki_ms DESC) AS pr
  FROM \`projekt.stacja.klatki\`
)
SELECT strefa, 1000 / AVG(czas_klatki_ms) AS fps_1proc_najgorszych
FROM r
WHERE pr < 0.01
GROUP BY strefa;
-- nigdy AVG(fps): wiersz to klatka, więc szybkie klatki głosują częściej`;

const SQL_SKLAD = `-- Arena przed i po buildzie: skład własny i skład czasu gry sprzed buildu
WITH w AS (
  SELECT s.build, s.klasa_sprzetu,
    COUNT(*) / (SUM(k.czas_klatki_ms) / 1000) AS fps,
    SUM(k.czas_klatki_ms) AS czas_ms
  FROM \`projekt.stacja.klatki\` AS k
  JOIN \`projekt.stacja.sesje\` AS s USING (sesja_id)
  WHERE k.strefa = 'arena' AND s.build IN ('1.5', '1.6')
  GROUP BY s.build, s.klasa_sprzetu
),
u AS (
  SELECT klasa_sprzetu, czas_ms / SUM(czas_ms) OVER () AS udzial_przed
  FROM w
  WHERE build = '1.5'
)
SELECT w.build,
  SUM(w.czas_ms * w.fps) / SUM(w.czas_ms) AS sredni_fps,     -- wagi: własny czas gry
  SUM(u.udzial_przed * w.fps) AS sredni_fps_sklad_przed      -- wagi: czas gry sprzed buildu
FROM w JOIN u USING (klasa_sprzetu)
GROUP BY w.build;`;

export const sheet: Sheet = {
  words: [
    { name: 'średni FPS', formula: 'liczba klatek / łączny czas [s] = 1000 / średni czas klatki [ms]' },
    { name: 'średni FPS z odcinków', formula: 'suma (czas odcinka × FPS odcinka) / łączny czas' },
    { name: 'chwilowy FPS', formula: '1000 / czas klatki [ms]' },
    { name: 'średnia harmoniczna', formula: 'liczba wartości / suma odwrotności', note: 'średni FPS to średnia harmoniczna chwilowych FPS' },
    { name: '1% najgorszych', formula: '1000 / średnia z najdłuższego 1% czasów klatek [ms]' },
    { name: 'tempo przycięć', formula: 'przycięcia / minuty gry', note: 'albo przycięcia / liczba klatek × 1000 — nie mieszaj tych dwóch' },
    { name: 'średni FPS całości', formula: 'suma (udział czasu gry grupy × FPS grupy)', note: 'wagi to czas gry, nie liczba sesji' },
  ],
  symbols: [
    { tex: '\\overline{FPS} = N / \\sum_i t_i = 1000 / \\bar{t}', words: 'N — liczba klatek; t_i — czas i-tej klatki (w mianowniku pierwszego ilorazu w sekundach); t z kreską — średni czas klatki w ms' },
    { tex: 'H = n / \\sum_i (1 / x_i)', words: 'średnia harmoniczna: n wartości podzielone przez sumę ich odwrotności' },
  ],
  english: [
    { pl: 'średni FPS', en: 'average FPS (frames / time)' },
    { pl: 'chwilowy FPS', en: 'instantaneous FPS' },
    { pl: 'średnia harmoniczna', en: 'harmonic mean' },
    { pl: '1% najgorszych klatek', en: '1% low (FPS)' },
    { pl: 'przycięcie', en: 'stutter (hitch)' },
    { pl: 'czas klatki', en: 'frame time' },
  ],
  python: [
    { title: 'Trzy średnie FPS z tych samych klatek', code: PY_SREDNIE, note: 'Wydruk (Python pisze kropkę dziesiętną): 82,5 · 87,6 · 82,5 · 76,7 — dobra, chwilowe, harmoniczna, odcinki.' },
    { title: 'Płynność minuty Areny: percentyle, „1% najgorszych”, przycięcia', code: PY_PLYNNOSC, note: 'Wydruk: 2 857 klatek, średni FPS 47,6; mediana, p95, p99: 19,9 · 23,7 · 67,6 ms (p99 trafia między zwykłe klatki a przycięcia, dlatego jest chwiejny); 1% najgorszych 8,3 FPS; 29,0 przycięć na minutę.' },
    { title: 'Średni FPS całości przed, po i przy składzie sprzed', code: PY_WARSTWY, note: 'Wydruk: 51,25 · 50,5 · 53,25 (przed, po, po przy składzie sprzed).' },
  ],
  sql: [
    { title: 'Średni FPS, mediana, p95 i przycięcia w warstwach', code: SQL_WARSTWY, note: 'Klasa sprzętu jest w tabeli sesji, więc łączymy ją z klatkami po sesja_id.' },
    { title: '„1% najgorszych klatek” w strefach', code: SQL_NAJGORSZE },
    { title: 'Przed i po buildzie przy stałym składzie', code: SQL_SKLAD, note: 'Druga kolumna odpowiada na pytanie: co by było, gdyby skład czasu gry się nie zmienił.' },
  ],
  links: [
    { label: 'Mediana i percentyle', lessonId: '1.2' },
    { label: 'Średnia ważona i średnia ze średnich', lessonId: '1.13' },
    { label: 'Warstwy i efekt składu', lessonId: '1.14' },
    { label: 'Przekształcenia: średnia nie przechodzi przez odwrotność', lessonId: '3.20' },
    { label: 'Co klatkę czy co czas', lessonId: '5.15' },
    { label: 'Rozkład zmiany metryki', lessonId: '11.12' },
    { label: 'Wartości skrajne', lessonId: '14.17' },
  ],
};
