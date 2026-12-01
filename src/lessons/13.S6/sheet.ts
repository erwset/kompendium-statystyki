/** Lekcja 13.S6 — ściąga: wzory słowne badania generatora, kolejność studium, Python i SQL (BigQuery). */
import { fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { CELLS, EXP_RANDOM, EXP_RUSH, FALSE_ALARM, K, RUSH, RUSH_MS, SEED_BITS, SESSIONS, TESTS } from './model';
import { sup } from './scene';

const PY_KOLIZJE = `import numpy as np
import pandas as pd

rng = np.random.default_rng(6)
czas_ms = np.concatenate([4 * 3_600_000 + rng.integers(0, 2_000, 600),   # tłok po restarcie
                          rng.integers(0, 86_400_000, 9_400)])           # reszta doby
df = pd.DataFrame({'ziarno': (1_103_515_245 * czas_ms + 12_345) % 2**31})
pary = df.groupby('ziarno').size().pipe(lambda s: (s * (s - 1) // 2).sum())
n = len(df)
print(pary, round(n * (n - 1) / 2 / 2**31, 3))`;

const PY_TESTY = `import numpy as np
import pandas as pd
from scipy.stats import chisquare

rng = np.random.default_rng(6)
stan = rng.integers(0, 2**31, 10_000)              # ziarna sesji
wiersze = []
for nr in range(1, 6):                             # 5 odrodzeń na sesję
    stan = (1_103_515_245 * stan + 12_345) % 2**31
    wiersze.append(pd.DataFrame({'sesja_id': np.arange(10_000), 'nr': nr, 'punkt': stan % 6}))
df = pd.concat(wiersze).sort_values(['sesja_id', 'nr'])

print(round(chisquare(np.bincount(df.punkt, minlength=6)).pvalue, 2))
nast = df.groupby('sesja_id').punkt.shift(-1)
tab = pd.crosstab(df.punkt, nast)
print((tab.values == 0).sum(), chisquare(tab.values.ravel()).pvalue)`;

const PY_NAPRAWA = `import numpy as np

def generator_odrodzen(gracz_id: int, sesja_id: int) -> np.random.Generator:
    return np.random.Generator(np.random.PCG64(np.random.SeedSequence([gracz_id, sesja_id])))

g = generator_odrodzen(48213, 1001)
print(g.integers(0, 6, 5))                  # integers losuje bez obciążenia modulo
print(generator_odrodzen(48213, 1001).integers(0, 6, 5))
print(round(1 - 0.95**20, 2), 0.031 * 20)`;

export const sheet: Sheet = {
  words: [
    { name: 'oczekiwane pary z tym samym ziarnem', formula: 'liczba sesji × (liczba sesji − 1) / 2 / liczba możliwych ziaren', note: `Kotwica „dobry generator” (paradoks urodzin): ${fmtInt(SESSIONS)} sesji i 2${sup(SEED_BITS)} ziaren → ${fmtFixed(EXP_RANDOM, 3)} pary dziennie.` },
    { name: 'pary w tłoku przy ziarnie z zegara', formula: 'graczy × (graczy − 1) / 2 / liczba milisekund tłoku', note: `${fmtInt(RUSH)} graczy w ${fmtInt(RUSH_MS)} ms → ${fmtFixed(EXP_RUSH, 2)} pary.` },
    { name: 'chi-kwadrat', formula: 'suma (zaobserwowane − oczekiwane)² / oczekiwane', note: `Histogram: ${K} komórek, ${K - 1} stopni swobody. Tablica par: ${CELLS} komórek, ${CELLS - 1} stopni swobody.` },
    { name: 'szansa co najmniej jednego fałszywego alarmu w baterii', formula: '1 − 0,95^liczba testów', note: `${TESTS} testów → ${fmtPct(FALSE_ALARM)}.` },
    { name: 'Holm dla najmniejszego p', formula: 'najmniejsze p × liczba testów', note: 'Wynik powyżej 1 przycinamy do 1; istotne dopiero, gdy wyjdzie poniżej 0,05.' },
    { name: 'kolejność studium', formula: 'kotwica „dobry generator” → źródło ziarna → równomierność → zależności (pary, serie) → przyczyna w przepisie → naprawa → bateria z poprawką' },
  ],
  symbols: [
    { tex: 'E[\\text{kolizje}] = \\binom{n}{2} / N', words: 'oczekiwane kolizje: n po 2 (liczba par sesji) przez liczbę ziaren N' },
    { tex: '\\chi^2 = \\sum (O - E)^2 / E', words: 'chi-kwadrat: suma po komórkach (zaobserwowane O minus oczekiwane E) do kwadratu przez oczekiwane' },
  ],
  english: [
    { pl: 'kolizja ziaren', en: 'seed collision' },
    { pl: 'paradoks urodzin', en: 'birthday problem' },
    { pl: 'test par', en: 'serial test' },
    { pl: 'niskie bity', en: 'low-order bits' },
    { pl: 'ziarno z zegara', en: 'time-based seeding' },
    { pl: 'bateria testów', en: 'test battery (TestU01, PractRand)' },
  ],
  python: [
    { title: 'Kolizje ziaren i kotwica', code: PY_KOLIZJE, note: 'Wydruk: 100 i 0,023 (Python pisze liczby z kropką) — sto par z tym samym ziarnem przy oczekiwanych 0,023.' },
    { title: 'Równomierność i tablica par', code: PY_TESTY, note: 'Wydruk: 0,23, potem 18 i 0,0 (Python pisze liczby z kropką) — histogram przechodzi, a 18 komórek tablicy par jest pustych (p praktycznie 0).' },
    { title: 'Naprawa: generator z identyfikatorów', code: PY_NAPRAWA, note: 'Wydruk: [5 2 5 4 3] dwa razy (ta sama para identyfikatorów → ten sam ciąg, bez zegara), potem 0,64 i 0,62 (Python pisze liczby z kropką).' },
  ],
  sql: [
    { title: 'Ziarna wspólne dla kilku sesji', code: 'SELECT\n  ziarno,\n  COUNT(DISTINCT sesja_id) AS sesji,\n  MIN(czas_startu) AS pierwszy_start,\n  MAX(czas_startu) AS ostatni_start\nFROM `projekt.stacja.sesje`\nWHERE dzien = DATE_SUB(CURRENT_DATE(), INTERVAL 1 DAY)\nGROUP BY ziarno\nHAVING COUNT(DISTINCT sesja_id) > 1\nORDER BY sesji DESC;', note: 'Pary: suma sesji × (sesji − 1) / 2 po wierszach. Starty w tej samej milisekundzie zdradzają ziarno z zegara.' },
    { title: 'Tablica par kolejnych odrodzeń', code: 'WITH kolejne AS (\n  SELECT\n    punkt,\n    LEAD(punkt) OVER (PARTITION BY sesja_id ORDER BY nr) AS nastepny\n  FROM `projekt.stacja.odrodzenia`\n)\nSELECT punkt, nastepny, COUNT(*) AS par\nFROM kolejne\nWHERE nastepny IS NOT NULL\nGROUP BY punkt, nastepny\nORDER BY punkt, nastepny;', note: 'Komórki, których brak w wyniku, są puste — przy LCG mod 6 to wszystkie pary tej samej parzystości.' },
    { title: 'Ziarno ze skrótu identyfikatorów', code: "SELECT\n  sesja_id,\n  FARM_FINGERPRINT(CONCAT('spawn-v2:', uzytkownik, ':', CAST(sesja_id AS STRING))) AS ziarno\nFROM `projekt.stacja.sesje`;", note: 'FARM_FINGERPRINT daje 64-bitową liczbę; sól „spawn-v2” oddziela to ziarno od innych skrótów tych samych identyfikatorów.' },
  ],
  links: [
    { label: 'Co najmniej raz', lessonId: '2.6' },
    { label: 'Paradoks urodzin', lessonId: '2.15' },
    { label: 'Ziarno i stan generatora', lessonId: '4.1' },
    { label: 'Generator liniowy kongruencyjny', lessonId: '4.4' },
    { label: 'Słabe niskie bity', lessonId: '4.6' },
    { label: 'PCG i SplitMix', lessonId: '4.11' },
    { label: 'Generatory licznikowe i skróty', lessonId: '4.12' },
    { label: 'Z bitów na liczbę z zakresu', lessonId: '4.13' },
    { label: 'Jak się bada generator', lessonId: '4.19' },
    { label: 'Losowość w praktyce', lessonId: '4.20' },
    { label: 'Wiele porównań naraz', lessonId: '7.8' },
    { label: 'Test chi-kwadrat zgodności', lessonId: '8.E1' },
    { label: 'Jakość danych', lessonId: '12.11' },
    { label: 'Katalog typowych błędów', lessonId: '13.4' },
  ],
};
