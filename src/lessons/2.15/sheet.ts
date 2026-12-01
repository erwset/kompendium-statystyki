/**
 * Lekcja 2.15 — ściąga: wzory słowne, symbole, terminy PL–EN, Python i SQL (BigQuery), odnośniki.
 *
 * Python uruchomiony w tej postaci; wyniki losowań numpy (ziarno 1) zapisane po uruchomieniu jako stałe PY_RUN.
 * SQL sprawdzony pod składnię BigQuery, nie uruchamiany. Tabela `projekt.stacja.sesje`: jeden wiersz na sesję,
 * kolumny `sesja_id`, `czas_startu` (TIMESTAMP), `ziarno` (INT64), `dlugosc_min` (FLOAT64),
 * `przyciecie` i `awaria` (BOOL).
 */
import { fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { A_CHECK, BERK, BOXES, DAILY_SESSIONS, ID_N, ROUNDS, SEED_BITS, TOY, TOY_BIASED, TOY_MEAN, A_N, collisionChance, pairsOf, valuesOf } from './model';

/** Wyniki uruchomienia fragmentów z losowaniem (numpy, ziarno 1). */
const PY_RUN = { sim: 0.5128, switch: 0.663, stay: 0.339 };
const p3 = (x: number): string => fmtFixed(x, 3);

const PY_COLL = `import numpy as np

N = ${ID_N}                      # 12-bitowy identyfikator
for n in (${A_CHECK.join(', ')}):
    p = 1 - np.prod(1 - np.arange(n) / N)   # 1 - szansa braku kolizji
    print(n, round(p, 3))

rng = np.random.default_rng(1)
ids = rng.integers(0, N, size=(10_000, ${A_N}))   # 10 000 powtórzeń po ${A_N} sesji
kolizja = [len(np.unique(w)) < ${A_N} for w in ids]
print("symulacja:", np.mean(kolizja))`;

const PY_MONTY = `import numpy as np

rng = np.random.default_rng(1)
n = ${ROUNDS}
nagroda = rng.integers(0, ${BOXES}, n)
wybor = rng.integers(0, ${BOXES}, n)
zmienia = rng.random(n) < 0.5
# gra, która wie: zmiana wygrywa dokładnie wtedy, gdy pierwszy wybór był chybiony
wygrana = np.where(zmienia, nagroda != wybor, nagroda == wybor)
print("zmienia:", wygrana[zmienia].mean().round(3), "zostaje:", wygrana[~zmienia].mean().round(3))`;

const PY_INSPECT = `import numpy as np

d = np.array([${TOY.short}] * ${TOY.shortCount} + [${TOY.long}])   # długości sesji (min), jedna za drugą
print("logi:", d.mean(), "ankieta:", (d ** 2).sum() / d.sum())`;

const PY_BERKSON = `import pandas as pd

n = ${BERK.sessions}
df = pd.DataFrame({
    "przyciecie": [i < ${Math.round(BERK.sessions * BERK.clip)} for i in range(n)],   # ${fmtPct(BERK.clip)} sesji
    "awaria": [i % 10 == 0 for i in range(n)],       # co dziesiąta: ${fmtPct(BERK.crash)} w obu grupach
})
print(pd.crosstab(df.przyciecie, df.awaria, normalize="index"))
zgl = df[df.przyciecie | df.awaria]                  # filtr zgłoszeń: przycięcie LUB awaria
print(pd.crosstab(zgl.przyciecie, zgl.awaria, normalize="index"))`;

const SQL_SEEDS = `-- powtórzone ziarna jednego dnia
SELECT ziarno, COUNT(*) AS sesje
FROM \`projekt.stacja.sesje\`
WHERE DATE(czas_startu) = DATE '2026-11-10'
GROUP BY ziarno
HAVING COUNT(*) > 1
ORDER BY sesje DESC;

-- ile takich par spodziewać się przy 32-bitowym ziarnie
SELECT
  COUNT(*) AS sesje,
  COUNT(*) * (COUNT(*) - 1) / 2 / POW(2, 32) AS oczekiwane_kolizje
FROM \`projekt.stacja.sesje\`
WHERE DATE(czas_startu) = DATE '2026-11-10';`;

const SQL_INSPECT = `SELECT
  AVG(dlugosc_min) AS srednia_z_logow,
  SAFE_DIVIDE(SUM(dlugosc_min * dlugosc_min), SUM(dlugosc_min)) AS srednia_z_losowej_chwili
FROM \`projekt.stacja.sesje\`
WHERE DATE(czas_startu) BETWEEN DATE '2026-11-09' AND DATE '2026-11-15';`;

const SQL_BERKSON = `-- wszystkie sesje
SELECT przyciecie, COUNT(*) AS sesje, AVG(CAST(awaria AS INT64)) AS odsetek_awarii
FROM \`projekt.stacja.sesje\`
GROUP BY przyciecie;

-- to, co widzi zespół jakości: tylko zgłoszone (przycięcie LUB awaria)
SELECT przyciecie, COUNT(*) AS sesje, AVG(CAST(awaria AS INT64)) AS odsetek_awarii
FROM \`projekt.stacja.sesje\`
WHERE przyciecie OR awaria
GROUP BY przyciecie;`;

export const sheet: Sheet = {
  words: [
    { name: 'liczba par', formula: 'n × (n − 1) / 2', note: `Przy ${fmtInt(A_N)} sesjach: ${fmtInt(A_N)} × ${fmtInt(A_N - 1)} / 2 = ${fmtInt((A_N * (A_N - 1)) / 2)}.` },
    { name: 'oczekiwana liczba kolizji', formula: 'liczba par / liczba możliwych wartości' },
    {
      name: 'szansa braku kolizji',
      formula: '(1 − 0/N) × (1 − 1/N) × … × (1 − (n − 1)/N)',
      note: `N — liczba wartości, n — liczba przypadków. Szansa kolizji = 1 − szansa braku; przy ${fmtInt(ID_N)} wartościach i ${fmtInt(A_N)} sesjach: ${p3(collisionChance(A_N, ID_N))}.`,
    },
    {
      name: 'szansa wygranej przy zmianie (gra wie)',
      formula: 'szansa chybionego pierwszego wyboru = (skrzynie − 1) / skrzynie',
      note: 'Gdy gra otwiera losowo i rundy z odkrytą nagrodą są unieważnione: 1/2.',
    },
    {
      name: 'średnia z losowej chwili',
      formula: 'suma kwadratów długości / suma długości',
      note: `Przykład z lekcji: logi ${fmtInt(TOY_MEAN)} min, losowa chwila ${fmtInt(TOY_BIASED)} min.`,
    },
    { name: 'paradoks Berksona', formula: 'filtr „A lub B” → wśród wybranych brak A oznacza B', note: 'Wśród zgłoszonych bez przycięcia każda sesja ma awarię.' },
  ],
  symbols: [
    { tex: 'P(\\text{kolizja}) \\approx 1 - e^{-n^2/(2N)}', words: `n przypadków, N wartości; przybliżenie dla dużego N (e ≈ ${fmtFixed(Math.E, 3)})` },
    { tex: '\\frac{E[X^2]}{E[X]}', words: 'średnia ważona długością: średnia kwadratów długości podzielona przez średnią długość; E[…] to wartość oczekiwana' },
    { tex: 'P(A \\mid A \\cup B)', words: 'szansa A wśród przypadków wybranych filtrem „A lub B”; znak ∪ czytaj „lub”, kreskę | — „pod warunkiem”' },
  ],
  english: [
    { pl: 'kolizja', en: 'collision' },
    { pl: 'paradoks urodzin', en: 'birthday paradox / birthday problem' },
    { pl: "zagadka Monty'ego Halla", en: 'Monty Hall problem' },
    { pl: 'paradoks inspekcji', en: 'inspection paradox (length-biased sampling)' },
    { pl: 'paradoks Berksona', en: "Berkson's paradox (collider bias)" },
  ],
  python: [
    {
      title: 'Kolizje: rachunek i symulacja',
      code: PY_COLL,
      note: `Wynik: ${A_CHECK.map((n) => `${fmtInt(n)} → ${p3(collisionChance(n, ID_N))}`).join(', ')}; symulacja (ziarno 1): ${fmtFixed(PY_RUN.sim, 4)}. Program pisze kropkę dziesiętną.`,
    },
    {
      title: 'Skrzynie w Arenie wektorowo',
      code: PY_MONTY,
      note: `Wynik (ziarno 1): zmienia ${fmtFixed(PY_RUN.switch, 3)}, zostaje ${fmtFixed(PY_RUN.stay, 3)}. Przy grze, która wie, nie trzeba nawet symulować, którą skrzynię otworzy: wynik zależy tylko od \`nagroda != wybor\`.`,
    },
    { title: 'Średnia z losowej chwili', code: PY_INSPECT, note: `Wynik: logi ${fmtInt(TOY_MEAN)}, ankieta ${fmtInt(TOY_BIASED)}. Na tabeli sesji: \`(df.dlugosc_min ** 2).sum() / df.dlugosc_min.sum()\`.` },
    {
      title: 'Berkson: tabela przed filtrem i po nim',
      code: PY_BERKSON,
      note: `Przed filtrem awaria w ${fmtPct(BERK.crash)} w obu wierszach; po filtrze: bez przycięcia ${fmtPct(1)}, z przycięciem ${fmtPct(BERK.crash)}.`,
    },
  ],
  sql: [
    { title: 'Powtórzone ziarna i oczekiwana liczba kolizji', code: SQL_SEEDS, note: `Przy ${fmtInt(DAILY_SESSIONS)} sesjach dziennie i losowym ${fmtInt(SEED_BITS)}-bitowym ziarnie ok. ${fmtFixed(pairsOf(DAILY_SESSIONS) / valuesOf(SEED_BITS), 2)} pary dziennie to norma. Powtórzenia przy ziarnach z licznika oznaczają błąd.` },
    { title: 'Średnia z logów i z losowej chwili', code: SQL_INSPECT, note: 'Druga kolumna to średnia, którą zobaczyłaby ankieta wyświetlana w losowej chwili gry.' },
    { title: 'Berkson: awarie bez filtra i w zgłoszeniach', code: SQL_BERKSON, note: 'Porównaj odsetki awarii w obu zapytaniach. Zależność, która pojawia się tylko po filtrze, wytworzył filtr.' },
  ],
  links: [
    { label: 'Reguła dodawania: jedno lub drugie', lessonId: '2.3' },
    { label: 'Prawdopodobieństwo warunkowe, drzewo, obciążenie doboru', lessonId: '2.4' },
    { label: 'Co najmniej raz', lessonId: '2.6' },
    { label: 'Liczba par: „n po 2”', lessonId: '2.8' },
    { label: 'Udział czasu kontra udział wizyt', lessonId: '2.16' },
    { label: 'Test odstępów urodzinowych dla generatorów', lessonId: '4.19' },
    { label: 'Ziarna w obliczeniach równoległych', lessonId: '4.20' },
    { label: 'Obciążenia doboru', lessonId: '5.12' },
    { label: 'Pięć wyjaśnień zależności', lessonId: '11.1' },
    { label: 'Zderzak: czego nie kontrolować', lessonId: '11.5' },
  ],
};
