/**
 * Lekcja 2.2 — ściąga: wzory słowne, symbole, terminy PL–EN, kod Python i SQL (BigQuery), odnośniki.
 *
 * Python uruchomiony w tej postaci (wyniki w uwagach liczone z tych samych stałych co lekcja; losowanie numpy
 * z ziarnem 2 dało 812 par — zapisane po uruchomieniu). SQL sprawdzony pod składnię BigQuery, nieuruchamiany.
 * Dane w kodzie (sześć punktów, strefy) to punkty startowe Stacji z lekcji.
 */
import { fmtCount, fmtFixed, fmtFraction, fmtInt, verbFor } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { DIAG, HOL, HOL_N, N, OCC_SAME, POINTS, P_SAME, SAME, SIM_PAIRS, SIM_SD, SPACE, zoneName } from './model';

/** Wynik uruchomienia sprawdzianu numpy (ziarno 2, 3600 par). */
const PY_RUN = { seed: 2, match: 812 };
const H = zoneName(HOL);

export const sheet: Sheet = {
  words: [
    {
      name: 'szansa zdarzenia',
      formula: 'liczba pasujących wyników / liczba wszystkich wyników',
      note: `Tylko wtedy, gdy wyniki są jednakowo prawdopodobne. W lekcji: ${fmtInt(SAME.match)} / ${fmtInt(SAME.all)} ≈ ${fmtFixed(P_SAME, 2)}.`,
    },
    {
      name: 'liczba wyników dwóch niezależnych części',
      formula: 'wyniki pierwszej części × wyniki drugiej części',
      note: `W lekcji: ${fmtInt(N)} × ${fmtInt(N)} = ${fmtInt(SPACE.all)}. Wynikiem jest para uporządkowana — kolejność się liczy.`,
    },
    {
      name: 'gdy druga część nie może powtórzyć pierwszej (punkt zajęty)',
      formula: 'wyniki pierwszej części × (wyniki drugiej części − 1)',
      note: `W lekcji: ${fmtInt(N)} × ${fmtInt(N - 1)} = ${fmtInt(OCC_SAME.all)}, a szansa tej samej strefy spada do ${fmtFraction(OCC_SAME.match, OCC_SAME.all)}.`,
    },
    { name: 'zdarzenie niemożliwe', formula: 'żaden wynik nie pasuje → szansa 0', note: `W lekcji: „A startuje w strefie ${zoneName('tunel')}” — tam nie ma punktu startowego.` },
    { name: 'zdarzenie pewne', formula: 'pasują wszystkie wyniki → szansa 1', note: '„A startuje gdziekolwiek” — cała siatka.' },
  ],
  symbols: [
    { tex: '\\Omega', words: 'przestrzeń wyników (grecka litera omega): zbiór wszystkich klocków siatki' },
    { tex: '|A|', words: 'liczba wyników w zdarzeniu A — pionowe kreski czytaj „liczba elementów”' },
    { tex: 'P(A) = \\frac{|A|}{|\\Omega|}', words: 'szansa A = liczba pasujących wyników / liczba wszystkich wyników; tylko dla wyników jednakowo prawdopodobnych' },
    { tex: '\\Omega = S \\times S', words: 'przestrzeń wyników to pary: punkt A i punkt B; S to zbiór punktów startowych, a znak × czytaj „każdy z każdym”' },
    { tex: '|S \\times S| = |S| \\cdot |S|', words: 'liczba par = liczba punktów × liczba punktów' },
  ],
  english: [
    { pl: 'wynik', en: 'outcome' },
    { pl: 'przestrzeń wyników', en: 'sample space' },
    { pl: 'zdarzenie', en: 'event' },
    { pl: 'wyniki jednakowo prawdopodobne', en: 'equally likely outcomes' },
    { pl: 'zdarzenie niemożliwe / pewne', en: 'impossible / certain event' },
    { pl: 'para uporządkowana', en: 'ordered pair' },
    { pl: 'iloczyn kartezjański (każdy z każdym)', en: 'Cartesian product' },
  ],
  python: [
    {
      title: 'Wszystkie pary punktów i pary w tej samej strefie',
      code: `from itertools import product

strefa = ["Hol", "Hol", "Galeria", "Taras", "Warsztat", "Arena"]   # strefa każdego punktu startowego
pary = list(product(range(len(strefa)), repeat=2))                  # (punkt A, punkt B)
pasujace = [(a, b) for a, b in pary if strefa[a] == strefa[b]]
print(f"wyników: {len(pary)}, pasujących: {len(pasujace)}, szansa: {len(pasujace) / len(pary):.3f}")

wolne = [(a, b) for a, b in pary if a != b]                         # punkt zajęty: B nie ląduje w punkcie A
pasujace_z = [(a, b) for a, b in wolne if strefa[a] == strefa[b]]
print(f"punkt zajęty: {len(pasujace_z)} / {len(wolne)} = {len(pasujace_z) / len(wolne):.3f}")`,
      note: `Wynik: ${fmtInt(SPACE.all)} wyników, ${fmtInt(SAME.match)} pasujących, szansa ${fmtFixed(P_SAME, 3)}; z zajętością ${fmtInt(OCC_SAME.match)} / ${fmtInt(OCC_SAME.all)} = ${fmtFixed(OCC_SAME.match / OCC_SAME.all, 3)}. \`product(…, repeat=2)\` to właśnie „każdy z każdym”: pary uporządkowane, razem z parami tego samego punktu.`,
    },
    {
      title: 'To samo w pandas i sprawdzian losowaniem',
      code: `import numpy as np
import pandas as pd

punkty = pd.DataFrame({
    "id": ["start-1", "start-2", "start-3", "start-4", "start-5", "start-6"],
    "strefa": ["Hol", "Hol", "Galeria", "Taras", "Warsztat", "Arena"],
})
pary = punkty.merge(punkty, how="cross", suffixes=("_a", "_b"))     # każdy z każdym: 36 wierszy
ta_sama = pary["strefa_a"] == pary["strefa_b"]
print(len(pary), "par, szansa tej samej strefy:", round(ta_sama.mean(), 3))
print(pary[ta_sama].groupby("strefa_a").size())                     # ile pasujących par w każdej strefie

rng = np.random.default_rng(seed=2)
starty = rng.integers(0, 6, size=(3600, 2))                        # sprawdzian: 3600 losowych par
strefy = punkty["strefa"].to_numpy()
trafione = strefy[starty[:, 0]] == strefy[starty[:, 1]]
print(f"losowanie: {trafione.sum()} / {len(starty)} = {trafione.mean():.3f}")`,
      note: `\`merge(how="cross")\` daje ${fmtInt(SPACE.all)} wierszy; w strefie ${H} ${verbFor(HOL_N * HOL_N, 'jest', 'są', 'jest')} ${fmtCount(HOL_N * HOL_N, 'pasująca para', 'pasujące pary', 'pasujących par')}, w każdej innej po jednej. Losowanie z ziarnem ${fmtInt(PY_RUN.seed)} daje ${fmtInt(PY_RUN.match)} / ${fmtInt(SIM_PAIRS)} = ${fmtFixed(PY_RUN.match / SIM_PAIRS, 3)}; przy innych ziarnach wynik skacze wokół ${fmtInt(SIM_PAIRS * P_SAME)}, typowo o ±${fmtInt(SIM_SD)} par.`,
    },
  ],
  sql: [
    {
      title: 'Przestrzeń wyników z tabeli punktów startowych',
      code: `SELECT
  COUNT(*) AS wszystkie_pary,
  COUNTIF(a.strefa = b.strefa) AS ta_sama_strefa,
  COUNTIF(a.strefa = b.strefa) / COUNT(*) AS szansa
FROM \`projekt.stacja.punkty_startowe\` AS a
CROSS JOIN \`projekt.stacja.punkty_startowe\` AS b;`,
      note: `Założenia: tabela \`punkty_startowe(id, strefa)\`, jeden wiersz na punkt. \`CROSS JOIN\` łączy każdy punkt z każdym — to siatka ${fmtInt(N)} × ${fmtInt(N)}. Wynik: ${fmtInt(SPACE.all)}, ${fmtInt(SAME.match)}, ${fmtFixed(P_SAME, 3)}. Dzielenie \`/\` w BigQuery zawsze daje liczbę zmiennoprzecinkową.`,
    },
    {
      title: 'Wariant „punkt zajęty”',
      code: `SELECT
  COUNT(*) AS wszystkie_pary,
  COUNTIF(a.strefa = b.strefa) AS ta_sama_strefa,
  COUNTIF(a.strefa = b.strefa) / COUNT(*) AS szansa
FROM \`projekt.stacja.punkty_startowe\` AS a
CROSS JOIN \`projekt.stacja.punkty_startowe\` AS b
WHERE a.id != b.id;`,
      note: `Warunek \`a.id != b.id\` usuwa przekątną (${fmtInt(DIAG)} par). Wynik: ${fmtInt(OCC_SAME.all)}, ${fmtInt(OCC_SAME.match)}, ${fmtFixed(OCC_SAME.match / OCC_SAME.all, 3)}.`,
    },
    {
      title: 'Sprawdzian na sesjach: pary startów w tej samej sekundzie',
      code: `SELECT
  COUNT(*) AS pary_sesji,
  COUNTIF(a.strefa_startu = b.strefa_startu) AS ta_sama_strefa,
  SAFE_DIVIDE(COUNTIF(a.strefa_startu = b.strefa_startu), COUNT(*)) AS czestosc
FROM \`projekt.stacja.sesje\` AS a
JOIN \`projekt.stacja.sesje\` AS b
  ON TIMESTAMP_TRUNC(a.czas_startu, SECOND) = TIMESTAMP_TRUNC(b.czas_startu, SECOND)
  AND a.sesja_id < b.sesja_id
WHERE DATE(a.czas_startu) BETWEEN DATE '2026-11-01' AND DATE '2026-11-10';`,
      note: `Założenia: tabela \`sesje\` z kolumnami \`sesja_id\`, \`czas_startu\` (TIMESTAMP) i \`strefa_startu\`. Warunek \`a.sesja_id < b.sesja_id\` bierze każdą parę sesji raz i nie łączy sesji z samą sobą. Gdy punkty są losowane niezależnie, częstość powinna wyjść blisko ${fmtFixed(P_SAME, 3)}; wyraźnie niższa (blisko ${fmtFixed(OCC_SAME.match / OCC_SAME.all, 3)}) sugeruje, że serwer nie wpuszcza dwóch awatarów w ten sam punkt.`,
    },
  ],
  links: [
    { label: 'Częstość: szansa z liczenia wyników', lessonId: '2.1' },
    { label: 'Reguły na zdarzeniach: nie, lub, i', lessonId: '2.3' },
    { label: 'Liczenie możliwości: z kolejnością i bez', lessonId: '2.8' },
    { label: 'Rozkład wielomianowy: kategorie o różnych szansach', lessonId: '3.7' },
  ],
};

/** Do testów: strefy punktów w kolejności siatki (kod w ściądze musi się z nimi zgadzać). */
export const SHEET_ZONES = POINTS.map((p) => zoneName(p.zone));
