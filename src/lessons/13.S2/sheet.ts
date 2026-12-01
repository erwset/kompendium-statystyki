/** Lekcja 13.S2 — ściąga: wzory słowne projektu samplera, trzy strumienie, Python i SQL (BigQuery). */
import { fmtPct } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { BASE_RATE } from './model';

export const sheet: Sheet = {
  words: [
    { name: 'dokładność odsetka', formula: '1,96 × √(odsetek × (1 − odsetek) / liczba) × √(1 − częstość)', note: 'Połowa przedziału 95%; ostatni czynnik to poprawka na skończoną populację (bez niej wynik jest odrobinę większy).' },
    { name: 'potrzebna liczba', formula: '1,96² × odsetek × (1 − odsetek) / dokładność²', note: 'Dwa razy dokładniej = cztery razy więcej sesji.' },
    { name: 'liczba z poprawką', formula: 'potrzebna liczba / (1 + potrzebna liczba / populacja)' },
    { name: 'dokładność p99', formula: '1,96 × √(0,99 × 0,01 / liczba) / gęstość w p99', note: 'Gęstość rozkładu w miejscu p99 (dla czasu ładowania Stacji ok. 0,00416 na sekundę).' },
    { name: 'efekt schematu', formula: '1 + (sesje na gracza − 1) × korelacja', note: 'Przy losowaniu graczy: potrzebna liczba × efekt schematu.' },
    { name: 'waga', formula: '1 / szansa wylosowania' },
    { name: 'odsetek z próby ważonej', formula: 'suma wag rekordów ze zdarzeniem / suma wszystkich wag' },
    { name: 'chi-kwadrat kontroli', formula: 'suma po kategoriach (obserwowane − oczekiwane)² / oczekiwane', note: 'Liczebność: kategorie „w próbie” i „poza próbą”. Skład: np. nowi i starzy gracze w próbie.' },
    { name: 'sampler', formula: 'liczniki lekkie 100% + pełna telemetria dla losowej części graczy (skrót z solą) + rzadkie sesje w 100% z wagą w rekordzie + codzienna kontrola liczebności i składu', note: 'Trzy strumienie i kontrola.' },
  ],
  symbols: [
    { tex: 'n = \\frac{z^2 p(1-p)}{d^2}', words: 'potrzebna liczba: z = 1,96, p = odsetek, d = dokładność' },
    { tex: 'n_{FPC} = \\frac{n}{1 + n/N}', words: 'liczba z poprawką na skończoną populację; N = liczba sesji w populacji' },
    { tex: '\\hat p = \\frac{\\sum_i w_i y_i}{\\sum_i w_i}', words: 'suma wag ze zdarzeniem przez sumę wag; w = waga rekordu, y = 1, gdy zdarzenie było' },
  ],
  english: [
    { pl: 'sampler', en: 'sampler' },
    { pl: 'dokładność', en: 'margin of error' },
    { pl: 'poziom losowania', en: 'sampling level' },
    { pl: 'nadpróbkowanie', en: 'oversampling' },
    { pl: 'waga', en: 'sampling weight' },
    { pl: 'niezgodność proporcji próby', en: 'sample ratio mismatch' },
    { pl: 'liczniki lekkie', en: 'aggregate counters' },
  ],
  python: [
    { title: 'Potrzebna liczebność z poprawką', code: "from scipy.stats import norm\n\nz = norm.ppf(0.975)\np, d, N = 0.15, 0.015, 10_000   # dzienny odsetek awarii, dokładność, sesje dnia\nn0 = z**2 * p * (1 - p) / d**2\nn = n0 / (1 + n0 / N)\nprint(round(n0), round(n), f'{n / N:.1%}')", note: 'Wydruk: liczebność bez poprawki 2 177, z poprawką 1 788, częstość 17,9%.' },
    { title: 'Odsetek z próby ważonej', code: "import pandas as pd\n\n# 700 sesji z awarią w Tunelu (szansa 1) i 3 465 pozostałych (szansa 0,05)\ndf = pd.DataFrame({'awaria_tunel': [1] * 700 + [0] * 3465,\n                   'szansa_wylosowania': [1.0] * 700 + [0.05] * 3465})\ndf['w'] = 1 / df.szansa_wylosowania\nprint(round(df.awaria_tunel.mean(), 3), round((df.w * df.awaria_tunel).sum() / df.w.sum(), 3))", note: 'Wydruk: udział bez wag 0,168, z wagami 0,01 (Python pisze liczby z kropką).' },
    { title: 'Kontrola liczebności i składu', code: "from scipy.stats import chisquare\n\nw_probie, wszyscy = 940, 20_000\nwynik = chisquare([w_probie, wszyscy - w_probie], f_exp=[0.05 * wszyscy, 0.95 * wszyscy])\nprint(round(wynik.statistic, 2), round(wynik.pvalue, 3))\n\nnowi, starzy = 140, 800   # gracze w próbie; w logach logowania nowi to 20%\nwynik = chisquare([nowi, starzy], f_exp=[0.2 * (nowi + starzy), 0.8 * (nowi + starzy)])\nprint(round(wynik.statistic, 2), f'{wynik.pvalue:.5f}')", note: 'Wydruk: liczebność — chi-kwadrat 3,79 i p = 0,052; skład — chi-kwadrat 15,32 i p = 0,00009.' },
  ],
  sql: [
    { title: 'Przydział gracza do próby (skrót z solą)', code: "SELECT\n  uzytkownik,\n  MOD(ABS(FARM_FINGERPRINT(CONCAT('sampler-v2:', uzytkownik))), 100) < 5 AS w_probie\nFROM `projekt.stacja.logowania`;", note: `Ten sam gracz zawsze dostaje tę samą decyzję; „< 5” to ${fmtPct(BASE_RATE)} graczy.` },
    { title: 'Ważony odsetek awarii w Tunelu', code: "SELECT\n  SUM(IF(awaria AND strefa_awarii = 'tunel', 1, 0) / szansa_wylosowania)\n    / SUM(1 / szansa_wylosowania) AS odsetek_awarii_tunel\nFROM `projekt.stacja.sesje_pelne`;", note: 'Szansa wylosowania zapisana przy każdym rekordzie pełnej telemetrii.' },
    { title: 'Kontrola składu względem logów logowania', code: "SELECT\n  l.nowy_gracz,\n  COUNT(DISTINCT p.uzytkownik) AS w_probie,   -- gracze, których pełna telemetria naprawdę dotarła\n  COUNT(DISTINCT l.uzytkownik) AS wszyscy\nFROM `projekt.stacja.logowania` AS l\nLEFT JOIN `projekt.stacja.sesje_pelne` AS p\n  ON p.uzytkownik = l.uzytkownik AND p.dzien = l.dzien AND p.szansa_wylosowania < 1\nWHERE l.dzien = DATE_SUB(CURRENT_DATE(), INTERVAL 1 DAY)\nGROUP BY l.nowy_gracz;", note: 'Udziały kolumny „w_probie” porównujemy z udziałami kolumny „wszyscy” (chi-kwadrat); liczymy to, co dotarło, a nie to, co wybrał skrót. Sesje z awarią w Tunelu trafiają do pełnej telemetrii niezależnie od skrótu, więc nie liczą się do kontroli próby graczy.' },
  ],
  links: [
    { label: 'Próbkowanie przez skrót', lessonId: '5.5' },
    { label: 'Poziom losowania', lessonId: '5.6' },
    { label: 'Efekt schematu', lessonId: '5.8' },
    { label: 'Szansa wylosowania i wagi', lessonId: '5.9' },
    { label: 'Nadpróbkowanie rzadkich przypadków', lessonId: '5.10' },
    { label: 'Decyzja na końcu śladu', lessonId: '5.11' },
    { label: 'Utrata logów przy awarii', lessonId: '5.12' },
    { label: 'Zapis zagregowany', lessonId: '5.13' },
    { label: 'Dokładność oszacowania i liczebność', lessonId: '5.20' },
    { label: 'Kontrola reprezentatywności', lessonId: '5.23' },
    { label: 'Przedział dla percentyla', lessonId: '6.7' },
    { label: 'Jakość danych', lessonId: '12.11' },
    { label: 'Definicja metryki', lessonId: '13.1' },
  ],
};
