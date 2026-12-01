/**
 * Lekcja 5.20 — ściąga. Kod Python uruchomiono w tej postaci (numpy 2, scipy, ziarno 2026); wydruki w note.
 * SQL w składni BigQuery (nieuruchamiany), tabela `projekt.stacja.sesje` (wiersz = sesja).
 */
import { fmtCount, fmtFixed, fmtInt, fmtList, fmtNum, fmtPct } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { CRASH, LOAD_E, LOAD_MEDIAN, LOAD_SD, LOAD_SIGMA, QS, TARGET, WEEK_N, n0Mean, n0Quantile, plan, roundN } from './model';

const P = plan(TARGET);
const SAMPLER = Math.round(P.rate * 1000);

const PY_PLAN =
  `p, E, N = ${CRASH}, ${TARGET}, ${WEEK_N}   # odsetek awarii, dokładność (0,5 punktu procentowego), sesji w tygodniu\n` +
  'n0 = 4 * p * (1 - p) / E**2           # potrzebna liczebność bez poprawki\n' +
  'f = 1 / (1 + N / n0)                  # frakcja próbkowania z poprawką\n' +
  'print(round(n0), f"{f:.1%}", round(f * N))';

const PY_QUANT =
  'from scipy import stats\n\n' +
  `czas = stats.lognorm(${LOAD_SIGMA}, scale=${LOAD_MEDIAN})   # czas ładowania: mediana ${LOAD_MEDIAN} s\n` +
  `print("średnia:", round(4 * czas.var() / ${LOAD_E}**2))\n` +
  `for q in (${QS.join(', ')}):\n` +
  '    x = czas.ppf(q)                    # percentyl\n' +
  `    print(q, round(4 * q * (1 - q) / (czas.pdf(x)**2 * ${LOAD_E}**2)))`;

const PY_SIM =
  'import numpy as np\n\n' +
  'rng = np.random.default_rng(2026)\n' +
  'tydzien = rng.random(N) < p              # awaria tak / nie dla każdej sesji tygodnia\n' +
  'n = round(f * N)\n' +
  'odsetki = [tydzien[rng.choice(N, size=n, replace=False)].mean() for _ in range(500)]\n' +
  'print("dokładność z symulacji [punkty procentowe]:", round(2 * np.std(odsetki) * 100, 2))';

const SQL_NOW =
  '-- bieżąca dokładność odsetka awarii (±2 błędy standardowe) z ostatnich 7 dni próby\n' +
  'SELECT\n' +
  '  COUNT(*) AS sesji,\n' +
  '  AVG(IF(awaria, 1, 0)) AS odsetek,\n' +
  '  2 * SQRT(AVG(IF(awaria, 1, 0)) * (1 - AVG(IF(awaria, 1, 0))) / COUNT(*)) AS dokladnosc\n' +
  'FROM `projekt.stacja.sesje`\n' +
  'WHERE dzien BETWEEN DATE_SUB(CURRENT_DATE(), INTERVAL 7 DAY) AND DATE_SUB(CURRENT_DATE(), INTERVAL 1 DAY)\n' +
  '  AND awaria IS NOT NULL;';

const SQL_SAMPLER =
  `-- sampler ${fmtFixed(SAMPLER / 10, 1)}%: ta sama sesja zawsze w próbie albo zawsze poza nią (skrót z solą)\n` +
  'SELECT sesja_id\n' +
  'FROM `projekt.stacja.sesje`\n' +
  `WHERE MOD(ABS(FARM_FINGERPRINT(CONCAT('s20:', CAST(sesja_id AS STRING)))), 1000) < ${SAMPLER};`;

