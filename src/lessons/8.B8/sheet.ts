/**
 * Lekcja 8.B8 — ściąga (część autora; szablon dopisuje świat bez efektu, założenia i odpowiednik symulacyjny).
 * Kod Python i SQL to przykłady do skopiowania; wydruk Pythona sprawdzony na danych lekcji.
 */
import { fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import type { CardSheetSpec } from '../../engine/testCard';
import { ALPHA, C_APPROX, critical, ksScan, ksTest, lessonData } from './model';

const LESSON = ksScan(lessonData().b14, lessonData().b15);

const N = 20;
const approx = C_APPROX * Math.sqrt(2 / N);

export const sheet: CardSheetSpec = {
  words: [
    { name: 'odstęp przy x', formula: 'odsetek sesji grupy A nie dłuższych niż x − odsetek sesji grupy B nie dłuższych niż x' },
    { name: 'D', formula: 'największy odstęp bez znaku (po wszystkich wartościach obu grup)', note: `Liczba od 0 do 1; podawaj ją z miejscem, np. „${fmtFixed(LESSON.d, 2)} przy ${fmtNum(LESSON.locations[0])}–${fmtNum(LESSON.locations[LESSON.locations.length - 1])} ms”.` },
    {
      name: `granica ${fmtPct(ALPHA)} (przybliżenie)`,
      formula: `${fmtNum(C_APPROX, 2)} × pierwiastek z (1 / sesje grupy A + 1 / sesje grupy B)`,
      note: `Przy ${fmtInt(N)} + ${fmtInt(N)} sesjach: ${fmtNum(C_APPROX, 2)} × pierwiastek z (1/${fmtInt(N)} + 1/${fmtInt(N)}) ≈ ${fmtFixed(approx, 2)} (dokładnie ${fmtFixed(critical(N, N).d, 2)}).`,
    },
    { name: 'wartość p przy remisach', formula: 'odsetek tasowań etykiet z D co najmniej takim jak w danych', note: 'Wzór Kołmogorowa zakłada dane ciągłe; przy zapisie w całych ms jest zbyt ostrożny.' },
  ],
  symbols: [
    { tex: 'D = \\max_x \\left| \\hat F_A(x) - \\hat F_B(x) \\right|', words: 'D = największa po wszystkich x różnica bez znaku; F z daszkiem to dystrybuanta empiryczna — schodki (zob. 1.8); „max po x” — szukamy po wszystkich wartościach' },
    { tex: 'H_0: F_A = F_B', words: 'hipoteza zerowa: obie grupy mają ten sam rozkład (całe schodki, nie tylko średnią)' },
  ],
  english: [
    { pl: 'test Kołmogorowa–Smirnowa dla dwóch prób', en: 'two-sample Kolmogorov–Smirnov test' },
    { pl: 'statystyka Kołmogorowa–Smirnowa', en: 'KS statistic' },
    { pl: 'dystrybuanta empiryczna', en: 'ECDF (empirical cumulative distribution function)' },
    { pl: 'tasowanie etykiet', en: 'permutation test' },
  ],
  python: [
    {
      title: 'KS dla dwóch buildów (dane lekcji)',
      code: [
        'import numpy as np',
        'from scipy import stats',
        '',
        'b14 = np.array([12, 13, 13, 14, 14, 15, 15, 15, 16, 16, 17, 17, 18, 18, 19, 20, 22, 24, 34, 41])',
        'b15 = np.array([14, 15, 16, 16, 17, 17, 18, 18, 18, 19, 19, 19, 20, 20, 20, 21, 21, 21, 22, 22])',
        "r = stats.ks_2samp(b14, b15, method='exact')",
        'print(round(r.statistic, 2), round(r.pvalue, 3), r.statistic_location)',
      ].join('\n'),
      note: 'Wydruk: `0.3 0.336 15` — D, wartość p wzorem dla danych ciągłych i pierwsze miejsce największego odstępu.',
    },
    {
      title: 'Przy remisach: wartość p z tasowania etykiet',
      code: [
        'ks = lambda x, y: stats.ks_2samp(x, y).statistic',
        'perm = stats.permutation_test((b14, b15), ks, n_resamples=10_000,',
        "                              alternative='greater', random_state=1)",
        'print(round(perm.pvalue, 2))',
      ].join('\n'),
      note: `Wydruk: \`0.22\` (przy random_state=1; dokładnie, ze wszystkich podziałów, wychodzi ${fmtP(ksTest(lessonData()).pValue)}) — mniej niż \`0.336\` ze wzoru, bo wzór nie zna remisów.`,
    },
    {
      title: 'Najpierw jedna wartość na sesję',
      code: [
        "sesje = (klatki.groupby('sesja_id')['czas_klatki_ms'].mean().reset_index()",
        "         .merge(tab_sesje[['sesja_id', 'build']], on='sesja_id'))",
        "a = sesje.loc[sesje.build == '1.4', 'czas_klatki_ms']",
        "b = sesje.loc[sesje.build == '1.5', 'czas_klatki_ms']",
        'print(stats.ks_2samp(a, b))',
      ].join('\n'),
      note: 'klatki — tabela `klatki`, tab_sesje — tabela `sesje` (stamtąd build). KS na surowych klatkach liczy je jak niezależne sesje i alarmuje za często.',
    },
  ],
  sql: [
    {
      title: 'Największy odstęp schodków dwóch buildów w BigQuery (wartość p policz w Pythonie)',
      code: [
        'WITH s AS (',
        '  SELECT build, sredni_czas_klatki_ms AS v',
        '  FROM `projekt.stacja.sesje`',
        "  WHERE strefa = 'arena' AND build IN ('1.4', '1.5')",
        '), n AS (',
        "  SELECT COUNTIF(build = '1.4') AS n14, COUNTIF(build = '1.5') AS n15 FROM s",
        '), progi AS (',
        '  SELECT DISTINCT v AS x FROM s',
        ')',
        'SELECT',
        '  x,',
        "  COUNTIF(build = '1.4' AND v <= x) / ANY_VALUE(n14)",
        "    - COUNTIF(build = '1.5' AND v <= x) / ANY_VALUE(n15) AS odstep",
        'FROM progi CROSS JOIN s CROSS JOIN n',
        'GROUP BY x',
        'ORDER BY ABS(odstep) DESC',
        'LIMIT 1',
      ].join('\n'),
      note: 'Progi to wszystkie wartości obu grup; pierwszy wiersz to D (bez znaku) i jego miejsce. Złączenie progi × sesje rośnie z kwadratem liczby sesji — dla dużych tabel licz schodki w Pythonie.',
    },
  ],
  links: [
    { label: 'Dystrybuanta empiryczna (schodki)', lessonId: '1.8' },
    { label: 'Statystyka Kołmogorowa–Smirnowa', lessonId: '5.23' },
    { label: 'Moc testu', lessonId: '7.3' },
    { label: 'Brak dowodu to nie dowód braku', lessonId: '7.12' },
    { label: 'Test permutacyjny (dwie grupy)', lessonId: '8.B1' },
    { label: 'Test t Welcha', lessonId: '8.B3' },
    { label: 'Test Manna–Whitneya', lessonId: '8.B5' },
    { label: 'Test dla percentyli', lessonId: '8.B9' },
    { label: 'Test Kołmogorowa–Smirnowa dla jednej próby', lessonId: '8.E2' },
    { label: 'Test Andersona–Darlinga (czulszy na ogony)', lessonId: '8.E3' },
  ],
};
