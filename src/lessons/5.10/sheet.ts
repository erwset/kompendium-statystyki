/**
 * Lekcja 5.10 — ściąga. Kod Python uruchomiono w tej postaci (numpy 2, scipy, pandas; wydruk w notatkach).
 * SQL przejrzany pod składnię BigQuery, nieuruchamiany. Tabela `projekt.stacja.sesje`: do kolumn z ustaleń karty autora
 * dopisano `zawieszenie` (BOOL) — specyfikacja ma kolumnę `hang`.
 */
import { fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { N_BETA, P_HANG, RATE, RULE, WEIGHT, exactBound, ruleBound, sessionsExact, sessionsRule, zeroChance } from './model';
import { chance, pct } from './scene';

const PY_RULE = [
  'import numpy as np',
  'from scipy import stats',
  '',
  'sesji = 400  # tyle sesji, zero zawieszeń',
  'print(round(3 / sesji, 4))                           # reguła trzech',
  'print(round(1 - 0.05 ** (1 / sesji), 5))             # granica dokładna',
  'print(round(stats.beta.ppf(0.95, 1, sesji), 5))      # to samo',
  'print(round(0.997 ** sesji, 4))                      # szansa zera przy 0,3%',
  'print(int(np.ceil(np.log(0.05) / np.log(1 - 0.003))))  # sesji do wykluczenia 0,3%',
].join('\n');

const PY_OVERSAMPLE = [
  'import numpy as np',
  'import pandas as pd',
  '',
  'rng = np.random.default_rng(3)',
  'n = 10_000',
  'df = pd.DataFrame({"sesja_id": np.arange(n), "zawieszenie": False})',
  'df.loc[rng.choice(n, 30, replace=False), "zawieszenie"] = True',
  '',
  '# wszystkie zawieszenia + 2% pozostałych sesji',
  'proba = pd.concat([',
  '    df[df.zawieszenie],',
  '    df[~df.zawieszenie].sample(frac=0.02, random_state=3),',
  '])',
  'proba["waga"] = np.where(proba.zawieszenie, 1, 50)',
  '',
  'print(len(proba), round(proba.zawieszenie.mean(), 3))  # bez wag',
  'print(round(proba.loc[proba.zawieszenie, "waga"].sum() / proba.waga.sum(), 4))  # z wagami',
].join('\n');

const SQL_SAMPLE = [
  '-- próba: wszystkie zawieszenia + ok. 2% pozostałych sesji (jedna na 50), z wagą',
  'WITH proba AS (',
  '  SELECT zawieszenie, klasa_sprzetu, IF(zawieszenie, 1, 50) AS waga',
  '  FROM `projekt.stacja.sesje`',
  "  WHERE zawieszenie OR MOD(ABS(FARM_FINGERPRINT(CONCAT('r10:', CAST(sesja_id AS STRING)))), 50) = 0",
  ')',
  'SELECT',
  '  klasa_sprzetu,  -- 0 słaby, 1 średni, 2 mocny',
  '  COUNTIF(zawieszenie) / COUNT(*) AS odsetek_bez_wag,',
  '  SUM(IF(zawieszenie, waga, 0)) / SUM(waga) AS odsetek_z_wagami',
  'FROM proba',
  'GROUP BY klasa_sprzetu',
  'ORDER BY klasa_sprzetu;',
].join('\n');

const SQL_ZERO = [
  '-- granice po zerze w próbie: mają sens tylko wtedy, gdy zawieszen = 0',
  'SELECT',
  '  COUNT(DISTINCT sesja_id) AS sesji,',
  '  COUNTIF(zawieszenie) AS zawieszen,',
  '  3 / COUNT(DISTINCT sesja_id) AS granica_reguly,',
  '  1 - POW(0.05, 1 / COUNT(DISTINCT sesja_id)) AS granica_dokladna',
  'FROM `projekt.stacja.sesje`',
  "WHERE build = '1.5';",
].join('\n');

export const sheet: Sheet = {
  words: [
    { name: 'szansa zera w n sesjach', formula: '(1 − szansa zdarzenia) do potęgi liczba sesji', note: `W lekcji: (1 − ${fmtNum(P_HANG, 3)}) do potęgi ${fmtInt(N_BETA)} = ${pct(zeroChance(P_HANG, N_BETA))}.` },
    { name: 'górna granica szansy po zerze w n próbach (reguła trzech)', formula: `${fmtInt(RULE)} / liczba prób`, note: `W lekcji: ${fmtInt(RULE)} / ${fmtInt(N_BETA)} = ${chance(ruleBound(N_BETA))}. Gdy liczba prób jest większa niż ok. 30. Wersja dokładna: 1 − ${fmtNum(0.05, 2)} do potęgi (1 / liczba prób) = ${chance(exactBound(N_BETA))}.` },
    { name: 'liczba sesji do wykluczenia szansy', formula: `${fmtInt(RULE)} / szansa`, note: `Dla ${chance(P_HANG)}: ${fmtInt(RULE)} / ${fmtNum(P_HANG, 3)} = ${fmtInt(sessionsRule(P_HANG))} (dokładnie ${fmtInt(sessionsExact(P_HANG))}).` },
    { name: 'waga wiersza w nadpróbkowaniu', formula: '1 / szansa wylosowania, osobno dla przypadków i dla reszty', note: `W lekcji: zawieszenie 1 / 1 = 1, zwykła sesja 1 / ${fmtNum(RATE, 2)} = ${fmtInt(WEIGHT)}.` },
    { name: 'odsetek zdarzeń z wagami', formula: 'suma wag wierszy ze zdarzeniem / suma wag wszystkich wierszy', note: 'Bez wag wychodzi odsetek próby, a nie świata.' },
  ],
  symbols: [
    { tex: '(1 - p)^n', words: '„jeden minus p do potęgi n”: szansa zera zdarzeń w n próbach, gdy szansa zdarzenia to p' },
    { tex: 'p < 3 / n', words: '„p mniejsze niż trzy przez n”: reguła trzech po zerze w n próbach' },
  ],
  english: [
    { pl: 'nadpróbkowanie', en: 'oversampling' },
    { pl: 'reguła trzech', en: 'rule of three' },
    { pl: 'zdarzenie rzadkie', en: 'rare event' },
    { pl: 'szansa wylosowania', en: 'inclusion probability' },
    { pl: 'waga', en: 'weight' },
  ],
  python: [
    { title: 'Reguła trzech i granica dokładna', code: PY_RULE, note: 'Kolejne linie wydruku: 0,0075; 0,00746; 0,00746; 0,3007; 998. Granica dokładna to górna granica 95-procentowego przedziału jednostronnego (lekcje 6.5 i 6.6).' },
    { title: 'Nadpróbkowanie z wagami (pandas)', code: PY_OVERSAMPLE, note: `Dwie linie wydruku: „229 0,131” i „0,003”. Bez wag zawieszenia to ok. ${fmtPct(0.131)} próby, z wagami wracają do ok. ${fmtPct(P_HANG, 1)}.` },
  ],
  sql: [
    { title: 'Próba z nadpróbkowaniem i odsetek z wagami (BigQuery)', code: SQL_SAMPLE, note: `Skrót identyfikatora daje stały wybór ${fmtPct(RATE)} zwykłych sesji, więc waga ${fmtInt(WEIGHT)} zgadza się z szansą. Kontrola: odsetek z wagami ma wyjść bliski prawdziwemu.` },
    { title: 'Granice po zerze zawieszeń', code: SQL_ZERO, note: 'Wynik czytaj tylko przy zawieszen = 0.' },
  ],
  links: [
    { label: '„Co najmniej raz”', lessonId: '2.6' },
    { label: 'Rozkład dwumianowy', lessonId: '3.2' },
    { label: 'Nierówne szanse i wagi', lessonId: '5.9' },
    { label: 'Ile próbek potrzeba', lessonId: '5.20' },
    { label: 'Przedział dla odsetka przy rzadkich zdarzeniach', lessonId: '6.6' },
    { label: '„Nie gorzej niż”', lessonId: '7.12' },
  ],
};
