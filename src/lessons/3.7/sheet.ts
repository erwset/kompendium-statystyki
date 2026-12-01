/**
 * Lekcja 3.7 — ściąga: wzory słowne, symbole, terminy PL–EN, Python i SQL (BigQuery), odnośniki.
 *
 * Kod Pythona uruchomiono w tej postaci (scipy, numpy, pandas); wyniki losowania (numpy, ziarno 7) i wynik
 * przykładu z pandas zapisane po uruchomieniu w PY_RUN. Pozostałe liczby w uwagach liczone ze stałych lekcji.
 * SQL sprawdzony pod składnię BigQuery, lokalnie nieuruchamialny; tabela `projekt.stacja.sesje` z kolumnami z karty
 * (`strefa` — strefa startu sesji, `dzien`); szanse stref wpisane wprost z punktów startu (bez tabeli spoza karty).
 */
import { fmtFixed, fmtInt } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { multinomialDist } from '../../stats/dist';
import { ARENA, CORR, HOL, MEANS, N_DAY, N_POINTS, POINTS_IN, PROBS, P_ANY_OUT, P_OUT_ZONE, SDS, YESTERDAY, ZONE_IDS, round } from './model';
import { f2, p3, signed2 } from './scene';

/** Wyniki uruchomienia programów z losowaniem (numpy, ziarno 7) — nie da się ich policzyć w TypeScripcie. */
const PY_RUN = { seed: 7, corr: -0.36, anyDays: 157, holMean: 39.71 };
const COV = -N_DAY * PROBS[HOL] * PROBS[ARENA];
const P_SET = multinomialDist(N_DAY, PROBS).pmf(YESTERDAY);
const Z = YESTERDAY.map((y, z) => (y - MEANS[z]) / SDS[z]);
const PY_P = '[2/6, 1/6, 1/6, 1/6, 1/6]';

const PY_MODEL = `from scipy import stats

n = ${N_DAY}
p = ${PY_P}            # Hol, Galeria, Taras, Warsztat, Arena
wczoraj = [${YESTERDAY.join(', ')}]
m = stats.multinomial(n, p)
print(m.pmf(wczoraj))                      # szansa dokładnie tego zestawu
srednie = [n * q for q in p]
odch = [(n * q * (1 - q)) ** 0.5 for q in p]
print([round(s, 1) for s in srednie], [round(s, 2) for s in odch])
print([round((x - s) / o, 2) for x, s, o in zip(wczoraj, srednie, odch)])
print(round(m.cov()[0, 4], 2))             # kowariancja Hol–Arena: −n × p_Hol × p_Arena`;

const PY_SIM = `import numpy as np

rng = np.random.default_rng(seed=${PY_RUN.seed})
n, p = ${N_DAY}, np.array([2, 1, 1, 1, 1]) / 6
dni = rng.multinomial(n, p, size=1000)     # 1000 dni × 5 stref, każdy wiersz sumuje się do ${N_DAY}
srednie, odch = n * p, np.sqrt(n * p * (1 - p))
poza = np.abs(dni - srednie) > 2 * odch    # strefa dalej niż 2 odchylenia
print(dni.mean(axis=0).round(2))
print(round(np.corrcoef(dni[:, 0], dni[:, 4])[0, 1], 2))
print(poza.mean(axis=0).round(3), poza.any(axis=1).sum())`;

const PY_DATA = `import pandas as pd

sesje = pd.DataFrame({"strefa_startu": ["Hol", "Arena", "Hol", "Taras", "Galeria", "Hol", "Warsztat", "Arena"]})
oczekiwane = pd.Series({"Hol": 2/6, "Galeria": 1/6, "Taras": 1/6, "Warsztat": 1/6, "Arena": 1/6})
liczby = sesje["strefa_startu"].value_counts().reindex(oczekiwane.index, fill_value=0)
n = liczby.sum()
tabela = pd.DataFrame({"liczba": liczby, "oczekiwana": n * oczekiwane,
                       "odchylenie": (n * oczekiwane * (1 - oczekiwane)) ** 0.5})
tabela["odleglosc"] = (tabela.liczba - tabela.oczekiwana) / tabela.odchylenie
print(tabela.round(2))`;

/** Szanse stref wpisane wprost: SELECT 'hol' AS strefa, 2/6 AS szansa UNION ALL … */
const SQL_ODDS = ZONE_IDS.map((z, i) => (i === 0 ? `  SELECT '${z}' AS strefa, ${POINTS_IN[i]}/${N_POINTS} AS szansa` : `  UNION ALL SELECT '${z}', ${POINTS_IN[i]}/${N_POINTS}`)).join('\n');

