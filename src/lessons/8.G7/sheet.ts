/**
 * Lekcja 8.G7 — ściąga (część autora; szablon dopisuje świat bez efektu, założenia i odpowiednik symulacyjny).
 * Python i SQL (BigQuery) to przykłady do skopiowania; dane w kodzie Pythona to te same 40 sesji co w krokach,
 * a wydruki w notatkach pochodzą z uruchomienia tego kodu (liczone tu z tych samych danych).
 */
import { fSf } from '../../stats/dist';
import type { CardSheetSpec } from '../../engine/testCard';
import { BREAK, DATE_FIRST, DATE_LAST, N, PARAMS, fitsOf, lessonData, scanDates } from './model';

const d = lessonData();
const f = fitsOf(d);
const num = (xs: number[], digits: number): string => xs.map((v) => v.toFixed(digits)).join(', ');
const rows = (xs: number[], digits: number): string => [xs.slice(0, BREAK), xs.slice(BREAK)].map((r) => `                   ${num(r, digits)}`).join(',\n').trim();
const best = scanDates(d, DATE_FIRST, DATE_LAST).reduce((a, b) => (b.F > a.F ? b : a));

const DATA_PY = [
  'import numpy as np',
  'from scipy import stats',
  '',
  `gracze = np.array([${rows(d.x, 0)}])`,
  `czas_ms = np.array([${rows(d.y, 1)}])`,
  `k = ${BREAK}  # liczba sesji przed wdrożeniem (data znana z góry)`,
  '',
  '',
  'def rss(x, y):',
  '    b = np.polyfit(x, y, 1)',
  '    return np.sum((y - np.polyval(b, x)) ** 2)',
  '',
  '',
  'def chow(k):',
  '    wspolna = rss(gracze, czas_ms)',
  '    przed = rss(gracze[:k], czas_ms[:k])',
  '    po = rss(gracze[k:], czas_ms[k:])',
  '    n = len(czas_ms)',
  `    F = ((wspolna - przed - po) / ${PARAMS}) / ((przed + po) / (n - ${2 * PARAMS}))`,
  `    return wspolna, przed, po, F, stats.f.sf(F, ${PARAMS}, n - ${2 * PARAMS})`,
  '',
  '',
].join('\n');

