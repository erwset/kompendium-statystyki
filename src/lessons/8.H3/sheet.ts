/**
 * Lekcja 8.H3 — ściąga (część autora; szablon dopisuje świat bez efektu, założenia i odpowiednik symulacyjny).
 * Kod Python i SQL to przykłady do skopiowania (Python uruchomiony: wydruk w `note`).
 */
import { fmtFixed, fmtInt } from '../../engine/format';
import type { CardSheetSpec } from '../../engine/testCard';
import { BALL_1, ENVELOPE_SIMS, N, POINTS, RADII, R_MAX, SIDE, VOLUME, WARSZTAT } from './model';

const ball = fmtFixed(BALL_1, 3);
const py = (v: number): string => (Number.isInteger(v) ? v.toFixed(1) : String(v));
const rows = Array.from({ length: N / 5 }, (_, i) => `    ${POINTS.slice(5 * i, 5 * i + 5).map((p) => `(${p.map(py).join(', ')})`).join(', ')},`);
const lo = WARSZTAT.min.map((v) => String(v)).join(', ');
const hi = WARSZTAT.max.map((v) => String(v)).join(', ');
const dimsText = SIDE.map((v) => fmtInt(v)).join(' * ');
const radiiPy = `np.arange(${RADII[0]}, ${R_MAX + 0.01}, ${RADII[1] - RADII[0]})`;

/** Wydruk uruchomionego kodu (ziarno 1 generatora numpy), przepisany z uruchomienia; test sprawdza, że krzywa danych zgadza się z modelem. */
export const PY_OUTPUT = '`[ 0.25  0.26  0.52  0.6   0.51  0.41  0.33  0.18  0.06 -0.06 -0.14 -0.23]`, `nad kopertą: [0.25 0.5  0.75 1.   1.25 1.5  1.75 2.  ]`, `pod kopertą: [3.]`';

export const PY_CURVE = [
  'import numpy as np',
  '',
  'pts = np.array([',
  ...rows,
  '])',
  `lo, hi = np.array([${lo}]), np.array([${hi}])      # bryła Warsztatu [m]`,
  'side = hi - lo',
  `V = ${dimsText}                                     # objętość [m³]`,
  `radii = ${radiiPy}`,
  'BALL = 4 * np.pi / 3                                # objętość kuli o promieniu 1 m',
  '',
  'def l_minus_r(p):',
  '    n = len(p)',
  '    i, j = np.triu_indices(n, 1)                      # każda para raz',
  '    delta = np.abs(p[i] - p[j])',
  '    d = np.linalg.norm(p[i] - p[j], axis=1)           # odległość pary w 3D',
  '    w = V / np.prod(side - delta, axis=1)             # waga brzegowa pary (poprawka przesunięciowa)',
  '    K = np.array([V * 2 * (w * (d <= r + 1e-9)).sum() / (n * (n - 1)) for r in radii])   # 2 × — pary uporządkowane',
  '    L = (K / BALL) ** (1 / 3)',
  '    return L - radii',
  '',
  'dane = l_minus_r(pts)',
  'rng = np.random.default_rng(1)',
  `sims = np.array([l_minus_r(lo + rng.random((${N}, 3)) * side) for _ in range(${ENVELOPE_SIMS})])`,
  'lower, upper = sims.min(axis=0), sims.max(axis=0)   # koperta Monte Carlo',
  'print(np.round(dane, 2))',
  'print("nad kopertą:", radii[dane > upper])',
  'print("pod kopertą:", radii[dane < lower])',
].join('\n');

