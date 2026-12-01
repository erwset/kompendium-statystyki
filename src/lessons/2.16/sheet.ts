/**
 * Lekcja 2.16 — ściąga: wzory słowne, symbole, terminy PL–EN, Python i SQL (BigQuery), odnośniki.
 *
 * Python uruchomiony w tej postaci (python 3, numpy, pandas); tabela i czasy wizyt w kodzie są wstawiane z tych samych
 * stałych co lekcja — przy obecnych stałych tekst kodu jest dokładnie taki, jaki uruchomiono. Ziarno 7 to dane przykładu.
 * SQL przejrzany pod składnię BigQuery, nieuruchamiany. Tabela `projekt.stacja.wizyty_strefy` (jeden wiersz na wizytę:
 * `sesja`, `uzytkownik`, `strefa`, `czas_wejscia`, `czas_wizyty_s`) to założenie przykładu.
 */
import { fmtFixed, fmtInt } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { ZONE_IDS } from '../../world';
import { ARENA, AVATARS, CROWD0, DISTS_HOL, DWELL0, GALERIA, HOL, NAMES, N_ZONES, P0, SIM, STATIONARY, TARAS, TUNEL } from './model';

/** Dane przykładu z logu: tyle sesji po tyle przejść. */
const LOG_DEMO = { sessions: 200, steps: 30 };
const K2 = 2;

const row = (r: number[]): string => r.map((p) => p.toFixed(2)).join(', ');
const P_CODE = ['P = np.array([', ...P0.map((r, i) => `    [${row(r)}],  # ${NAMES[i]}`), '])'].join('\n');
const ZONES_CODE = `[${ZONE_IDS.map((z) => `'${z}'`).join(', ')}]`;

const PY_CHAIN = [
  'import numpy as np',
  '',
  `strefy = ${ZONES_CODE}`,
  '# wiersz = skąd, kolumna = dokąd',
  P_CODE,
  `czas = np.array([${DWELL0.join(', ')}])  # średni czas wizyty [s]`,
  'assert np.allclose(P.sum(axis=1), 1)',
  '',
  `start = np.array([${ZONE_IDS.map((_, z) => (z === HOL ? 1 : 0)).join(', ')}])  # wszyscy w Holu`,
  `print('po ${K2} krokach:', (start @ np.linalg.matrix_power(P, ${K2})).round(3))`,
  '',
  'w, v = np.linalg.eig(P.T)',
  'pi = np.real(v[:, np.argmin(np.abs(w - 1))])',
  'pi = pi / pi.sum()',
  'czas_udzial = pi * czas / (pi * czas).sum()',
  'for s, a, b in zip(strefy, pi, czas_udzial):',
  `    print(f'{s:9s} wizyty {a:.3f}  czas {b:.3f}  awatary z ${fmtInt(AVATARS)}: {${AVATARS} * b:.1f}')`,
].join('\n');

const PY_SIM = [
  'import numpy as np',
  'import pandas as pd',
  '',
  P_CODE,
  `strefy = np.array(${ZONES_CODE})`,
  'rng = np.random.default_rng(7)',
  '',
  'def bladzenie(start, kroki):',
  '    droga = [start]',
  '    for _ in range(kroki):',
  `        droga.append(rng.choice(${N_ZONES}, p=P[droga[-1]]))`,
  '    return droga',
  '',
  `# ${SIM.avatars} awatarów z Holu, ${SIM.steps} kroków: gdzie są na końcu`,
  `konce = [bladzenie(${HOL}, ${SIM.steps})[-1] for _ in range(${SIM.avatars})]`,
  `print((np.bincount(konce, minlength=${N_ZONES}) / ${SIM.avatars}).round(3))`,
  '',
  `# tabela przejść z logu wizyt: ${LOG_DEMO.sessions} sesji po ${LOG_DEMO.steps} przejść`,
  `df = pd.DataFrame([(s, strefy[z]) for s in range(${LOG_DEMO.sessions}) for z in bladzenie(${HOL}, ${LOG_DEMO.steps})], columns=['sesja', 'strefa'])`,
  "df['nastepna'] = df.groupby('sesja')['strefa'].shift(-1)",
  'print(pd.crosstab(df.strefa, df.nastepna, normalize=\'index\').round(2))',
].join('\n');

const SQL_MATRIX = [
  '-- jeden wiersz = jedna wizyta w strefie',
  'WITH kolejne AS (',
  '  SELECT',
  '    sesja,',
  '    strefa,',
  '    LEAD(strefa) OVER (PARTITION BY sesja ORDER BY czas_wejscia) AS nastepna',
  '  FROM `projekt.stacja.wizyty_strefy`',
  "  WHERE DATE(czas_wejscia) BETWEEN DATE '2026-11-01' AND DATE '2026-11-07'",
  ')',
  'SELECT',
  '  strefa,',
  '  nastepna,',
  '  COUNT(*) AS przejscia,',
  '  COUNT(*) / SUM(COUNT(*)) OVER (PARTITION BY strefa) AS szansa',
  'FROM kolejne',
  'WHERE nastepna IS NOT NULL',
  'GROUP BY strefa, nastepna',
  'ORDER BY strefa, nastepna;',
].join('\n');

const SQL_TIME = [
  'SELECT',
  '  strefa,',
  '  COUNT(*) / SUM(COUNT(*)) OVER () AS udzial_wizyt,',
  '  AVG(czas_wizyty_s) AS sredni_czas_s,',
  '  SUM(czas_wizyty_s) / SUM(SUM(czas_wizyty_s)) OVER () AS udzial_czasu',
  'FROM `projekt.stacja.wizyty_strefy`',
  "WHERE DATE(czas_wejscia) BETWEEN DATE '2026-11-01' AND DATE '2026-11-07'",
  'GROUP BY strefa',
  'ORDER BY udzial_czasu DESC;',
].join('\n');

