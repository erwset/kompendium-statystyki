/**
 * Lekcja 8.C5 — ściąga (część autora; szablon dopisuje świat bez efektu, założenia i odpowiednik symulacyjny).
 * Kod Python i SQL to przykłady do skopiowania; liczby w nich (gracze, daty, nazwy tabel) to dane przykładu.
 */
import type { CardSheetSpec } from '../../engine/testCard';

export const sheet: CardSheetSpec = {
  words: [
    { name: 'tabela zmian', formula: 'wiersz: stan przed (tak / nie), kolumna: stan po (tak / nie); pola: tak → tak, tak → nie, nie → tak, nie → nie', note: 'Odsetek „przed” to suma pierwszego wiersza, odsetek „po” to suma pierwszej kolumny.' },
    { name: 'pary niezgodne', formula: 'tak → nie + nie → tak', note: 'Tylko one mówią o kierunku zmiany; pary zgodne (tak → tak, nie → nie) wyglądają tak samo przy każdym buildzie.' },
    { name: 'wartość p dokładna', formula: '2 × szansa co najwyżej tylu zmian, ile wynosi mniejsza z liczb (tak → nie, nie → tak), przy rozkładzie dwumianowym (pary niezgodne; ½)', note: 'To test znaków dla par na zmianach tak/nie. Bez zmian wartość p wynosi 1.' },
    { name: 'chi-kwadrat z poprawką', formula: '(|tak → nie − nie → tak| − 1)² / (tak → nie + nie → tak), 1 stopień swobody', note: 'Przybliżenie dla kilkudziesięciu zmian i więcej; kreski | | zostawiają liczbę bez znaku; bez poprawki zamiast „− 1” jest samo |tak → nie − nie → tak|.' },
    { name: 'zmiana odsetka', formula: '(nie → tak − tak → nie) / wszyscy gracze', note: 'Wynik w punktach procentowych: razy 100. Ujemna znaczy mniej awarii po buildzie.' },
    { name: 'błąd standardowy zmiany', formula: 'pierwiastek z (tak → nie + nie → tak − (tak → nie − nie → tak)² / wszyscy gracze) / wszyscy gracze', note: 'Błąd liczony dla par; test dwóch odsetków liczy go dla dwóch różnych grup i wychodzi inaczej.' },
    { name: 'przedział zmiany', formula: 'zmiana odsetka ± 1,96 × błąd standardowy zmiany', note: 'Zasięg błędu 19 z 20.' },
    { name: 'iloraz zmian', formula: 'nie → tak / tak → nie', note: 'Mniej niż 1 znaczy, że awarie znikają częściej, niż się pojawiają.' },
  ],
  symbols: [
    { tex: '\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}', words: 'tabela zmian: a to tak → tak, b to tak → nie, c to nie → tak, d to nie → nie; wiersz to stan przed, kolumna to stan po' },
    { tex: '\\chi^2 = \\frac{(|b - c| - 1)^2}{b + c}', words: 'chi-kwadrat z poprawką: kwadrat różnicy zmian pomniejszonej o 1, podzielony przez liczbę zmian' },
    { tex: '\\Delta = \\frac{c - b}{n}', words: 'zmiana odsetka: różnica zmian nie → tak i tak → nie podzielona przez liczbę wszystkich graczy' },
  ],
  english: [
    { pl: 'test McNemara', en: "McNemar's test" },
    { pl: 'tabela zmian', en: 'paired (matched) 2 × 2 table' },
    { pl: 'pary niezgodne', en: 'discordant pairs' },
    { pl: 'pary zgodne', en: 'concordant pairs' },
    { pl: 'poprawka na ciągłość', en: 'continuity correction' },
    { pl: 'test dokładny', en: 'exact test' },
    { pl: 'iloraz zmian', en: 'ratio of discordant pairs' },
    { pl: 'test dwóch odsetków', en: 'two-proportion z-test' },
  ],
  python: [
    {
      title: 'Tabela zmian i test McNemara dokładny',
      code: [
        'import numpy as np',
        'import pandas as pd',
        'from scipy import stats',
        '',
        '# jeden wiersz = jeden gracz: (awaria w tygodniu przed, awaria w tygodniu po)',
        'pary = [(True, True)] * 30 + [(True, False)] * 38 + [(False, True)] * 18 + [(False, False)] * 314',
        "t = pd.DataFrame(pary, columns=['awaria_przed', 'awaria_po'])",
        "tab = pd.crosstab(t['awaria_przed'], t['awaria_po'])  # wiersz = przed, kolumna = po",
        'b, c = int(tab.loc[True, False]), int(tab.loc[False, True])',
        'print(b, c, round(stats.binomtest(min(b, c), b + c, 0.5).pvalue, 4))  # 38 18 0.0105',
      ].join('\n'),
      note: 'Wynik: 38 zmian tak → nie, 18 zmian nie → tak, wartość p = 0,0105. `binomtest` domyślnie liczy test dwustronny. Gracze bez zmiany stanu (30 i 314) w rachunku nie występują.',
    },
    {
      title: 'Chi-kwadrat z poprawką i zmiana odsetka z przedziałem dla par',
      code: [
        'import numpy as np',
        'from scipy import stats',
        '',
        'b, c, n = 38, 18, 400  # tak → nie, nie → tak, wszyscy gracze',
        'x = (abs(b - c) - 1) ** 2 / (b + c)  # chi-kwadrat z poprawką na ciągłość',
        'print(round(x, 2), round(stats.chi2.sf(x, 1), 4))  # 6.45 0.0111',
        'zmiana = (c - b) / n',
        'blad = np.sqrt(b + c - (b - c) ** 2 / n) / n',
        'print(round(100 * zmiana, 1), round(100 * (zmiana - 1.96 * blad), 1), round(100 * (zmiana + 1.96 * blad), 1))  # -5.0 -8.6 -1.4',
      ].join('\n'),
      note: 'Wynik: chi-kwadrat 6,45 i p = 0,0111; zmiana odsetka −5,0 punktu procentowego, przedział od −8,6 do −1,4.',
    },
    {
      title: 'Test dwóch odsetków na tych samych brzegach (zły tu, do porównania)',
      code: [
        'import numpy as np',
        'from scipy import stats',
        '',
        'przed, po, n = 68, 48, 400  # gracze z awarią w tygodniu przed i po, z n graczy',
        'wspolny = (przed + po) / (2 * n)',
        'z = (po / n - przed / n) / np.sqrt(wspolny * (1 - wspolny) * 2 / n)',
        'print(round(z, 2), round(2 * stats.norm.sf(abs(z)), 3))  # -2.01 0.045',
      ].join('\n'),
      note: 'Wynik: z = −2,01 i p = 0,045. To rachunek dla dwóch różnych grup graczy, więc dla tych samych graczy daje błędne p.',
    },
  ],
  sql: [
    {
      title: 'Tabela zmian z sesji: jeden wiersz na gracza, dwa pełne tygodnie (przykładowe daty)',
      code: [
        'WITH g AS (',
        '  SELECT',
        '    uzytkownik,',
        "    LOGICAL_OR(dzien BETWEEN '2025-03-03' AND '2025-03-09' AND IFNULL(awaria, FALSE)) AS przed,",
        "    LOGICAL_OR(dzien BETWEEN '2025-03-10' AND '2025-03-16' AND IFNULL(awaria, FALSE)) AS po,",
        "    COUNTIF(dzien BETWEEN '2025-03-03' AND '2025-03-09') > 0 AS gral_przed,",
        "    COUNTIF(dzien BETWEEN '2025-03-10' AND '2025-03-16') > 0 AS gral_po",
        '  FROM `projekt.stacja.sesje`',
        '  GROUP BY uzytkownik',
        ')',
        'SELECT',
        '  COUNTIF(przed AND po) AS tak_tak,',
        '  COUNTIF(przed AND NOT po) AS tak_nie,',
        '  COUNTIF(NOT przed AND po) AS nie_tak,',
        '  COUNTIF(NOT przed AND NOT po) AS nie_nie',
        'FROM g',
        'WHERE gral_przed AND gral_po;',
      ].join('\n'),
      note: 'Jednostką jest gracz (`uzytkownik`), nie sesja: `LOGICAL_OR` zbiera awarie wszystkich sesji gracza w danym tygodniu. Gracz bez sesji w którymś tygodniu odpada z porównania, policz takich osobno. Wartość p policz w Pythonie: `stats.binomtest(min(tak_nie, nie_tak), tak_nie + nie_tak, 0.5)`.',
    },
  ],
  links: [
    { label: 'Test znaków dla par', lessonId: '8.C3' },
    { label: 'Test dwóch odsetków', lessonId: '8.B10' },
    { label: 'Test chi-kwadrat 2×2', lessonId: '8.B11' },
    { label: 'Test dokładny Fishera', lessonId: '8.B12' },
    { label: 'Test Q Cochrana', lessonId: '8.D7' },
    { label: 'Tabele krzyżowe, odsetki, wskaźniki', lessonId: '1.12' },
    { label: 'Higiena okien czasowych', lessonId: '10.8' },
    { label: 'Pseudoreplikacja', lessonId: '12.1' },
  ],
};
