/**
 * Lekcja 5.23 — ściąga. Python uruchomiony w tej postaci (numpy 2, scipy); wydruki w `note`.
 * SQL przejrzany pod składnię BigQuery, nieuruchamiany. Tabele według ustaleń spójności (zamiast `auth_log` /
 * `sessions_full` ze specyfikacji): `projekt.stacja.logowania` — serwer logowania, wszystkie sesje (`sesja_id`, `dzien`,
 * `klasa_sprzetu`, `dlugosc_min`); `projekt.stacja.sesje` — próba pełnej telemetrii (`sesja_id`, …).
 */
import { fmtNum } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { CHI_LIMIT, KS_LIMIT_COEF } from './model';

const PY_CHI = [
  'from scipy import stats',
  '',
  '# skład wczorajszej próby (słaby / średni / mocny) i udziały w całości',
  'obserwowane = [75, 225, 150]',
  'udzialy = [0.25, 0.45, 0.30]',
  'oczekiwane = [sum(obserwowane) * u for u in udzialy]',
  'wynik = stats.chisquare(f_obs=obserwowane, f_exp=oczekiwane)',
  'print(round(wynik.statistic, 2), round(wynik.pvalue, 5))',
  '',
  '# liczebność: 450 sesji z 10 000 przy szansie 5%',
  'srm = stats.binomtest(450, n=10_000, p=0.05)',
  'print(round(srm.pvalue, 4))',
].join('\n');

const PY_KS = [
  'import numpy as np',
  'from scipy import stats',
  '',
  'rng = np.random.default_rng(9)',
  'calosc = 12 * np.exp(0.9 * rng.standard_normal(10_000))  # długość sesji [min]',
  'proba_b = rng.choice(calosc[calosc <= 60], size=500, replace=False)  # sampler B',
  'd = stats.ks_2samp(proba_b, calosc).statistic',
  'print(round(d, 3), round(1.36 / np.sqrt(500), 3))',
  'print((proba_b > 60).sum(), round(500 * (calosc > 60).mean(), 1))',
].join('\n');

const PY_CHART = [
  'import numpy as np',
  '',
  'rng = np.random.default_rng(7)',
  '# 14 zdrowych dni, potem 16 dni z szansą 4,6% (ok. 460 sesji)',
  'dni = np.r_[rng.binomial(10_000, 0.05, 14), rng.binomial(10_000, 0.046, 16)]',
  'suma = np.cumsum(dni - 500)  # linia sumy',
  'poza_pasem = ((dni < 435) | (dni > 565)).sum()',
  'z = (dni[14:].sum() - 16 * 500) / np.sqrt(16 * 475)',
  'print(poza_pasem, suma[-1], round(z, 1))',
].join('\n');

const SQL_SKLAD = [
  '-- skład próby obok całości i wkłady do chi-kwadrat',
  'WITH sklad AS (',
  '  SELECT l.klasa_sprzetu,  -- 0 słaby, 1 średni, 2 mocny',
  '         COUNT(*) AS wszystkie,',
  '         COUNTIF(s.sesja_id IS NOT NULL) AS w_probie',
  '  FROM `projekt.stacja.logowania` AS l',
  '  LEFT JOIN `projekt.stacja.sesje` AS s USING (sesja_id)',
  '  WHERE l.dzien = @dzien',
  '  GROUP BY l.klasa_sprzetu',
  '), z_oczekiwanymi AS (',
  '  SELECT *, SUM(w_probie) OVER () * wszystkie / SUM(wszystkie) OVER () AS oczekiwane',
  '  FROM sklad',
  ')',
  'SELECT klasa_sprzetu, wszystkie, w_probie, oczekiwane,',
  '       POW(w_probie - oczekiwane, 2) / oczekiwane AS wklad_chi',
  'FROM z_oczekiwanymi',
  'ORDER BY klasa_sprzetu;',
].join('\n');

const SQL_DNI = [
  '-- dzienna kontrola: liczebność w rozrzutach i linia sumy od początku miesiąca',
  'WITH dni AS (',
  '  SELECT l.dzien, COUNT(*) AS wszystkie, COUNTIF(s.sesja_id IS NOT NULL) AS w_probie',
  '  FROM `projekt.stacja.logowania` AS l',
  '  LEFT JOIN `projekt.stacja.sesje` AS s USING (sesja_id)',
  '  WHERE l.dzien BETWEEN DATE_TRUNC(@dzien, MONTH) AND @dzien',
  '  GROUP BY l.dzien',
  ')',
  'SELECT dzien, w_probie,',
  '       (w_probie - 0.05 * wszystkie) / SQRT(wszystkie * 0.05 * 0.95) AS odleglosc_w_rozrzutach,',
  '       SUM(w_probie - 0.05 * wszystkie) OVER (ORDER BY dzien) AS linia_sumy',
  'FROM dni',
  'ORDER BY dzien;',
].join('\n');

