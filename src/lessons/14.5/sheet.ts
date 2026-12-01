import type { Sheet } from '../../engine/types';

const PY = `import numpy as np

rng = np.random.default_rng(21)
n = 1000
slaby = rng.random(n) < 0.3                         # 30% sesji ze słabym sprzętem
czas = np.where(slaby, rng.normal(30, 8, n), rng.normal(15, 4, n))
prawda = czas.mean()

brak = rng.random(n) < np.where(slaby, 0.4, 0.1)    # szansa braku zależy od sprzętu
y = np.where(brak, np.nan, czas)
widoczne = ~brak


def przedzial(x):                                   # średnia ± 1,96 × błąd standardowy
    blad = x.std(ddof=1) / np.sqrt(len(x))
    return x.mean() - 1.96 * blad, x.mean() + 1.96 * blad


# 1. wstawienie średniej
y_sr = np.where(brak, np.nanmean(y), y)
# 2. wstawienie z modelu: średnia grupy sprzętu
sr_grupy = {g: y[widoczne & (slaby == g)].mean() for g in (False, True)}
y_mod = np.where(brak, np.where(slaby, sr_grupy[True], sr_grupy[False]), y)

# 3. wielokrotne uzupełnianie: losujemy parametry modelu, potem wartość = przewidywanie + losowa reszta
m = 20
wyniki, rozrzuty = [], []
for _ in range(m):
    pelne = y.copy()
    for g in (False, True):
        x = y[widoczne & (slaby == g)]
        sigma2 = (len(x) - 1) * x.var(ddof=1) / rng.chisquare(len(x) - 1)
        mu = rng.normal(x.mean(), np.sqrt(sigma2 / len(x)))
        dziury = brak & (slaby == g)
        pelne[dziury] = rng.normal(mu, np.sqrt(sigma2), dziury.sum())
    wyniki.append(pelne.mean())
    rozrzuty.append(pelne.var(ddof=1) / n)           # kwadrat błędu standardowego w wersji

Q = np.mean(wyniki)                                  # wynik = średnia wyników wersji
U = np.mean(rozrzuty)                                # rozrzut w wersji
B = np.var(wyniki, ddof=1)                           # rozrzut między wersjami
T = U + (1 + 1 / m) * B                              # niepewność łączna
dol, gora = Q - 1.96 * np.sqrt(T), Q + 1.96 * np.sqrt(T)

# 4. wagi: waga = 1 / szansa, że wartość jest widoczna
szansa = np.where(slaby, widoczne[slaby].mean(), widoczne[~slaby].mean())
srednia_wazona = np.average(y[widoczne], weights=1 / szansa[widoczne])

print(f"prawda {prawda:.2f}")
for nazwa, x in [("pełne wiersze", y[widoczne]), ("średnia", y_sr), ("model", y_mod)]:
    lo, hi = przedzial(x)
    print(f"{nazwa}: {x.mean():.2f} [{lo:.2f}; {hi:.2f}]")
print(f"wielokrotne: {Q:.2f} [{dol:.2f}; {gora:.2f}], U = {U:.4f}, B = {B:.4f}, T = {T:.4f}")
print(f"wagi: {srednia_wazona:.2f}")`;

const SQL_WEIGHTS = `WITH s AS (
  SELECT
    klasa_sprzetu,  -- 0 słaby, 1 średni, 2 mocny
    COUNTIF(sredni_czas_klatki_ms IS NOT NULL) / COUNT(*) AS szansa_obs
  FROM \`projekt.stacja.sesje\`
  GROUP BY klasa_sprzetu
)
SELECT
  SUM(t.sredni_czas_klatki_ms / s.szansa_obs) / SUM(1 / s.szansa_obs) AS srednia_wazona
FROM \`projekt.stacja.sesje\` AS t
JOIN s USING (klasa_sprzetu)
WHERE t.sredni_czas_klatki_ms IS NOT NULL;`;

const SQL_SHIFT = `WITH s AS (
  SELECT
    klasa_sprzetu,
    COUNTIF(sredni_czas_klatki_ms IS NOT NULL) / COUNT(*) AS szansa_obs
  FROM \`projekt.stacja.sesje\`
  GROUP BY klasa_sprzetu
),
w AS (
  SELECT SUM(t.sredni_czas_klatki_ms / s.szansa_obs) / SUM(1 / s.szansa_obs) AS srednia_wazona
  FROM \`projekt.stacja.sesje\` AS t
  JOIN s USING (klasa_sprzetu)
  WHERE t.sredni_czas_klatki_ms IS NOT NULL
),
b AS (
  SELECT COUNTIF(sredni_czas_klatki_ms IS NULL) / COUNT(*) AS udzial_brakow
  FROM \`projekt.stacja.sesje\`
)
SELECT
  przesuniecie_ms,
  w.srednia_wazona + b.udzial_brakow * przesuniecie_ms AS srednia_po_przesunieciu
FROM w, b, UNNEST([0, 5, 10]) AS przesuniecie_ms
ORDER BY przesuniecie_ms;`;