export const sheet: CardSheetSpec = {
  words: [
    { name: 'suma kwadratów reszt', formula: 'suma po wszystkich sesjach z (czas klatki − wartość z prostej) do kwadratu', note: 'Im mniejsza, tym lepiej prosta (albo proste) pasuje do sesji.' },
    { name: 'zysk dwóch prostych', formula: 'suma kwadratów reszt jednej prostej − suma kwadratów reszt dwóch prostych', note: 'Nigdy ujemny: dwie proste mogą powtórzyć jedną wspólną.' },
    {
      name: 'F testu Chowa',
      formula: '((suma reszt jednej prostej − suma reszt dwóch prostych) / liczba dodatkowych liczb) / (suma reszt dwóch prostych / (liczba sesji − 2 × liczba liczb jednej prostej))',
      note: 'Dla prostej jedna prosta to 2 liczby (przesunięcie i nachylenie), więc F = (zysk / 2) / (suma reszt dwóch prostych / (liczba sesji − 4)). Dla samego poziomu (bez liczby graczy) jest 1 liczba.',
    },
    { name: 'wartość p', formula: 'pole rozkładu F (2 i liczba sesji − 4 stopni swobody) za zaobserwowanym F', note: 'Uczciwa tylko przy dacie ustalonej z góry, prostych zależnościach i podobnym szumie przed i po.' },
    { name: 'różnica przewidywań przy x graczach', formula: '(przesunięcie po + nachylenie po × x) − (przesunięcie przed + nachylenie przed × x)', note: 'To wielkość zmiany w milisekundach; zmienia znak tam, gdzie proste się przecinają.' },
  ],
  symbols: [
    { tex: 'F = \\dfrac{(RSS_p - RSS_1 - RSS_2)/k}{(RSS_1 + RSS_2)/(n - 2k)}', words: 'RSS_p — suma kwadratów reszt jednej wspólnej prostej (p od „pooled”, wspólna); RSS₁, RSS₂ — sumy dla prostej przed i po; k — liczba liczb jednej prostej (2); n — liczba sesji' },
  ],
  english: [
    { pl: 'test Chowa', en: 'Chow test (structural break test)' },
    { pl: 'suma kwadratów reszt', en: 'residual sum of squares (RSS)' },
    { pl: 'zmiana strukturalna', en: 'structural break' },
    { pl: 'statystyka F', en: 'F statistic' },
  ],
  python: [
    {
      title: 'Test Chowa w Pythonie (dwie proste w znanej dacie)',
      code: `${DATA_PY}wspolna, przed, po, F, p = chow(k)\nprint(round(wspolna, 2), round(przed, 2), round(po, 2))\nprint(round(F, 2), round(p, 4))`,
      note: `Wydruk: \`${f.pooled.rss.toFixed(2)} ${f.before.rss.toFixed(2)} ${f.after.rss.toFixed(2)}\`, potem \`${f.F.toFixed(2)} ${fSf(f.F, PARAMS, N - 2 * PARAMS).toFixed(4)}\`. \`np.polyfit(x, y, 1)\` zwraca nachylenie i przesunięcie prostej.`,
    },
    {
      title: 'Uwaga: data wybrana z danych (p przestaje być uczciwe)',
      code: `${DATA_PY.replace(/^k = .*\n/m, '')}najlepsza = max(range(${DATE_FIRST}, ${DATE_LAST + 1}), key=lambda d: chow(d)[3])\nprint(najlepsza, round(chow(najlepsza)[3], 2), round(chow(najlepsza)[4], 4))`,
      note: `Wydruk: \`${best.at} ${best.F.toFixed(2)} ${fSf(best.F, PARAMS, N - 2 * PARAMS).toFixed(4)}\`. Pętla po datach daje najmniejsze p z wielu prób, więc to p jest za małe, gdy daty nie znamy z góry.`,
    },
  ],
  sql: [
    {
      title: 'Proste i sumy kwadratów reszt przed i po w BigQuery (F i p policz w Pythonie)',
      code: [
        'WITH s AS (',
        "  SELECT IF(build = '1.6', 'po', 'przed') AS okres,",
        '    COUNT(DISTINCT uzytkownik) OVER (PARTITION BY TIMESTAMP_TRUNC(czas_startu, HOUR)) AS x,',
        '    sredni_czas_klatki_ms AS y',
        '  FROM `projekt.stacja.sesje`',
        "  WHERE strefa = 'arena' AND build IN ('1.5', '1.6')",
        '), f AS (',
        '  SELECT okres,',
        '    COVAR_SAMP(x, y) / VAR_SAMP(x) AS b,',
        '    AVG(y) - COVAR_SAMP(x, y) / VAR_SAMP(x) * AVG(x) AS a',
        '  FROM s GROUP BY okres',
        ')',
        'SELECT okres, SUM(POW(y - (a + b * x), 2)) AS rss',
        'FROM s JOIN f USING (okres)',
        'GROUP BY okres',
      ].join('\n'),
      note: '`x` to przybliżenie liczby graczy w Arenie: liczba różnych graczy z sesjami startującymi w tej samej godzinie. Wspólna prosta: to samo zapytanie, ale bez `okres` w `f`, w złączeniu i w `GROUP BY` (jedna prosta, jedna suma).',
    },
  ],
  links: [
    { label: 'Analiza wariancji jednoczynnikowa', lessonId: '8.D1' },
    { label: 'Testy punktu zmiany: CUSUM i Pettitta', lessonId: '8.G6' },
    { label: 'Regresja liniowa', lessonId: '9.1' },
    { label: 'Reszty i R²', lessonId: '9.2' },
    { label: 'Diagnostyka', lessonId: '9.5' },
    { label: 'Zmienne kategoryczne i interakcje', lessonId: '9.6' },
    { label: 'Ogród rozwidlających się ścieżek', lessonId: '7.9' },
    { label: 'Założenia i ich sprawdzanie', lessonId: '7.11' },
    { label: 'Lista zagrożeń porównania przed/po', lessonId: '11.4' },
    { label: 'Przerwany szereg czasowy', lessonId: '11.7' },
    { label: 'Sprawdziany wiarygodności', lessonId: '11.14' },
  ],
};
