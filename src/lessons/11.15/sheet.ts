import type { Sheet } from '../../engine/types';

const PY_N = `from math import ceil

rozrzut, efekt, sesje_dzien = 4.0, 0.3, 600
mnoznik = 1.96 + 0.84            # test dwustronny 5% + moc 80%
for odsetek in [0.5, 0.1, 0.05, 0.01]:
    n = (mnoznik * rozrzut / efekt) ** 2 * (1 / odsetek + 1 / (1 - odsetek))
    dni = n / sesje_dzien
    print(f"{odsetek:.0%}: {n:,.0f} sesji, {dni:.1f} dnia, pełne tygodnie: {ceil(dni / 7)}")`;

const PY_SRM = `from scipy import stats

n_wstrzymani, n_reszta = 812, 7588          # GRACZE w grupach po tygodniu A/A
N = n_wstrzymani + n_reszta
wynik = stats.chisquare([n_wstrzymani, n_reszta], f_exp=[0.1 * N, 0.9 * N])
print(f"udział wstrzymanych {n_wstrzymani / N:.3f}, p = {wynik.pvalue:.3f}")`;

const PY_SWITCH = `import numpy as np
from scipy import stats

rng = np.random.default_rng(2026)
dni_wl = np.sort(rng.permutation(28)[:14])   # numery dni (0 = poniedziałek) z nowym oświetleniem
print(dni_wl)

rozrzut_dnia = np.sqrt(0.5**2 + 4**2 / 600)   # szum dnia i szum średniej z 600 sesji
blad = rozrzut_dnia * np.sqrt(1 / 14 + 1 / 14)
polowa = stats.t.ppf(0.975, 26) * blad
print(f"rozrzut średniej dnia {rozrzut_dnia:.2f}, błąd {blad:.2f}, przedział ± {polowa:.2f} ms")`;

const SQL_ASSIGN = `-- przydział skrótem identyfikatora gracza z solą (nazwa testu); 10% do grupy wstrzymanej
SELECT
  uzytkownik,
  IF(MOD(ABS(FARM_FINGERPRINT(CONCAT('oswietlenie-arena-v1:', uzytkownik))), 100) < 10,
     'wstrzymana', 'nowe') AS grupa
FROM (SELECT DISTINCT uzytkownik FROM \`projekt.stacja.sesje\` WHERE strefa = 'arena');`;

const SQL_SRM = `-- kontrola proporcji grup: gracze i sesje w każdej grupie
WITH przydzial AS (
  SELECT DISTINCT
    uzytkownik,
    IF(MOD(ABS(FARM_FINGERPRINT(CONCAT('oswietlenie-arena-v1:', uzytkownik))), 100) < 10,
       'wstrzymana', 'nowe') AS grupa
  FROM \`projekt.stacja.sesje\`
  WHERE strefa = 'arena'
)
SELECT
  p.grupa,
  COUNT(DISTINCT s.uzytkownik) AS gracze,
  COUNT(DISTINCT s.sesja_id) AS sesje
FROM \`projekt.stacja.sesje\` AS s
JOIN przydzial AS p USING (uzytkownik)
WHERE s.strefa = 'arena'
  AND s.dzien BETWEEN '2026-03-02' AND '2026-03-08'   -- tydzień A/A, od poniedziałku
GROUP BY p.grupa;`;

const SQL_STEPPED = `-- wdrożenie schodkowe: tabela harmonogram_serwerow (serwer, tydzien_wlaczenia) złączona z sesjami
SELECT
  s.serwer,
  DATE_TRUNC(s.dzien, WEEK(MONDAY)) AS tydzien,
  DATE_TRUNC(s.dzien, WEEK(MONDAY)) >= h.tydzien_wlaczenia AS nowe_oswietlenie,
  AVG(s.sredni_czas_klatki_ms) AS czas_klatki_ms,
  COUNT(DISTINCT s.sesja_id) AS sesje
FROM \`projekt.stacja.sesje\` AS s
JOIN \`projekt.stacja.harmonogram_serwerow\` AS h USING (serwer)
WHERE s.strefa = 'arena'
GROUP BY s.serwer, tydzien, nowe_oswietlenie
ORDER BY s.serwer, tydzien;`;

