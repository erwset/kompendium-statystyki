import { fmtFixed, fmtNum } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { EX_FIRST, EX_OBS, HOLD_FROM, HOLD_TO, SEGMENT } from './model';

const PY_DAY = `import numpy as np
import pandas as pd

rng = np.random.default_rng(1419)
wiersze = []
for gracz in range(1, 12001):
    wariant = 'B' if gracz % 2 == 0 else 'A'
    pierwszy = int(rng.integers(0, 15))          # dzień testu, w którym gracz poznaje zmianę
    for dzien in range(pierwszy, 36):
        if dzien == pierwszy or rng.random() < 0.7:   # w dniu pierwszego kontaktu gracz jest aktywny, potem w 70% dni
            ekspozycja = dzien - pierwszy
            efekt = 1.5 + 4 * 0.5 ** (ekspozycja / 3) if wariant == 'B' else 0
            wiersze.append((gracz, wariant, dzien, max(0, 40 + 12 * rng.standard_normal() + efekt)))
df = pd.DataFrame(wiersze, columns=['gracz', 'wariant', 'dzien', 'minuty'])

df['dzien_eksp'] = df.dzien - df.groupby('gracz').dzien.transform('min')
efekt_dnia = df.groupby(['dzien_eksp', 'wariant']).minuty.mean().unstack().eval('B - A')
print(efekt_dnia.loc[[0, 3, 6, 21]].round(2).tolist())`;

const PY_FIT = `import numpy as np
from scipy.optimize import curve_fit

rng = np.random.default_rng(1)
dni = np.arange(14)
prawda = 1.5 + 4 * 0.5 ** (dni / 3)
bledy = np.linspace(0.15, 0.5, 14)             # późne dni są mniej pewne
efekty = prawda + rng.normal(0, bledy)


def model(d, trwaly, nowosc, polokres):
    return trwaly + nowosc * 0.5 ** (d / polokres)


p, _ = curve_fit(model, dni, efekty, p0=[1, 3, 3], sigma=bledy)
print(p.round(2))`;

const SQL_DAY = `WITH pierwszy_kontakt AS (
  SELECT uzytkownik, MIN(dzien) AS pierwszy_dzien
  FROM \`projekt.stacja.test_arena\`
  GROUP BY uzytkownik
)
SELECT
  DATE_DIFF(t.dzien, k.pierwszy_dzien, DAY) AS dzien_eksp,
  AVG(IF(t.wariant = 'B', t.minuty, NULL)) - AVG(IF(t.wariant = 'A', t.minuty, NULL)) AS efekt,
  COUNT(DISTINCT t.uzytkownik) AS gracze
FROM \`projekt.stacja.test_arena\` AS t
JOIN pierwszy_kontakt AS k USING (uzytkownik)
GROUP BY dzien_eksp
ORDER BY dzien_eksp;`;

const half = Math.pow(0.5, 6 / SEGMENT.half);

export const sheet: Sheet = {
  words: [
    { name: 'dzień ekspozycji', formula: 'dzień obserwacji − dzień pierwszego kontaktu ze zmianą', note: `Przykład: ${EX_OBS} − ${EX_FIRST} = ${EX_OBS - EX_FIRST}.` },
    { name: 'efekt w dniu ekspozycji', formula: 'średnia minut w B − średnia minut w A wśród graczy aktywnych w tym dniu ekspozycji' },
    { name: 'efekt w dniu ekspozycji (model)', formula: 'efekt trwały + nowość × 0,5 do potęgi (dzień / półokres)',
      note: `Przykład, dzień 6: ${fmtNum(SEGMENT.sustained)} + ${fmtNum(SEGMENT.novelty)} × ${fmtNum(half)} = ${fmtNum(SEGMENT.sustained + SEGMENT.novelty * half)}. Po jednym półokresie zostaje połowa dodatku, po dwóch ćwierć.` },
    { name: 'ułamek nowości, który został', formula: '0,5 do potęgi (dzień / półokres)', note: `Przy półokresie ${fmtNum(SEGMENT.half)} dni: dzień ${fmtNum(SEGMENT.half)} → 0,5, dzień ${fmtNum(2 * SEGMENT.half)} → 0,25.` },
    { name: 'efekt trwały (pomiar)', formula: 'różnica między wdrożonymi a grupą wstrzymaną po wielu tygodniach', note: `Tu: dni ekspozycji ${HOLD_FROM}–${HOLD_TO}.` },
  ],
  symbols: [
    { tex: '\\tau(d) = \\tau_\\infty + \\tau_N \\cdot 2^{-d/h}', words: 'τ(d) — efekt w dniu ekspozycji d, τ∞ — efekt trwały, τN — dodatek nowości w dniu 0, h — półokres nowości w dniach' },
  ],
  english: [
    { pl: 'dzień ekspozycji', en: 'exposure day (days since first exposure)' },
    { pl: 'efekt nowości', en: 'novelty effect' },
    { pl: 'efekt oswajania się', en: 'primacy effect (w testach A/B nazywany też learning effect)' },
    { pl: 'efekt trwały', en: 'long-term effect' },
    { pl: 'półokres nowości', en: 'novelty half-life' },
    { pl: 'grupa wstrzymana', en: 'holdout (long-term holdout)' },
  ],
  python: [
    { title: 'Efekt w każdym dniu ekspozycji', code: PY_DAY, note: `Wydruk (z kropkami dziesiętnymi) to lista czterech efektów dla dni ekspozycji 0, 3, 6 i 21: 5,61; 3,87; 2,76 i 1,22. Prawda w tych danych to ${fmtFixed(SEGMENT.sustained + SEGMENT.novelty, 1)}, 3,5, 2,5 i 1,5; reszta to szum losowania. W prawdziwych danych dzień ma postać daty, a różnica dat daje dni przez .dt.days.` },
    { title: 'Dopasowanie krzywej trwały + nowość', code: PY_FIT, note: 'Wydruk (z kropkami dziesiętnymi) to trzy liczby: efekt trwały 1,53, nowość w dniu 0 równa 4,04 i półokres 2,97 dnia. Wagi to błędy dni (sigma): późne dni liczą się mniej.' },
  ],
  sql: [
    { title: 'Efekt w dniu ekspozycji', code: SQL_DAY, note: 'Dzień pierwszego kontaktu to pierwszy dzień gracza w teście. AVG(IF(…, NULL)) pomija wiersze drugiego wariantu, a COUNT(DISTINCT uzytkownik) liczy graczy, nie wiersze.' },
  ],
  links: [
    { label: 'Eksperyment A/B od początku do końca', lessonId: '14.18' }, { label: 'Efekt nowości jako zagrożenie', lessonId: '11.4' }, { label: 'Metryka główna i grupa wstrzymana', lessonId: '11.15' },
    { label: 'Analiza kohort', lessonId: '14.7' }, { label: 'Wartość gracza w czasie i przedłużanie krzywej', lessonId: '14.8' }, { label: 'Obciążenie doboru', lessonId: '5.12' },
  ],
};
