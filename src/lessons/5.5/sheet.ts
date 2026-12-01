/**
 * Lekcja 5.5 — ściąga: wzory słowne, symbole, terminy PL–EN, Python, SQL (BigQuery), odnośniki.
 *
 * Kod Python uruchomiono w tej postaci (numpy 2, scipy, ziarno PY_SEED); wyniki stoją w PY_RUN.
 * SQL przejrzany pod składnię BigQuery, nieuruchamiany. Tabele: `projekt.stacja.sesje` (wiersz = sesja:
 * `sesja_id` typu STRING, `uzytkownik`, `czas_startu`) i `projekt.stacja.sesje_pelne` (sesje z pełną telemetrią).
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { BUCKETS, N_SESSIONS, RATE, SESSION_BAND, SUM_SQ, USER_BAND, USER_GROUPS, YESTERDAY, sdCount, sdUsers, shown } from './model';

const PY_SEED = 2;
/** Wynik uruchomienia kodu Python (numpy, ziarno PY_SEED) — tego nie da się policzyć w TypeScripcie. */
const PY_RUN = { kept: 483, hashCount: 513, userBand: [355, 664] as const };

const E = N_SESSIONS * RATE;
const SD = shown(sdCount(N_SESSIONS, RATE), 1);
const SD_USER = shown(sdUsers(USER_GROUPS, RATE), 1);
const SALT_TEXT = 's2026';
const THRESHOLD = Math.round(RATE * BUCKETS);

const PY_MAIN =
  'import hashlib\n' +
  'import numpy as np\n' +
  'from scipy import stats\n\n' +
  `N, p = ${N_SESSIONS}, ${RATE}\n` +
  `rng = np.random.default_rng(${PY_SEED})\n` +
  'keep = rng.random(N) < p                     # każda sesja osobno: próbkowanie procentowe\n' +
  'print("w próbie:", keep.sum())\n' +
  'rozrzut = np.sqrt(N * p * (1 - p))\n' +
  'print("oczekiwana:", N * p, "| rozrzut:", round(rozrzut, 1))\n' +
  'print("pas 95%:", stats.binom(N, p).interval(0.95))\n' +
  `wczoraj = ${YESTERDAY}\n` +
  'print("odległość w rozrzutach:", round((N * p - wczoraj) / rozrzut, 2))\n\n' +
  'def w_probie(klucz, sol, p):\n' +
  '    h = hashlib.sha256(f"{sol}:{klucz}".encode()).digest()\n' +
  '    return int.from_bytes(h[:8], "big") / 2**64 < p\n\n' +
  'sesje = [f"s{i}" for i in range(N)]\n' +
  `print("skrót sesji:", sum(w_probie(s, "${SALT_TEXT}", p) for s in sesje))\n` +
  `print("ta sama sesja, drugi raz:", w_probie("s17", "${SALT_TEXT}", p) == w_probie("s17", "${SALT_TEXT}", p))`;

const PY_USERS =
  `sesji_na_uzytk = np.repeat([${USER_GROUPS.map((g) => g.sessions).join(', ')}], [${USER_GROUPS.map((g) => g.users).join(', ')}])\n` +
  'suma_kw = (sesji_na_uzytk ** 2).sum()\n' +
  'print(sesji_na_uzytk.sum(), suma_kw)\n' +
  'print("rozrzut po użytkownikach:", round(np.sqrt(p * (1 - p) * suma_kw), 1))\n' +
  'dni = [sesji_na_uzytk[rng.random(len(sesji_na_uzytk)) < p].sum() for _ in range(20000)]\n' +
  'print("pas 95% po użytkownikach:", np.percentile(dni, [2.5, 97.5]))';

const WCZORAJ = 'DATE(czas_startu) = DATE_SUB(CURRENT_DATE(), INTERVAL 1 DAY)';

const SQL_HASH =
  `-- próba ${fmtPct(RATE)} sesji przez skrót identyfikatora sesji z solą\n` +
  'SELECT sesja_id, uzytkownik, czas_startu\n' +
  'FROM `projekt.stacja.sesje`\n' +
  `WHERE ${WCZORAJ}\n` +
  `  AND ABS(MOD(FARM_FINGERPRINT(CONCAT('${SALT_TEXT}:', sesja_id)), ${BUCKETS})) < ${THRESHOLD};`;

