/** Lekcja 12.1 — ściąga. */
import type { Sheet } from '../../engine/types';

const PY_TEST = `import numpy as np
import pandas as pd
from scipy import stats

rng = np.random.default_rng(11)
gracze, sesji, probek = 200, 5, 1000
sprzet = np.repeat(['slaby', 'mocny'], gracze // 2)
p_gracza = rng.beta(3.6, 5.4, gracze)                     # korelacja w graczu 0,10
p_sesji = rng.beta(4 * np.repeat(p_gracza, sesji), 4 * (1 - np.repeat(p_gracza, sesji)))  # dodatkowo 0,20
w_arenie = rng.random((gracze * sesji, probek)) < p_sesji[:, None]
df = pd.DataFrame({
    'gracz_id': np.repeat(np.arange(gracze), sesji * probek),
    'sprzet': np.repeat(sprzet, sesji * probek),
    'w_arenie': w_arenie.ravel().astype(int),
})

# źle: każda próbka jako osobna obserwacja
x = df.groupby('sprzet').w_arenie.agg(['sum', 'count'])
udzial = x['sum'] / x['count']
wspolny = x['sum'].sum() / x['count'].sum()
blad = np.sqrt(wspolny * (1 - wspolny) * (1 / x['count']).sum())
z = (udzial['mocny'] - udzial['slaby']) / blad
p = 2 * stats.norm.sf(abs(z))
print(f'próbki: z = {z:.1f}, p = {p:.1e}')

# dobrze: jedna liczba na gracza, test na 200 liczbach
g = df.groupby(['gracz_id', 'sprzet']).w_arenie.mean().reset_index()
t = stats.ttest_ind(g[g.sprzet == 'mocny'].w_arenie, g[g.sprzet == 'slaby'].w_arenie, equal_var=False)
print(f'gracze: t = {t.statistic:.2f}, p = {t.pvalue:.2f}')

# przedział z bootstrapu po graczach (6.9): losujemy całych graczy ze zwracaniem
mocny = g[g.sprzet == 'mocny'].w_arenie.to_numpy()
slaby = g[g.sprzet == 'slaby'].w_arenie.to_numpy()
roznice = [rng.choice(mocny, mocny.size).mean() - rng.choice(slaby, slaby.size).mean() for _ in range(2000)]
print(np.round(100 * np.percentile(roznice, [2.5, 97.5]), 1))`;

const PY_DEFF = `def efekt_schematu(probek_w_sesji, sesji_gracza, kor_w_sesji, kor_w_graczu):
    return 1 + (probek_w_sesji - 1) * kor_w_sesji + (sesji_gracza - 1) * probek_w_sesji * kor_w_graczu

deff = efekt_schematu(1000, 5, 0.28, 0.10)
print(round(deff, 1), round(500_000 / deff, 1))
deff_gesciej = efekt_schematu(10_000, 5, 0.28, 0.10)
print(round(deff_gesciej, 1), round(5_000_000 / deff_gesciej, 1))`;

const SQL_GRACZE = `-- jedna liczba na gracza: udział jego próbek w Arenie
WITH g AS (
  SELECT
    s.uzytkownik,
    ANY_VALUE(s.klasa_sprzetu) AS klasa_sprzetu,  -- 0 słaby, 1 średni, 2 mocny
    AVG(IF(p.strefa = 'arena', 1, 0)) AS udzial
  FROM \`projekt.stacja.probki_pozycji\` AS p
  JOIN \`projekt.stacja.sesje\` AS s USING (sesja_id)
  WHERE s.klasa_sprzetu IN (0, 2)
  GROUP BY s.uzytkownik
)
SELECT
  klasa_sprzetu,
  COUNT(*) AS gracze,
  AVG(udzial) AS srednia,
  STDDEV_SAMP(udzial) / SQRT(COUNT(*)) AS blad
FROM g
GROUP BY klasa_sprzetu;`;

const SQL_NAIWNIE = `-- dla porównania (źle): błąd z liczby próbek, jakby każda była niezależna
SELECT
  s.klasa_sprzetu,
  COUNT(*) AS probki,
  AVG(IF(p.strefa = 'arena', 1, 0)) AS udzial,
  SQRT(AVG(IF(p.strefa = 'arena', 1, 0)) * (1 - AVG(IF(p.strefa = 'arena', 1, 0))) / COUNT(*)) AS blad_naiwny
FROM \`projekt.stacja.probki_pozycji\` AS p
JOIN \`projekt.stacja.sesje\` AS s USING (sesja_id)
WHERE s.klasa_sprzetu IN (0, 2)
GROUP BY s.klasa_sprzetu;`;

