/**
 * Lekcja 6.1 — ściąga: wzory słowne, symbole, terminy PL–EN, Python, SQL (BigQuery), odnośniki.
 *
 * Kod Python uruchomiono w tej postaci (numpy, ziarno 7); wyniki z uruchomienia stoją w PY_RUN.
 * SQL sprawdzony pod składnię BigQuery, nieuruchamiany. Liczby w kodzie wstawiane ze stałych lekcji.
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { HARDWARE_SHARES } from '../../world';
import { AXIS, CLASS_MS, MIDDLE, POP_N, REPS, RESULT_BIN, SAMPLE_N, SESSION_SD, THEORY } from './model';

/** Liczebności klas sprzętu w populacji (tryb dokładnych udziałów). */
const COUNTS = HARDWARE_SHARES.map((s) => Math.round(s * POP_N));
/** Miejsca po przecinku w wydruku Pythona. */
const DIG = 2;
const lo = (100 - MIDDLE) / 2;
const hi = (100 + MIDDLE) / 2;
const code = (x: number): string => String(Math.round(x * 100) / 100);
const codeF = (x: number): string => (Number.isInteger(Math.round(x * 100) / 100) ? Math.round(x).toFixed(1) : code(x));

/** Wynik uruchomienia kodu Python (numpy, ziarno 7) — tego nie da się policzyć w TypeScripcie. */
const PY_RUN = { truth: 19.97, sdPop: 3.78, meanOfMeans: 19.96, sdMeans: 0.75, lo: 18.47, hi: 21.34 };

const PY_MAIN =
  'import numpy as np\n\n' +
  'rng = np.random.default_rng(7)\n' +
  `# ${fmtInt(POP_N)} sesji Areny: ${COUNTS[0]} słaby (${code(CLASS_MS[0])} ms), ${COUNTS[1]} średni (${code(CLASS_MS[1])} ms), ${COUNTS[2]} mocny (${code(CLASS_MS[2])} ms) + szum sesji ${code(SESSION_SD)} ms\n` +
  `klasa = np.repeat([${CLASS_MS.map(codeF).join(', ')}], [${COUNTS.join(', ')}])\n` +
  `pop = np.round(klasa + rng.normal(0, ${code(SESSION_SD)}, klasa.size), 1)\n\n` +
  `srednie = np.array([rng.choice(pop, ${SAMPLE_N}, replace=False).mean() for _ in range(${REPS})])\n` +
  'print("prawda:", round(pop.mean(), 2), "| odchylenie sesji:", round(pop.std(), 2))\n' +
  'print("średnia średnich:", round(srednie.mean(), 2), "| odchylenie średnich:", round(srednie.std(), 2))\n' +
  `print("środkowe ${MIDDLE}%:", np.round(np.percentile(srednie, [${code(lo)}, ${code(hi)}]), ${DIG}))`;

const PY_PLOT =
  'import matplotlib.pyplot as plt\n\n' +
  `kosze = np.arange(${AXIS[0]}, ${code(AXIS[1] + RESULT_BIN)}, ${code(RESULT_BIN)})\n` +
  'plt.hist(pop, bins=kosze, color="grey", alpha=0.5, label="sesje (populacja)")\n' +
  `plt.hist(srednie, bins=kosze, color="tab:orange", label="średnie z prób po ${SAMPLE_N}")\n` +
  'plt.xlabel("czas klatki (ms)")\n' +
  'plt.legend()\n' +
  'plt.show()';

const SQL =
  `-- ${fmtInt(REPS)} prób po ${SAMPLE_N} sesji Areny z jednego tygodnia\n` +
  'WITH arena AS (\n' +
  '  SELECT session_id, sredni_czas_klatki_ms\n' +
  '  FROM `projekt.stacja.sesje`\n' +
  "  WHERE strefa = 'Arena'\n" +
  "    AND dzien BETWEEN DATE '2026-11-02' AND DATE '2026-11-08'\n" +
  '),\n' +
  'proby AS (\n' +
  '  SELECT proba, sredni_czas_klatki_ms\n' +
  '  FROM arena\n' +
  `  CROSS JOIN UNNEST(GENERATE_ARRAY(1, ${REPS})) AS proba\n` +
  '  WHERE TRUE\n' +
  `  QUALIFY ROW_NUMBER() OVER (PARTITION BY proba ORDER BY RAND()) <= ${SAMPLE_N}\n` +
  '),\n' +
  'srednie AS (\n' +
  '  SELECT proba, AVG(sredni_czas_klatki_ms) AS srednia\n' +
  '  FROM proby\n' +
  '  GROUP BY proba\n' +
  ')\n' +
  'SELECT\n' +
  '  AVG(srednia) AS srednia_srednich,\n' +
  '  STDDEV_SAMP(srednia) AS odchylenie_srednich,\n' +
  '  APPROX_QUANTILES(srednia, 40)[OFFSET(1)] AS dolna_granica,\n' +
  '  APPROX_QUANTILES(srednia, 40)[OFFSET(39)] AS gorna_granica\n' +
  'FROM srednie;';