const SQL_DAY = `-- starty w strefach jednego dnia: liczba, oczekiwana, odchylenie i odległość w odchyleniach
WITH oczekiwane AS (   -- szansa strefy = jej punkty startu / wszystkie punkty (${N_POINTS})
${SQL_ODDS}
),
starty AS (
  SELECT strefa, COUNT(*) AS liczba
  FROM \`projekt.stacja.sesje\`
  WHERE dzien = DATE '2026-11-17'
  GROUP BY strefa
),
razem AS (
  SELECT o.strefa, o.szansa, IFNULL(s.liczba, 0) AS liczba,
         SUM(IFNULL(s.liczba, 0)) OVER () AS n
  FROM oczekiwane AS o
  LEFT JOIN starty AS s ON s.strefa = o.strefa
)
SELECT
  strefa,
  liczba,
  n * szansa AS oczekiwana,
  SQRT(n * szansa * (1 - szansa)) AS odchylenie,
  SAFE_DIVIDE(liczba - n * szansa, SQRT(n * szansa * (1 - szansa))) AS odleglosc
FROM razem
ORDER BY strefa;`;

const SQL_SHARES = `-- udział każdej strefy w startach, dzień po dniu
SELECT
  dzien,
  strefa,
  COUNT(*) AS liczba,
  COUNT(*) / SUM(COUNT(*)) OVER (PARTITION BY dzien) AS udzial
FROM \`projekt.stacja.sesje\`
WHERE dzien BETWEEN DATE '2026-11-01' AND DATE '2026-11-17'
GROUP BY dzien, strefa
ORDER BY dzien, strefa;`;

/** Liczba w zapisie Pythona z wykładnikiem, skrócona do trzech cyfr: 4.19e-06. */
const pyExp = (x: number): string => {
  const [m, e] = x.toExponential(2).split('e');
  const k = Number(e);
  return `${m}e${k < 0 ? '-' : '+'}${String(Math.abs(k)).padStart(2, '0')}`;
};

const zText = Z.map((z) => signed2(z).replace('+', '')).join(', ');