export const sheet: Sheet = {
  words: [
    { name: 'efekt schematu (dwa piętra)', formula: '1 + (próbek w sesji − 1) × korelacja w sesji + (sesji gracza − 1) × próbek w sesji × korelacja w graczu' },
    { name: 'korelacja w sesji', formula: 'korelacja w graczu + (1 − korelacja w graczu) × dodatkowa korelacja sesji' },
    { name: 'efektywna liczebność', formula: 'liczba próbek / efekt schematu' },
    { name: 'wartość gracza', formula: 'suma jego próbek z cechą / wszystkie jego próbki', note: 'Test i przedział liczymy na wartościach graczy, nie na próbkach.' },
    { name: 'błąd różnicy grup', formula: '√(wariancja wartości graczy w grupie A / graczy w A + wariancja wartości graczy w grupie B / graczy w B)', note: 'Wariancja liczona przez (liczba graczy − 1).' },
  ],
  symbols: [
    { tex: '\\mathrm{deff} = 1 + (m - 1)\\rho_s + (k - 1)\\, m\\, \\rho_u', words: 'efekt schematu: m — próbek w sesji, k — sesji gracza, ρ_s („rho s”) — korelacja w sesji, ρ_u („rho u”) — korelacja w graczu' },
    { tex: 'n_{\\mathrm{eff}} = n / \\mathrm{deff}', words: 'efektywna liczebność = liczba próbek n podzielona przez efekt schematu' },
  ],
  english: [
    { pl: 'pseudoreplikacja', en: 'pseudoreplication' },
    { pl: 'dane zagnieżdżone', en: 'nested (hierarchical) data' },
    { pl: 'jednostka analizy', en: 'unit of analysis' },
    { pl: 'efektywna liczebność', en: 'effective sample size' },
    { pl: 'efekt schematu', en: 'design effect' },
    { pl: 'korelacja wewnątrzgrupowa', en: 'intraclass correlation (ICC)' },
  ],
  python: [
    { title: 'Test po próbkach kontra test po graczach', code: PY_TEST, note: 'Wydruk (po polsku): na próbkach z ≈ 7,4 i p ≈ 1,3 · 10⁻¹³; na graczach t ≈ 0,29 i p ≈ 0,77; przedział z bootstrapu od −4,0 do 5,7 punktu procentowego. Te same dane — próbki krzyczą, gracze nie.' },
    { title: 'Efekt schematu na dwóch piętrach', code: PY_DEFF, note: 'Wydruk (po polsku): efekt schematu 680,7 i efektywna liczebność 734,5; przy dziesięć razy gęstszym zapisie 6 800,7 i 735,2 — efektywna liczebność prawie się nie zmienia.' },
  ],
  sql: [
    { title: 'Udział w Arenie po graczach (BigQuery)', code: SQL_GRACZE, note: 'Błąd liczony z graczy (COUNT(*) w g to liczba graczy), nie z liczby wierszy tabeli próbek. AVG po próbkach gracza = średnia z jego sesji, gdy sesje są równej długości.' },
    { title: 'Dla porównania: błąd naiwny', code: SQL_NAIWNIE, note: 'Tak liczy błąd zapytanie, które nie wie o graczach i sesjach — wynik jest kilkadziesiąt razy za mały.' },
  ],
  links: [
    { label: 'Co jest jednym wierszem', lessonId: '0.3' },
    { label: 'Próbkowanie grupowe i efekt schematu', lessonId: '5.8' },
    { label: 'Bootstrap dla danych zależnych', lessonId: '6.9' },
    { label: 'Test permutacyjny', lessonId: '7.1' },
    { label: 'Planowanie: moc i liczebność', lessonId: '7.7' },
    { label: 'Modele wielopoziomowe', lessonId: '9.11' },
    { label: 'Autokorelacja', lessonId: '10.2' },
    { label: 'Naiwny test przed/po', lessonId: '11.6' },
    { label: 'Niepewność mapy', lessonId: '12.3' },
  ],
};
