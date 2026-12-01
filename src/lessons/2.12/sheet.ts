/**
 * Lekcja 2.12 — ściąga: wzory słowne, widok w symbolach, terminy PL–EN, kod Python i SQL (BigQuery), odnośniki.
 *
 * Kod jest składany z tych samych stałych co lekcja (obrys, Arena, głośniki); przy obecnych stałych tekst kodu
 * jest dokładnie taki, jaki uruchomiono (Python 3, numpy). Wyniki uruchomienia z ziarnami 7 i 11 to stałe
 * zapisane po uruchomieniu (PY_RUN) — losowania numpy nie da się powtórzyć w TypeScripcie.
 * SQL przejrzany pod składnię BigQuery, nieuruchamiany.
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { ARENA, ARENA_P, BOX, BOXES, BOX_VOL, COVER, FUNNEL_N, NEED_EXACT, RADIUS, SE_MULT, SPEAKERS, SPK_TRUE, TARGET_ERR, VOL } from './model';

/** Liczba w kodzie: kropka dziesiętna. */
const c = (x: number): string => String(x);
const A = BOXES[ARENA];
const vec = (v: readonly number[]): string => `[${v.map(c).join(', ')}]`;

/** Wyniki uruchomienia kodu Pythona (ziarna 7 i 11). */
const PY_RUN = { n1: 100_000, freq: 0.2114, est: 507.4, n2: 10_000, hits: 4187, est2: 211.0 };

const PY_ZONE = [
  'import numpy as np',
  '',
  'rng = np.random.default_rng(7)',
  'n = 100_000',
  `p = rng.uniform(${vec(BOX.min)}, ${vec(BOX.max)}, size=(n, 3))  # obrys Stacji`,
  '',
  `# Arena: x od ${c(A.min[0])} do ${c(A.max[0])}, y od ${c(A.min[1])} do ${c(A.max[1])}, z od ${c(A.min[2])} do ${c(A.max[2])}`,
  `w_arenie = (p[:, 0] >= ${c(A.min[0])}) & (p[:, 0] <= ${c(A.max[0])}) & (p[:, 1] <= ${c(A.max[1])}) & (p[:, 2] >= ${c(A.min[2])}) & (p[:, 2] <= ${c(A.max[2])})`,
  'czestosc = w_arenie.mean()',
  'print("częstość:", round(czestosc, 4))',
  `print("szacunek objętości:", round(czestosc * ${c(BOX_VOL)}, 1), "m³")`,
  `print("zasięg błędu (${COVER.k} z ${COVER.of}):", round(${c(SE_MULT)} * np.sqrt(${c(ARENA_P)} * ${c(1 - ARENA_P)} / n), 4))`,
].join('\n');

const PY_SPEAKERS = [
  'import numpy as np',
  '',
  'rng = np.random.default_rng(11)',
  'n = 10_000',
  `p = rng.uniform(${vec(A.min)}, ${vec(A.max)}, size=(n, 3))  # punkty w Arenie`,
  `c1, c2 = np.array(${vec(SPEAKERS[0])}), np.array(${vec(SPEAKERS[1])})`,
  `w_zasiegu = (((p - c1) ** 2).sum(axis=1) <= ${c(RADIUS * RADIUS)}) | (((p - c2) ** 2).sum(axis=1) <= ${c(RADIUS * RADIUS)})`,
  'print("trafienia:", w_zasiegu.sum())',
  `print("szacunek:", round(w_zasiegu.mean() * ${c(VOL[ARENA])}, 1), "m³")`,
].join('\n');

const PY_NEEDED = [`p, blad = ${c(ARENA_P)}, ${c(TARGET_ERR)}`, `print("potrzebne punkty:", round(${c(SE_MULT * SE_MULT)} * p * (1 - p) / blad**2))`].join('\n');

const ARENA_COND = `x BETWEEN ${c(A.min[0])} AND ${c(A.max[0])} AND y BETWEEN ${c(A.min[1])} AND ${c(A.max[1])} AND z BETWEEN ${c(A.min[2])} AND ${c(A.max[2])}`;
const size = (k: number): number => BOX.max[k] - BOX.min[k];

const SQL_MC = [
  'WITH punkty AS (',
  '  SELECT',
  `    ${c(BOX.min[0])} + ${c(size(0))} * RAND() AS x,`,
  `    ${c(BOX.min[1])} + ${c(size(1))} * RAND() AS y,`,
  `    ${c(BOX.min[2])} + ${c(size(2))} * RAND() AS z`,
  `  FROM UNNEST(GENERATE_ARRAY(1, ${c(PY_RUN.n1)})) AS i`,
  ')',
  'SELECT',
  `  COUNTIF(${ARENA_COND}) / COUNT(*) AS czestosc,`,
  `  COUNTIF(${ARENA_COND}) / COUNT(*) * ${c(BOX_VOL)} AS szacunek_m3`,
  'FROM punkty;',
].join('\n');

const SQL_AVATARS = [
  'SELECT',
  "  COUNTIF(strefa = 'arena') / COUNT(*) AS udzial_probek_w_arenie,",
  `  ${c(VOL[ARENA])} / ${c(BOX_VOL)} AS udzial_objetosci_areny`,
  'FROM `projekt.stacja.probki_pozycji`;',
].join('\n');