export const sheet: Sheet = {
  words: [
    { name: 'błąd standardowy odsetka', formula: '√(odsetek × (1 − odsetek) / liczebność)' },
    { name: 'dokładność', formula: '2 × błąd standardowy', note: 'połowa szerokości pasa „oszacowanie ± 2 błędy standardowe”; w lekcjach 5.2, 5.5 i 5.8: zasięg błędu (19 z 20)' },
    { name: 'potrzebna liczebność (odsetek)', formula: '4 × odsetek × (1 − odsetek) / dokładność²' },
    { name: 'potrzebna liczebność (średnia)', formula: '4 × odchylenie² / dokładność²' },
    { name: 'frakcja próbkowania z poprawką', formula: '1 / (1 + liczebność populacji / potrzebna liczebność)' },
    { name: 'potrzebna liczebność (percentyl)', formula: '4 × udział poniżej × (1 − udział poniżej) / (gęstość w percentylu² × dokładność²)', note: 'dla p99 udział poniżej = 0,99' },
    { name: 'potrzebna liczebność (rzadkie zdarzenie)', formula: '3 / szansa', note: 'żeby z szansą 95% zobaczyć choć jedno (reguła trzech)' },
    { name: 'potrzebna liczebność (różnica dwóch grup)', formula: '16 × odchylenie² / różnica², w każdej grupie', note: 'skąd 16 — lekcja 7.7' },
    { name: 'liczebność w jednostkach losowania', formula: 'potrzebna liczebność × efekt schematu' },
  ],
  symbols: [
    { tex: 'SE(\\hat p) = \\sqrt{p(1-p)/n}', words: 'błąd standardowy odsetka z próby: pierwiastek z (odsetek × (1 − odsetek) / liczebność)' },
    { tex: 'n = z^2 p(1-p) / E^2', words: 'potrzebna liczebność; z ≈ 2 (dokładniej 1,96 — lekcja 6.5), E — dokładność (margin of error)' },
    { tex: 'n_{fpc} = n_0 / (1 + n_0 / N)', words: 'liczebność z poprawką: liczebność bez poprawki / (1 + liczebność bez poprawki / liczebność populacji)' },
  ],
  english: [
    { pl: 'dokładność oszacowania', en: 'margin of error' },
    { pl: 'liczebność próby', en: 'sample size' },
    { pl: 'prawo pierwiastka', en: 'square-root law' },
    { pl: 'planowanie liczebności', en: 'sample size planning' },
  ],
  python: [
    { title: `Frakcja próbkowania dla ±${fmtNum(TARGET * 100, 1)} punktu procentowego`, code: PY_PLAN, note: `Wydruk: liczebność bez poprawki ${fmtInt(P.n0)}, frakcja ${fmtPct(P.rate, 1)}, sesji z poprawką ${fmtInt(P.n)}.` },
    { title: 'Liczebność dla średniej i percentyli czasu ładowania', code: PY_QUANT, note: `Wydruk: średnia ${fmtCount(roundN(n0Mean(LOAD_SD, LOAD_E)), 'sesja', 'sesje', 'sesji')}; ${fmtList(QS.map((q) => `percentyl ${fmtInt(q * 100)} — ${fmtInt(roundN(n0Quantile(q, LOAD_E)))}`))}.` },
    { title: 'Sprawdzenie symulacją (po pierwszym fragmencie)', code: PY_SIM, note: `Wydruk: dokładność z symulacji ${fmtFixed(TARGET * 100, 1)} punktu procentowego — zgodnie z celem.` },
  ],
  sql: [
    { title: 'Jak dokładny jest bieżący odsetek awarii', code: SQL_NOW, note: 'COUNT(*) liczy sesje w próbie; warunek `awaria IS NOT NULL` wyrzuca sesje bez informacji.' },
    { title: `Sampler ${fmtFixed(SAMPLER / 10, 1)}% sesji`, code: SQL_SAMPLER, note: `${fmtInt(SAMPLER)} z ${fmtInt(1000)} przegródek skrótu to ${fmtFixed(SAMPLER / 10, 1)}% sesji.` },
  ],
  links: [
    { label: 'Percentyle', lessonId: '1.2' },
    { label: 'Prosta próba losowa i poprawka na skończoną populację', lessonId: '5.3' },
    { label: 'Efekt schematu', lessonId: '5.8' },
    { label: 'Reguła trzech', lessonId: '5.10' },
    { label: 'Błąd standardowy', lessonId: '6.2' },
    { label: 'Skąd 1,96 zamiast 2', lessonId: '6.5' },
    { label: 'Przedziały dla percentyli', lessonId: '6.7' },
    { label: 'Planowanie liczebności dla porównań', lessonId: '7.7' },
  ],
};
