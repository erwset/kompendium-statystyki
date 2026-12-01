import { fmtFixed, fmtInt, fmtNum, krotnie } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { BASE_OPTS, DAYS_BEFORE, DAYS_AFTER, N_BIG, N_SMALL, RATIO_TRUE, SPLITS, biasTruth, ultraShareOf } from './model';

const U0 = fmtFixed(ultraShareOf(DAYS_BEFORE, BASE_OPTS.ultraDiff), 3), U1 = fmtFixed(ultraShareOf(DAYS_AFTER, BASE_OPTS.ultraDiff), 3);
const BIAS = fmtFixed(biasTruth('kalendarz', BASE_OPTS), 2);

const PY_ASSIGN = `import numpy as np
import pandas as pd

rng = np.random.default_rng(7)
n = 2000
df = pd.DataFrame({
    'sesja_id': [f's{i:05d}' for i in range(n)],
    'slaby': rng.random(n) < 0.25,   # klasa_sprzetu = 0
    'nowy': rng.random(n) < 0.19,
})
# przydział skrótem identyfikatora: 0 = stare, 1 = nowe oświetlenie
grp = pd.util.hash_pandas_object('oswietlenie-v1:' + df.sesja_id, index=False) % 2
tab = df.groupby(grp.values)[['slaby', 'nowy']].mean()
print(tab.round(3))
print((tab.diff().iloc[1] * 100).round(1))  # nowe − stare, punkty procentowe`;

const PY_SPLITS = `import numpy as np

rng = np.random.default_rng(7)
slaby = np.r_[np.ones(50), np.zeros(150)]   # 200 sesji, 25% słabego sprzętu
roznice = []
for _ in range(1000):
    p = rng.permutation(slaby)
    roznice.append(100 * (p[:100].mean() - p[100:].mean()))
print(round(np.std(roznice), 2))                                # z symulacji
print(round(100 * np.sqrt(0.25 * 0.75 * (1/100 + 1/100)), 2))   # ze wzoru`;

const PY_CALENDAR = `import numpy as np
from scipy import stats

rng = np.random.default_rng(7)
rytm = np.array([1, 1, 1, 1, 1.2, 1.6, 1.5])          # pn … nd
ultra_dnia = np.array([0.2, 0.2, 0.2, 0.2, 0.3, 0.4, 0.4])
n = 2000
dzien = rng.choice(7, size=n, p=rytm / rytm.sum())
klatka_sprzetu = rng.choice([25.0, 20.0, 16.0], size=n, p=[0.25, 0.45, 0.30])
ultra = rng.random(n) < ultra_dnia[dzien]
klatka = klatka_sprzetu + 3 * ultra + rng.normal(0, 2, n)   # oświetlenie nic nie zmienia
nowe = dzien >= 3                                            # kalendarz: cz–nd
t = stats.ttest_ind(klatka[nowe], klatka[~nowe], equal_var=False)
print(round(klatka[nowe].mean() - klatka[~nowe].mean(), 2), round(t.pvalue, 4))`;

const SQL_ASSIGN = `-- przydział skrótem identyfikatora (sól 'oswietlenie-v1') i tablica równowagi
WITH pierwsze AS (
  SELECT uzytkownik, MIN(dzien) AS pierwszy_dzien
  FROM \`projekt.stacja.sesje\`
  GROUP BY uzytkownik
),
przydzial AS (
  SELECT
    s.sesja_id,
    s.klasa_sprzetu,  -- 0 słaby, 1 średni, 2 mocny
    s.dzien = p.pierwszy_dzien AS nowy_gracz,
    ABS(MOD(FARM_FINGERPRINT(CONCAT('oswietlenie-v1:', CAST(s.sesja_id AS STRING))), 2)) AS grupa
  FROM \`projekt.stacja.sesje\` AS s
  JOIN pierwsze AS p USING (uzytkownik)
  WHERE s.strefa = 'arena' AND s.dzien BETWEEN DATE '2026-03-09' AND DATE '2026-03-15'
)
SELECT
  grupa,
  COUNT(DISTINCT sesja_id) AS sesje,
  AVG(CAST(klasa_sprzetu = 0 AS INT64)) AS slaby,
  AVG(CAST(nowy_gracz AS INT64)) AS nowi
FROM przydzial
GROUP BY grupa;`;