export const sheet: CardSheetSpec = {
  words: [
    { name: 'gęstość', formula: '(liczba zdarzeń − 1) / objętość', note: 'Minus 1, bo sąsiadów szukamy wśród pozostałych zdarzeń.' },
    {
      name: 'K(r)',
      formula: 'średnia liczba sąsiadów w kuli o promieniu r / gęstość = objętość × suma wag uporządkowanych par bliżej niż r / (liczba zdarzeń × (liczba zdarzeń − 1))',
      note: 'Uporządkowane pary: każda para liczy się dwa razy, raz dla każdego końca.',
    },
    { name: 'K(r) przy czystym przypadku', formula: `objętość kuli = ${ball} × r × r × r` },
    { name: 'L(r)', formula: `pierwiastek sześcienny z (K(r) / ${ball})`, note: 'Przy czystym przypadku L(r) = r.' },
    { name: 'L(r) − r', formula: 'różnica między krzywą a przypadkiem', note: 'Nad zerem — skupianie w tej skali, pod zerem — odstępy, zero — przypadek.' },
    {
      name: 'waga pary (poprawka brzegowa)',
      formula: 'objętość bryły / część wspólna bryły i jej kopii przesuniętej o wektor między zdarzeniami',
      note: 'Część wspólna = (bok x − różnica x) × (bok y − różnica y) × (bok z − różnica z). Waga = objętość / część wspólna: im dłuższe przesunięcie pary, tym rzadziej para o takim przesunięciu mieści się w bryle, więc tym więcej waży.',
    },
    {
      name: 'koperta Monte Carlo',
      formula: `najmniejsza i największa L(r) − r z ${fmtInt(ENVELOPE_SIMS)} rozsiań tej samej liczby punktów w tej samej bryle, przy każdym promieniu osobno`,
      note: `Krzywa danych poza pasem to promień, przy którym dane różnią się od losowania. Pas działa jak test przy każdym promieniu osobno — przy ${fmtInt(RADII.length)} promieniach patrz na ciągły zakres.`,
    },
  ],
  symbols: [
    { tex: 'K(r) = \\dfrac{V}{n(n-1)} \\sum_{i \\ne j} w_{ij}\\, \\mathbf{1}(d_{ij} \\le r)', words: 'K(r) — objętość V przez n(n − 1), razy suma po uporządkowanych parach zdarzeń, które są bliżej niż r, z wagą brzegową w tej pary' },
    { tex: 'L(r) = \\left(\\dfrac{3K(r)}{4\\pi}\\right)^{1/3}', words: 'L(r) — pierwiastek sześcienny z K(r) podzielonego przez objętość kuli o promieniu 1' },
    { tex: 'w_{ij} = \\dfrac{V}{\\prod_k \\left(a_k - |x_{ik} - x_{jk}|\\right)}', words: 'w — waga pary: objętość V przez część wspólną bryły i jej kopii przesuniętej o wektor między zdarzeniami (a to boki bryły)' },
  ],
  english: [
    { pl: 'funkcja K Ripleya', en: "Ripley's K function" },
    { pl: 'funkcja L', en: "L function (Besag's L)" },
    { pl: 'koperta Monte Carlo', en: 'simulation envelope' },
    { pl: 'poprawka brzegowa', en: 'edge correction (translation correction)' },
    { pl: 'pełna losowość przestrzenna', en: 'complete spatial randomness' },
    { pl: 'skupianie', en: 'clustering' },
  ],
  python: [
    {
      title: `L(r) − r z poprawką przesunięciową i koperta z ${fmtInt(ENVELOPE_SIMS)} rozsiań (${fmtInt(N)} przycięć w Warsztacie)`,
      code: PY_CURVE,
      note: `Wydruk: ${PY_OUTPUT} (koperta zależy od ziarna generatora, więc zakres nad nią może wyjść o jeden promień dłuższy lub krótszy). Poprawka przesunięciowa dla 2D jest w \`astropy.stats.RipleysKEstimator\`; w 3D wagi liczymy ręcznie, jak wyżej.`,
    },
  ],
  sql: [
    {
      title: 'Liczba par bliżej niż r dla kilku promieni naraz (setki zdarzeń)',
      code: [
        'WITH e AS (',
        '  SELECT ROW_NUMBER() OVER (ORDER BY czas, sesja_id) AS id, x, y, z',
        '  FROM `projekt.stacja.zdarzenia`',
        "  WHERE typ = 'przyciecie'",
        '    AND x BETWEEN -10 AND -4 AND y BETWEEN 0 AND 3 AND z BETWEEN -8 AND 0   -- bryła Warsztatu',
        "    AND DATE(czas) = '2026-11-17'",
        '),',
        'pary AS (',
        '  SELECT SQRT(POW(a.x - b.x, 2) + POW(a.y - b.y, 2) + POW(a.z - b.z, 2)) AS d',
        '  FROM e AS a JOIN e AS b ON a.id < b.id          -- każda para raz',
        ')',
        'SELECT r, 2 * COUNTIF(d <= r) AS pary_uporzadkowane',
        'FROM pary, UNNEST([0.25, 0.5, 1.0, 1.5, 2.0, 3.0]) AS r',
        'GROUP BY r',
        'ORDER BY r;',
      ].join('\n'),
      note: `Bez wag brzegowych: K = objętość (${fmtInt(VOLUME)} m³ w Warsztacie) × pary_uporzadkowane / (n × (n − 1)). Złączenie wszystkich par rośnie z kwadratem liczby zdarzeń. K z wagami, L i kopertę liczymy w Pythonie.`,
    },
  ],
  links: [
    { label: 'Zliczenia w komórkach', lessonId: '8.H1' },
    { label: 'Test najbliższego sąsiada', lessonId: '8.H2' },
    { label: 'Efekt brzegu', lessonId: '5.18' },
    { label: 'Wiele porównań naraz', lessonId: '7.8' },
    { label: 'Skupiska zdarzeń w różnych skalach', lessonId: '12.7' },
  ],
};
