import { fmtFixed, fmtInt } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { BASE, CAMPAIGN, CENTER_DAYS, DAYS_AFTER, EFFECT, EXTRA_TREND, rnd, shownOf, truthOf } from './model';

const f2 = (x: number): string => fmtFixed(x, 2);
const T = shownOf(truthOf(BASE));
const par = (x: number): string => (x < 0 ? `(${f2(x)})` : f2(x));
const CAMP_DAYS = CAMPAIGN.toDay - CAMPAIGN.fromDay + 1;

const PY_MEANS = `import numpy as np
import pandas as pd

rng = np.random.default_rng(2)
dzien = np.arange(-28, 28)                       # dzień względem wdrożenia, 0 = poniedziałek
rytm = np.array([-0.4, -0.4, -0.4, -0.4, 0, 0.8, 0.8])[dzien % 7]
swieto = np.where((dzien >= 3) & (dzien <= 6), 1.5, 0)
wspolne = -0.03 * dzien + rytm + swieto          # to, co dzieje się „i tak” w obu strefach
arena = 20 + wspolne - 1.0 * (dzien >= 0) + rng.normal(0, 0.4, dzien.size)
hol = 12.5 + wspolne + rng.normal(0, 0.4, dzien.size)
d = pd.DataFrame({'dzien': np.tile(dzien, 2), 'strefa': np.repeat(['arena', 'hol'], dzien.size),
                  'czas': np.concatenate([arena, hol])})
d['po'] = (d.dzien >= 0).astype(int)

srednie = d.groupby(['strefa', 'po']).czas.mean().unstack()
zmiana = srednie[1] - srednie[0]
print(srednie.round(2))
print('efekt:', round(zmiana['arena'] - zmiana['hol'], 2))`;

const PY_GAP = `from scipy import stats

luki = d.pivot(index='dzien', columns='strefa', values='czas')
luki['luka'] = luki['arena'] - luki['hol']
luki = luki.reset_index()
przed = luki[luki.dzien < 0]
efekt = luki.luka[luki.dzien >= 0].mean() - przed.luka.mean()
fit = stats.linregress(przed.dzien, przed.luka)
t = stats.t.ppf(0.975, len(przed) - 2)
print('efekt z luki:', round(efekt, 2))
print('nachylenie luki:', round(fit.slope, 4),
      'przedział:', round(fit.slope - t * fit.stderr, 4), round(fit.slope + t * fit.stderr, 4))`;

const CTE = `-- dzienne średnie Areny i Holu: 4 pełne tygodnie przed i 4 po; cienie od poniedziałku 2026-05-04
WITH dni AS (
  SELECT strefa, dzien, AVG(sredni_czas_klatki_ms) AS czas_ms
  FROM \`projekt.stacja.sesje\`
  WHERE strefa IN ('arena', 'hol') AND dzien BETWEEN DATE '2026-04-06' AND DATE '2026-05-31'
  GROUP BY strefa, dzien
)`;
const SQL_MEANS = `${CTE},
srednie AS (
  SELECT
    AVG(IF(strefa = 'arena' AND dzien < DATE '2026-05-04', czas_ms, NULL)) AS arena_przed,
    AVG(IF(strefa = 'arena' AND dzien >= DATE '2026-05-04', czas_ms, NULL)) AS arena_po,
    AVG(IF(strefa = 'hol' AND dzien < DATE '2026-05-04', czas_ms, NULL)) AS hol_przed,
    AVG(IF(strefa = 'hol' AND dzien >= DATE '2026-05-04', czas_ms, NULL)) AS hol_po
  FROM dni
)
SELECT
  *,
  (arena_po - arena_przed) - (hol_po - hol_przed) AS roznica_w_roznicach_ms
FROM srednie;`;
const SQL_GAP = `${CTE}
SELECT
  dzien,
  dzien >= DATE '2026-05-04' AS po,
  AVG(IF(strefa = 'arena', czas_ms, NULL)) - AVG(IF(strefa = 'hol', czas_ms, NULL)) AS luka_ms
FROM dni
GROUP BY dzien
ORDER BY dzien;`;

