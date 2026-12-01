import { fmtFixed, fmtNum } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { CF_POST_MEAN, DEPLOY, NO_CHANGE, OBSERVED, POST_MEAN, PRE_MEAN, TRUE_EFFECT_SHOWN, r2 } from './model';

const f2 = (x: number): string => fmtFixed(x, 2);
const PRE = r2(PRE_MEAN), POST = r2(POST_MEAN), CFP = r2(CF_POST_MEAN), DRIFT = r2(CFP - PRE), NAIVE = r2(POST - PRE);

const Y = `y = np.array([20.0, 19.4, 20.5, 19.9, 20.2, 21.5, 21.9, 20.6, 20.1, 20.4, 19.8, 20.3, 21.1, 21.7,
              20.2, 19.9, 19.5, 19.4, 20.7, 21.3, 21.5, 20.5, 20.1, 20.0, 19.6, 19.4, 20.5, 20.4,
              19.5, 19.7, 19.6, 19.5, 20.8, 20.5, 20.8, 17.9, 18.0, 17.8, 18.3, 18.6, 19.7, 20.2,
              18.6, 18.3, 18.1, 18.1, 18.0, 19.4, 19.6, 17.9, 18.2, 18.4, 17.6, 17.7, 18.9, 19.0])`;

const PY_SPLIT = `import numpy as np

# dzienny średni czas klatki w Arenie, dni 0–55; build 1.6 od dnia 35
${Y}
# świat bez zmiany (tylko w symulacji): dni 0–34 jak y, dni 35–55 bez buildu
cf = np.concatenate([y[:35], [19.1, 19.2, 19.0, 19.5, 19.8, 20.9, 21.4, 19.8, 19.5, 19.3, 19.3,
                              19.2, 20.6, 20.8, 19.1, 19.4, 19.6, 18.8, 18.9, 20.1, 20.2]])
t0 = 35
naive = y[t0:].mean() - y[:t0].mean()        # raport: po − przed
effect = (y[t0:] - cf[t0:]).mean()           # efekt przyczynowy
drift = cf[t0:].mean() - y[:t0].mean()       # zmiana, która i tak by zaszła
print(round(naive, 2), round(effect, 2), round(drift, 2))
print(np.isclose(naive, effect + drift))`;

const PY_WEEK = `import numpy as np

${Y}
t0 = 35
# zastępstwo „ostatni tydzień”: pierwszy tydzień po − ostatni tydzień przed
last_week = y[t0:t0 + 7].mean() - y[t0 - 7:t0].mean()
print(round(last_week, 3))`;

const SQL_NAIVE = `-- dzienny średni czas klatki w Arenie, 8 tygodni; build 1.6 od poniedziałku 2026-03-09
WITH dni AS (
  SELECT dzien, AVG(sredni_czas_klatki_ms) AS czas_ms
  FROM \`projekt.stacja.sesje\`
  WHERE strefa = 'arena' AND dzien BETWEEN DATE '2026-02-02' AND DATE '2026-03-29'
  GROUP BY dzien
)
-- to porównanie dwóch okresów, a nie efekt przyczynowy
SELECT
  AVG(IF(dzien >= DATE '2026-03-09', czas_ms, NULL))
    - AVG(IF(dzien < DATE '2026-03-09', czas_ms, NULL)) AS po_minus_przed
FROM dni;`;

const SQL_ZONES = `-- te same okna dla Areny i strefy porównawczej (Hol, bez zmiany) — zapowiedź lekcji 11.8
WITH dni AS (
  SELECT strefa, dzien, AVG(sredni_czas_klatki_ms) AS czas_ms
  FROM \`projekt.stacja.sesje\`
  WHERE strefa IN ('arena', 'hol') AND dzien BETWEEN DATE '2026-02-02' AND DATE '2026-03-29'
  GROUP BY strefa, dzien
)
SELECT
  strefa,
  AVG(IF(dzien >= DATE '2026-03-09', czas_ms, NULL))
    - AVG(IF(dzien < DATE '2026-03-09', czas_ms, NULL)) AS po_minus_przed
FROM dni
GROUP BY strefa;`;

