/**
 * Lekcja 8.I3 — ściąga. Python: lifelines (wymaga biblioteki; nie uruchamiane w tym środowisku) i przeliczenia w numpy
 * (uruchomione; wydruk w `note` liczony z tych samych liczb). SQL: przygotowanie tabeli do modelu (BigQuery ML nie ma modelu Coxa).
 */
import type { Sheet } from '../../engine/types';
import { TASK_HR, TASK_SURVIVAL, defaultTable } from './model';

const T = defaultTable();
const py = (x: number, d = 2): string => String(Number(x.toFixed(d)));
const strongLeft = 1 - TASK_SURVIVAL;
const weakSurvival = TASK_SURVIVAL ** TASK_HR;
const num = (x: number): string => String(x);

export const sheet: Sheet = {
  words: [
    { name: 'ryzyko gracza w dniu t', formula: 'ryzyko bazowe dnia t × e do potęgi (współczynnik 1 × cecha 1 + współczynnik 2 × cecha 2 + …)', note: 't to numer dnia od dołączenia. Cecha to 1 (gracz ją ma) albo 0 (nie ma). Program szuka współczynników, przy których zaobserwowana kolejność odejść jest najbardziej prawdopodobna.' },
    { name: 'iloraz ryzyk', formula: 'e do potęgi współczynnik', note: 'Ile razy większe jest ryzyko w każdym dniu, gdy cecha jest obecna, a pozostałe cechy stoją. Poniżej 1 — ryzyko mniejsze, 1 — brak wpływu.' },
    { name: 'przedział ilorazu', formula: 'e do potęgi (współczynnik ∓ 1,96 × błąd standardowy współczynnika)', note: 'Minus daje dolny koniec, plus — górny; przedział 95%. Przedział bez 1 oznacza, że wpływ cechy nie mieści się w szumie.' },
    { name: 'przetrwanie grupy', formula: 'przetrwanie grupy odniesienia do potęgi iloraz ryzyk', note: 'Tylko przy proporcjonalnych ryzykach. Odsetek odeszłych = 1 − przetrwanie, więc stosunek odsetków odeszłych nie równa się ilorazowi ryzyk.' },
  ],
  symbols: [
    { tex: 'h(t \\mid x) = h_0(t) \\cdot \\exp(\\beta_1 x_1 + \\beta_2 x_2)', words: 'h — ryzyko chwilowe gracza w dniu t; h_0 — ryzyko bazowe; x — cechy (0 albo 1); β — współczynniki; exp(a) to e do potęgi a' },
    { tex: 'HR = e^{\\beta}', words: 'HR — iloraz ryzyk (hazard ratio); β — współczynnik z tabeli; e ≈ 2,718' },
    { tex: 'S_{\\text{grupa}}(t) = S_0(t)^{HR}', words: 'S — odsetek przetrwałych w dniu t; S_0 — grupy odniesienia; HR — iloraz ryzyk' },
  ],
  english: [
    { pl: 'model Coxa', en: 'Cox proportional hazards model' },
    { pl: 'iloraz ryzyk', en: 'hazard ratio' },
    { pl: 'ryzyko bazowe', en: 'baseline hazard' },
    { pl: 'współczynnik', en: 'coefficient' },
    { pl: 'proporcjonalne ryzyka', en: 'proportional hazards' },
  ],
  python: [
    {
      title: 'Model Coxa w lifelines (kolumna exp(coef) to iloraz ryzyk)',
      code: [
        'from lifelines import CoxPHFitter',
        '',
        '# df: jeden wiersz na gracza; dni = czas obserwacji, odszedl = 1 (odszedł) albo 0 (urwana obserwacja),',
        '# slaby i build16 = 0 / 1',
        "cph = CoxPHFitter().fit(df[['dni', 'odszedl', 'slaby', 'build16']], duration_col='dni', event_col='odszedl')",
        'cph.print_summary()          # coef, exp(coef) = iloraz ryzyk, przedział exp(coef), p',
        'cph.check_assumptions(df)    # kontrola proporcjonalnych ryzyk',
        '',
        '# bez lifelines: statsmodels',
        '# from statsmodels.duration.hazard_regression import PHReg',
        "# PHReg(df['dni'], df[['slaby', 'build16']], status=df['odszedl']).fit().summary()",
      ].join('\n'),
      note: 'Tabela pokazuje współczynnik, iloraz ryzyk `exp(coef)`, jego przedział i p dla każdej cechy. W obu bibliotekach wynik to ten sam model co w lekcji (remisy mogą się różnić w ostatnich miejscach). Biblioteki nie uruchamiano w tym środowisku.',
    },
    {
      title: 'Od współczynnika do ilorazu, przedziału i odsetków (numpy)',
      code: [
        'import numpy as np',
        '',
        '# współczynnik i błąd standardowy z tabeli modelu (cecha: build 1.6)',
        `wsp, blad = ${num(T.build.coef)}, ${num(T.build.se)}`,
        'iloraz = np.exp(wsp)',
        'dolny, gorny = np.exp(wsp - 1.96 * blad), np.exp(wsp + 1.96 * blad)',
        'print(round(iloraz, 2), round(dolny, 2), round(gorny, 2))   # iloraz i przedział 95%',
        '',
        '# od ilorazu do odsetków (proporcjonalne ryzyka)',
        `mocny = ${num(TASK_SURVIVAL)}              # zostaje po 7 dniach przy mocniejszym sprzęcie`,
        `iloraz_sprzetu = ${num(TASK_HR)}`,
        'slaby = mocny ** iloraz_sprzetu',
        'print(round(slaby, 2), round((1 - slaby) / (1 - mocny), 2))  # zostaje na słabym; stosunek odsetków odeszłych',
      ].join('\n'),
      note: `Wydruk: \`${py(Math.exp(T.build.coef))} ${py(T.build.lower)} ${py(T.build.upper)}\` i \`${py(weakSurvival)} ${py((1 - weakSurvival) / strongLeft)}\`. Pierwszy wiersz to wiersz „build 1.6” z tabeli lekcji, drugi — zadanie 1: iloraz ${num(TASK_HR)} daje stosunek odsetków odeszłych \`${py((1 - weakSurvival) / strongLeft)}\`, nie ${num(TASK_HR)}.`,
    },
  ],
  sql: [
    {
      title: 'Tabela dla modelu: jeden wiersz na gracza',
      code: [
        'WITH g AS (',
        '  SELECT uzytkownik,',
        '         MIN(dzien) AS start,',
        '         MAX(dzien) AS ostatni,',
        '         ARRAY_AGG(build ORDER BY czas_startu LIMIT 1)[OFFSET(0)] AS build,',
        '         ARRAY_AGG(klasa_sprzetu ORDER BY czas_startu LIMIT 1)[OFFSET(0)] AS klasa   -- 0 słaby, 1 średni, 2 mocny',
        '  FROM `projekt.stacja.sesje`',
        '  GROUP BY uzytkownik',
        ')',
        '-- 7 dni bez powrotu przed eksportem = odejście, inaczej obserwacja urwana; urwanego też liczymy do ostatniej sesji (jak w 8.I1 i 8.I2): o dniach po niej nic nie wiemy',
        'SELECT uzytkownik,',
        '       DATE_DIFF(ostatni, start, DAY) AS dni,',
        "       CAST(ostatni < DATE_SUB(DATE '2026-11-18', INTERVAL 7 DAY) AS INT64) AS odszedl,",
        '       CAST(klasa = 0 AS INT64) AS slaby,',
        "       CAST(build = '1.6' AS INT64) AS build16",
        'FROM g',
        "WHERE build IN ('1.5', '1.6');",
      ].join('\n'),
      note: 'Gracz to `uzytkownik`, nie sesja; build i klasa sprzętu z pierwszej sesji gracza. Model dopasuj w Pythonie (lifelines): BigQuery ML nie ma modelu Coxa. Wynik zapisz do tabeli albo pobierz do pandas.',
    },
  ],
  links: [
    { label: 'Krzywa Kaplana–Meiera', lessonId: '8.I1' },
    { label: 'Test log-rank', lessonId: '8.I2' },
    { label: 'Efekt składu i warstwy', lessonId: '1.14' },
    { label: 'Ryzyko względne', lessonId: '7.5' },
    { label: 'Ryzyko chwilowe i krzywa przetrwania', lessonId: '3.14' },
    { label: 'Regresja: „przy pozostałych stałych”', lessonId: '9.4' },
    { label: 'Porównania przed/po w kohortach', lessonId: '11.11' },
  ],
};