export const sheet: Sheet = {
  words: [
    { name: 'efekt (różnica w różnicach)', formula: '(po − przed w grupie ze zmianą) − (po − przed w grupie bez zmiany)', note: `Arena i Hol, oczekiwane: (${f2(T.ta)} − ${f2(T.tb)}) − (${f2(T.ca)} − ${f2(T.cb)}) = ${f2(T.tCh)} − (${f2(T.cCh)}), czyli ${f2(T.did)} ms` },
    { name: 'efekt (z luk)', formula: 'luka po − luka przed, gdzie luka = grupa ze zmianą − grupa bez zmiany', note: `${f2(T.ga)} − ${f2(T.gb)} = ${f2(T.did)} ms` },
    { name: 'świat bez zmiany grupy ze zmianą (po)', formula: 'jej średnia przed + zmiana grupy bez zmiany', note: `${f2(T.tb)} + ${par(T.cCh)} = ${f2(T.cf)} ms` },
    { name: 'obciążenie przy rozjeżdżających się trendach', formula: 'różnica nachyleń × odstęp środków okresów', note: `${f2(EXTRA_TREND)} ms na dzień × ${fmtInt(CENTER_DAYS)} dni = ${f2(rnd(EXTRA_TREND * CENTER_DAYS, 2))} ms, więc wynik ${f2(rnd(EFFECT + EXTRA_TREND * CENTER_DAYS, 2))} zamiast ${f2(EFFECT)}` },
    { name: 'wkład zdarzenia tylko w grupie ze zmianą', formula: 'jego średni wpływ na okres po (przechodzi do wyniku w całości)', note: `kampania +${fmtInt(CAMPAIGN.size)} ms przez ${fmtInt(CAMP_DAYS)} z ${fmtInt(DAYS_AFTER)} dni: ${fmtInt(CAMPAIGN.size)} × ${fmtInt(CAMP_DAYS)} / ${fmtInt(DAYS_AFTER)} = ${f2(CAMPAIGN.size * CAMP_DAYS / DAYS_AFTER)} ms` },
  ],
  symbols: [
    { tex: '\\hat\\tau = (\\bar y_{T,po} - \\bar y_{T,przed}) - (\\bar y_{C,po} - \\bar y_{C,przed})', words: 'T — grupa ze zmianą, C — bez zmiany; kreska nad y to średnia okresu; daszek nad τ — szacunek efektu' },
    { tex: 'y_{gt} = \\alpha_g + \\lambda_t + \\tau D_{gt} + \\varepsilon_{gt}', words: 'wynik grupy g w dniu t = poziom grupy + wspólny wpływ dnia + efekt tam, gdzie zmiana działa (D = 1) + szum' },
  ],
  english: [
    { pl: 'różnica w różnicach', en: 'difference-in-differences (DiD)' },
    { pl: 'założenie równoległych trendów', en: 'parallel trends assumption' },
    { pl: 'luka', en: 'gap' },
    { pl: 'grupa porównawcza', en: 'control / comparison group' },
    { pl: 'sprawdzian przed wdrożeniem', en: 'pre-trend check' },
  ],
  python: [
    { title: 'Cztery średnie i różnica w różnicach', code: PY_MEANS, note: 'Wydruk: tabela `arena 20.45 18.84`, `hol 12.94 12.30`, potem `efekt: -0.97` (prawdziwy efekt w symulacji: −1,0). Z pakietem statsmodels to samo daje `smf.ols(\'czas ~ C(strefa) * po\', d).fit(cov_type=\'HAC\', cov_kwds={\'maxlags\': 3})`: efekt to współczynnik interakcji `C(strefa)[T.hol]:po` ze znakiem odwróconym (przy strefie odniesienia „arena”).' },
    { title: 'Luka dzienna i sprawdzian równoległości (ciąg dalszy)', code: PY_GAP, note: 'Wydruk: `efekt z luki: -0.97`, potem `nachylenie luki: 0.0052 przedział: -0.0193 0.0297` — przedział obejmuje zero, więc okres przed nie przeczy założeniu (ale go nie dowodzi).' },
  ],
  sql: [
    { title: 'Cztery średnie i różnica w różnicach', code: SQL_MEANS, note: 'Najpierw średnia każdego dnia w każdej strefie, potem średnia dni w okresie — jak w lekcji. Okna to pełne tygodnie.' },
    { title: 'Luka dzienna Arena − Hol', code: SQL_GAP, note: 'Wynik do wykresu luki i do sprawdzianu: w dniach przed luka powinna stać w miejscu.' },
  ],
  links: [
    { label: 'Świat, którego nie widać', lessonId: '11.2' },
    { label: 'Lista zagrożeń porównania przed/po', lessonId: '11.4' },
    { label: 'Przerwany szereg czasowy', lessonId: '11.7' },
    { label: 'Syntetyczna grupa kontrolna', lessonId: '11.9' },
    { label: 'Sprawdziany wiarygodności', lessonId: '11.14' },
    { label: 'Higiena okien czasowych', lessonId: '10.8' },
    { label: 'Ogród rozwidlających się ścieżek', lessonId: '7.9' },
    { label: 'Testy równoważności', lessonId: '7.12' },
    { label: 'Zachowanie w sesji', lessonId: '12.10' },
    { label: 'Studium: nowy samouczek i powroty', lessonId: '13.S4' },
  ],
};
