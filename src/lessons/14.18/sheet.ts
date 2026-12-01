import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { CRASH_CMP, CRASH_TOL_PP, MATURE_DAYS, MDE_PP, PLAN_DEFAULT, SRM_ALPHA } from './model';
import { ppS, Q5 } from './scene';

const P = PLAN_DEFAULT;

const PY_N = `from scipy.stats import norm

pa, pb = 0.30, 0.32
z = norm.ppf(0.975) + norm.ppf(0.80)
n = z**2 * (pa * (1 - pa) + pb * (1 - pb)) / (pb - pa)**2
print(round(n, 1))`;

const PY_SRM = `from scipy.stats import chisquare

for liczebnosci in ([8590, 8410], [8590, 8130]):
    r = chisquare(liczebnosci)
    print(round(r.statistic, 2), round(r.pvalue, 4), r.pvalue < 0.001)`;

const PY_CI = `import numpy as np

sa, na, sb, nb = 2577, 8590, 2725, 8410
pa, pb = sa / na, sb / nb
se = np.sqrt(pa * (1 - pa) / na + pb * (1 - pb) / nb)
d = pb - pa
print(round(100 * d, 2), round(100 * se, 2))
print(round(100 * (d - 1.96 * se), 1), round(100 * (d + 1.96 * se), 1))`;

const PY_HASH = `import hashlib

def wariant(gracz, sol='samouczek_v2', udzial_b=0.5):
    koszyk = int(hashlib.sha256(f'{sol}:{gracz}'.encode()).hexdigest(), 16) % 100
    return 'B' if koszyk < udzial_b * 100 else 'A'

print(wariant(1234), wariant(1234))
print(sum(wariant(g) == 'B' for g in range(1000, 11000)))`;

const SQL_TEST = `WITH pierwsza AS (
  SELECT uzytkownik, MIN(dzien) AS dzien_startu
  FROM \`projekt.stacja.sesje\`
  GROUP BY uzytkownik
),
gracze AS (
  SELECT
    p.uzytkownik,
    IF(MOD(ABS(FARM_FINGERPRINT(CONCAT('samouczek_v2:', CAST(p.uzytkownik AS STRING)))), 100) < 50, 'B', 'A') AS wariant,
    COUNTIF(s.dzien BETWEEN DATE_ADD(p.dzien_startu, INTERVAL 1 DAY)
                        AND DATE_ADD(p.dzien_startu, INTERVAL 7 DAY)) > 0 AS wrocil_7d
  FROM pierwsza AS p
  JOIN \`projekt.stacja.sesje\` AS s USING (uzytkownik)
  WHERE p.dzien_startu BETWEEN @start AND DATE_ADD(@start, INTERVAL 13 DAY)
  GROUP BY p.uzytkownik, p.dzien_startu
)
SELECT wariant, COUNT(*) AS gracze, AVG(CAST(wrocil_7d AS INT64)) AS odsetek_powrotow
FROM gracze
GROUP BY wariant;`;

const SQL_ANALYSIS = `-- wyniki: wiersz z liczebnościami i powrotami obu wariantów (np. z poprzedniego zapytania)
WITH wyniki AS (
  SELECT 8590 AS n_a, 2577 AS s_a, 8410 AS n_b, 2725 AS s_b
),
odsetki AS (
  SELECT *, s_a / n_a AS p_a, s_b / n_b AS p_b FROM wyniki
)
SELECT
  POW(n_a - (n_a + n_b) / 2, 2) / ((n_a + n_b) / 2) * 2 AS chi2_proporcji,   -- alarm, gdy > 10,83
  p_b - p_a AS roznica,
  p_b - p_a - 1.96 * SQRT(p_a * (1 - p_a) / n_a + p_b * (1 - p_b) / n_b) AS od,
  p_b - p_a + 1.96 * SQRT(p_a * (1 - p_a) / n_a + p_b * (1 - p_b) / n_b) AS do_
FROM odsetki;`;

