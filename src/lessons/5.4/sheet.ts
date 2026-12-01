/**
 * Lekcja 5.4 — ściąga: wzory słowne, symbole, terminy PL–EN, Python, SQL (BigQuery), odnośniki.
 *
 * Kod Python uruchomiono w tej postaci (numpy 2, ziarno 2026); wyniki stoją w PY_RUN.
 * SQL sprawdzony pod składnię BigQuery, nieuruchamiany; tabele `projekt.stacja.klatki` (wiersz = klatka:
 * sesja_id, numer_klatki, strefa, czas, czas_klatki_ms) i `projekt.stacja.sesje` (wiersz = sesja).
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { BASE_MS, CODE_SEED, K_COPRIME, K_FIRST, N_FRAMES, PERIOD, SERVERS, SPIKE_MS, TRAP3, TRUE_CLEAN, gcd, hitShare } from './model';

/** Wynik uruchomienia kodu Python (numpy, ziarno 2026). */
const PY_RUN = { log: 16.38, start: 27, startMean: 16.03, lo: 15.83, hi: 28.07, avg: 16.38, combsMean: 15.87, combsSe: 0.048, lo31: 16.14, hi31: 16.57 };

const PY_MAIN =
  'import numpy as np\n' +
  'from math import gcd\n\n' +
  `rng = np.random.default_rng(${CODE_SEED})\n` +
  `n, okres, skok = ${N_FRAMES}, ${PERIOD}, ${SPIKE_MS}\n` +
  `nr = np.arange(1, n + 1)                        # numery klatek 1…${fmtInt(N_FRAMES)}\n` +
  `czas = ${BASE_MS} + rng.normal(0, 1, n) + np.where(nr % okres == 0, skok, 0)\n` +
  'print("cały log:", round(czas.mean(), 2))\n\n' +
  `k = ${PERIOD}\n` +
  'start = rng.integers(1, k + 1)                  # losowy start od 1 do k\n' +
  'proba = czas[start - 1::k]                      # klatki start, start + k, start + 2k, …\n' +
  'print("start", start, "->", round(proba.mean(), 2), "ms z", len(proba), "klatek")\n\n' +
  'wyniki = [czas[s::k].mean() for s in range(k)]  # wszystkie starty\n' +
  'print("starty: od", round(min(wyniki), 2), "do", round(max(wyniki), 2),\n' +
  '      "| średnia po startach:", round(np.mean(wyniki), 2))\n' +
  'print("NWD:", gcd(k, okres), "-> udział skoków w najgorszym starcie:", gcd(k, okres) / okres)';

const PY_COMBS =
  `m = ${TRAP3.combs}                                           # kilka niezależnych grzebieni\n` +
  'krok = k * m\n' +
  'starty = rng.choice(krok, m, replace=False)     # starty 0…krok − 1, różne\n' +
  'grzebienie = [czas[s::krok].mean() for s in starty]\n' +
  'print(np.round(grzebienie, 2), "-> średnia", round(np.mean(grzebienie), 2),\n' +
  '      "| błąd standardowy", round(np.std(grzebienie, ddof=1) / np.sqrt(m), 3))\n\n' +
  `w${K_COPRIME} = [czas[s::${K_COPRIME}].mean() for s in range(${K_COPRIME})]   # krok bez wspólnego dzielnika z ${PERIOD}\n` +
  `print("krok ${K_COPRIME}: od", round(min(w${K_COPRIME}), 2), "do", round(max(w${K_COPRIME}), 2))`;

const SQL_COMB =
  `-- zapis systematyczny po numerze klatki: losowy start od 1 do k, potem co k-ta klatka\n` +
  `DECLARE k INT64 DEFAULT ${K_COPRIME};\n` +
  'DECLARE start INT64 DEFAULT CAST(FLOOR(RAND() * k) + 1 AS INT64);\n\n' +
  'SELECT\n' +
  '  start AS wylosowany_start,\n' +
  '  COUNT(*) AS liczba_probek,\n' +
  '  AVG(czas_klatki_ms) AS srednia_z_proby\n' +
  'FROM `projekt.stacja.klatki`\n' +
  "WHERE strefa = 'arena'\n" +
  "  AND DATE(czas) = DATE '2026-11-10'\n" +
  '  AND MOD(numer_klatki - start, k) = 0;';

const SQL_STARTS =
  `-- wszystkie starty naraz: czy wynik zależy od startu? (krok ${PERIOD})\n` +
  'SELECT\n' +
  `  MOD(numer_klatki - 1, ${PERIOD}) + 1 AS start,\n` +
  '  COUNT(*) AS liczba_probek,\n' +
  '  AVG(czas_klatki_ms) AS srednia\n' +
  'FROM `projekt.stacja.klatki`\n' +
  "WHERE strefa = 'arena'\n" +
  "  AND DATE(czas) = DATE '2026-11-10'\n" +
  'GROUP BY start\n' +
  'ORDER BY srednia DESC;';

const SQL_SERVERS =
  `-- ostrzeżenie: numery sesji nadawane na zmianę przez ${fmtInt(SERVERS.length)} serwery logowania\n` +
  `-- „MOD(numer_sesji, ${SERVERS.length}) = 0” wybiera sesje JEDNEGO serwera; sprawdź reszty przed zapisem\n` +
  'SELECT\n' +
  `  MOD(numer_sesji - 1, ${SERVERS.length}) AS reszta,\n` +
  '  COUNT(*) AS sesje,\n' +
  '  COUNTIF(awaria) / COUNT(*) AS odsetek_awarii\n' +
  'FROM `projekt.stacja.sesje`\n' +
  'WHERE DATE(czas_startu) = DATE_SUB(CURRENT_DATE(), INTERVAL 1 DAY)\n' +
  'GROUP BY reszta\n' +
  'ORDER BY reszta;';