const SQL_CALENDAR = `-- kontrola kalendarza: czy skład i metryka zależą od dnia tygodnia? (1 = niedziela … 7 = sobota)
SELECT
  EXTRACT(DAYOFWEEK FROM dzien) AS dzien_tygodnia,
  COUNT(DISTINCT sesja_id) AS sesje,
  AVG(CAST(klasa_sprzetu = 0 AS INT64)) AS slaby,
  AVG(sredni_czas_klatki_ms) AS czas_klatki_ms
FROM \`projekt.stacja.sesje\`
WHERE strefa = 'arena' AND dzien BETWEEN DATE '2026-03-02' AND DATE '2026-03-29'
GROUP BY dzien_tygodnia
ORDER BY dzien_tygodnia;`;

export const sheet: Sheet = {
  words: [
    { name: 'typowa nierównowaga odsetka cechy między losowymi grupami', formula: 'pierwiastek z (odsetek × (1 − odsetek) × (1 / liczba w pierwszej grupie + 1 / liczba w drugiej grupie))', note: `Maleje jak 1 / pierwiastek z liczby sesji: ${krotnie(N_BIG / N_SMALL, 0)} więcej sesji to ${fmtNum(RATIO_TRUE, 2)} raza mniejsza nierównowaga.` },
    { name: 'pozorny efekt przy przydziale nielosowym', formula: 'różnica udziału cechy między grupami × wpływ cechy na metrykę (sumowane po cechach)', note: `W lekcji: (${U1} − ${U0}) × ${fmtNum(BASE_OPTS.ultraMs)} ms = +${BIAS} ms, choć oświetlenie nic nie zmienia.` },
    { name: 'stosunek sygnału do szumu w teście', formula: 'pozorny efekt / błąd różnicy średnich', note: 'Przy stałym obciążeniu licznik stoi, a mianownik maleje z liczbą sesji, więc fałszywych alarmów przybywa.' },
  ],
  symbols: [
    { tex: '\\sqrt{p(1-p)\\,(1/n_1 + 1/n_2)}', words: 'typowa nierównowaga: p — odsetek cechy, n₁ i n₂ — liczby sesji w grupach' },
    { tex: 'T \\perp (Y(0), Y(1))', words: 'przydział niezależny od obu wyników potencjalnych (bez zmiany i ze zmianą) — to daje losowanie' },
  ],
  english: [
    { pl: 'losowy przydział', en: 'random assignment (randomization)' },
    { pl: 'eksperyment z losowym przydziałem', en: 'randomized (controlled) experiment' },
    { pl: 'równowaga grup', en: 'covariate balance' },
    { pl: 'mechanizm przydziału', en: 'assignment mechanism' },
    { pl: 'ukryta cecha', en: 'unobserved confounder' },
  ],
  python: [
    { title: 'Przydział skrótem identyfikatora i tablica równowagi', code: PY_ASSIGN, note: 'Wydruk: grupa 0 — slaby 0,230, nowy 0,182; grupa 1 — slaby 0,256, nowy 0,180; różnice: slaby 2,6, nowy −0,2 punktu procentowego.' },
    { title: `Histogram nierównowagi z ${fmtInt(SPLITS)} losowych podziałów`, code: PY_SPLITS, note: 'Wydruk: rozrzut różnic 6,08 punktu procentowego z symulacji i 6,12 ze wzoru.' },
    { title: 'Kalendarz przy zerowym efekcie: test Welcha', code: PY_CALENDAR, note: 'Wydruk: różnica 0,49 ms i p = 0,0108 — „istotny” efekt oświetlenia, którego nie ma.' },
  ],
  sql: [
    { title: 'Przydział FARM_FINGERPRINT i tablica równowagi', code: SQL_ASSIGN, note: 'Nowy gracz = sesja z pierwszego dnia gry użytkownika. ABS po MOD, bo MOD z liczby ujemnej daje −1.' },
    { title: 'Kontrola kalendarza: skład według dnia tygodnia', code: SQL_CALENDAR, note: 'Cztery pełne tygodnie; jeśli udziały cech skaczą między dniami, kalendarz przechyli porównanie.' },
  ],
  links: [
    { label: 'Losowość z funkcji skrótu', lessonId: '4.12' },
    { label: 'Próbkowanie przez skrót', lessonId: '5.5' },
    { label: 'Test permutacyjny przed/po', lessonId: '7.1' },
    { label: 'Pięć wyjaśnień zależności', lessonId: '11.1' },
    { label: 'Lista zagrożeń porównania przed/po', lessonId: '11.4' },
    { label: 'Wyrównywanie składu', lessonId: '11.11' },
    { label: 'Jak wdrażać, żeby dało się wnioskować', lessonId: '11.15' },
    { label: 'Eksperyment A/B od początku do końca', lessonId: '14.18' },
  ],
};