export const sheet: Sheet = {
  words: [
    { name: 'średnia z próby', formula: 'suma wartości w próbie / liczebność próby', note: 'To oszacowanie średniej całej populacji: liczba z naszych danych, przy innej próbie wyszłaby inna.' },
    {
      name: 'rozkład z prób',
      formula: 'wyniki tej samej miary z bardzo wielu prób tej samej wielkości',
      note: `Przepis: wylosuj próbę → policz miarę → odłóż klocek → powtórz. W lekcji: ${fmtInt(REPS)} prób po ${fmtInt(SAMPLE_N)} sesji z ${fmtInt(POP_N)}.`,
    },
    {
      name: 'szerokość rozkładu z prób',
      formula: 'maleje jak 1 / pierwiastek z liczebności próby',
      note: `Odchylenie sesji ${fmtFixed(THEORY.sd, 2)} ms, a średnich z prób po ${fmtInt(SAMPLE_N)} — ok. ${fmtFixed(THEORY.sd / Math.sqrt(SAMPLE_N), 2)} ms, czyli ${fmtNum(Math.sqrt(SAMPLE_N))} razy mniej. Wzór i nazwa tej szerokości — lekcja 6.2.`,
    },
  ],
  symbols: [
    { tex: '\\mu', words: '„mi” — prawdziwa średnia całej populacji (tu: wszystkich sesji Areny)' },
    { tex: '\\bar{x}', words: '„x z kreską” — średnia z próby' },
    { tex: '\\hat{\\mu} = \\bar{x}', words: 'oszacowanie prawdziwej średniej (daszek) to średnia z próby' },
    { tex: 'n', words: `liczebność próby (tu ${fmtInt(SAMPLE_N)} sesji)` },
    { tex: 'N', words: `liczebność populacji (tu ${fmtInt(POP_N)} sesji)` },
  ],
  english: [
    { pl: 'rozkład z prób', en: 'sampling distribution' },
    { pl: 'oszacowanie', en: 'estimate' },
    { pl: 'liczebność próby', en: 'sample size' },
    { pl: 'powtórzenie losowania', en: 'replication' },
    { pl: 'populacja', en: 'population' },
  ],
  python: [
    {
      title: `${fmtInt(REPS)} prób po ${fmtInt(SAMPLE_N)} sesji (numpy)`,
      code: PY_MAIN,
      note: `Wynik: prawda ${fmtFixed(PY_RUN.truth, 2)} ms, odchylenie sesji ${fmtFixed(PY_RUN.sdPop, 2)} ms; średnia średnich ${fmtFixed(PY_RUN.meanOfMeans, 2)} ms, odchylenie średnich ${fmtFixed(PY_RUN.sdMeans, 2)} ms; środkowe ${fmtInt(MIDDLE)}% od ${fmtFixed(PY_RUN.lo, 2)} do ${fmtFixed(PY_RUN.hi, 2)} ms. Liczby różnią się od lekcji, bo numpy losuje inne sesje; proporcje są te same. Na prawdziwych danych zamiast generatora wczytaj kolumnę czasów klatki sesji do \`pop\`.`,
    },
    { title: 'Histogram sesji i średnich na jednej osi', code: PY_PLOT, note: 'Dopisz pod poprzednim kodem. Te same koszyki dla obu histogramów: szerokości porównujesz jednym spojrzeniem.' },
  ],
  sql: [
    {
      title: `${fmtInt(REPS)} prób po ${fmtInt(SAMPLE_N)} sesji w BigQuery`,
      code: SQL,
      note: `\`GENERATE_ARRAY\` powiela każdą sesję ${fmtInt(REPS)} razy (raz na próbę), \`ROW_NUMBER() … ORDER BY RAND()\` tasuje sesje osobno w każdej próbie, a \`QUALIFY\` zostawia pierwsze ${fmtInt(SAMPLE_N)}: to losowanie bez zwracania. \`APPROX_QUANTILES(…, 40)\` dzieli wyniki na 40 równych części, więc pozycje 1 i 39 to granice środkowych ${fmtInt(MIDDLE)}%. Koszt: ${fmtInt(POP_N)} × ${fmtInt(REPS)} wierszy to mało, ale na dużej tabeli najpierw zawęź dane do potrzebnych sesji. Wynik zmienia się przy każdym uruchomieniu, bo \`RAND()\` nie ma ziarna.`,
    },
  ],
  links: [
    { label: 'Oszacowanie i daszek', lessonId: '0.1' },
    { label: 'Błąd losowy i obciążenie', lessonId: '5.2' },
    { label: 'Losowanie bez zwracania', lessonId: '5.3' },
    { label: 'Błąd standardowy: szerokość z jednej próby', lessonId: '6.2' },
    { label: 'Skąd dzwon: centralne twierdzenie graniczne', lessonId: '6.3' },
    { label: 'Bootstrap: tysiąc prób z jednej', lessonId: '6.8' },
    { label: 'Przedział dla średniej a przedział dla sesji', lessonId: '6.14' },
  ],
};
