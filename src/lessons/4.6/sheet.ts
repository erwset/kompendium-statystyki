/**
 * Lekcja 4.6 — ściąga: wzory słowne, symbole, terminy PL–EN, kod Python i SQL (BigQuery), odnośniki.
 *
 * Fragmenty Pythona uruchomiono w tej postaci (Python 3, numpy, pandas); wydruki w notatkach pochodzą
 * z tych uruchomień i z funkcji z model.ts (te same stałe co lekcja). SQL sprawdzony pod składnię BigQuery
 * (lokalnie nie da się go uruchomić).
 */
import { fmtInt } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { BOTS, GEN, RUN_HIGH, RUN_MOD, SEED, ZONE_N, aMod, cMod, bitPeriod, periodOf, TAPE } from './model';

const histPy = `[${RUN_MOD.hist.join(' ')}]`;
const raw8 = aMod(8) * (TAPE[0] % 8) + cMod(8);

export const sheet: Sheet = {
  words: [
    {
      name: 'reszta z 2^k nowego stanu',
      formula: '(mnożnik modulo 2^k × reszta z 2^k stanu + przyrost modulo 2^k) modulo 2^k',
      note: `Działa, gdy zakres dzieli się przez 2^k. Lekcja, k = 3: (${aMod(8)} × ${TAPE[0] % 8} + ${cMod(8)}) modulo 8 = ${raw8} modulo 8 = ${TAPE[1] % 8}.`,
    },
    { name: 'okres reszty z 2^k', formula: 'najwyżej 2^k', note: `W lekcji: reszta z 2 ma okres ${periodOf(2)}, z 4: ${periodOf(4)}, z 8: ${periodOf(8)}.` },
    { name: 'okres bitu numer k od dołu (licząc od 0)', formula: 'najwyżej 2^(k + 1)', note: `Dla k = 0 to ${bitPeriod(GEN, 0)}, dla k = 1: ${bitPeriod(GEN, 1)}, dla k = 2: ${bitPeriod(GEN, 2)}.` },
    {
      name: 'liczba z zakresu 0 … n − 1 z górnej części',
      formula: 'część całkowita z (stan × n / zakres)',
      note: `Lekcja: ${fmtInt(ZONE_N)} stref, zakres ${fmtInt(GEN.modulus)}. Z ułamka od 0 do 1: część całkowita z (ułamek × n).`,
    },
    { name: 'ostatnia cyfra nowego stanu (mnożnik kończy się na 1)', formula: 'ostatnia cyfra (ostatnia cyfra stanu + przyrost)', note: 'Zabawka z lekcji 4.1: ostatnia cyfra stanu to osobny zegar 10.' },
  ],
  symbols: [
    { tex: 'x \\bmod 2^k', words: 'reszta z dzielenia stanu x przez 2 do potęgi k (k niskich bitów); x to stan generatora' },
    { tex: '\\lfloor x / 2^k \\rfloor', words: 'część całkowita z dzielenia stanu przez 2 do potęgi k (stan z odciętymi k niskimi bitami)' },
    { tex: '\\lfloor x \\cdot n / m \\rfloor', words: 'liczba od 0 do n − 1 z górnej części stanu (x to stan generatora, n — liczba stref, m — zakres generatora)' },
  ],
  english: [
    { pl: 'niskie bity', en: 'low-order bits' },
    { pl: 'wysokie bity', en: 'high-order bits' },
    { pl: 'najmłodszy bit', en: 'least significant bit (LSB)' },
    { pl: 'najstarszy bit', en: 'most significant bit (MSB)' },
    { pl: 'przemienność parzystości', en: 'alternating parity' },
  ],
  python: [
    {
      title: 'Zła i dobra strefa, tabela par',
      code: `import numpy as np
import pandas as pd


def lcg(stan, n, a=${GEN.multiplier}, c=${GEN.increment}, m=2**31):
    wyniki = []
    for _ in range(n):
        stan = (a * stan + c) % m
        wyniki.append(stan)
    return np.array(wyniki)


stany = lcg(${SEED}, ${BOTS})
zle = stany % ${ZONE_N}                 # reszta z dzielenia: dziedziczy parzystość stanu
dobre = stany * ${ZONE_N} >> 31         # część całkowita z (stan × ${ZONE_N} / 2^31)

print(np.bincount(zle))
print((pd.crosstab(zle[:-1], zle[1:]).values == 0).sum())
print((pd.crosstab(dobre[:-1], dobre[1:]).values == 0).sum())`,
      note: `Wypisuje ${histPy}, potem ${RUN_MOD.stats.empty} (puste komórki tabeli par dla reszty) i ${RUN_HIGH.stats.empty} (dla górnej części). Histogram jest równy w obu wersjach, tabela par tylko w dobrej. Uwaga: \`numpy.random.Generator\` i moduł \`random\` z Pythona nie mają tej wady (lekcje 4.10 i 4.11).`,
    },
    {
      title: 'Okres reszty i kontrola par',
      code: `import numpy as np


def lcg(stan, n, a=${GEN.multiplier}, c=${GEN.increment}, m=2**31):
    wyniki = []
    for _ in range(n):
        stan = (a * stan + c) % m
        wyniki.append(stan)
    return np.array(wyniki)


stany = lcg(${SEED}, ${BOTS})


def okres(ciag):
    for p in range(1, len(ciag) // 2):
        if all(ciag[i] == ciag[i + p] for i in range(len(ciag) - p)):
            return p


for d in (2, 4, 8, 16):
    print(d, okres(stany % d))

parzyste = (stany % ${ZONE_N}) % 2 == 0
print(np.sum(parzyste[:-1] & parzyste[1:]))`,
      note: `Wypisuje: 2 ${periodOf(2)}, 4 ${periodOf(4)}, 8 ${periodOf(8)}, 16 ${periodOf(16)}, a na końcu 0: tyle par kolejnych stref łączy dwie parzyste. Zamiast pętli można zapamiętywać stany w słowniku \`seen\` i wykryć pierwszy powtórzony.`,
    },
  ],
  sql: [
    {
      title: 'Tabela par kolejnych stref w logu przydziałów',
      code: `WITH pary AS (
  SELECT
    strefa,
    LEAD(strefa) OVER (PARTITION BY przebieg ORDER BY bot_nr) AS nastepna
  FROM \`projekt.stacja.boty\`
)
SELECT strefa, nastepna, COUNT(*) AS liczba_par
FROM pary
WHERE nastepna IS NOT NULL
GROUP BY strefa, nastepna
ORDER BY strefa, nastepna;`,
      note: `Kolumna \`strefa\` to tu numer 0–${ZONE_N - 1}. Przy ${ZONE_N} strefach pełna tabela ma ${ZONE_N * ZONE_N} wierszy. Brakujące pary to puste komórki i sygnał alarmowy.`,
    },
    {
      title: 'Kontrola parzystości kolejnych stref',
      code: `WITH pary AS (
  SELECT
    strefa,
    LEAD(strefa) OVER (PARTITION BY przebieg ORDER BY bot_nr) AS nastepna
  FROM \`projekt.stacja.boty\`
)
SELECT
  COUNTIF(MOD(strefa, 2) = MOD(nastepna, 2)) AS pary_o_tej_samej_parzystosci,
  COUNT(*) AS wszystkie_pary
FROM pary
WHERE nastepna IS NOT NULL;`,
      note: 'Przy rytmie parzystości, jak w lekcji, pierwsza liczba wynosi 0. Przy uczciwym losowaniu to ok. połowa wszystkich par.',
    },
    {
      title: 'Strefa z górnej części stanu',
      code: `SELECT
  bot_nr,
  DIV(stan * ${ZONE_N}, ${GEN.modulus}) AS strefa
FROM \`projekt.stacja.boty\`;`,
      note: `\`DIV\` to dzielenie całkowite, czyli część całkowita z (stan × ${ZONE_N} / zakres). Stan jest tu liczbą całkowitą mniejszą niż ${fmtInt(GEN.modulus)}, więc iloczyn się mieści.`,
    },
  ],
  links: [
    { label: 'Losowość z maszyny: stan, przepis, okres', lessonId: '4.1' },
    { label: 'Arytmetyka zegarowa: modulo', lessonId: '4.3' },
    { label: 'Generator liniowy kongruencyjny i pełny okres', lessonId: '4.4' },
    { label: 'Płaszczyzny RANDU', lessonId: '4.5' },
    { label: 'Bity od zera', lessonId: '4.7' },
    { label: 'PCG: LCG z mieszaniem wyjścia', lessonId: '4.11' },
    { label: 'Z bitów na zakres', lessonId: '4.13' },
    { label: 'Jak się bada generator', lessonId: '4.19' },
  ],
};