export const sheet: Sheet = {
  words: [
    {
      name: 'szansa trafienia w obszar',
      formula: 'objętość obszaru / objętość całości',
      note: `Tylko dla punktu jednostajnie losowego. Arena: ${fmtInt(VOL[ARENA])} / ${fmtInt(BOX_VOL)} = ${fmtNum(ARENA_P, 3)}. Na płaszczyźnie — pola, na odcinku — długości.`,
    },
    {
      name: 'szacunek objętości (Monte Carlo)',
      formula: '(trafienia / wszystkie punkty) × objętość obrysu',
      note: 'Obrys to bryła o znanej objętości, w której leży cały obszar; od obszaru potrzebny jest tylko test „w środku czy nie”.',
    },
    {
      name: `zasięg błędu (${fmtInt(COVER.k)} z ${fmtInt(COVER.of)} powtórzeń)`,
      formula: `${fmtInt(SE_MULT)} × pierwiastek z (udział × (1 − udział) / liczba punktów)`,
      note: `Udział to szansa trafienia (ułamek). Arena przy ${fmtInt(FUNNEL_N[0])} punktach: ${fmtInt(SE_MULT)} × pierwiastek z (${fmtNum(ARENA_P, 3)} × ${fmtNum(1 - ARENA_P, 3)} / ${fmtInt(FUNNEL_N[0])}) = ${fmtFixed(SE_MULT * Math.sqrt((ARENA_P * (1 - ARENA_P)) / FUNNEL_N[0]), 3)}.`,
    },
    {
      name: 'reguła lejka',
      formula: `${fmtInt(FUNNEL_N[1] / FUNNEL_N[0])} razy więcej punktów → błąd ${fmtInt(Math.sqrt(FUNNEL_N[1] / FUNNEL_N[0]))} razy mniejszy`,
    },
    {
      name: 'potrzebne punkty',
      formula: 'obecne punkty × (obecny błąd / żądany błąd)²',
      note: `Dokładniej: ${fmtInt(SE_MULT * SE_MULT)} × udział × (1 − udział) / żądany błąd². Arena, błąd ${fmtNum(TARGET_ERR, 3)}: ${fmtInt(NEED_EXACT)} punktów.`,
    },
  ],
  symbols: [
    { tex: 'P(X \\in A) = \\frac{|A|}{|\\Omega|}', words: 'szansa, że punkt X leży w A = objętość A / objętość całości; |A| to objętość obszaru A, Ω (omega) — cała przestrzeń, w której losujemy' },
    { tex: '\\hat{V} = \\frac{k}{n} \\cdot V_{\\text{obrysu}}', words: 'daszek nad V znaczy „oszacowanie”: k trafień z n punktów razy objętość obrysu' },
    { tex: '\\text{błąd} \\sim \\frac{1}{\\sqrt{n}}', words: 'błąd maleje jak 1 przez pierwiastek z n (liczby punktów); znak ∼ czytaj „jest proporcjonalny do”' },
  ],
  english: [
    { pl: 'prawdopodobieństwo geometryczne', en: 'geometric probability' },
    { pl: 'metoda Monte Carlo', en: 'Monte Carlo method / Monte Carlo integration' },
    { pl: 'punkt jednostajnie losowy', en: 'uniformly random point' },
    { pl: 'obrys', en: 'bounding box' },
    { pl: 'częstość trafień', en: 'hit rate' },
  ],
  python: [
    {
      title: 'Objętość Areny rzucaniem punktów (numpy)',
      code: PY_ZONE,
      note: `Wynik uruchomienia: częstość ${fmtFixed(PY_RUN.freq, 4)}, szacunek ${fmtFixed(PY_RUN.est, 1)} m³ przy prawdzie ${fmtInt(VOL[ARENA])} m³; zasięg błędu przy ${fmtInt(PY_RUN.n1)} punktach to ${fmtFixed(SE_MULT * Math.sqrt((ARENA_P * (1 - ARENA_P)) / PY_RUN.n1), 4)}.`,
    },
    {
      title: 'Zasięg dwóch głośników — kształt bez wzoru',
      code: PY_SPEAKERS,
      note: `Wynik uruchomienia: ${fmtInt(PY_RUN.hits)} trafień z ${fmtInt(PY_RUN.n2)}, szacunek ${fmtFixed(PY_RUN.est2, 1)} m³; prawda z geometrii ${fmtFixed(SPK_TRUE, 2)} m³. Test „w zasięgu” to kwadrat odległości ≤ promień².`,
    },
    { title: 'Ile punktów na zadany błąd', code: PY_NEEDED, note: `Wynik: ${fmtInt(NEED_EXACT)}.` },
  ],
  sql: [
    {
      title: 'Monte Carlo w BigQuery: udział i objętość Areny',
      code: SQL_MC,
      note: '`RAND()` nie przyjmuje ziarna: każde uruchomienie daje inne punkty i trochę inny wynik. Do powtarzalnego losowania użyj skrótu `FARM_FINGERPRINT` numeru punktu, jak w ściądze lekcji 2.1.',
    },
    {
      title: 'Pułapka: udział próbek pozycji awatarów w Arenie',
      code: SQL_AVATARS,
      note: 'Próbki pozycji to nie punkty jednostajne: ich udział w Arenie mówi, gdzie gracze spędzają czas, a nie ile miejsca zajmuje Arena.',
    },
  ],
  links: [
    { label: `Lejek: ${fmtInt(FUNNEL_N[1] / FUNNEL_N[0])} razy więcej, ${fmtInt(Math.sqrt(FUNNEL_N[1] / FUNNEL_N[0]))} razy węższy`, lessonId: '2.1' },
    { label: 'Szansa jako pasujące / wszystkie', lessonId: '2.2' },
    { label: 'Szansa jako pole pod krzywą', lessonId: '2.11' },
    { label: 'Losowe punkty w 3D', lessonId: '4.17' },
    { label: 'Próbkowanie w przestrzeni 3D', lessonId: '5.17' },
    { label: 'Tańsze Monte Carlo', lessonId: '5.24' },
  ],
};