export const sheet: Sheet = {
  words: [
    { name: 'wstawienie średniej', formula: 'w miejsce każdego braku średnia z widocznych sesji', note: 'Średnia bez zmian, rozrzut w dół, przedział za wąski.' },
    { name: 'wstawienie z modelu', formula: 'w miejsce każdego braku przewidywanie z widocznych kolumn (na przykład średnia grupy sprzętu)', note: 'Dobry środek, przedział nadal za wąski.' },
    { name: 'wielokrotne uzupełnianie', formula: 'm wersji danych, w każdej w miejsce braku przewidywanie z modelu + losowa reszta (parametry modelu też losowane)' },
    { name: 'wynik łączny', formula: 'średnia wyników z m wersji' },
    { name: 'niepewność łączna', formula: 'średni rozrzut w wersji + (1 + 1 / m) × rozrzut między wersjami', note: 'Rozrzut w wersji to błąd standardowy do kwadratu; rozrzut między wersjami liczymy przez (liczba wersji − 1).' },
    { name: 'waga', formula: '1 / szansa, że wartość jest widoczna' },
    { name: 'średnia ważona', formula: 'suma (waga × wartość) / suma wag' },
    { name: 'średnia po przesunięciu', formula: 'średnia + (braki / wszystkie sesje) × przesunięcie brakujących', note: 'Analiza wrażliwości: przesunięcie to założenie, nie wynik z danych.' },
  ],
  symbols: [
    { tex: '\\bar Q = \\frac{1}{m} \\sum_{j=1}^{m} Q_j', words: 'wynik łączny: średnia z wyników Q_j policzonych w m wersjach danych' },
    { tex: '\\bar U = \\frac{1}{m} \\sum_{j=1}^{m} U_j', words: 'średni rozrzut w wersji: średnia z kwadratów błędów standardowych U_j' },
    { tex: 'B = \\frac{1}{m - 1} \\sum_{j=1}^{m} (Q_j - \\bar Q)^2', words: 'rozrzut między wersjami: rozrzut wyników wokół wyniku łącznego, przez (m − 1)' },
    { tex: 'T = \\bar U + \\left(1 + \\frac{1}{m}\\right) B', words: 'niepewność łączna: rozrzut w wersji plus powiększony rozrzut między wersjami' },
  ],
  english: [
    { pl: 'uzupełnianie braków', en: 'imputation' },
    { pl: 'wstawienie średniej', en: 'mean imputation' },
    { pl: 'wstawienie z modelu', en: 'regression imputation' },
    { pl: 'wielokrotne uzupełnianie', en: 'multiple imputation (MICE)' },
    { pl: 'reguły Rubina', en: "Rubin's rules" },
    { pl: 'waga odwrotności szansy obserwacji', en: 'inverse probability weighting (IPW)' },
    { pl: 'analiza wrażliwości na braki', en: 'delta-adjusted sensitivity analysis' },
  ],
  python: [{
    title: 'Cztery sposoby na braki: średnia, model, wielokrotne uzupełnianie z regułami Rubina, wagi',
    code: PY,
    note: 'Wydruk: prawda 19,50; pełne wiersze 18,43 [17,86; 19,00]; średnia 18,43 [17,97; 18,89]; model 19,55 [19,02; 20,07]; wielokrotne 19,55 [18,98; 20,13] przy rozrzucie w wersji 0,0799 i między wersjami 0,0068; wagi 19,55. Tu rozrzut reszty liczymy osobno dla każdej grupy sprzętu; w lekcji jest wspólny. Oba warianty to wielokrotne uzupełnianie, ale tu tylko wariant z osobnym rozrzutem dotrzymuje obietnicy 95% (wspólny daje ok. 93–94 trafień na 100, bo słabe sesje, w których brakuje najwięcej, są rozrzucone bardziej). W praktyce wielokrotne uzupełnianie robią gotowe pakiety (scikit-learn: IterativeImputer z sample_posterior=True, statsmodels: MICE).',
  }],
  sql: [
    { title: 'Średnia ważona odwrotnością szansy obserwacji', code: SQL_WEIGHTS, note: 'Szansa obserwacji to odsetek widocznych w grupie sprzętu. Wielokrotne uzupełnianie robimy w Pythonie, nie w SQL.' },
    { title: 'Średnia po przesunięciu brakujących o 0, 5 i 10 ms', code: SQL_SHIFT, note: 'Przesunięcie przesuwa średnią o udział braków razy przesunięcie. Pokaż wynik dla kilku wartości, nie dla jednej.' },
  ],
  links: [
    { label: 'Nierówne szanse i wagi', lessonId: '5.9' },
    { label: 'Przedział ufności — co znaczy', lessonId: '6.5' },
    { label: 'Zmienne kategoryczne i interakcje', lessonId: '9.6' },
    { label: 'Sprawdziany wiarygodności', lessonId: '11.14' },
    { label: 'Dlaczego brakuje danych', lessonId: '14.4' },
  ],
};
