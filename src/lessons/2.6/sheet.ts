/**
 * Lekcja 2.6 — ściąga: wzory słowne, symbole, terminy PL–EN, kod (Python, SQL BigQuery), odnośniki.
 *
 * Kod w Pythonie uruchomiono w tej postaci (przy obecnych stałych tekst kodu jest dokładnie taki).
 * SQL sprawdzony pod składnię BigQuery, bez uruchamiania. Ziarno 7 i daty to dane przykładu.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { APPROX_LIMIT, BATCH_DEMO, DAY_SESSIONS, N_HALF, N_STEP_DEFAULT, N_HIGH, ONE_IN, P_ERR, TESTER_N, T_HALF, T_HIGH, YEAR_DAYS, atLeast, blocksOf, dayNoneBatched, none } from './model';
import { dni, pair, sesji } from './scene';

const SHOW_N = [TESTER_N, N_HALF, ONE_IN, DAY_SESSIONS];
const DAY = pair(none(P_ERR, DAY_SESSIONS), 4);

/** Wynik uruchomienia symulacji (numpy, ziarno 7) — tego nie da się policzyć w TypeScripcie. */
const PY_RUN = { seed: 7, blue: 1, batched: 229, perDay: 5.1, perDayBatched: 4.74 };

const PY_RULE = `import math

p = ${P_ERR}  # szansa błędu w jednej sesji
for n in (${SHOW_N.join(', ')}):
    print(f"{n} sesji: ani razu {(1 - p) ** n:.4f}, co najmniej raz {1 - (1 - p) ** n:.4f}")


def najmniejsze_n(p, cel):
    """Dokładamy sesje po jednej, aż szansa „co najmniej raz” osiągnie cel."""
    n = 1
    while 1 - (1 - p) ** n < cel:
        n += 1
    return n


print("50%:", najmniejsze_n(p, ${T_HALF}), " 95%:", najmniejsze_n(p, ${T_HIGH}))
# skrót: ile razy pomnożyć (1 - p) przez siebie, żeby zejść do (1 - cel)
print("95% wzorem:", math.ceil(math.log(1 - ${T_HIGH}) / math.log(1 - p)))`;

const PY_SIM = `import numpy as np

rng = np.random.default_rng(seed=${PY_RUN.seed})
p, dni, sesje = ${P_ERR}, ${YEAR_DAYS}, ${DAY_SESSIONS}

# wiersz = dzień, kolumna = sesja, True = błąd w tej sesji
x = rng.random((dni, sesje)) < p
bez_bledu = (~x.any(axis=1)).sum()
print("dni bez błędu:", bez_bledu, " rachunek:", round(dni * (1 - p) ** sesje, 2))

# paczki po ${BATCH_DEMO} sesji: losujemy instancje, padnięta psuje całą paczkę
k = ${BATCH_DEMO}
padniete = rng.random((dni, sesje // k)) < p
print("w paczkach:", (~padniete.any(axis=1)).sum(), " rachunek:", round(dni * (1 - p) ** (sesje // k), 1))
print("błędnych sesji dziennie:", round(x.sum() / dni, 2), "i", round(padniete.sum() * k / dni, 2))`;

const SQL_DAYS = `-- dni bez błędu: zmierzone kontra rachunek „ani razu”
WITH dni AS (
  SELECT
    DATE(czas_startu) AS dzien,
    COUNT(*) AS sesje,
    COUNTIF(blad) AS bledy
  FROM \`projekt.stacja.sesje\`
  WHERE DATE(czas_startu) BETWEEN DATE '2026-01-01' AND DATE '2026-10-31'
  GROUP BY dzien
),
p AS (
  SELECT SUM(bledy) / SUM(sesje) AS szansa_bledu FROM dni
)
SELECT
  COUNT(*) AS dni,
  COUNTIF(bledy = 0) / COUNT(*) AS odsetek_dni_bez_bledu,
  POW(1 - ANY_VALUE(p.szansa_bledu), AVG(sesje)) AS z_rachunku_ani_razu
FROM dni CROSS JOIN p;`;

const SQL_INSTANCES = `-- czy błędy chodzą paczkami: ile błędnych sesji przypada na instancję, która w ogóle miała błąd
SELECT
  DATE(czas_startu) AS dzien,
  instancja_serwera,
  COUNT(*) AS sesje,
  COUNTIF(blad) AS bledy
FROM \`projekt.stacja.sesje\`
WHERE DATE(czas_startu) = DATE '2026-11-10'
GROUP BY dzien, instancja_serwera
HAVING COUNTIF(blad) > 0
ORDER BY bledy DESC;`;

