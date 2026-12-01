import type { Sheet } from '../../engine/types';

const PY_TABLE = `import pandas as pd
from scipy import stats

# tabela z Warsztatu: 30 sesji z mapą (10 ukończyło), 60 bez mapy (30 ukończyło)
df = pd.DataFrame({
    "mapa":      [True] * 30 + [False] * 60,
    "ukonczone": [True] * 10 + [False] * 20 + [True] * 30 + [False] * 30,
})
print(pd.crosstab(df.mapa, df.ukonczone, normalize="index").round(3))

res = stats.fisher_exact([[10, 20], [30, 30]])
print(round(res.pvalue, 3))`;

const PY_STRATA = `import pandas as pd

# świat C: staż napędza i mapę, i ukończenie
wiersze = [("nowy", True, 18, 3), ("nowy", False, 12, 2), ("weteran", True, 12, 7), ("weteran", False, 48, 28)]
df = pd.DataFrame([
    {"staz": s, "mapa": m, "ukonczone": i < k}
    for s, m, n, k in wiersze for i in range(n)
])
print(df.groupby(["staz", "mapa"]).ukonczone.mean().unstack().round(3))
print(df.groupby("mapa").ukonczone.mean().round(3))`;

const PY_ORDER = `import pandas as pd

# zdarzenia: sesja_id, typ ('mapa' / 'utkniecie'), czas w minutach od startu
ev = pd.DataFrame({
    "sesja_id": [1, 1, 2, 2, 3, 3],
    "typ":      ["utkniecie", "mapa", "utkniecie", "mapa", "mapa", "utkniecie"],
    "czas":     [4.0, 9.5, 2.0, 7.0, 1.0, 6.0],
})
t = ev.pivot_table(index="sesja_id", columns="typ", values="czas", aggfunc="min")
print(round((t["mapa"] > t["utkniecie"]).mean(), 3))`;

export const sheet: Sheet = {
  words: [
    { name: 'odsetek w grupie', formula: 'sesje z wynikiem w grupie / sesje w grupie', note: 'z mapą: 10 / 30 = 33,3%' },
    { name: 'różnica odsetków', formula: 'odsetek z cechą − odsetek bez cechy', note: '33,3% − 50,0% = −16,7 punktu procentowego' },
    { name: 'odsetek w danych razem', formula: 'suma sesji z wynikiem we wszystkich warstwach / suma sesji we wszystkich warstwach', note: 'to średnia ważona odsetków warstw (lekcja 1.13): świat C, z mapą (3 + 7) / (18 + 12) = 10 / 30' },
    { name: 'przyczyna — sprawdzian', formula: 'eksperyment: cecha przydzielona losowo' },
    { name: 'odwrócona przyczyna — sprawdzian', formula: 'kolejność zdarzeń w czasie' },
    { name: 'wspólna przyczyna — sprawdzian', formula: 'rozbicie na podejrzaną cechę (warstwy)' },
    { name: 'selekcja — sprawdzian', formula: 'porównanie zbioru z całością i opis drogi danych do tabeli' },
    { name: 'przypadek — sprawdzian', formula: 'liczebność, wartość p, powtórzenie na innych dniach' },
  ],
  symbols: [
    { tex: 'P(Y=1 \\mid X=1) \\ne P(Y=1 \\mid X=0)', words: 'szansa wyniku przy cesze różni się od szansy bez cechy — to tylko zależność, nie przyczyna' },
    { tex: 'X \\to Y', words: 'strzałka = wpływ: cecha wpływa na wynik (przyczyna)' },
    { tex: 'Y \\to X', words: 'wynik wpływa na cechę (odwrócona przyczyna)' },
    { tex: 'X \\leftarrow Z \\to Y', words: 'trzecia cecha wpływa na obie (wspólna przyczyna)' },
    { tex: 'X \\to S \\leftarrow Y', words: 'filtr S zależy od obu cech (selekcja)' },
  ],
  english: [
    { pl: 'związek przyczynowy', en: 'causal relationship' },
    { pl: 'odwrócona przyczyna', en: 'reverse causation' },
    { pl: 'wspólna przyczyna', en: 'common cause (confounding)' },
    { pl: 'selekcja', en: 'selection bias' },
    { pl: 'przypadek', en: 'chance' },
    { pl: 'zależność', en: 'association' },
  ],
  python: [
    { title: 'Odsetki w wierszach i test Fishera', code: PY_TABLE, note: 'Wydruk: z mapą 0,333 ukończonych, bez mapy 0,500; wartość p = 0,178.' },
    { title: 'Warstwy: odsetki w pasach stażu', code: PY_STRATA, note: 'Wydruk: nowi 0,167 i 0,167, weterani 0,583 i 0,583; razem 0,333 z mapą i 0,500 bez.' },
    { title: 'Kolejność zdarzeń: mapa po utknięciu?', code: PY_ORDER, note: 'Wydruk: 0,667 — w dwóch sesjach z trzech mapa przyszła po utknięciu.' },
  ],
  sql: [
    {
      title: 'Odsetek ukończeń z mapą i bez',
      code: "-- otworzyl_mape, ukonczyl_zadanie (BOOL): kolumny dodane do tabeli sesji na potrzeby analizy\nSELECT otworzyl_mape,\n       COUNT(DISTINCT sesja_id) AS sesje,\n       COUNTIF(ukonczyl_zadanie) / COUNT(*) AS odsetek\nFROM `projekt.stacja.sesje`\nWHERE strefa = 'warsztat' AND dzien = '2026-03-02'\nGROUP BY otworzyl_mape;",
    },
    {
      title: 'Warstwy: odsetki w pasach stażu',
      code: "SELECT staz, otworzyl_mape,\n       COUNTIF(ukonczyl_zadanie) / COUNT(*) AS odsetek\nFROM `projekt.stacja.sesje`\nWHERE strefa = 'warsztat'\nGROUP BY staz, otworzyl_mape\nORDER BY staz, otworzyl_mape;",
    },
    {
      title: 'Kolejność zdarzeń: czy mapa przed utknięciem',
      code: "SELECT sesja_id,\n       MIN(IF(typ = 'mapa', czas, NULL)) < MIN(IF(typ = 'utkniecie', czas, NULL)) AS mapa_przed\nFROM `projekt.stacja.zdarzenia`\nGROUP BY sesja_id;",
      note: 'Sesje bez jednego z dwóch zdarzeń dają NULL. Porównanie z całością: ta sama agregacja na pełnej tabeli serwera i na tabeli z pełnymi logami.',
    },
  ],
  links: [
    { label: 'Paradoks Simpsona', lessonId: '1.14' },
    { label: 'Niezależność i szansa warunkowa', lessonId: '2.4' },
    { label: 'Paradoksy (Berkson)', lessonId: '2.15' },
    { label: 'Obciążenia doboru', lessonId: '5.12' },
    { label: 'Wartość p — czym jest, a czym nie', lessonId: '7.2' },
    { label: 'Świat, którego nie widać', lessonId: '11.2' },
    { label: 'Dlaczego losowanie działa', lessonId: '11.3' },
    { label: 'Diagramy przyczynowe', lessonId: '11.5' },
  ],
};
