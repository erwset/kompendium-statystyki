/**
 * Lekcja 6.10 — ściąga: wzory słowne, symbole, terminy PL–EN, Python, SQL (BigQuery), odnośniki.
 *
 * Kod Python uruchomiono w tej postaci (numpy, scipy); wyniki z uruchomienia stoją w PY_RUN.
 * SQL sprawdzony pod składnię BigQuery, nieuruchamiany. Liczby w kodzie wstawiane ze stałych lekcji. Bez C#.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { CHI2_95, DATA, DROP, LEVEL, START, TASK_GAPS, mleCoverage } from './model';

const code = (x: number): string => (Number.isInteger(x) ? x.toFixed(1) : String(x));

/** Wyniki uruchomienia kodu Python (scipy). */
const PY_RUN = { ll15: -22.37, mean: 16.0, sd: 2.0, sd1: 2.108, band: [14.77, 17.23], rate: 0.2, gamma: [3.59, 0.323] };

const PY_NORMAL =
  'import numpy as np\n' +
  'from scipy import stats, optimize\n\n' +
  `czasy = np.array([${DATA.map(code).join(', ')}])  # ms, ${DATA.length} sesji\n\n` +
  '# log-wiarygodność jednego kandydata\n' +
  `print(stats.norm.logpdf(czasy, ${START.mean}, ${START.sd}).sum())\n\n` +
  '# szczyt ze wzoru (dzielenie przez n: ddof=0) i z scipy\n' +
  'print(czasy.mean(), czasy.std(ddof=0), czasy.std(ddof=1))\n' +
  'print(stats.norm.fit(czasy))\n\n' +
  '# wspinaczka: komputer szuka najmniejszego „minus log-wiarygodność”\n' +
  'wynik = optimize.minimize(lambda t: -stats.norm.logpdf(czasy, t[0], t[1]).sum(),\n' +
  '                          x0=[15, 3], bounds=[(None, None), (0.01, None)])\n' +
  'print(wynik.x.round(3))\n\n' +
  `# średnie mniej niż ${DROP} pod szczytem (odchylenie stałe)\n` +
  'srednie = np.arange(13, 19.001, 0.01)\n' +
  `ll = np.array([stats.norm.logpdf(czasy, m, ${START.sd}).sum() for m in srednie])\n` +
  `ok = srednie[ll >= ll.max() - ${DROP}]\n` +
  'print(ok.min().round(2), ok.max().round(2))';

const PY_OTHER =
  `przerwy = np.array([${TASK_GAPS.join(', ')}])  # h między awariami serwera\n` +
  'print(len(przerwy) / przerwy.sum())                 # tempo ze wzoru\n' +
  'print(1 / stats.expon.fit(przerwy, floc=0)[1])      # to samo z scipy (skala = 1 / tempo)\n\n' +
  '# gamma: wzoru na szczyt nie ma, fit robi wspinaczkę\n' +
  'rng = np.random.default_rng(1)\n' +
  'doczyty = rng.gamma(shape=3, scale=0.4, size=200)  # s, przykładowe czasy doczytywania\n' +
  'ksztalt, _, skala = stats.gamma.fit(doczyty, floc=0)\n' +
  'print(round(ksztalt, 2), round(skala, 3))';

const SQL_PEAK =
  '-- Szczyt wiarygodności dzwonu dla czasu klatki mocnego sprzętu w Arenie\n' +
  'SELECT\n' +
  '  COUNT(*) AS liczba_sesji,\n' +
  '  AVG(sredni_czas_klatki_ms) AS srednia,                 -- szczyt: średnia\n' +
  '  STDDEV_POP(sredni_czas_klatki_ms) AS odchylenie_szczyt, -- szczyt: dzielenie przez n\n' +
  '  STDDEV_SAMP(sredni_czas_klatki_ms) AS odchylenie_n_1    -- lekcja 1.5: dzielenie przez n − 1\n' +
  'FROM `projekt.stacja.sesje`\n' +
  "WHERE strefa = 'arena'\n" +
  '  AND klasa_sprzetu = 2;  -- 0 słaby, 1 średni, 2 mocny';