export const sheet: Sheet = {
  words: [
    { name: 'średnia w kategorii', formula: 'n × szansa kategorii', note: `Hol: ${fmtInt(N_DAY)} × ${fmtInt(POINTS_IN[HOL])} / ${fmtInt(N_POINTS)} = ${fmtInt(MEANS[HOL])}; każda inna strefa: ${fmtInt(N_DAY)} × ${fmtInt(POINTS_IN[1])} / ${fmtInt(N_POINTS)} = ${fmtInt(MEANS[1])}.` },
    { name: 'odchylenie w kategorii', formula: 'pierwiastek z (n × szansa × (1 − szansa))', note: `Jak w rozkładzie dwumianowym: kategoria kontra reszta. Hol ${f2(SDS[HOL])}, inne ${f2(SDS[1])}.` },
    { name: 'odległość w odchyleniach', formula: '(liczba − średnia) / odchylenie', note: `Wczoraj: ${zText} (Hol, Galeria, Taras, Warsztat, Arena).` },
    { name: 'szansa zestawu', formula: 'n silnia / (iloczyn silni liczb w kategoriach) × iloczyn szans do potęgi liczb', note: 'Pierwsza część to liczba ułożeń (różnych kolejek dających ten sam zestaw), druga — szansa jednej kolejki.' },
    { name: 'powiązanie kategorii', formula: 'suma kategorii = n, więc liczby są ujemnie powiązane', note: `Korelacja Hol–Arena ze wzoru: ${f2(CORR)}; kowariancja = −n × szansa Holu × szansa Areny = ${f2(COV)}.` },
    { name: 'alarm przy wielu kategoriach', formula: '1 − szansa, że wszystkie kategorie mieszczą się w paśmie', note: `Na jedną strefę ok. ${p3(P_OUT_ZONE[1])}–${p3(P_OUT_ZONE[HOL])}, na pięć stref naraz ${p3(P_ANY_OUT)}.` },
  ],
  symbols: [
    { tex: '(X_1,\\dots,X_k) \\sim \\mathrm{Mult}(n;\\, p_1,\\dots,p_k)', words: 'liczby trafień X₁…X_k w k kategoriach mają rozkład wielomianowy: n losowań, szanse kategorii p₁…p_k (sumują się do 1)' },
    { tex: 'E[X_i] = n\\,p_i', words: 'wartość oczekiwana liczby w kategorii i: n razy szansa tej kategorii' },
    { tex: '\\mathrm{Var}(X_i) = n\\,p_i\\,(1-p_i)', words: 'wariancja liczby w kategorii i — jak w rozkładzie dwumianowym' },
    { tex: '\\mathrm{Cov}(X_i, X_j) = -\\,n\\,p_i\\,p_j', words: 'kowariancja dwóch różnych kategorii jest ujemna: gdy jedna rośnie, inne zwykle maleją' },
    { tex: 'P(x_1,\\dots,x_k) = \\dfrac{n!}{x_1!\\cdots x_k!}\\; p_1^{x_1}\\cdots p_k^{x_k}', words: 'szansa zestawu: liczba ułożeń (n silnia przez iloczyn silni) razy iloczyn szans podniesionych do liczb w kategoriach' },
  ],
  english: [
    { pl: 'rozkład wielomianowy', en: 'multinomial distribution' },
    { pl: 'rozkład kategoryczny', en: 'categorical distribution' },
    { pl: 'kategoria', en: 'category' },
    { pl: 'liczba ułożeń (współczynnik wielomianowy)', en: 'multinomial coefficient' },
    { pl: 'wiele porównań', en: 'multiple comparisons' },
  ],
  python: [
    {
      title: 'Wzory w scipy: szansa zestawu, średnie, odchylenia',
      code: PY_MODEL,
      note: `Wynik: \`${pyExp(P_SET)}\`, czyli ${fmtFixed(round(P_SET, 7), 7)} (zapis „e-06” to „razy jedna milionowa”) — szansa dokładnie wczorajszego zestawu, mała jak każdego zestawu; średnie ${MEANS.map((m) => fmtFixed(m, 1)).join(', ')}; odchylenia ${SDS.map(f2).join(', ')}; odległości ${zText}; kowariancja ${f2(COV)}. Python pisze liczby z kropką.`,
    },
    {
      title: 'Symulacja 1000 dni (numpy)',
      code: PY_SIM,
      note: `Wynik przy ziarnie ${PY_RUN.seed}: średnia Holu ${fmtFixed(PY_RUN.holMean, 2)}, korelacja Hol–Arena ${f2(PY_RUN.corr)} (wzór: ${f2(CORR)}), dni z którąkolwiek strefą poza ±2 odchylenia: ${fmtInt(PY_RUN.anyDays)} (wzór: ok. ${fmtInt(Math.round(1000 * round(P_ANY_OUT, 3)))}). \`rng.multinomial\` losuje cały wiersz naraz, więc suma stref jest zawsze ${fmtInt(N_DAY)}.`,
    },
    {
      title: 'Liczby ze zdarzeń (pandas): value_counts i odległość w odchyleniach',
      code: PY_DATA,
      note: '`value_counts` pomija strefy bez żadnego startu — `reindex(…, fill_value=0)` dopisuje je z zerem. Na ośmiu sesjach z przykładu wszystkie odległości są małe (Hol 0,25, Arena 0,63): przy małym n nic nie da się stwierdzić.',
    },
  ],
  sql: [
    {
      title: 'Jeden dzień: liczby w strefach na tle oczekiwanych',
      code: SQL_DAY,
      note: 'Szanse stref wpisane wprost: punkty startu strefy / wszystkie punkty (' + fmtInt(N_POINTS) + '). `sesje` ma kolumnę `strefa` — strefę startu sesji. `LEFT JOIN` od oczekiwanych zostawia strefę bez startów z liczbą 0. Odległość większa niż 2 w jednej strefie to jeszcze nie alarm: przy pięciu strefach zdarza się średnio w 1 zwyczajnym dniu na ' + fmtInt(Math.round(1 / P_ANY_OUT)) + '.',
    },
    {
      title: 'Udziały stref dzień po dniu',
      code: SQL_SHARES,
      note: '`SUM(COUNT(*)) OVER (PARTITION BY …)` liczy wszystkie starty dnia, więc `udzial` w każdym dniu sumuje się do 1. Dzielenie `/` w BigQuery zawsze daje liczbę zmiennoprzecinkową.',
    },
  ],
  links: [
    { label: 'Rozkład zero-jedynkowy: jedno tak/nie', lessonId: '3.1' },
    { label: 'Rozkład dwumianowy: jedna kategoria kontra reszta', lessonId: '3.2' },
    { label: 'Kombinacje i liczba ułożeń', lessonId: '2.8' },
    { label: 'Rozkład Poissona: gdy samo n jest losowe', lessonId: '3.5' },
    { label: 'Korelacja i kowariancja', lessonId: '1.10' },
    { label: 'Test chi-kwadrat zgodności', lessonId: '8.E1' },
    { label: 'Czy próba jest reprezentatywna: kontrola samplera', lessonId: '5.23' },
    { label: 'Wiele porównań naraz', lessonId: '7.8' },
  ],
};
