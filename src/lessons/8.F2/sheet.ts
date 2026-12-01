/**
 * Lekcja 8.F2 — ściąga (część autora; szablon dopisuje świat bez efektu, założenia i odpowiednik symulacyjny).
 * Kod Python i SQL to przykłady do skopiowania; liczby w nich to dane z kroków (12 sesji Holu). Bez C#.
 */
import type { CardSheetSpec } from '../../engine/testCard';

export const sheet: CardSheetSpec = {
  words: [
    { name: 'rho', formula: 'korelacja (zob. 1.10) policzona na rangach', note: 'Przy remisach rangi są średnimi miejscami.' },
    { name: 'rho bez remisów', formula: '1 − 6 × suma kwadratów różnic rang / (liczba × (liczba² − 1))' },
    { name: 't', formula: 'rho × pierwiastek z ((liczba − 2) / (1 − rho²))', note: 'Stopnie swobody: liczba − 2. Przy mniej niż ok. 10 sesjach pewniejsze jest tasowanie rang.' },
    { name: 'S', formula: 'pary zgodne − pary niezgodne' },
    { name: 'liczba par', formula: 'liczba × (liczba − 1) / 2' },
    { name: 'tau', formula: 'S / liczba par', note: 'Z remisami: tau-b dzieli przez pierwiastek z (pary bez remisu w x × pary bez remisu w y).' },
    { name: 'rozrzut S bez związku', formula: 'pierwiastek z (liczba × (liczba − 1) × (2 × liczba + 5) / 18)' },
    { name: 'z', formula: 'S / rozrzut S', note: 'Wartość p z dzwonu; przy małej liczbie sesji dokładny rozkład wszystkich ułożeń.' },
  ],
  symbols: [
    { tex: '\\rho_s = 1 - \\dfrac{6\\sum d_i^2}{n(n^2-1)}', words: 'rho Spearmana bez remisów; dᵢ — różnica rang i-tej sesji, n — liczba sesji' },
    { tex: '\\tau = \\dfrac{C - D}{n(n-1)/2}', words: 'tau Kendalla; C i D — pary zgodne i niezgodne (concordant / discordant)' },
    { tex: '\\tau_b', words: 'tau-b — wersja tau z poprawką na remisy' },
    { tex: 'S = C - D', words: 'S Kendalla: nadwyżka par zgodnych nad niezgodnymi' },
  ],
  english: [
    { pl: 'test Spearmana', en: 'Spearman rank correlation test' },
    { pl: 'test Kendalla', en: 'Kendall tau test' },
    { pl: 'S Kendalla', en: "Kendall's S" },
    { pl: 'remis', en: 'tie' },
    { pl: 'tau-b', en: 'tau-b (tie-corrected)' },
    { pl: 'para zgodna / niezgodna', en: 'concordant / discordant pair' },
  ],
  python: [
    {
      title: 'Spearman i Kendall w scipy',
      code: [
        'import numpy as np',
        'from scipy import stats',
        '',
        'gracze = np.array([4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26])',
        'czas_ms = np.array([15.1, 15.6, 16.0, 17.4, 38.0, 18.6, 19.3, 19.0, 20.2, 20.6, 21.4, 21.1])',
        '',
        's = stats.spearmanr(gracze, czas_ms)',
        "k = stats.kendalltau(gracze, czas_ms, method='exact')  # domyślnie tau-b",
        'print(round(s.statistic, 3), round(s.pvalue, 4))',
        'print(round(k.statistic, 3), round(k.pvalue, 4))',
      ].join('\n'),
      note: "Wydruk: `0.79 0.0022` oraz `0.727 0.0005`. `method='exact'` tylko dla małych prób bez remisów.",
    },
    {
      title: 'Tasowanie rang (odpowiednik symulacyjny)',
      code: [
        'perm = stats.permutation_test(',
        '    (czas_ms,),',
        '    lambda y: stats.spearmanr(gracze, y).statistic,',
        "    permutation_type='pairings',",
        '    n_resamples=9999,',
        '    random_state=1,',
        ')',
        'print(round(perm.pvalue, 4))',
      ].join('\n'),
      note: 'Wydruk przy random_state=1: `0.004` (inne ziarno — inna trzecia cyfra).',
    },
    {
      title: 'S Kendalla i z ręcznie',
      code: [
        'n = len(gracze)',
        'S = sum(np.sign(gracze[j] - gracze[i]) * np.sign(czas_ms[j] - czas_ms[i])',
        '        for i in range(n) for j in range(i + 1, n))',
        'rozrzut = np.sqrt(n * (n - 1) * (2 * n + 5) / 18)',
        'print(S, round(S / rozrzut, 2))',
      ].join('\n'),
      note: 'Wydruk: `48.0 3.29`. Pętla po parach rośnie z kwadratem liczby sesji — do tysięcy sesji wystarczy.',
    },
  ],
  sql: [
    {
      title: 'rho Spearmana w BigQuery: CORR na średnich rangach',
      code: [
        'WITH s AS (',
        '  SELECT sesja_id, gracze_w_strefie AS gracze, sredni_czas_klatki_ms AS czas',
        '  FROM `projekt.stacja.sesje`',
        "  WHERE strefa = 'hol'",
        '), r AS (',
        '  SELECT RANK() OVER (ORDER BY gracze) + (COUNT(*) OVER (PARTITION BY gracze) - 1) / 2 AS rx,',
        '         RANK() OVER (ORDER BY czas) + (COUNT(*) OVER (PARTITION BY czas) - 1) / 2 AS ry',
        '  FROM s',
        ')',
        'SELECT CORR(rx, ry) AS rho, COUNT(*) AS n',
        'FROM r;',
      ].join('\n'),
      note: 'Kolumna `gracze_w_strefie` to przykład (liczba graczy zapisana przy sesji). RANK + (liczba remisów − 1) / 2 daje średnie miejsce przy remisach. Wartość p policz w Pythonie z t.',
    },
    {
      title: 'S Kendalla w BigQuery: złączenie par',
      code: [
        'WITH s AS (',
        '  SELECT sesja_id, gracze_w_strefie AS gracze, sredni_czas_klatki_ms AS czas',
        '  FROM `projekt.stacja.sesje`',
        "  WHERE strefa = 'hol'",
        ')',
        'SELECT SUM(SIGN(b.gracze - a.gracze) * SIGN(b.czas - a.czas)) AS S,',
        '       COUNT(*) AS liczba_par',
        'FROM s AS a',
        'JOIN s AS b ON a.sesja_id < b.sesja_id;',
      ].join('\n'),
      note: 'Liczba par rośnie z kwadratem — tylko na tabeli sesji, nie klatek. Remis daje SIGN = 0, więc nie liczy się ani do zgodnych, ani do niezgodnych.',
    },
  ],
  links: [
    { label: 'Korelacja rang', lessonId: '1.11' },
    { label: 'Test korelacji Pearsona', lessonId: '8.F1' },
    { label: 'Test permutacyjny zależności', lessonId: '8.F3' },
    { label: 'Test Manna–Kendalla (Kendall z czasem jako x)', lessonId: '8.G4' },
    { label: 'Brak dowodu a dowód braku', lessonId: '7.12' },
    { label: 'Pseudoreplikacja', lessonId: '12.1' },
  ],
};