export const sheet: Sheet = {
  words: [
    { name: 'wariant', formula: 'B, gdy skrót(identyfikator, sól) modulo 100 < udział B × 100; inaczej A' },
    { name: 'liczba graczy na grupę', formula: '(kwantyl poziomu + kwantyl mocy)² × (odsetek A × (1 − odsetek A) + odsetek B × (1 − odsetek B)) / efekt²',
      note: `Przykład: (${Q5})² × ${fmtNum(P.varSum, 4)} / ${fmtNum((MDE_PP / 100) ** 2, 6)} = ${fmtFixed(P.zz, 4)} × ${fmtNum(P.varSum, 4)} / ${fmtNum((MDE_PP / 100) ** 2, 6)} = ${fmtInt(P.nRaw)}, w górę ${fmtInt(P.nA)}.` },
    { name: 'dzień analizy', formula: 'dni zapisów w pełnych tygodniach + dni dojrzewania metryki',
      note: `Przykład: ${fmtInt(P.signupDays)} + ${fmtInt(MATURE_DAYS)} = ${fmtInt(P.analysisDay)}.` },
    { name: 'chi² proporcji', formula: 'suma (zaobserwowane − oczekiwane)² / oczekiwane', note: `Alarm przy p < ${fmtNum(SRM_ALPHA, 3)}, czyli przy dwóch grupach chi² > 10,83.` },
    { name: 'przedział różnicy', formula: 'różnica ± 1,96 × pierwiastek z (odsetek A × (1 − odsetek A) / liczba A + odsetek B × (1 − odsetek B) / liczba B)' },
    { name: 'status zabezpieczenia', formula: '„w porządku”, gdy najgorszy koniec przedziału ≤ tolerancja; „szkoda”, gdy cały przedział po stronie szkody; inaczej „niejasny”',
      note: `Przykład: awarie do ${ppS(CRASH_CMP.upper * 100, 2)} przy tolerancji ${ppS(CRASH_TOL_PP, 1)} i dolnym końcu poniżej zera → „niejasny”.` },
  ],
  symbols: [
    { tex: 'n = \\frac{(z_{1-\\alpha/2} + z_{1-\\beta})^2 \\, [p_A(1-p_A) + p_B(1-p_B)]}{\\delta^2}', words: 'n — liczba graczy na grupę, δ — efekt minimalny, α — poziom, 1 − β — moc, z — kwantyle rozkładu normalnego' },
    { tex: '\\chi^2 = \\sum \\frac{(O - E)^2}{E}', words: 'O — liczebność zaobserwowana, E — oczekiwana z planu' },
  ],
  english: [
    { pl: 'eksperyment A/B', en: 'A/B test (online controlled experiment)' },
    { pl: 'karta testu', en: 'test plan (pre-registration)' },
    { pl: 'kontrola proporcji', en: 'sample ratio mismatch check (SRM)' },
    { pl: 'metryka główna', en: 'primary metric (OEC)' },
    { pl: 'metryka zabezpieczająca', en: 'guardrail metric' },
    { pl: 'efekt minimalny', en: 'minimum detectable effect (MDE)' },
    { pl: 'przydział przez skrót', en: 'hash-based assignment' },
  ],
  python: [
    { title: 'Liczba graczy na grupę', code: PY_N, note: 'Wynik: 8 390,5, czyli w górę 8 391 graczy na grupę.' },
    { title: 'Kontrola proporcji', code: PY_SRM, note: 'Wynik: chi² 1,91 i p = 0,1674 (bez alarmu), potem chi² 12,66 i p = 0,0004 (alarm: True).' },
    { title: 'Przedział dla różnicy odsetków', code: PY_CI, note: 'Wynik w punktach procentowych: różnica 2,4 i błąd 0,71, potem przedział od 1,0 do 3,8.' },
    { title: 'Przydział przez skrót', code: PY_HASH, note: 'Wydruk: A A (ten sam gracz zawsze w tym samym wariancie), potem 5059 z 10 000 graczy w B.' },
  ],
  sql: [
    { title: 'Przydział i powrót w 7 dni', code: SQL_TEST, note: 'Zapisy przez 14 dni od @start; zapytanie uruchamiamy dopiero w dniu 21, gdy każdy gracz ma pełne 7 dni na powrót. ABS(FARM_FINGERPRINT(…)) daje ten sam koszyk przy każdym uruchomieniu.' },
    { title: 'Kontrola proporcji i przedział', code: SQL_ANALYSIS },
  ],
  links: [
    { label: 'Metryka główna i zabezpieczające', lessonId: '11.15' }, { label: 'Analiza mocy', lessonId: '7.7' }, { label: 'Jednostka losowania i przypisanie przez skrót', lessonId: '5.5' },
    { label: 'Skrót i sól', lessonId: '4.12' }, { label: 'Niezgodność proporcji próby', lessonId: '5.23' }, { label: 'Przedział dla różnicy odsetków', lessonId: '6.6' },
    { label: 'Podglądanie wyników', lessonId: '7.10' }, { label: 'Test „nie gorzej niż”', lessonId: '7.12' }, { label: 'Korekta pomiarem sprzed zmiany', lessonId: '11.13' },
    { label: 'Efekty sieciowe', lessonId: '14.10' }, { label: 'Efekt nowości', lessonId: '14.19' }, { label: 'Efekty zróżnicowane', lessonId: '14.20' },
  ],
};
