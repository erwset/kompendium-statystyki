/**
 * Lekcja 7.2 — ściąga. Python uruchomiony w tej postaci (numpy, scipy 1.18); wydruki w `note`.
 * SQL przejrzany pod składnię BigQuery. Bez C#.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { ALPHA, BINS, EXPERIMENTS, POWER, SHARE_DEFAULT, ppv } from './model';

const A = fmtNum(ALPHA);

export const sheet: Sheet = {
  words: [
    { name: 'wartość p', formula: 'szansa wyniku co najmniej tak skrajnego, gdyby zmiana nic nie robiła', note: 'W teście permutacyjnym: (liczba tasowań co najmniej tak skrajnych + 1) / (liczba tasowań + 1). To nie jest szansa, że zmiana nic nie robi.' },
    { name: 'oczekiwane fałszywe alarmy', formula: 'liczba testów bez efektu × poziom istotności', note: `Przykład: ${fmtInt(EXPERIMENTS)} × ${A} = ${fmtInt(EXPERIMENTS * ALPHA)}.` },
    {
      name: 'szansa, że istotny wynik jest prawdziwy',
      formula: '(część działających × moc) / (część działających × moc + część niedziałających × poziom istotności)',
      note: `Moc = jak często test wykrywa działającą zmianę (lekcja 7.3). Przykład z lekcji: ${fmtNum(SHARE_DEFAULT / 100)} × ${fmtFixed(POWER, 3)} / (${fmtNum(SHARE_DEFAULT / 100)} × ${fmtFixed(POWER, 3)} + ${fmtNum(1 - SHARE_DEFAULT / 100)} × ${A}) = ${fmtFixed(ppv(SHARE_DEFAULT / 100, POWER, ALPHA), 2)}.`,
    },
    { name: 'rozkład wartości p bez efektu', formula: 'płaski od 0 do 1: każdy kawałek osi dostaje tyle eksperymentów, ile wynosi jego długość', note: `Stąd „p < ${A}” w ${fmtPct(ALPHA)} światów bez efektu. Z efektem: tłok przy zerze i długi ogon w prawo.` },
    { name: 'wartość p z dzwonu (dwustronnie)', formula: '2 × szansa, że dzwon przekroczy (|różnica| / błąd standardowy różnicy)', note: 'Przybliżenie histogramu tasowań (lekcja 6.3); przydatne przy bardzo dużych grupach.' },
  ],
  symbols: [
    { tex: 'p = P\\left(|T| \\ge |t_{\\text{obs}}| \\mid H_0\\right)', words: 'wartość p = szansa, że miara z testu będzie co najmniej tak daleko od zera jak zaobserwowana, pod warunkiem hipotezy zerowej; pionowa kreska ∣ czytaj „pod warunkiem”' },
    { tex: '\\alpha', words: 'alfa — poziom istotności, próg ustalony przed spojrzeniem w dane' },
  ],
  english: [
    { pl: 'wartość p', en: 'p-value' },
    { pl: 'rozkład wartości p', en: 'p-value distribution' },
    { pl: 'poziom istotności', en: 'significance level (alpha)' },
    { pl: 'wartość predykcyjna dodatnia', en: 'positive predictive value' },
    { pl: 'hipoteza zerowa', en: 'null hypothesis' },
  ],
  python: [
    {
      title: `Histogram wartości p z ${fmtInt(EXPERIMENTS)} tygodni bez efektu`,
      code: [
        'import numpy as np',
        'from scipy import stats',
        '',
        'rng = np.random.default_rng(7)',
        '',
        'def roznica(przed, po, axis):',
        '    return np.mean(po, axis=axis) - np.mean(przed, axis=axis)',
        '',
        'p = []',
        'for tydzien in range(1000):',
        '    przed = rng.normal(20.05, 3.88, size=40)',
        '    po = rng.normal(20.05, 3.88, size=40)  # build nic nie robi',
        '    wynik = stats.permutation_test((przed, po), roznica, n_resamples=199,',
        '                                   vectorized=True, rng=rng)',
        '    p.append(wynik.pvalue)',
        'p = np.array(p)',
        '',
        `licznosci, _ = np.histogram(p, bins=${BINS}, range=(0, 1))`,
        'print(licznosci)',
        'print((p < 0.05).mean())',
      ].join('\n'),
      note: 'Wydruk: `[47 59 49 41 56 62 50 39 49 60 40 71 40 69 32 48 58 33 55 42]` i `0.047` — koszyki skaczą wokół 50, ale żaden nie wystaje systematycznie. Świat uproszczony (sesje z dzwonu o odchyleniu 3,88 ms). scipy liczy wartość dwustronną jako 2 × mniejszy ogon, a lekcja — jako odsetek tasowań co najmniej tak dalekich od zera; przy równych grupach to prawie to samo.',
    },
    {
      title: 'Wersja szybka: wartość p i moc z dzwonu',
      code: [
        'import numpy as np',
        'from scipy.stats import norm',
        '',
        'blad = 3.88 * np.sqrt(1 / 40 + 1 / 40)   # błąd standardowy różnicy',
        'roznica = -1.8',
        'p = 2 * norm.sf(abs(roznica) / blad)',
        'granica = norm.isf(0.05 / 2)             # 1,96',
        'moc = norm.cdf(abs(roznica) / blad - granica) + norm.cdf(-abs(roznica) / blad - granica)',
        'print(round(blad, 3), round(p, 3), round(moc, 3))',
      ].join('\n'),
      note: 'Wydruk: `0.868 0.038 0.546`.',
    },
    {
      title: 'Ile istotnych wyników jest prawdziwych',
      code: [
        'czesc, moc, alfa = 0.10, 0.546, 0.05',
        'prawdziwe = 1000 * czesc * moc',
        'falszywe = 1000 * (1 - czesc) * alfa',
        'print(round(prawdziwe, 1), round(falszywe, 1), round(prawdziwe / (prawdziwe + falszywe), 3))',
      ].join('\n'),
      note: 'Wydruk: `54.6 45.0 0.548`.',
    },
  ],
  sql: [
    {
      title: 'Histogram wartości p z historii testów zespołu',
      code: [
        'SELECT',
        '  LEAST(CAST(FLOOR(p * 20) AS INT64), 19) AS koszyk,  -- 0 = p < 0,05; 19 = p od 0,95 do 1',
        '  COUNT(*) AS liczba',
        'FROM `projekt.stacja.testy`',
        'WHERE p IS NOT NULL',
        'GROUP BY koszyk',
        'ORDER BY koszyk;',
      ].join('\n'),
      note: 'Tabela `projekt.stacja.testy`: wiersz = jeden test zmiany (`zmiana_id`, `p`). Płaski kawałek po prawej to zmiany bez efektu; jego wysokość × 20 to w przybliżeniu ich liczba.',
    },
    {
      title: 'Odsetek wyników istotnych',
      code: [
        'SELECT',
        '  COUNT(p) AS liczba_testow,',
        '  COUNTIF(p < 0.05) AS istotne,',
        '  COUNTIF(p < 0.05) / COUNT(p) AS odsetek_istotnych',
        'FROM `projekt.stacja.testy`;',
      ].join('\n'),
      note: `Gdy żadna zmiana nie działa, odsetek wychodzi ok. ${A}. Wyraźnie więcej znaczy, że część zmian działa — ale nie mówi, które.`,
    },
  ],
  links: [
    { label: 'Fałszywe alarmy i wzór Bayesa', lessonId: '2.7' },
    { label: 'Test permutacyjny przed/po', lessonId: '7.1' },
    { label: 'Dwa rodzaje błędów i moc', lessonId: '7.3' },
    { label: 'Wielkość efektu', lessonId: '7.5' },
    { label: 'Test i przedział to to samo', lessonId: '7.6' },
    { label: 'Wiele porównań naraz', lessonId: '7.8' },
    { label: 'Równoważność i „nie gorzej niż”', lessonId: '7.12' },
    { label: 'Szansa, że zmiana jest poprawą', lessonId: '7.13' },
  ],
};