const SQL_LL =
  '-- Log-wiarygodność jednego kandydata (średnia m, odchylenie s)\n' +
  `DECLARE m FLOAT64 DEFAULT ${code(START.mean)};\n` +
  `DECLARE s FLOAT64 DEFAULT ${code(START.sd)};\n\n` +
  'SELECT\n' +
  '  SUM(-0.5 * LN(2 * ACOS(-1) * s * s) - POW(sredni_czas_klatki_ms - m, 2) / (2 * s * s)) AS log_wiarygodnosc\n' +
  'FROM `projekt.stacja.sesje`\n' +
  "WHERE strefa = 'arena'\n" +
  '  AND klasa_sprzetu = 2;  -- mocny sprzęt';

const SQL_RATE =
  '-- Tempo awarii serwera: liczba przerw / suma przerw\n' +
  'WITH awarie AS (\n' +
  '  SELECT czas\n' +
  '  FROM `projekt.stacja.zdarzenia`\n' +
  "  WHERE typ = 'awaria_serwera'\n" +
  '),\n' +
  'przerwy AS (\n' +
  '  SELECT TIMESTAMP_DIFF(czas, LAG(czas) OVER (ORDER BY czas), SECOND) / 3600 AS przerwa_h\n' +
  '  FROM awarie\n' +
  ')\n' +
  'SELECT\n' +
  '  COUNT(przerwa_h) AS liczba_przerw,\n' +
  '  SUM(przerwa_h) AS suma_h,\n' +
  '  COUNT(przerwa_h) / SUM(przerwa_h) AS tempo_na_godzine\n' +
  'FROM przerwy;';