export const sheet: Sheet = {
  words: [
    { name: 'efekt przyczynowy (dnia, sesji)', formula: 'wynik w świecie, który się wydarzył − wynik w świecie bez zmiany', note: `dzień ${DEPLOY} Areny: ${fmtFixed(OBSERVED[DEPLOY], 1)} − ${fmtFixed(NO_CHANGE[DEPLOY], 1)} = ${fmtNum(r2(OBSERVED[DEPLOY] - NO_CHANGE[DEPLOY]), 1)} ms` },
    { name: 'średni efekt', formula: 'średnia z efektów dni (albo sesji) po zmianie', note: `Arena: ${f2(POST)} − ${f2(CFP)} = ${f2(TRUE_EFFECT_SHOWN)} ms` },
    { name: 'zmiana, która i tak by zaszła', formula: 'średnia po w świecie bez zmiany − średnia przed', note: `Arena: ${f2(CFP)} − ${f2(PRE)} = ${f2(DRIFT)} ms` },
    { name: 'naiwne przed/po', formula: 'efekt przyczynowy + zmiana, która i tak by zaszła', note: `Arena: ${f2(TRUE_EFFECT_SHOWN)} − ${f2(-DRIFT)} = ${f2(NAIVE)} ms` },
    { name: 'efekt z zastępstwa', formula: 'średnia po − średnia zastępstwa świata bez zmiany w tych samych dniach', note: 'pomyłka zastępstwa = efekt z zastępstwa − efekt przyczynowy' },
  ],
  symbols: [
    { tex: 'Y(1),\\ Y(0)', words: '„wynik ze zmianą” i „wynik bez zmiany” tej samej jednostki (dnia, sesji)' },
    { tex: '\\tau = Y(1) - Y(0)', words: 'efekt przyczynowy jednostki' },
    { tex: 'E[Y(1) - Y(0)]', words: 'średni efekt: średnia z efektów wszystkich jednostek' },
    { tex: 'Y = Y(1)\\ \\text{po zmianie},\\quad Y = Y(0)\\ \\text{przed}', words: 'widzimy tylko jeden z dwóch wyników każdej jednostki, nigdy obu naraz' },
  ],
  english: [
    { pl: 'efekt przyczynowy', en: 'causal effect (treatment effect)' },
    { pl: 'świat bez zmiany, kontrfakt', en: 'counterfactual' },
    { pl: 'podstawowy problem wnioskowania przyczynowego', en: 'fundamental problem of causal inference' },
    { pl: 'grupa porównawcza', en: 'comparison (control) group' },
    { pl: 'wyniki potencjalne', en: 'potential outcomes' },
  ],
  python: [
    { title: 'Rozbicie naiwnego wyniku w symulacji', code: PY_SPLIT, note: 'Wydruk: `-1.82 -1.2 -0.62`, potem `True` (naiwny wynik = efekt + zmiana, która i tak by zaszła).' },
    { title: 'Zastępstwo „ostatni tydzień”', code: PY_WEEK, note: 'Wydruk: `-1.414` (prawdziwy efekt w tym tygodniu: −1,2 ms).' },
  ],
  sql: [
    { title: 'Naiwne przed/po na dniach', code: SQL_NAIVE, note: 'Najpierw średnia każdego dnia, potem średnia dni w każdym okresie (jak w lekcji). Wynik to porównanie okresów, nie efekt.' },
    { title: 'Te same okna w strefie porównawczej', code: SQL_ZONES, note: 'Hol pokazuje, co działo się „i tak” w tych samych dniach; jak z tego policzyć efekt, pokaże lekcja 11.8.' },
  ],
  links: [
    { label: 'Prognoza jako świat bez zmiany', lessonId: '10.5' },
    { label: 'Dlaczego losowanie działa', lessonId: '11.3' },
    { label: 'Lista zagrożeń porównania przed/po', lessonId: '11.4' },
    { label: 'Przerwany szereg czasowy', lessonId: '11.7' },
    { label: 'Różnica w różnicach', lessonId: '11.8' },
    { label: 'Syntetyczna grupa kontrolna', lessonId: '11.9' },
    { label: 'Nieciągłość w czasie', lessonId: '11.10' },
    { label: 'Wyrównywanie składu', lessonId: '11.11' },
    { label: 'Pary i korekta pomiarem sprzed zmiany', lessonId: '11.13' },
  ],
};