const SQL_USER =
  `-- próba ${fmtPct(RATE)} użytkowników (ze wszystkimi ich sesjami): ci sami użytkownicy każdego dnia\n` +
  'SELECT sesja_id, uzytkownik, czas_startu\n' +
  'FROM `projekt.stacja.sesje`\n' +
  `WHERE ${WCZORAJ}\n` +
  `  AND ABS(MOD(FARM_FINGERPRINT(CONCAT('u2026:', CAST(uzytkownik AS STRING))), ${BUCKETS})) < ${THRESHOLD};`;

const SQL_CHECK =
  '-- kontrola samplera: ile rozrzutów od oczekiwanej leży wczorajsza liczba\n' +
  'WITH dzien AS (\n' +
  '  SELECT COUNT(*) AS wszystkie\n' +
  '  FROM `projekt.stacja.sesje`\n' +
  `  WHERE ${WCZORAJ}\n` +
  '),\n' +
  'proba AS (\n' +
  '  SELECT COUNT(*) AS w_probie\n' +
  '  FROM `projekt.stacja.sesje_pelne`\n' +
  `  WHERE ${WCZORAJ}\n` +
  ')\n' +
  'SELECT\n' +
  '  w_probie,\n' +
  `  wszystkie * ${RATE} AS oczekiwana,\n` +
  `  SQRT(wszystkie * ${RATE} * ${shown(1 - RATE, 4)}) AS rozrzut,\n` +
  `  ROUND((w_probie - wszystkie * ${RATE}) / SQRT(wszystkie * ${RATE} * ${shown(1 - RATE, 4)}), 2) AS odleglosc_w_rozrzutach\n` +
  'FROM dzien CROSS JOIN proba;';