export const sheet: Sheet = {
  words: [
    { name: 'błąd różnicy grup', formula: 'rozrzut sesji × √(1 / sesje w grupie 1 + 1 / sesje w grupie 2)', note: 'Zakłada jedną sesję na gracza albo sesje niezależne. Gdy losujemy graczy, a gracz ma kilka podobnych sesji, licz błąd na graczach (średnia gracza) albo z grupowaniem po graczu: inaczej wyjdzie za mały.' },
    { name: 'błąd przy odsetku wstrzymanych', formula: 'rozrzut sesji × √(1 / odsetek wstrzymanych + 1 / odsetek reszty) / √(wszystkie sesje)' },
    { name: 'potrzebna liczba sesji', formula: '(rozrzut sesji × √(1 / odsetek wstrzymanych + 1 / odsetek reszty) × (1,96 + 0,84) / efekt)²', note: '1,96 — test dwustronny 5%; 0,84 — moc 80%. Też zakłada niezależne sesje; przy kilku sesjach na gracza potrzeba więcej.' },
    { name: 'dni testu', formula: 'potrzebna liczba sesji / sesje dziennie, zaokrąglone w górę do pełnych tygodni' },
    { name: 'błąd przy przełączaniu', formula: 'rozrzut średniej okresu × √(1 / okresy „wł.” + 1 / okresy „wył.”)', note: 'Jednostką jest okres (dzień); rozrzut średniej dnia = √(szum dnia² + rozrzut sesji² / sesje dziennie).' },
    { name: 'wynik przełączania z przeniesieniem', formula: 'efekt × (1 − przeniesienie / 2)', note: 'Losowa kolejność dni: mniej więcej połowa dni „wył.” wypada zaraz po dniu „wł.” i dostaje część efektu (przeniesienie), więc wynik maleje o połowę przeniesienia.' },
  ],
  symbols: [{ tex: 'N = \\left(\\frac{(z_{1-\\alpha/2} + z_{1-\\beta})\\,\\sigma}{\\Delta}\\right)^2 \\left(\\frac{1}{p} + \\frac{1}{1-p}\\right)', words: 'potrzebne sesje = ((1,96 + 0,84) × rozrzut sesji / efekt)² × (1 / odsetek wstrzymanych + 1 / odsetek reszty)' }],
  english: [
    { pl: 'grupa wstrzymana', en: 'holdout group' },
    { pl: 'wdrożenie stopniowe', en: 'staged (percentage) rollout, canary release' },
    { pl: 'wdrożenie schodkowe', en: 'stepped-wedge / staggered rollout' },
    { pl: 'przełączanie', en: 'switchback experiment' },
    { pl: 'przeniesienie', en: 'carryover' },
    { pl: 'metryka główna', en: 'primary metric' },
    { pl: 'metryka zabezpieczająca', en: 'guardrail metric' },
    { pl: 'kontrola proporcji grup', en: 'sample ratio mismatch (SRM) check' },
  ],
  python: [
    { title: 'Liczba sesji i dni dla różnych grup wstrzymanych', code: PY_N, note: 'Wydruk: 50% — 5 575 sesji, 9,3 dnia, 2 tygodnie; 10% — 15 486, 25,8 dnia, 4 tygodnie; 5% — 29 343, 48,9 dnia, 7 tygodni; 1% — 140 786, 234,6 dnia, 34 tygodnie.' },
    { title: 'Kontrola proporcji grup po tygodniu A/A', code: PY_SRM, note: 'Wydruk: udział wstrzymanych 0,097, p = 0,309 — proporcje zgodne z zakładanymi 10%. Liczymy graczy, nie sesje: losowany jest gracz, a jego sesje trafiają razem do jednej grupy, więc chi-kwadrat na sesjach dawałby za dużo alarmów. Bardzo małe p (np. poniżej 0,001) oznacza błąd w przydziale albo w zapisie i wstrzymuje analizę.' },
    { title: 'Harmonogram i precyzja przełączania', code: PY_SWITCH, note: 'Wydruk: [0 1 3 9 11 12 16 17 18 21 22 23 24 26], potem: rozrzut średniej dnia 0,53, błąd 0,20, przedział ± 0,41 ms.' },
  ],
  sql: [
    { title: 'Przydział do grupy wstrzymanej skrótem', code: SQL_ASSIGN, note: 'Ten sam gracz zawsze trafia do tej samej grupy; sól w nazwie testu oddziela ten podział od innych testów.' },
    { title: 'Kontrola proporcji grup', code: SQL_SRM, note: 'Do testu chi-kwadrat z Pythona idzie kolumna gracze (jednostka losowania); kolumna sesje służy tylko do podglądu.' },
    { title: 'Harmonogram schodkowy po serwerach', code: SQL_STEPPED, note: 'Kolumna serwer nie należy do wspólnego schematu tabeli sesje; dopisana na potrzeby tego zapytania.' },
  ],
  links: [
    { label: 'Przydział przez skrót identyfikatora', lessonId: '4.12' },
    { label: 'Jednostka losowania', lessonId: '5.5' },
    { label: 'Moc i najmniejszy wykrywalny efekt', lessonId: '7.7' },
    { label: 'Ogród rozwidlających się ścieżek', lessonId: '7.9' },
    { label: 'Okna z pełnych tygodni', lessonId: '10.8' },
    { label: 'Losowy przydział', lessonId: '11.3' },
    { label: 'Test A/A', lessonId: '11.6' },
    { label: 'Przerwany szereg czasowy', lessonId: '11.7' },
    { label: 'Różnica w różnicach', lessonId: '11.8' },
    { label: 'Korekta pomiarem sprzed zmiany (CUPED)', lessonId: '11.13' },
    { label: 'Sprawdziany wiarygodności', lessonId: '11.14' },
    { label: 'Plan analizy', lessonId: '13.2' },
    { label: 'Eksperyment A/B od początku do końca', lessonId: '14.18' },
    { label: 'Efekt nowości i skutki długoterminowe', lessonId: '14.19' },
  ],
};
