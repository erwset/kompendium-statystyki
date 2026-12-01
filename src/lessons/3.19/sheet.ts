/**
 * Lekcja 3.19 — ściąga: reguły przybliżeń słownie, symbole, PL–EN, Python (uruchomiony, scipy) i SQL (BigQuery, przejrzany).
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { ALARM_AT, ALARM_MEAN, AT_LEAST, CHECK_N, CRASH_P, NPQ_MIN, alarmTail, caseB, pairGap, shownGap } from './model';
import { fmtGap } from './scene';

const B = caseB();
const T = alarmTail();
const GAP20 = fmtGap(shownGap(pairGap('binomial>normal', CHECK_N, true)));
const GAP_POIS = fmtGap(shownGap(pairGap('poisson>normal', ALARM_MEAN, true)));
const dot = (x: number, d: number): string => String(Math.round(x * 10 ** d) / 10 ** d);

const PY_GAP = `import numpy as np
from scipy.stats import binom, norm, poisson

# dwumianowy -> dzwon: największa różnica dystrybuant z poprawką na ciągłość
n, p = ${CHECK_N}, ${CRASH_P}
k = np.arange(-1, n + 1)
roznica = np.abs(binom(n, p).cdf(k) - norm(n*p, np.sqrt(n*p*(1-p))).cdf(k + 0.5)).max()
print(round(roznica, 4))

# szansa „co najmniej ${AT_LEAST}”: dokładnie i z dzwonu z poprawką
print(round(binom(n, p).sf(${AT_LEAST - 1}), 4), round(norm(n*p, np.sqrt(n*p*(1-p))).sf(${AT_LEAST - 0.5}), 4))

# Poisson ze średnią ${ALARM_MEAN} -> dzwon z poprawką: największa różnica dystrybuant
k = np.arange(-1, ${4 * ALARM_MEAN + 1})
print(round(np.abs(poisson(${ALARM_MEAN}).cdf(k) - norm(${ALARM_MEAN}, np.sqrt(${ALARM_MEAN})).cdf(k + 0.5)).max(), 4))

# ogon przy średniej ${ALARM_MEAN}: dokładnie / dzwon
print(round(poisson(${ALARM_MEAN}).sf(${ALARM_AT - 1}) / norm(${ALARM_MEAN}, np.sqrt(${ALARM_MEAN})).sf(${ALARM_AT - 0.5}), 2))`;

const PY_EXACT = `from scipy.stats import binom, poisson, hypergeom, t

print(round(binom(20, 0.15).sf(5), 4))        # co najmniej 6 z 20 przy 15%
print(round(poisson(20).sf(34), 5))           # co najmniej 35 przy średniej 20
print(round(hypergeom(60, 12, 20).sf(5), 4))  # co najmniej 6 z próby 20, pula 60, 12 wyróżnionych
print(round(t(9).ppf(0.975), 3))              # granica 95% przy 9 stopniach swobody`;

const SQL_COUNTS = `-- zliczenia w SQL, szanse potem dokładnie w Pythonie (binom.sf, poisson.sf)
SELECT
  dzien,
  COUNT(DISTINCT sesja_id) AS liczba_sesji,
  COUNTIF(awaria) AS sesje_z_awaria
FROM \`projekt.stacja.sesje\`
GROUP BY dzien
ORDER BY dzien;`;

const SQL_Z = `-- gdy trzeba w SQL: wynik z dla „co najmniej ${AT_LEAST} awarii” z poprawką na ciągłość
-- (szansa awarii ${dot(CRASH_P, 2)}; wartość dystrybuanty odczytaj z tabeli dzwonu)
SELECT
  dzien,
  COUNT(DISTINCT sesja_id) AS n,
  (${dot(AT_LEAST - 0.5, 1)} - COUNT(DISTINCT sesja_id) * ${dot(CRASH_P, 2)})
    / SQRT(COUNT(DISTINCT sesja_id) * ${dot(CRASH_P, 2)} * ${dot(1 - CRASH_P, 2)}) AS wynik_z
FROM \`projekt.stacja.sesje\`
GROUP BY dzien;`;

export const sheet: Sheet = {
  words: [
    { name: 'największa różnica dystrybuant', formula: 'największa pionowa odległość między krzywymi „szansa poniżej x” obu rozkładów' },
    { name: 'dwumianowy → Poissona', formula: 'wolno, gdy szansa pojedynczego zdarzenia ≤ 0,05; średnia Poissona = n × p' },
    { name: 'dwumianowy → dzwon', formula: `wolno, gdy n × p × (1 − p) ≥ ${fmtInt(NPQ_MIN)}; dzwon o średniej n × p i odchyleniu √(n × p × (1 − p))` },
    { name: 'poprawka na ciągłość', formula: `„co najmniej k” = pole dzwonu od k − 0,5, np. (${fmtNum(AT_LEAST - 0.5)} − ${fmtNum(B.mean)}) / ${fmtFixed(B.sd3, 3)} = ${fmtFixed(B.zCorr, 2)}` },
    { name: 'Poissona → dzwon', formula: 'od średniej ok. 20 w środku rozkładu; ogony dalej licz dokładnie' },
    { name: 't → dzwon', formula: 'od ok. 30 stopni swobody' },
    { name: 'hipergeometryczny → dwumianowy', formula: 'gdy próba ≤ 5–10% puli' },
    { name: 'gamma → dzwon', formula: `zbiega wolno: przy kształcie 100 różnica wciąż ${fmtGap(shownGap(pairGap('gamma>normal', 100)))}` },
  ],
  symbols: [
    { tex: '\\mathrm{Bin}(n, p) \\approx \\mathrm{Pois}(np)', words: 'dwumianowy w przybliżeniu („≈”) równa się Poissonowi o średniej n × p' },
    { tex: '\\mathrm{Bin}(n,p) \\approx N(np,\\, np(1-p))', words: 'dwumianowy w przybliżeniu dzwonem o średniej n × p i wariancji n × p × (1 − p)' },
    { tex: 'P(X \\ge k) \\approx 1 - \\Phi\\big((k - 0{,}5 - np)/\\sqrt{np(1-p)}\\big)', words: 'szansa „co najmniej k” to pole dzwonu na prawo od wyniku z dla k − 0,5 (Φ, „fi”, to dystrybuanta dzwonu standardowego)' },
    { tex: 't_\\nu \\to N(0,1)', words: 't o ν („ni”) stopniach swobody przechodzi w dzwon standardowy, gdy ν rośnie' },
  ],
  english: [
    { pl: 'przybliżenie', en: 'approximation' },
    { pl: 'poprawka na ciągłość', en: 'continuity correction' },
    { pl: 'przypadek szczególny', en: 'special case' },
    { pl: 'rozkład graniczny', en: 'limiting distribution' },
    { pl: 'odległość Kołmogorowa (największa różnica dystrybuant)', en: 'Kolmogorov distance' },
  ],
  python: [
    { title: 'Największa różnica dystrybuant i ogon', code: PY_GAP,
      note: `Wydruk: ${GAP20} (dwumianowy przy ${fmtInt(CHECK_N)} sesjach), potem ${fmtFixed(B.exact, 4)} i ${fmtFixed(B.bellCorr, 4)}, potem ${GAP_POIS} i ${fmtFixed(T.ratio, 2)}: przy średniej ${fmtInt(ALARM_MEAN)} różnica dystrybuant Poissona i dzwonu to tylko ${GAP_POIS}, a ogon ≥ ${fmtInt(ALARM_AT)} dzwon zaniża ponad dwa razy.` },
    { title: 'Zawsze lepiej dokładnie', code: PY_EXACT, note: 'Wydruk po kolei: 0,0673; 0,00149; 0,1523; 2,262.' },
  ],
  sql: [
    { title: 'Zliczenia dzienne', code: SQL_COUNTS, note: 'Przybliżenia w samym SQL zwykle nie są potrzebne: liczymy zliczenia, a szanse dokładnymi funkcjami w Pythonie.' },
    { title: 'Wynik z z poprawką (gdy trzeba w SQL)', code: SQL_Z },
  ],
  links: [
    { label: 'Rozkład dwumianowy', lessonId: '3.2' },
    { label: 'Rozkład hipergeometryczny', lessonId: '3.4' },
    { label: 'Rozkład Poissona', lessonId: '3.5' },
    { label: 'Rozkład normalny', lessonId: '3.9' },
    { label: 'Rozkład wykładniczy', lessonId: '3.10' },
    { label: 'Gamma i Erlang', lessonId: '3.11' },
    { label: 'Rozkład logarytmiczno-normalny', lessonId: '3.12' },
    { label: 'Rozkład beta', lessonId: '3.15' },
    { label: 'Rozkłady t, chi-kwadrat i F', lessonId: '3.16' },
    { label: 'Centralne twierdzenie graniczne', lessonId: '6.3' },
    { label: 'Założenia i ich sprawdzanie', lessonId: '7.11' },
    { label: 'Jedna próba kontra wartość odniesienia', lessonId: '8.A' },
    { label: 'Zgodność z rozkładem', lessonId: '8.E' },
    { label: 'Wykrywanie anomalii', lessonId: '10.6' },
  ],
};