export const sheet: Sheet = {
  words: [
    { name: 'oczekiwana liczebność', formula: 'liczba rekordów × szansa', note: `W lekcji: ${fmtInt(N_SESSIONS)} × ${fmtNum(RATE, 3)} = ${fmtInt(E)}.` },
    {
      name: 'rozrzut liczebności',
      formula: 'pierwiastek z (liczba rekordów × szansa × (1 − szansa))',
      note: `W lekcji: pierwiastek z ${fmtNum(N_SESSIONS * RATE * (1 - RATE), 2)} = ${fmtFixed(SD, 1)}; ${fmtPct(0.95)} dni od ${fmtInt(SESSION_BAND[0])} do ${fmtInt(SESSION_BAND[1])}.`,
    },
    { name: 'odległość w rozrzutach', formula: '(oczekiwana − wynik dnia) / rozrzut', note: `W lekcji: (${fmtInt(E)} − ${fmtInt(YESTERDAY)}) / ${fmtFixed(SD, 1)} = ${fmtNum((E - YESTERDAY) / SD, 2)} — zwykły dzień.` },
    {
      name: 'rozrzut przy losowaniu całych grup',
      formula: 'pierwiastek z (szansa × (1 − szansa) × suma kwadratów wielkości grup)',
      note: `Grupy to użytkownicy: pierwiastek z (${fmtNum(RATE, 3)} × ${fmtNum(1 - RATE, 3)} × ${fmtInt(SUM_SQ)}) = ${fmtFixed(SD_USER, 1)}; ${fmtPct(0.95)} wyników od ${fmtInt(USER_BAND[0])} do ${fmtInt(USER_BAND[1])}.`,
    },
    { name: 'decyzja przez skrót', formula: 'skrót(klucz + sól) zamieniony na liczbę 0–1 < szansa', note: 'Klucz wyznacza jednostkę losowania: identyfikator sesji albo użytkownika. Każde osobne losowanie potrzebuje własnej soli.' },
  ],
  symbols: [
    { tex: 'N,\\; p', words: 'N — liczba rekordów, p — szansa wejścia do próby' },
    { tex: 'n \\sim \\mathrm{Bin}(N, p)', words: 'liczebność próby n ma rozkład dwumianowy z N próbami i szansą p' },
    { tex: '\\mathrm{E}(n) = Np', words: 'oczekiwana liczebność = liczba rekordów × szansa' },
    { tex: '\\mathrm{SD}(n) = \\sqrt{Np(1-p)}', words: 'rozrzut liczebności = pierwiastek z (N × p × (1 − p))' },
    { tex: '\\mathrm{SD}(n) = \\sqrt{p(1-p)\\sum_g m_g^2}', words: 'przy losowaniu całych grup: m_g — wielkość grupy g (liczba sesji użytkownika), suma po wszystkich grupach' },
  ],
  english: [
    { pl: 'próbkowanie procentowe', en: 'Bernoulli sampling' },
    { pl: 'próbkowanie przez skrót', en: 'hash-based sampling' },
    { pl: 'próbkowanie spójne', en: 'consistent sampling' },
    { pl: 'jednostka losowania', en: 'sampling unit' },
    { pl: 'sól', en: 'salt' },
    { pl: 'zbiornik', en: 'reservoir sampling' },
  ],
  python: [
    {
      title: 'Próbkowanie procentowe, rozrzut i decyzja przez skrót (numpy, scipy, hashlib)',
      code: PY_MAIN,
      note: `Wynik: w próbie ${fmtInt(PY_RUN.kept)}, oczekiwana ${fmtInt(E)}, rozrzut ${fmtFixed(SD, 1)}, pas ${fmtInt(SESSION_BAND[0])}–${fmtInt(SESSION_BAND[1])}, odległość wczorajszego wyniku ${fmtNum((E - YESTERDAY) / SD, 2)}; skrót sesji wybrał ${fmtInt(PY_RUN.hashCount)}. Druga decyzja dla tej samej sesji jest identyczna — to cała zaleta skrótu.`,
    },
    {
      title: 'Losowanie całych użytkowników',
      code: PY_USERS,
      note: `Dopisz pod poprzednim kodem. Wynik: ${fmtInt(N_SESSIONS)} sesji, suma kwadratów ${fmtInt(SUM_SQ)}, rozrzut ${fmtFixed(SD_USER, 1)}, pas z symulacji ${fmtInt(PY_RUN.userBand[0])}–${fmtInt(PY_RUN.userBand[1])} (rachunek dokładny: ${fmtInt(USER_BAND[0])}–${fmtInt(USER_BAND[1])}).`,
    },
  ],
  sql: [
    {
      title: 'Próba przez skrót identyfikatora sesji',
      code: SQL_HASH,
      note: `\`ABS(MOD(…))\` zamiast \`MOD(ABS(…))\`: \`ABS\` na najmniejszej liczbie INT64 rzuca błąd. ${fmtInt(THRESHOLD)} z ${fmtInt(BUCKETS)} koszyków to ${fmtPct(RATE)}. \`FARM_FINGERPRINT\` to inny skrót niż w kliencie: decyzji z klienta nie odtworzysz w BigQuery — zapisuj ją przy rekordzie.`,
    },
    { title: 'Próba po użytkownikach', code: SQL_USER, note: 'Inna sól niż dla sesji: próby sesji i użytkowników mają być niezależne.' },
    { title: 'Kontrola wczorajszej liczby', code: SQL_CHECK, note: 'Wynik dalej niż ok. 2–3 rozrzuty od zera to sygnał do sprawdzenia samplera (stała kontrola — lekcja 5.23).' },
  ],
  links: [
    { label: 'Rozkład dwumianowy', lessonId: '3.2' },
    { label: 'Skrót i sól', lessonId: '4.12' },
    { label: 'Zbiornik: stała liczba ze strumienia', lessonId: '4.15' },
    { label: 'Prosta próba losowa', lessonId: '5.3' },
    { label: 'Na jakim poziomie losować', lessonId: '5.6' },
    { label: 'Próbkowanie grupowe i efekt schematu', lessonId: '5.8' },
    { label: 'Reprezentatywność i kontrola samplera', lessonId: '5.23' },
  ],
};
