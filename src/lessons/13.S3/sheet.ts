/** Lekcja 13.S3 — ściąga: wzory słowne studium map i przepływów, Python (pandas) i SQL (BigQuery). */
import { fmtInt } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { SHUFFLES } from './model';

const PY_SHARES = `import numpy as np
import pandas as pd

rng = np.random.default_rng(7)
strefy = ['hol', 'galeria', 'warsztat', 'taras', 'tunel', 'arena']
szansa = {'przed': [.26, .25, .22, .08, .04, .15], 'po': [.26, .21, .20, .14, .04, .15]}
wiersze = []
for sesja_id in range(800):
    okres = 'przed' if sesja_id < 400 else 'po'
    for _ in range(rng.poisson(25)):
        wiersze.append((sesja_id, okres, rng.choice(strefy, p=szansa[okres]), rng.exponential(40)))
w = pd.DataFrame(wiersze, columns=['sesja_id', 'okres', 'strefa', 'czas'])

udzial = w.groupby(['okres', 'strefa']).czas.sum() / w.groupby('okres').czas.sum()
roznica = udzial['po'] - udzial['przed']
print((100 * roznica).round(1).loc[['taras', 'galeria']].tolist())

# tasowanie SESJI: etykieta okresu przypisana sesji, nie wizycie
na_sesje = w.pivot_table(index='sesja_id', columns='strefa', values='czas', aggfunc='sum', fill_value=0)
okres = w.groupby('sesja_id').okres.first().reindex(na_sesje.index).values
def roznica_tarasu(etykiety):
    po, przed = na_sesje[etykiety == 'po'].sum(), na_sesje[etykiety == 'przed'].sum()
    return po['taras'] / po.sum() - przed['taras'] / przed.sum()
obs = roznica_tarasu(okres)
tasowania = np.array([roznica_tarasu(rng.permutation(okres)) for _ in range(999)])
p = (1 + np.sum(np.abs(tasowania) >= abs(obs))) / (999 + 1)
print(round(100 * obs, 1), round(100 * np.quantile(np.abs(tasowania), 0.95), 1), p)`;

const PY_FLOWS = `import pandas as pd

# wizyty trzech sesji w kolejności wejścia; ostatnia wizyta sesji jest urwana
w = pd.DataFrame({
    'sesja_id': [1, 1, 1, 1, 2, 2, 2, 3, 3, 3, 3],
    'strefa':   ['hol', 'taras', 'hol', 'galeria', 'hol', 'tunel', 'arena', 'galeria', 'hol', 'taras', 'hol'],
    'czas':     [30, 41, 22, 60, 18, 7, 300, 52, 25, 33, 40],
})
w['nast'] = w.groupby('sesja_id').strefa.shift(-1)
w['urwana'] = w.nast.isna()
print(pd.crosstab(w.strefa, w.nast, normalize='index').round(2).loc['hol'].to_dict())`;

const PY_KM = `import numpy as np

# Kaplan–Meier ręcznie (8.I1): w każdej chwili z odejściem mnożymy przez (1 − odejścia / narażeni)
def mediana_km(czas, urwana):
    czas, odszedl = np.asarray(czas, float), ~np.asarray(urwana)
    s = 1.0
    for t in np.unique(czas[odszedl]):
        narazeni = np.sum(czas >= t)
        s *= 1 - np.sum((czas == t) & odszedl) / narazeni
        if s <= 0.5:
            return t
    return np.nan

rng = np.random.default_rng(7)
czas = 5 + rng.exponential(43, 1240).round()       # wizyty na Tarasie po buildzie (s)
urwana = rng.random(1240) < 0.04                    # 4% urwanych końcem sesji
czas[urwana] = (czas[urwana] * rng.random(urwana.sum())).round()   # znamy tylko część wizyty
print(mediana_km(czas, urwana), np.median(czas[~urwana]))`;

