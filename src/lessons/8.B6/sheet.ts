/**
 * Lekcja 8.B6 — ściąga (część autora; szablon dopisuje świat bez efektu, założenia i odpowiednik symulacyjny).
 * Kod Python uruchomiony (numpy 2.2, scipy 1.18); `note` to prawdziwy wydruk. Kod SQL dla BigQuery.
 */
import type { CardSheetSpec } from '../../engine/testCard';

export const sheet: CardSheetSpec = {
  words: [
    { name: 'szansa przewagi', formula: '(pary, w których po jest wolniejsze od przed + ½ × remisy) / (liczba sesji przed × liczba sesji po)', note: 'To samo co średnia słupków sesji „po”, gdzie słupek to odsetek sesji „przed”, które ta sesja pokonuje (ma od nich większy czas klatki).' },
    { name: 'błąd standardowy szansy przewagi', formula: 'pierwiastek z (wariancja słupków przed / liczba sesji przed + wariancja słupków po / liczba sesji po)', note: 'Wariancje liczone osobno w każdej grupie (przez liczbę sesji − 1), jak w teście t Welcha. Mann–Whitney zakłada jeden wspólny szum.' },
    { name: 'miara W', formula: '(szansa przewagi − 0,5) / błąd standardowy szansy przewagi', note: 'Wartość p z rozkładu t o stopniach swobody liczonych jak u Welcha.' },
    { name: 'przedział szansy przewagi', formula: 'szansa przewagi ± granica rozkładu t × błąd standardowy szansy przewagi' },
  ],
  symbols: [
    { tex: '\\hat p = \\hat P(Y > X) + \\tfrac12 \\hat P(Y = X)', words: 'p̂ — szansa przewagi: odsetek par (X z grupy „przed”, Y z grupy „po”), w których Y jest większe; remis liczy się za pół' },
    { tex: 'W = \\dfrac{\\hat p - \\tfrac12}{\\hat\\sigma_{BM}}', words: 'σ̂_BM — błąd standardowy szansy przewagi liczony z rang wewnątrz grup i w całości (zob. słupki wygranych w kroku „Gdzie Mann–Whitney się myli”)' },
  ],
  english: [
    { pl: 'test Brunnera–Munzela', en: 'Brunner–Munzel test' },
    { pl: 'problem Behrensa–Fishera (porównanie grup o różnych rozrzutach)', en: 'Behrens–Fisher problem' },
    { pl: 'szansa przewagi', en: 'probability of superiority (relative effect)' },
    { pl: 'rzeczywisty odsetek fałszywych alarmów', en: 'actual type I error rate' },
  ],
  python: [
    {
      title: 'Szansa przewagi z par (dane z zadania 1)',
      code: [
        'import numpy as np',
        '',
        'przed = np.array([12.0, 12.4, 12.8, 13.1])',
        'po = np.array([10.2, 11.9, 13.5, 15.0])',
        'wygrane = (po[:, None] > przed[None, :]).sum()',
        'remisy = (po[:, None] == przed[None, :]).sum()',
        'print(wygrane, (wygrane + 0.5 * remisy) / (len(po) * len(przed)))  # 8 0.5',
      ].join('\n'),
      note: 'Wydruk to dwie liczby: 8 i szansa przewagi (Python pisze ją z kropką dziesiętną). Osiem wygranych na szesnaście par, czyli szansa przewagi 0,5.',
    },
    {
      title: 'Mann–Whitney i Brunner–Munzel na sesjach o różnym rozrzucie',
      code: [
        'import numpy as np',
        'from scipy import stats',
        '',
        'rng = np.random.default_rng(1)',
        'przed = rng.normal(12.5, 1, 60)  # 60 sesji, odchylenie 1 ms',
        'po = rng.normal(12.5, 3, 20)     # 20 sesji, odchylenie 3 ms',
        'szansa = np.mean(po[:, None] > przed[None, :]) + 0.5 * np.mean(po[:, None] == przed[None, :])',
        'mw = stats.mannwhitneyu(po, przed)',
        'bm = stats.brunnermunzel(przed, po)  # kolejność (przed, po): W dodatnie, gdy po większe',
        'print(round(szansa, 3), round(mw.pvalue, 3), round(bm.statistic, 3), round(bm.pvalue, 3))',
      ].join('\n'),
      note: 'Wydruk to cztery liczby: szansa przewagi 0,474, p Manna–Whitneya 0,735, miara W −0,265 i p Brunnera–Munzela 0,794 (Python pisze je z kropką). Domyślnie scipy bierze rozkład t (`distribution="t"`); `distribution="normal"` daje dzwon. Przy odwróceniu kolejności argumentów miara W zmienia znak, a wartość p dwustronna zostaje.',
    },
  ],
  sql: [
    {
      title: 'Rangi w całości i w grupie (Hol, średni sprzęt, dwa buildy)',
      code: [
        'WITH sesje_hol AS (',
        '  SELECT sesja_id, build, sredni_czas_klatki_ms AS czas',
        '  FROM `projekt.stacja.sesje`',
        "  WHERE strefa = 'hol'",
        '    AND klasa_sprzetu = 1  -- 0 słaby, 1 średni, 2 mocny',
        "    AND build IN ('1.4', '1.5')",
        ')',
        'SELECT',
        '  sesja_id,',
        '  build,',
        '  czas,',
        '  RANK() OVER (ORDER BY czas) AS ranga_w_calosci,',
        '  RANK() OVER (PARTITION BY build ORDER BY czas) AS ranga_w_grupie',
        'FROM sesje_hol;',
      ].join('\n'),
      note: 'Różnica „ranga w całości − ranga w grupie” to liczba sesji drugiej grupy o mniejszym czasie, czyli wygrane sesji (bez remisów; przy remisach RANK() daje najniższą rangę, nie średnią). Test policz w Pythonie: stats.brunnermunzel.',
    },
  ],
  links: [
    { label: 'Szansa przewagi i wielkość efektu', lessonId: '7.5' },
    { label: 'Założenia testów i rzeczywisty odsetek fałszywych alarmów', lessonId: '7.11' },
    { label: 'Test permutacyjny (dwie grupy)', lessonId: '8.B1' },
    { label: 'Test t Welcha', lessonId: '8.B3' },
    { label: 'Test t Studenta', lessonId: '8.B4' },
    { label: 'Test Manna–Whitneya', lessonId: '8.B5' },
    { label: 'Czy rozrzut wzrósł? F, Levene, Brown–Forsythe', lessonId: '8.B14' },
  ],
};
