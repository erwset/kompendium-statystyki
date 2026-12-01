/** Lekcja 5.16 — ściąga: wzory słowne, symbole, PL–EN, Python (pandas, numpy) i SQL (BigQuery), odnośniki. */
import type { Sheet } from '../../engine/types';

export const sheet: Sheet = {
  words: [
    { name: 'czas stanu', formula: 'chwila następnego wiersza − chwila tego wiersza', note: 'Ostatni wiersz trwa do końca sesji.' },
    { name: 'czas w strefie', formula: 'suma odstępów od wiersza do następnego wiersza w tej strefie' },
    { name: 'udział czasu w strefie', formula: 'czas w strefie / długość sesji' },
    { name: 'liczba wierszy zapisu okresowego', formula: 'czas sesji / odstęp + 1', note: 'Pierwszy wiersz leży w chwili 0.' },
    { name: 'zapis przy zmianie', formula: 'wiersz, gdy zmiana od ostatnio zapisanej wartości (w którąkolwiek stronę) ≥ próg albo od ostatniego wiersza minął puls', note: 'Próg ruchu to najmniejsza zmiana, która uruchamia zapis.' },
    { name: 'błąd długości odstępu przy drżeniu', formula: '√2 × drżenie zegara', note: 'Oba końce odstępu drżą niezależnie.' },
    { name: 'typowy błąd prędkości odcinka', formula: '√2 × drżenie zegara / planowany odstęp × prędkość', note: 'Tylko przy zapisanym czasie planowanym. Z czasem faktycznym błąd znika.' },
    { name: 'koniec sesji', formula: 'brak wiersza dłużej niż dwa pulsy', note: 'Wymaga bicia serca. Bez niego postój i awaria wyglądają tak samo.' },
  ],
  symbols: [
    { tex: '\\Delta t_i = t_{i+1} - t_i', words: 'czas stanu i = chwila następnego wiersza − chwila wiersza i' },
    { tex: '\\sigma_\\Delta = \\sqrt{2}\\,\\sigma_{zegara}', words: 'rozrzut różnicy dwóch niezależnych chwil = pierwiastek z dwóch × rozrzut zegara' },
  ],
  english: [
    { pl: 'próbkowanie okresowe', en: 'periodic (fixed-interval) sampling' },
    { pl: 'zapis przy zmianie', en: 'event-driven logging' },
    { pl: 'próg zapisu', en: 'deadband' },
    { pl: 'bicie serca', en: 'heartbeat' },
    { pl: 'drżenie zegara', en: 'clock jitter' },
    { pl: 'zapis zdarzeń', en: 'event logging' },
    { pl: 'budżet wierszy', en: 'row budget' },
  ],
  python: [
    {
      title: 'Czas w strefach z odstępów (pandas)',
      code: `import pandas as pd

wiersze = pd.DataFrame({
    'czas': [0, 40, 46, 220, 228],
    'strefa': ['Hol', 'Tunel', 'Arena', 'Tunel', 'Hol'],
})
koniec = 300  # koniec sesji (s)

# każdy wiersz trwa do następnego, ostatni do końca sesji
wiersze['trwa'] = wiersze['czas'].shift(-1).fillna(koniec) - wiersze['czas']
print(wiersze.groupby('strefa')['trwa'].sum())  # Arena 174, Hol 112, Tunel 14
print(wiersze.groupby('strefa').size())         # liczba wierszy: Hol 2, Tunel 2, Arena 1`,
      note: 'Arena trwała 174 s, ale ma jeden wiersz z pięciu. Przy wielu sesjach przesuwaj czasy w obrębie sesji (groupby po sesja_id), a ostatni wiersz każdej sesji uzupełniaj końcem tej sesji.',
    },
    {
      title: 'Zapis przy ruchu z gęstych danych',
      code: `import numpy as np

def zapis_przy_ruchu(t, x, prog, puls=None):
    """t: chwile (s), x: tablica N x 3 (m). Zwraca numery wierszy do zapisu."""
    zapisane = [0]
    for i in range(1, len(t)):
        ruch = np.linalg.norm(x[i] - x[zapisane[-1]]) >= prog
        cisza = puls is not None and t[i] - t[zapisane[-1]] >= puls
        if ruch or cisza:
            zapisane.append(i)
    return zapisane

t = np.arange(0, 30, 0.05)                       # 30 s co 0,05 s
x = np.zeros((len(t), 3))
x[:, 0] = np.minimum(1.4 * t, 14.0)              # idzie 10 s, potem stoi
a = zapis_przy_ruchu(t, x, 0.5)
b = zapis_przy_ruchu(t, x, 0.5, puls=5)
print(len(a), t[a[-1]])                          # 26 10.0
print(len(b), t[b[-1]], np.diff(t[b]).max())     # 29 25.0 5.0`,
      note: 'Bez pulsu ostatni wiersz leży w 10 s, choć sesja trwa dalej. Z pulsem są 3 dodatkowe wiersze, a najdłuższy odstęp wynosi 5 s.',
    },
    {
      title: 'Błąd prędkości z czasu planowanego (drżenie zegara)',
      code: `import numpy as np

rng = np.random.default_rng(1)
plan = np.arange(0, 600.5, 0.5)                  # planowane chwile co 0,5 s
faktyczny = plan + rng.normal(0, 0.05, size=len(plan))   # drżenie 0,05 s

# gracz idzie równo: prędkość z czasu planowanego myli się o błąd względny odstępu
blad = np.diff(faktyczny) / 0.5 - 1
print(round(blad.std(), 3))                      # 0.143
print(np.sqrt(2) * 0.05 / 0.5)                   # 0.1414...`,
      note: 'Wynik symulacji 0,143 (ziarno 1) zgadza się ze wzorem słownym z lekcji (0,141). Z czasem faktycznym w tabeli błąd znika.',
    },
  ],
  sql: [
    {
      title: 'Czas w strefach z odstępów między wierszami',
      code: `WITH wiersze AS (
  SELECT
    p.sesja_id,
    p.strefa,
    p.czas,
    LEAD(p.czas) OVER (PARTITION BY p.sesja_id ORDER BY p.czas) AS nastepny_czas,
    TIMESTAMP_ADD(s.czas_startu, INTERVAL CAST(ROUND(s.dlugosc_min * 60) AS INT64) SECOND) AS koniec
  FROM \`projekt.stacja.probki_pozycji\` AS p
  JOIN \`projekt.stacja.sesje\` AS s USING (sesja_id)
)
SELECT
  strefa,
  SUM(TIMESTAMP_DIFF(IFNULL(nastepny_czas, koniec), czas, MILLISECOND)) / 1000 AS sekundy
FROM wiersze
GROUP BY strefa
ORDER BY sekundy DESC;`,
      note: 'Okno liczymy w podzapytaniu (WITH), bo SUM nie może stać bezpośrednio na LEAD w tym samym SELECT. Ostatni wiersz sesji trwa do jej końca.',
    },
    {
      title: 'Zły sposób: udział z liczby wierszy (tylko do porównania)',
      code: `SELECT
  strefa,
  COUNT(*) / SUM(COUNT(*)) OVER () AS udzial_z_wierszy
FROM \`projekt.stacja.probki_pozycji\`
GROUP BY strefa
ORDER BY udzial_z_wierszy DESC;`,
      note: 'Przy zapisie przy zmianie ten wynik mierzy czas marszu, nie czas. Porównaj go z poprzednim zapytaniem.',
    },
    {
      title: 'Przerwy w wierszach dłuższe niż dwa pulsy',
      code: `SELECT sesja_id, czas, odstep_s
FROM (
  SELECT
    sesja_id,
    czas,
    TIMESTAMP_DIFF(czas, LAG(czas) OVER (PARTITION BY sesja_id ORDER BY czas), MILLISECOND) / 1000 AS odstep_s
  FROM \`projekt.stacja.probki_pozycji\`
)
WHERE odstep_s > 10  -- dwa pulsy po 5 s
ORDER BY odstep_s DESC;`,
      note: 'Z pulsem co 5 s taka przerwa znaczy koniec sesji albo utratę logów. Bez pulsu może to być zwykły postój.',
    },
  ],
  links: [
    { label: 'Obciążenia doboru: utrata logów i cenzurowanie', lessonId: '5.12' },
    { label: 'Częstość i aliasing', lessonId: '5.13' },
    { label: 'Trajektoria z próbek', lessonId: '5.14' },
    { label: 'Co klatkę czy co czas', lessonId: '5.15' },
    { label: 'Miary trajektorii', lessonId: '12.5' },
    { label: 'FPS i czas klatki', lessonId: '12.8' },
  ],
};