const SQL_OGON = [
  '-- licznik ogona: sesje dłuższe niż 60 min, oczekiwane i w próbie',
  'SELECT 0.05 * COUNTIF(l.dlugosc_min > 60) AS oczekiwane_w_probie,',
  '       COUNTIF(l.dlugosc_min > 60 AND s.sesja_id IS NOT NULL) AS w_probie',
  'FROM `projekt.stacja.logowania` AS l',
  'LEFT JOIN `projekt.stacja.sesje` AS s USING (sesja_id)',
  'WHERE l.dzien = @dzien;',
].join('\n');

export const sheet: Sheet = {
  words: [
    { name: 'odległość liczebności w rozrzutach', formula: '(obserwowane − oczekiwane) / √(sesje × szansa × (1 − szansa))' },
    { name: 'oczekiwane w klasie', formula: 'liczebność próby × udział klasy w całości' },
    { name: 'chi-kwadrat zgodności', formula: 'suma po klasach (obserwowane − oczekiwane)² / oczekiwane', note: `Granica 5% dla trzech klas: ${fmtNum(CHI_LIMIT, 2)}.` },
    { name: 'odstęp Kołmogorowa–Smirnowa', formula: 'największa pionowa różnica schodków próby i całości', note: `Granica 5% ≈ ${fmtNum(KS_LIMIT_COEF)} / √(liczebność próby).` },
    { name: 'z sumy dni', formula: '(suma obserwowanych − suma oczekiwanych) / √(liczba dni × wariancja dnia)' },
    { name: 'szansa tak dużej niezgodności przy zdrowym samplerze', formula: 'odsetek dni zdrowego samplera z wynikiem co najmniej takim', note: 'W części 7 nazwiemy ją wartością p.' },
  ],
  symbols: [
    { tex: '\\chi^2 = \\sum (O - E)^2 / E', words: 'chi-kwadrat to suma po klasach: (obserwowane − oczekiwane) do kwadratu, podzielone przez oczekiwane' },
    { tex: 'D = \\max_x |\\hat F_{\\text{próba}}(x) - F_{\\text{całość}}(x)|', words: 'odstęp to największa pionowa różnica między schodkami próby a schodkami całości' },
    { tex: '\\chi^2 > 5{,}99', words: 'dla trzech klas (2 stopnie swobody, lekcja 1.5) zdrowy sampler przekracza 5,99 w 5% dni' },
  ],
  english: [
    { pl: 'reprezentatywność', en: 'representativeness' },
    { pl: 'niezgodność proporcji próby', en: 'sample ratio mismatch (SRM)' },
    { pl: 'statystyka chi-kwadrat zgodności', en: 'chi-squared goodness-of-fit statistic' },
    { pl: 'statystyka Kołmogorowa–Smirnowa', en: 'Kolmogorov–Smirnov statistic' },
    { pl: 'wykres kontrolny', en: 'control chart' },
    { pl: 'suma skumulowana (linia sumy)', en: 'cumulative sum (CUSUM)' },
  ],
  python: [
    { title: 'Chi-kwadrat składu i liczebność próby', code: PY_CHI, note: 'Wydruk: chi-kwadrat 16,67 i szansa 0,00024, potem 0,0217 — szansa tak dalekiej liczebności (dokładnie, z rozkładu dwumianowego).' },
    { title: 'Odstęp schodków dla samplera B', code: PY_KS, note: 'Wydruk: odstęp 0,042 i granica 0,061, potem 0 i 19,4 — odstęp pod granicą, a licznik ogona od razu pokazuje brak (0 sesji zamiast ok. 19 przy tym losowaniu całości).' },
    { title: 'Wykres kontrolny i linia sumy', code: PY_CHART, note: 'Wydruk: 0, −561 i −6,0 — żaden dzień poza pasem, linia sumy kończy miesiąc na −561, a suma 16 dni leży 6 rozrzutów poniżej oczekiwanej.' },
  ],
  sql: [
    { title: 'Skład próby obok całości', code: SQL_SKLAD, note: 'Chi-kwadrat = suma kolumny wklad_chi (zewnętrzny SELECT SUM(wklad_chi)).' },
    { title: 'Dzienna kontrola z linią sumy', code: SQL_DNI },
    { title: 'Licznik ogona długości', code: SQL_OGON },
  ],
  links: [
    { label: 'Próbkowanie procentowe i rozrzut liczebności', lessonId: '5.5' },
    { label: 'Dystrybuanta empiryczna', lessonId: '1.8' },
    { label: 'Statystyka chi-kwadrat', lessonId: '4.19' },
    { label: 'Ważenie po sprzęcie', lessonId: '5.9' },
    { label: 'Utrata logów przy awarii', lessonId: '5.12' },
    { label: 'Sprawdzanie codziennie a fałszywe alarmy', lessonId: '7.10' },
    { label: 'Karta: chi-kwadrat zgodności', lessonId: '8.E1' },
    { label: 'Karta: Kołmogorow–Smirnow', lessonId: '8.E2' },
    { label: 'Progi alarmów', lessonId: '10.6' },
  ],
};