const d2 = DISTS_HOL[2];
const d1 = DISTS_HOL[1];

export const sheet: Sheet = {
  words: [
    {
      name: 'udział w strefie po kolejnym kroku',
      formula: 'suma (udział w strefie teraz × szansa przejścia z niej do tej strefy)',
      note: `To prawdopodobieństwo całkowite. Hol po dwóch krokach (start: Hol): ${fmtFixed(d1[GALERIA], 2)} × ${fmtFixed(P0[GALERIA][HOL], 2)} + ${fmtFixed(d1[TARAS], 2)} × ${fmtFixed(P0[TARAS][HOL], 2)} + ${fmtFixed(d1[TUNEL], 2)} × ${fmtFixed(P0[TUNEL][HOL], 2)} = ${fmtFixed(d2[HOL], 3)}.`,
    },
    {
      name: 'rozkład stacjonarny',
      formula: 'rozkład, który jeden krok zostawia bez zmian: udział strefy = suma (udział sąsiada × szansa sąsiad → strefa)',
      note: `Do tego warunek: udziały sumują się do 1. Nie zależy od startu, o ile z każdej strefy da się dojść do każdej. Rozkład po wielu krokach zbliża się do niego, jeśli ruch nie jest sztywno naprzemienny (w Stacji zapewnia to pętla o nieparzystej liczbie przejść). W lekcji Hol ${fmtFixed(STATIONARY[HOL] * 100, 1)}% wizyt.`,
    },
    {
      name: 'udział czasu',
      formula: 'udział wizyt × średni czas wizyty / suma takich iloczynów po wszystkich strefach',
      note: `Tłok w danej chwili. Arena: ${fmtFixed(CROWD0.visits[ARENA] * 100, 1)}% wizyt, ale ${fmtFixed(CROWD0.time[ARENA] * 100, 1)}% czasu.`,
    },
    { name: 'awatary w strefie', formula: 'udział czasu × liczba awatarów w Stacji', note: `Arena: ${fmtFixed(CROWD0.time[ARENA], 3)} × ${fmtInt(AVATARS)} = ${fmtFixed(CROWD0.time[ARENA] * AVATARS, 1)} (z rachunku bez zaokrągleń).` },
  ],
  symbols: [
    { tex: 'P', words: 'tabela przejść; wiersz i, kolumna j: szansa przejścia ze strefy i do strefy j' },
    { tex: '\\sum_j P_{ij} = 1', words: 'każdy wiersz tabeli sumuje się do 1 (awatar zawsze gdzieś wychodzi)' },
    { tex: '\\pi_{k+1} = \\pi_k P', words: 'rozkład po następnym kroku = rozkład teraz (wiersz liczb) razy tabela przejść; π (pi) to wiersz udziałów stref, k — numer kroku' },
    { tex: '\\pi = \\pi P', words: 'rozkład stacjonarny: jeden krok go nie zmienia' },
  ],
  english: [
    { pl: 'błądzenie losowe', en: 'random walk' },
    { pl: 'łańcuch Markowa', en: 'Markov chain' },
    { pl: 'własność Markowa', en: 'Markov property' },
    { pl: 'tabela przejść', en: 'transition matrix' },
    { pl: 'rozkład stacjonarny', en: 'stationary distribution' },
  ],
  python: [
    {
      title: 'Rozkład po k krokach, rozkład stacjonarny i udział czasu',
      code: PY_CHAIN,
      note: '`start @ matrix_power(P, k)` to rozkład po k krokach. Rozkład stacjonarny to wektor własny `P.T` przy wartości własnej 1, znormowany do sumy 1 (wystarczy go wziąć z biblioteki — nie trzeba rozumieć wektorów własnych).',
    },
    {
      title: 'Symulacja błądzenia i tabela przejść z logu',
      code: PY_SIM,
      note: '`rng.choice(' + String(N_ZONES) + ', p=P[droga[-1]])` losuje następną strefę z wiersza tej, w której awatar jest teraz. `crosstab(…, normalize=\'index\')` liczy tabelę przejść z danych: każdy wiersz dzieli się przez liczbę wyjść ze strefy. Wynik symulacji różni się od rachunku o kilka punktów procentowych — to szum tysiąca awatarów.',
    },
  ],
  sql: [
    {
      title: 'Tabela przejść z logu wizyt',
      code: SQL_MATRIX,
      note: '`LEAD` bierze strefę następnej wizyty w tej samej sesji. Ostatnia wizyta sesji nie ma następnej i odpada (`nastepna IS NOT NULL`). Każdy wiersz wyniku dla jednej strefy sumuje się do 1.',
    },
    {
      title: 'Udział wizyt i udział czasu po strefach',
      code: SQL_TIME,
      note: '`udzial_czasu` to suma czasów wizyt w strefie przez sumę wszystkich czasów — to samo co „udział wizyt × średni czas / suma iloczynów”. Wizyty urwane końcem sesji mają zaniżony czas; jak to poprawić, pokazuje lekcja 12.6.',
    },
  ],
  links: [
    { label: 'Prawdopodobieństwo warunkowe i drzewo', lessonId: '2.4' },
    { label: 'Prawdopodobieństwo całkowite', lessonId: '2.5' },
    { label: 'Paradoksy: losowa chwila (paradoks inspekcji)', lessonId: '2.15' },
    { label: 'Błądzenie losowe w szeregach czasowych', lessonId: '10.4' },
    { label: 'Mapy gęstości: normalizacja przez czas', lessonId: '12.2' },
    { label: 'Przepływy między strefami', lessonId: '12.6' },
    { label: 'Zachowanie w sesji', lessonId: '12.10' },
  ],
};