const SHARE_10 = hitShare(K_FIRST, PERIOD);

export const sheet: Sheet = {
  words: [
    { name: 'krok losowania', formula: 'liczba elementów / liczebność próby', note: `W lekcji: ${fmtInt(N_FRAMES)} / ${fmtInt(N_FRAMES / PERIOD)} = ${fmtInt(PERIOD)}.` },
    { name: 'start', formula: 'losowa liczba od 1 do kroku' },
    { name: 'wybrane elementy', formula: 'start, start + krok, start + 2 × krok, …' },
    {
      name: 'udział skoków w próbie trafiającego startu',
      formula: 'największy wspólny dzielnik kroku i okresu rytmu / okres rytmu',
      note: `Przy kroku ${fmtInt(K_FIRST)} i okresie ${fmtInt(PERIOD)}: ${fmtInt(gcd(K_FIRST, PERIOD))} / ${fmtInt(PERIOD)} = ${fmtNum(SHARE_10, 3)}. Gdy wynosi 1 / okres, krok jest bezpieczny.`,
    },
    { name: 'średnia przy starcie trafiającym w skoki', formula: 'tło + skok × udział skoków w próbie', note: `W lekcji: ${fmtInt(BASE_MS)} + ${fmtInt(SPIKE_MS)} × ${fmtNum(hitShare(PERIOD, PERIOD), 3)} = ${fmtInt(BASE_MS + SPIKE_MS)} ms przy kroku ${fmtInt(PERIOD)}; prawda ${fmtFixed(TRUE_CLEAN, 1)} ms.` },
  ],
  symbols: [
    { tex: 'k = \\left\\lfloor N / n \\right\\rfloor', words: 'krok = liczba elementów / liczebność próby, zaokrąglone w dół' },
    { tex: 'r \\in \\{1, \\dots, k\\}', words: 'start r — losowa liczba od 1 do k' },
    { tex: 'r,\\; r + k,\\; r + 2k,\\; \\dots', words: 'numery wybranych elementów' },
    { tex: '\\mathrm{NWD}(k, R)', words: 'największy wspólny dzielnik kroku k i okresu rytmu R: największa liczba, przez którą dzielą się obie' },
    { tex: '\\dfrac{\\mathrm{NWD}(k, R)}{R}', words: 'udział skoków w próbie przy starcie trafiającym w skok' },
  ],
  english: [
    { pl: 'próbkowanie systematyczne', en: 'systematic sampling' },
    { pl: 'krok losowania', en: 'sampling interval' },
    { pl: 'losowy start', en: 'random start' },
    { pl: 'okres (rytmu)', en: 'period' },
    { pl: 'największy wspólny dzielnik', en: 'greatest common divisor (GCD)' },
  ],
  python: [
    {
      title: 'Co k-ta klatka i wszystkie starty (numpy)',
      code: PY_MAIN,
      note: `Wynik: cały log ${fmtFixed(PY_RUN.log, 2)} ms; wylosowany start ${fmtInt(PY_RUN.start)} daje ${fmtFixed(PY_RUN.startMean, 2)} ms; starty od ${fmtFixed(PY_RUN.lo, 2)} do ${fmtFixed(PY_RUN.hi, 2)} ms, średnia po startach ${fmtFixed(PY_RUN.avg, 2)} ms. \`czas[start - 1::k]\` to wycinek „od start − 1 co k”: numpy liczy pozycje od 0.`,
    },
    {
      title: 'Kilka niezależnych grzebieni i krok bez wspólnego dzielnika',
      code: PY_COMBS,
      note: `Dopisz pod poprzednim kodem. Wynik: ${fmtInt(TRAP3.combs)} grzebienie dały średnią ${fmtFixed(PY_RUN.combsMean, 2)} ms z błędem standardowym ${fmtFixed(PY_RUN.combsSe, 3)} — żaden nie trafił w skoki, więc rozrzut jest mały, a wynik zaniżony (pułapka 3). Krok ${fmtInt(K_COPRIME)}: wszystkie starty od ${fmtFixed(PY_RUN.lo31, 2)} do ${fmtFixed(PY_RUN.hi31, 2)} ms.`,
    },
  ],
  sql: [
    {
      title: 'Zapis co k-tą klatkę od losowego startu (BigQuery)',
      code: SQL_COMB,
      note: 'Skrypt BigQuery: `DECLARE` musi stać na początku. `MOD(numer_klatki - start, k) = 0` wybiera klatki start, start + k, …; dla klatek przed startem reszta jest ujemna i niezerowa, więc odpadają. Założenie: `numer_klatki` liczy klatki od 1 w obrębie zapisu.',
    },
    {
      title: 'Wyniki wszystkich startów naraz',
      code: SQL_STARTS,
      note: 'Każdy wiersz wyniku to jedna możliwa próba systematyczna. Duża różnica między najwyższą a najniższą średnią znaczy, że dane mają rytm zgodny z krokiem.',
    },
    {
      title: 'Ukryty rytm w numerach sesji',
      code: SQL_SERVERS,
      note: `Założenie: \`numer_sesji\` to kolejny numer (INT64), a \`awaria\` — BOOL. Jeśli odsetek awarii wyraźnie zależy od reszty, co ${fmtInt(SERVERS.length)}. wiersz to próba z jednego serwera. \`/\` w BigQuery daje FLOAT64.`,
    },
  ],
  links: [
    { label: 'Prosta próba losowa', lessonId: '5.3' },
    { label: 'Próbkowanie procentowe i przez skrót', lessonId: '5.5' },
    { label: 'Częstość i aliasing', lessonId: '5.13' },
    { label: 'Podpróbka z dużej bazy', lessonId: '5.21' },
  ],
};