export const sheet: Sheet = {
  words: [
    {
      name: 'ani razu w n powtórzeniach',
      formula: '(1 − szansa w jednym powtórzeniu) do potęgi n',
      note: `Każde powtórzenie musi przejść bez zdarzenia, więc mnożymy. Dzień z ${fmtInt(DAY_SESSIONS)} sesjami przy błędzie ${fmtNum(P_ERR, 4)}: ${fmtNum(1 - P_ERR, 4)} do potęgi ${fmtInt(DAY_SESSIONS)} ≈ ${DAY.noneText}.`,
    },
    { name: 'co najmniej raz', formula: '1 − ani razu', note: `Dzień z co najmniej jednym błędem: 1 − ${DAY.noneText} = ${DAY.leastText}.` },
    {
      name: 'przybliżenie rzadkiego zdarzenia',
      formula: `dla małego n × p (do ok. ${fmtNum(APPROX_LIMIT)}): co najmniej raz ≈ n × p`,
      note: `Przy ${fmtInt(N_STEP_DEFAULT)} sesjach: ${fmtFixed(N_STEP_DEFAULT * P_ERR, 4)} kontra ${fmtFixed(atLeast(P_ERR, N_STEP_DEFAULT), 4)}. Dla dużego n × p iloczyn zawyża, a powyżej 1 przestaje być szansą.`,
    },
    {
      name: 'ile powtórzeń dla zadanej szansy',
      formula: 'najmniejsze n, przy którym krzywa „co najmniej raz” przekracza próg',
      note: `Przy błędzie ${fmtNum(P_ERR, 4)}: ${sesji(N_HALF)} dla ${fmtPct(T_HALF)} i ${fmtInt(N_HIGH)} dla ${fmtPct(T_HIGH)} — nie ${fmtInt(T_HALF / P_ERR)} i ${fmtInt(T_HIGH / P_ERR)}, jak dałoby dzielenie.`,
    },
    {
      name: 'warunki',
      formula: 'powtórzenia niezależne i szansa w każdym taka sama',
      note: `Gdy błąd psuje paczkę ${fmtInt(BATCH_DEMO)} sesji naraz, niezależnych powtórzeń jest ${fmtInt(blocksOf(DAY_SESSIONS, BATCH_DEMO))}, nie ${fmtInt(DAY_SESSIONS)}: dzień bez błędu ma szansę ${fmtFixed(dayNoneBatched(BATCH_DEMO), 3)}.`,
    },
  ],
  symbols: [
    { tex: 'P(\\text{co najmniej raz}) = 1 - (1 - p)^n', words: 'p: szansa w jednym powtórzeniu, n: liczba powtórzeń; potęga n to pomnożenie (1 − p) przez siebie n razy' },
    { tex: 'P(\\text{ani razu}) = (1 - p)^n', words: 'szansa, że w żadnym z n niezależnych powtórzeń zdarzenie nie zajdzie' },
    { tex: '(1 - p)^n \\approx e^{-np}', words: 'ciekawostka: dla małego p „ani razu” jest bliskie e do potęgi minus n razy p; e ≈ 2,718' },
  ],
  english: [
    { pl: 'co najmniej raz', en: 'at least once (at least one occurrence)' },
    { pl: 'ani razu', en: 'none (zero occurrences)' },
    { pl: 'przybliżenie rzadkiego zdarzenia', en: 'rare event approximation' },
    { pl: 'niezależne powtórzenia', en: 'independent trials' },
    { pl: 'zdarzenie przeciwne', en: 'complement' },
  ],
  python: [
    {
      title: 'Co najmniej raz i najmniejsze n',
      code: PY_RULE,
      note: `Wynik: przy ${fmtInt(TESTER_N)} sesjach co najmniej raz ${fmtFixed(atLeast(P_ERR, TESTER_N), 4)}, przy ${fmtInt(N_HALF)} — ${fmtFixed(atLeast(P_ERR, N_HALF), 4)}; najmniejsze n to ${fmtInt(N_HALF)} i ${fmtInt(N_HIGH)}. Skrót z logarytmem daje to samo co pętla; w lekcji wystarcza pętla.`,
    },
    {
      title: 'Symulacja roku (numpy)',
      code: PY_SIM,
      note: `Przy ziarnie ${fmtInt(PY_RUN.seed)}: ${dni(PY_RUN.blue)} bez błędu (rachunek ${fmtNum(YEAR_DAYS * none(P_ERR, DAY_SESSIONS), 2)}), w paczkach ${fmtInt(PY_RUN.batched)} (rachunek ${fmtNum(YEAR_DAYS * dayNoneBatched(BATCH_DEMO), 1)}). Błędnych sesji dziennie w obu wariantach mniej więcej tyle samo: ${fmtFixed(PY_RUN.perDay, 2)} i ${fmtFixed(PY_RUN.perDayBatched, 2)}.`,
    },
  ],
  sql: [
    {
      title: 'Odsetek dni bez błędu: dane kontra rachunek',
      code: SQL_DAYS,
      note: 'Założenia: jeden wiersz na sesję, `blad` typu BOOL, `czas_startu` typu TIMESTAMP. Gdy błędy są niezależne, obie ostatnie kolumny wychodzą blisko siebie. Gdy odsetek dni bez błędu jest wyraźnie większy niż rachunek, błędy chodzą paczkami: przychodzą rzadziej, ale po kilka naraz.',
    },
    {
      title: 'Błędy na instancję serwera',
      code: SQL_INSTANCES,
      note: 'Założenie: kolumna `instancja_serwera` mówi, na której instancji szła sesja. Jeśli instancje z błędem mają zwykle po kilka błędnych sesji, sesje z jednej instancji nie są niezależnymi powtórzeniami.',
    },
  ],
  links: [
    { label: 'Reguła dodawania i część wspólna', lessonId: '2.3' },
    { label: 'Niezależność: mnożenie szans', lessonId: '2.4' },
    { label: 'Fałszywe alarmy w ciągu doby', lessonId: '2.7' },
    { label: 'Ile powtórzeń do pierwszego sukcesu', lessonId: '3.3' },
    { label: 'Reguła trzech: zero zdarzeń w n powtórzeniach', lessonId: '5.10' },
    { label: 'Wiele porównań naraz', lessonId: '7.8' },
  ],
};