export const sheet: Sheet = {
  words: [
    { name: 'wiarygodność kandydata', formula: 'iloczyn wysokości jego krzywej nad wszystkimi pomiarami', note: 'Mówi, jak prawdopodobne są nasze dane, gdyby kandydat był prawdą — nie jak prawdopodobny jest kandydat.' },
    { name: 'log-wiarygodność', formula: 'suma logarytmów wysokości krzywej nad pomiarami', note: 'Ta sama kolejność kandydatów co wiarygodność, ale liczba nie robi się maleńka.' },
    { name: 'estymator największej wiarygodności', formula: 'kandydat z najwyższą log-wiarygodnością (szczyt)' },
    { name: 'szczyt dla dzwonu', formula: 'średnia = średnia danych; odchylenie = pierwiastek z (suma kwadratów odchyleń / liczba)', note: 'Odchylenie dzieli przez n, nie przez n − 1: przy małej próbie lekko zaniża rozrzut.' },
    { name: 'szczyt dla odsetka', formula: 'sukcesy / próby' },
    { name: 'szczyt dla czasu do zdarzenia (wykładniczy)', formula: 'tempo = liczba przerw / suma przerw' },
    { name: 'spadek przy średniej (dzwon)', formula: 'liczba × odległość od szczytu² / (2 × odchylenie²)' },
    {
      name: `kandydaci zgodni z danymi (${fmtPct(LEVEL)} przy dużej próbie)`,
      formula: `log-wiarygodność niżej od szczytu o mniej niż ${fmtNum(DROP, 2)}`,
      note: `Dla średniej dzwonu: szczyt ± pierwiastek z (2 × ${fmtNum(DROP, 2)} × odchylenie² / liczba) — przedział w kształcie tego z lekcji 6.5. Pokrycie ${fmtPct(LEVEL)} jest tylko przybliżeniem dla dużej próby: przy ${fmtInt(DATA.length)} sesjach taki przedział łapie prawdę ok. ${fmtInt(Math.round(mleCoverage(DATA.length) * 100))} razy na 100; uczciwszy jest mnożnik t z lekcji 6.6.`,
    },
  ],
  symbols: [
    { tex: 'L(\\theta) = \\prod_i f(x_i;\\theta)', words: 'wiarygodność kandydata θ = iloczyn wysokości krzywej f o parametrze θ nad pomiarami xᵢ' },
    { tex: '\\ell(\\theta) = \\ln L(\\theta) = \\sum_i \\ln f(x_i;\\theta)', words: 'log-wiarygodność = suma logarytmów tych wysokości' },
    { tex: '\\hat{\\theta} = \\operatorname{argmax}_\\theta\\, \\ell(\\theta)', words: '„theta z daszkiem” = to θ, przy którym ℓ jest największe' },
    { tex: `${fmtNum(DROP, 2).replace(',', '{,}')} = ${fmtNum(CHI2_95, 2).replace(',', '{,}')} / 2`, words: `połowa kwantyla ${fmtPct(LEVEL)} rozkładu chi-kwadrat z jednym stopniem swobody (lekcja 3.16)` },
  ],
  english: [
    { pl: 'wiarygodność', en: 'likelihood' },
    { pl: 'log-wiarygodność', en: 'log-likelihood' },
    { pl: 'estymator największej wiarygodności', en: 'maximum likelihood estimator (MLE)' },
    { pl: 'dopasowanie', en: 'fitting' },
    { pl: 'wspinaczka po wzgórzu', en: 'numerical optimization (hill climbing)' },
  ],
  python: [
    {
      title: 'Dzwon: log-wiarygodność kandydata, szczyt, wspinaczka',
      code: PY_NORMAL,
      note: `Wynik: ${fmtFixed(PY_RUN.ll15, 2)}; ${fmtNum(PY_RUN.mean, 1)}, ${fmtNum(PY_RUN.sd, 1)} i ${fmtFixed(PY_RUN.sd1, 3)}; fit (${fmtNum(PY_RUN.mean, 1)}; ${fmtNum(PY_RUN.sd, 1)}); wspinaczka [${fmtNum(PY_RUN.mean, 1)}; ${fmtNum(PY_RUN.sd, 1)}]; średnie od ${fmtFixed(PY_RUN.band[0], 2)} do ${fmtFixed(PY_RUN.band[1], 2)}. \`ddof=0\` to dzielenie przez n.`,
    },
    {
      title: 'Wykładniczy i gamma',
      code: PY_OTHER,
      note: `Dopisz pod poprzednim kodem. Wynik: ${fmtNum(PY_RUN.rate, 1)} i ${fmtNum(PY_RUN.rate, 1)}; gamma: kształt ${fmtFixed(PY_RUN.gamma[0], 2)}, skala ${fmtFixed(PY_RUN.gamma[1], 3)}. \`floc=0\` przypina początek rozkładu do zera — inaczej scipy dopasuje też przesunięcie.`,
    },
  ],
  sql: [
    { title: 'Szczyt dla dzwonu wprost w SQL', code: SQL_PEAK, note: '`STDDEV_POP` dzieli przez n (szczyt wiarygodności), `STDDEV_SAMP` przez n − 1.' },
    { title: 'Log-wiarygodność jednego kandydata', code: SQL_LL, note: '`ACOS(-1)` to liczba π. Zmieniaj `m` i `s`, żeby porównać kandydatów; dla gamma czy Weibulla wygodniej przenieść dane do Pythona.' },
    {
      title: 'Tempo awarii z przerw',
      code: SQL_RATE,
      note: `\`LAG\` bierze czas poprzedniej awarii; pierwsza awaria nie ma poprzedniczki i daje NULL, który \`COUNT\` i \`SUM\` pomijają. Dzielenie przez ${fmtInt(3600)} zamienia sekundy na godziny.`,
    },
  ],
  links: [
    { label: 'Szansa „i” dla niezależnych: iloczyn', lessonId: '2.4' },
    { label: 'Gęstość: wysokość krzywej', lessonId: '2.11' },
    { label: 'Rozkład normalny', lessonId: '3.9' },
    { label: 'Rozkład wykładniczy', lessonId: '3.10' },
    { label: 'Logarytm: iloczyn w sumę', lessonId: '3.12' },
    { label: 'Krzywa szansy przycięć przy odsetku', lessonId: '3.15' },
    { label: 'Estymator: obciążenie i zgodność', lessonId: '6.4' },
    { label: 'Przedział ufności dla średniej', lessonId: '6.5' },
    { label: 'Metoda momentów', lessonId: '6.11' },
    { label: 'Podejście bayesowskie', lessonId: '6.12' },
    { label: 'Regresja logistyczna: dopasowanie przez wiarygodność', lessonId: '9.8' },
  ],
};
