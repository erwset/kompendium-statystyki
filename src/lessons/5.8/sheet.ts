/**
 * Lekcja 5.8 — ściąga. Kod Python uruchomiono w tej postaci (numpy 2, pandas, ziarno 7); wydruk w PY_RUN.
 * SQL przejrzany pod składnię BigQuery, nieuruchamiany. Tabela `projekt.stacja.probki_pozycji`
 * (wiersz = próbka pozycji: `sesja_id`, `czas`, `x`, `y`, `z`, `strefa`) — nazwy z ustaleń karty autora.
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { ICC, PER_SESSION, SESSIONS, TOTAL, betaParams, deffOf, effOf, sampleVariance, shareVariance } from './model';

const PY_RUN = { share: 0.2366, seSessions: 0.0383, seNaive: 0.0042, icc: 0.159, deff: 80.6, eff: 124.1 };
const AB = betaParams(ICC)!;

const PY_MAIN = [
  'import numpy as np',
  'import pandas as pd',
  '',
  'rng = np.random.default_rng(7)',
  `sesje, probek = ${SESSIONS}, ${PER_SESSION}`,
  `udzial_sesji = rng.beta(${fmtNum(AB.a, 1).replace(',', '.')}, ${fmtNum(AB.b, 1).replace(',', '.')}, sesje)  # średnio 30%, korelacja ${fmtNum(ICC, 1).replace(',', '.')}`,
  'df = pd.DataFrame({',
  '    "sesja_id": np.repeat(np.arange(sesje), probek),',
  '    "w_arenie": (rng.random(sesje * probek) < np.repeat(udzial_sesji, probek)).astype(int),',
  '})',
  '',
  '# agregacja do sesji: jeden wiersz = jedna sesja',
  'na_sesje = df.groupby("sesja_id").w_arenie.mean()',
  'wynik = na_sesje.mean()',
  'blad_z_sesji = na_sesje.std(ddof=1) / np.sqrt(len(na_sesje))',
  'blad_naiwny = np.sqrt(wynik * (1 - wynik) / len(df))',
  'print(round(wynik, 4), round(blad_z_sesji, 4), round(blad_naiwny, 4))',
].join('\n');

const PY_ICC = [
  '# korelacja wewnątrzgrupowa z analizy wariancji, efekt schematu, efektywna liczebność',
  'k, m = len(na_sesje), probek',
  'miedzy = m * ((na_sesje - wynik) ** 2).sum() / (k - 1)',
  'wewnatrz = df.groupby("sesja_id").w_arenie.var(ddof=0).sum() * m / (len(df) - k)',
  'icc = (miedzy - wewnatrz) / (miedzy + (m - 1) * wewnatrz)',
  'efekt = 1 + (m - 1) * icc',
  'print(round(icc, 3), round(efekt, 1), round(len(df) / efekt, 1))',
].join('\n');

const SQL_SESSIONS = [
  '-- najpierw agregacja do sesji, dopiero potem wynik i jego błąd',
  'WITH na_sesje AS (',
  '  SELECT',
  '    sesja_id,',
  "    AVG(IF(strefa = 'arena', 1, 0)) AS udzial_w_arenie",
  '  FROM `projekt.stacja.probki_pozycji`',
  '  GROUP BY sesja_id',
  ')',
  'SELECT',
  '  COUNT(*) AS sesje,',
  '  AVG(udzial_w_arenie) AS udzial,',
  '  STDDEV_SAMP(udzial_w_arenie) / SQRT(COUNT(*)) AS blad_standardowy',
  'FROM na_sesje;',
].join('\n');

const SQL_NAIVE = [
  '-- dla porównania: błąd naiwny, jakby każda próbka była osobną obserwacją (ZANIŻONY)',
  'SELECT',
  "  AVG(IF(strefa = 'arena', 1, 0)) AS udzial,",
  "  SQRT(AVG(IF(strefa = 'arena', 1, 0)) * (1 - AVG(IF(strefa = 'arena', 1, 0))) / COUNT(*)) AS blad_naiwny",
  'FROM `projekt.stacja.probki_pozycji`;',
].join('\n');

export const sheet: Sheet = {
  words: [
    { name: 'korelacja wewnątrzgrupowa', formula: 'wariancja między grupami / wariancja całkowita', note: `W lekcji: ${fmtNum(shareVariance(), 3)} / ${fmtNum(sampleVariance(), 2)} = ${fmtFixed(ICC, 2)}.` },
    { name: 'efekt schematu', formula: '1 + (liczba elementów w grupie − 1) × korelacja wewnątrzgrupowa', note: `W lekcji: 1 + ${fmtInt(PER_SESSION - 1)} × ${fmtNum(ICC, 1)} = ${fmtFixed(deffOf(PER_SESSION), 1)}.` },
    { name: 'efektywna liczebność', formula: 'liczba elementów / efekt schematu', note: `W lekcji: ${fmtInt(TOTAL)} / ${fmtFixed(deffOf(PER_SESSION), 1)} = ${fmtFixed(effOf(TOTAL, PER_SESSION), 1)}. Zawsze między liczbą grup a liczbą elementów.` },
    { name: 'prawdziwy błąd standardowy', formula: 'błąd naiwny × pierwiastek z efektu schematu', note: 'Błąd naiwny = pierwiastek z (udział × (1 − udział) / liczba elementów).' },
    { name: 'granica efektywnej liczebności przy stałej liczbie grup', formula: 'liczba grup / korelacja wewnątrzgrupowa', note: `Przy ${fmtInt(SESSIONS)} sesjach: ${fmtInt(SESSIONS)} / ${fmtNum(ICC, 1)} = ${fmtInt(SESSIONS / ICC)} — więcej próbek z tych samych sesji tego nie przeskoczy.` },
  ],
  symbols: [
    { tex: '\\rho', words: '„rho”: korelacja wewnątrzgrupowa' },
    { tex: 'm', words: 'liczba elementów w grupie (próbek w sesji)' },
    { tex: '\\mathrm{deff} = 1 + (m - 1)\\rho', words: 'efekt schematu = 1 + (próbek w sesji − 1) × korelacja' },
    { tex: 'n_{\\mathrm{eff}} = n / \\mathrm{deff}', words: 'efektywna liczebność = liczba wszystkich elementów / efekt schematu' },
  ],
  english: [
    { pl: 'próbkowanie grupowe', en: 'cluster sampling' },
    { pl: 'próbkowanie wielostopniowe', en: 'multistage (two-stage) sampling' },
    { pl: 'korelacja wewnątrzgrupowa', en: 'intraclass correlation (ICC)' },
    { pl: 'efekt schematu', en: 'design effect (deff)' },
    { pl: 'efektywna liczebność', en: 'effective sample size' },
  ],
  python: [
    {
      title: 'Udział w Arenie i błąd liczony z sesji (pandas)',
      code: PY_MAIN,
      note: `Wydruk: ${fmtFixed(PY_RUN.share, 4)} ${fmtFixed(PY_RUN.seSessions, 4)} ${fmtFixed(PY_RUN.seNaive, 4)}. Błąd z sesji jest ok. ${fmtNum(PY_RUN.seSessions / PY_RUN.seNaive, 0)} razy większy od naiwnego. Z tak małej liczby sesji wynik (tu ${fmtNum(PY_RUN.share * 100, 1)}%) mocno odbiega od prawdziwych 30%.`,
    },
    {
      title: 'Korelacja wewnątrzgrupowa i efektywna liczebność',
      code: PY_ICC,
      note: `Dopisz pod poprzednim kodem. Wydruk: ${fmtFixed(PY_RUN.icc, 3)} ${fmtFixed(PY_RUN.deff, 1)} ${fmtFixed(PY_RUN.eff, 1)} — korelacja zmierzona z ${fmtInt(SESSIONS)} sesji odbiega od prawdziwej ${fmtNum(ICC, 1)}. Gotowa funkcja: \`pingouin.intraclass_corr\` (biblioteka dodatkowa, opcjonalnie).`,
    },
  ],
  sql: [
    { title: 'Błąd liczony z sesji (BigQuery)', code: SQL_SESSIONS, note: 'Wersja nieważona: zakłada sesje o równej liczbie próbek. Ważenie długością sesji — lekcja 5.15.' },
    { title: 'Błąd naiwny — tylko do porównania', code: SQL_NAIVE, note: 'Ten wynik zaniża błąd tyle razy, ile wynosi pierwiastek z efektu schematu. Nie raportuj go.' },
  ],
  links: [
    { label: 'Na jakim poziomie losować', lessonId: '5.6' },
    { label: 'Co klatkę czy co czas (ważenie długością sesji)', lessonId: '5.15' },
    { label: 'Autokorelacja przestrzenna a liczebność', lessonId: '5.19' },
    { label: 'Ile próbek potrzeba', lessonId: '5.20' },
    { label: 'Bootstrap dla danych zależnych', lessonId: '6.9' },
    { label: 'Test permutacyjny przed/po', lessonId: '7.1' },
    { label: 'Autokorelacja', lessonId: '10.2' },
    { label: 'Pseudoreplikacja', lessonId: '12.1' },
  ],
};