export const sheet: Sheet = {
  words: [
    { name: 'udział czasu strefy', formula: 'czas w strefie / czas wszystkich sesji', note: 'Sesje z listy kont testowych odfiltrowane wcześniej.' },
    { name: 'różnica udziałów', formula: 'udział po − udział przed', note: 'W punktach procentowych.' },
    { name: 'przyrost jednej strefy', formula: 'suma strat pozostałych stref − suma ich zysków', note: 'Udziały zawsze sumują się do 100%: bilans mówi, kto stracił, ale nie którędy.' },
    { name: 'odsetek przejść A → B', formula: 'przejścia A → B / wszystkie wyjścia z A' },
    { name: 'mediana pobytu', formula: 'czas, w którym krzywa Kaplana–Meiera spada do 0,5', note: 'Wizyty urwane końcem sesji zostają wśród narażonych do swojej chwili.' },
    { name: 'wartość p z tasowania', formula: '(tasowania co najmniej tak skrajne + 1) / (liczba tasowań + 1)', note: `Tasujemy całe sesje, np. ${fmtInt(SHUFFLES)} razy; przy sześciu strefach poprawka Holma.` },
    { name: 'kolejność studium', formula: 'jakość danych → normalizacja → test po sesjach → bilans → przepływy (mechanizm) → czasy pobytu → wniosek' },
  ],
  symbols: [
    { tex: 'u_s = \\frac{\\sum_i T_{i,s}}{\\sum_i T_i}', words: 'udział strefy s: suma czasu w strefie przez sumę czasu sesji; i = sesja' },
    { tex: 'p_{A\\to B} = \\frac{n_{A\\to B}}{n_{A\\to\\cdot}}', words: 'odsetek przejść: przejścia z A do B przez wszystkie wyjścia z A' },
  ],
  english: [
    { pl: 'udział czasu', en: 'time share' },
    { pl: 'mapa różnic', en: 'difference map' },
    { pl: 'tabela przejść', en: 'transition matrix' },
    { pl: 'diagram przepływów', en: 'flow (Sankey) diagram' },
    { pl: 'czas przebywania', en: 'dwell time' },
    { pl: 'ruch testowy', en: 'bot and tester traffic' },
  ],
  python: [
    { title: 'Udziały i tasowanie sesji', code: PY_SHARES, note: 'Wydruk: zmiany udziałów Tarasu +5,3 i Galerii −3,4 punktu procentowego, potem zmiana Tarasu 5,3, zasięg szumu 1,3 i wartość p 0,001 (Python pisze liczby z kropką). Dane zabawkowe: wizyty losowane niezależnie, więc szum jest węższy niż w prawdziwych sesjach.' },
    { title: 'Tabela przejść', code: PY_FLOWS, note: 'Wydruk wiersza Holu: Taras 0,5, Galeria 0,25, Tunel 0,25, Arena i Hol 0 (Python pisze liczby z kropką).' },
    { title: 'Mediana pobytu z urwanymi wizytami', code: PY_KM, note: 'Wydruk: 35,0 i 35,0 s (Python pisze liczby z kropką) — przy 4% urwanych wizyt obie mediany są blisko. Z biblioteką: lifelines.KaplanMeierFitter().fit(czas, event_observed=~urwana).median_survival_time_.' },
  ],
  sql: [
    { title: 'Udziały czasu gry przed i po (bez kont testowych)', code: "SELECT\n  s.okres,\n  w.strefa,\n  SUM(w.czas_s) / SUM(SUM(w.czas_s)) OVER (PARTITION BY s.okres) AS udzial\nFROM `projekt.stacja.wizyty` AS w\nJOIN (\n  SELECT sesja_id, IF(build = '1.7', 'po', 'przed') AS okres\n  FROM `projekt.stacja.sesje`\n  WHERE build IN ('1.6', '1.7')\n    AND uzytkownik NOT IN (SELECT uzytkownik FROM `projekt.stacja.konta_testowe`)\n) AS s USING (sesja_id)\nGROUP BY s.okres, w.strefa\nORDER BY s.okres, udzial DESC;",
      note: 'Okres z wersji zapisanej w rekordzie sesji, nie z daty wdrożenia. `wizyty`: sesja_id, strefa, wejscie (TIMESTAMP), czas_s.' },
    { title: 'Tabela przejść', code: "WITH kolejne AS (\n  SELECT\n    sesja_id,\n    strefa,\n    LEAD(strefa) OVER (PARTITION BY sesja_id ORDER BY wejscie) AS nast\n  FROM `projekt.stacja.wizyty`\n)\nSELECT\n  strefa,\n  nast,\n  COUNT(*) AS przejscia,\n  COUNT(*) / SUM(COUNT(*)) OVER (PARTITION BY strefa) AS odsetek_wyjsc\nFROM kolejne\nWHERE nast IS NOT NULL\nGROUP BY strefa, nast\nORDER BY strefa, odsetek_wyjsc DESC;",
      note: 'Ostatnia wizyta sesji nie ma następnej strefy (nast IS NULL) — to nie jest wyjście. Filtr okresu i kont testowych jak wyżej.' },
    { title: 'Wizyty na Tarasie z flagą urwania (do krzywej Kaplana–Meiera)', code: "SELECT sesja_id, czas_s, urwana\nFROM (\n  SELECT\n    sesja_id,\n    strefa,\n    czas_s,\n    LEAD(strefa) OVER (PARTITION BY sesja_id ORDER BY wejscie) IS NULL AS urwana\n  FROM `projekt.stacja.wizyty`\n)\nWHERE strefa = 'taras';",
      note: 'Flagę liczymy przed filtrem strefy: po filtrze „następna wizyta” byłaby następną wizytą na Tarasie.' },
  ],
  links: [
    { label: 'Błądzenie losowe i łańcuchy Markowa', lessonId: '2.16' },
    { label: 'Wiele porównań naraz', lessonId: '7.8' },
    { label: 'Porównanie dwóch map gęstości', lessonId: '8.H6' },
    { label: 'Krzywa Kaplana–Meiera', lessonId: '8.I1' },
    { label: 'Pseudoreplikacja', lessonId: '12.1' },
    { label: 'Mapy gęstości', lessonId: '12.2' },
    { label: 'Porównanie map przed/po', lessonId: '12.4' },
    { label: 'Przepływy między strefami', lessonId: '12.6' },
    { label: 'Jakość danych', lessonId: '12.11' },
    { label: 'Raportowanie', lessonId: '13.3' },
    { label: 'Katalog typowych błędów', lessonId: '13.4' },
  ],
};
