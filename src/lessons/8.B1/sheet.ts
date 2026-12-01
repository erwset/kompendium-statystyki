/**
 * Lekcja 8.B1 — ściąga (część autora; szablon dopisuje świat bez efektu, założenia i odpowiednik symulacyjny).
 * Kod Python uruchomiony (scipy 1.x, numpy) — wydruki w `note`.
 */
import type { CardSheetSpec } from '../../engine/testCard';
import { fmtFixed, fmtInt } from '../../engine/format';
import { choose } from '../../stats/prob';
import { AFTER, BEFORE, MEDIAN_RESULT, detailsOf, minExactP } from './model';

const MED = detailsOf(MEDIAN_RESULT);
const small = (n: number): string => `${fmtInt(n)} + ${fmtInt(n)} sesji → 2 / ${fmtInt(choose(2 * n, n))} = ${fmtFixed(minExactP(n, n), 3)}`;
const pyNum = (x: number, d: number): string => x.toFixed(d).replace(/0+$/, '').replace(/\.$/, '');

export const sheet: CardSheetSpec = {
  words: [
    { name: 'miara', formula: 'wybrana statystyka „po” − ta sama statystyka „przed”', note: 'Wybrana przed spojrzeniem w dane (plan analizy).' },
    { name: 'liczba podziałów', formula: 'liczba wyborów (liczba sesji „po”) z (liczba sesji „przed” + liczba sesji „po”)', note: `U nas ${fmtInt(AFTER.length)} z ${fmtInt(BEFORE.length + AFTER.length)} = ${fmtInt(MED.total)}.` },
    { name: 'wartość p (wyliczenie)', formula: 'podziały co najmniej tak skrajne / wszystkie podziały', note: `U nas ${fmtInt(MED.extreme)} / ${fmtInt(MED.total)} = ${fmtFixed(MEDIAN_RESULT.pValue, 4)}.` },
    { name: 'wartość p (losowanie)', formula: '(tasowania co najmniej tak skrajne + 1) / (tasowania + 1)', note: '„+1” to prawdziwy podział dołożony do wylosowanych (zob. 7.1).' },
    { name: 'najmniejsze możliwe p', formula: '2 / liczba podziałów', note: `Dwustronnie, przy równych grupach: ${small(3)}; ${small(4)}. Tak jest, gdy najbardziej skrajny podział jest jedyny (np. dla średniej); mediana daje remisy podziałów i wyższe p.` },
  ],
  symbols: [
    { tex: 'p = \\dfrac{\\#\\{\\pi : |T(\\pi)| \\ge |T_{obs}|\\}}{\\binom{n}{n_{po}}}', words: 'p = liczba podziałów π, dla których |miara(π)| ≥ |miara prawdziwego podziału|, podzielona przez liczbę wyborów n_po z n; T(π) — miara dla podziału π, # — „liczba takich, że”' },
  ],
  english: [
    { pl: 'test permutacyjny', en: 'permutation test' },
    { pl: 'rozkład permutacyjny', en: 'permutation distribution' },
    { pl: 'test permutacyjny dokładny', en: 'exact permutation test' },
    { pl: 'wymienialność', en: 'exchangeability' },
    { pl: 'tasowanie', en: 'shuffle' },
  ],
  python: [
    {
      title: 'Wszystkie podziały w scipy (n_resamples=np.inf)',
      code: [
        'import numpy as np',
        'from scipy import stats',
        '',
        'przed = np.array([19.4, 20.1, 20.6, 21.0, 21.5, 22.1, 22.8, 24.6])',
        'po = np.array([16.8, 17.3, 17.9, 18.4, 18.9, 19.5, 20.3, 33.0])',
        '',
        'def roznica_median(a, b, axis):',
        '    return np.median(a, axis=axis) - np.median(b, axis=axis)',
        '',
        'r = stats.permutation_test((po, przed), roznica_median, vectorized=True,',
        "                           permutation_type='independent', n_resamples=np.inf)",
        'print(round(r.statistic, 2), round(r.pvalue, 4))',
      ].join('\n'),
      note: `Wydruk: \`${pyNum(MEDIAN_RESULT.statistic, 2)} ${pyNum(MEDIAN_RESULT.pValue, 4)}\`. \`np.inf\` = wszystkie podziały (gdy jest ich mało); przy dużych grupach podaj np. \`n_resamples=9999\`. Dwustronnie scipy liczy 2 × mniejszy ogon — przy równych grupach to to samo co „|różnica| ≥ |wynik|”.`,
    },
    {
      title: 'Ręcznie: itertools.combinations',
      code: [
        'import itertools',
        'import numpy as np',
        '',
        'przed = [19.4, 20.1, 20.6, 21.0, 21.5, 22.1, 22.8, 24.6]',
        'po = [16.8, 17.3, 17.9, 18.4, 18.9, 19.5, 20.3, 33.0]',
        'wszystkie = np.array(przed + po)',
        'wynik = np.median(po) - np.median(przed)',
        '',
        'skrajne = 0',
        'podzialy = 0',
        'for idx_po in itertools.combinations(range(16), 8):',
        '    maska = np.zeros(16, dtype=bool)',
        '    maska[list(idx_po)] = True',
        '    roznica = np.median(wszystkie[maska]) - np.median(wszystkie[~maska])',
        '    podzialy += 1',
        '    if abs(roznica) >= abs(wynik) - 1e-9:',
        '        skrajne += 1',
        'print(podzialy, skrajne, round(skrajne / podzialy, 4))',
      ].join('\n'),
      note: `Wydruk: \`${MED.total} ${MED.extreme} ${pyNum(MEDIAN_RESULT.pValue, 4)}\`. Zapas 1e-9 chroni remisy przed błędem zaokrągleń.`,
    },
  ],
  sql: [
    {
      title: 'Jedna wartość na sesję (tasowanie potem w Pythonie)',
      code: [
        '-- mediana czasu klatki w każdej sesji (przybliżona) i średnia — jednostką testu jest sesja',
        'SELECT',
        '  s.sesja_id,',
        '  s.build,',
        '  APPROX_QUANTILES(k.czas_klatki_ms, 2)[OFFSET(1)] AS mediana_sesji_ms,',
        '  AVG(k.czas_klatki_ms) AS srednia_sesji_ms',
        'FROM `projekt.stacja.klatki` AS k',
        'JOIN `projekt.stacja.sesje` AS s USING (sesja_id)',
        "WHERE s.strefa = 'warsztat' AND s.build IN ('1.4', '1.5')",
        'GROUP BY s.sesja_id, s.build;',
      ].join('\n'),
      note: 'BigQuery tylko agreguje do sesji; przy małych grupach podziały wylicza Python, nie SQL.',
    },
  ],
  links: [
    { label: 'Liczba kombinacji', lessonId: '2.8' },
    { label: 'Test permutacyjny (pilot)', lessonId: '7.1' },
    { label: 'Miara testowa i moc', lessonId: '7.3' },
    { label: 'Ogród rozwidlających się ścieżek', lessonId: '7.9' },
    { label: 'Założenia testów', lessonId: '7.11' },
    { label: 'Test dokładny', lessonId: '8.A5' },
    { label: 'Test bootstrapowy (dwie grupy)', lessonId: '8.B2' },
    { label: 'Test t Welcha', lessonId: '8.B3' },
    { label: 'Test Manna–Whitneya', lessonId: '8.B5' },
    { label: 'Test Brunnera–Munzela', lessonId: '8.B6' },
    { label: 'Zagrożenia porównań przed/po', lessonId: '11.4' },
    { label: 'Plan analizy', lessonId: '13.2' },
  ],
};
