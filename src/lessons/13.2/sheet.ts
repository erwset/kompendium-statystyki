/** Lekcja 13.2 — ściąga. */
import type { Sheet } from '../../engine/types';

const PY_PLAN = [
  'from scipy.stats import norm',
  '',
  'rozrzut, gracze_w_grupie, prog = 5.0, 1000, 1.0',
  'se = rozrzut * (2 / gracze_w_grupie) ** 0.5           # błąd różnicy',
  'z = norm.ppf(0.975)                                    # 1,96',
  'mde = (z + norm.ppf(0.8)) * se                         # najmniejszy wykrywalny efekt',
  'szerokosc = 2 * z * se                                 # pełna szerokość przedziału',
  'print(round(se, 3), round(mde, 2), round(szerokosc, 2))',
  '',
  '# granice pasów dla oszacowania i szanse czterech decyzji',
  'gora_ponizej_zera = -z * se                            # oszacowanie < tej liczby → górna granica < 0',
  'dol_ponizej_progu = -prog + z * se                     # oszacowanie < tej liczby → dolna granica < −próg',
  'a, b = min(gora_ponizej_zera, dol_ponizej_progu), max(gora_ponizej_zera, dol_ponizej_progu)',
  "srodek = 'za mała' if szerokosc < prog else 'nierozstrzygnięty'",
  'for prawda in [0.0, -0.5, -1.0]:',
  '    p_wyd = norm.cdf((a - prawda) / se)',
  '    p_sr = norm.cdf((b - prawda) / se) - p_wyd',
  "    print(prawda, f'wydajemy {p_wyd:.1%}', f'{srodek} {p_sr:.1%}', f'brak ważnej {1 - p_wyd - p_sr:.1%}')",
].join('\n');

const PY_RULE = [
  'import numpy as np',
  'from scipy import stats',
  '',
  'def decyzja(dolna, gorna, prog=1.0):',
  "    return {(True, True): 'wydajemy', (True, False): 'za mała',",
  "            (False, True): 'nierozstrzygnięty', (False, False): 'brak ważnej poprawy'}[(gorna < 0, dolna < -prog)]",
  '',
  'rng = np.random.default_rng(7)',
  'rozrzut, srednia_16, prawda, n = 5.0, 6.0, -1.0, 1000',
  'def gracze(srednia):                                   # gamma o zadanej średniej i rozrzucie',
  '    return rng.gamma((srednia / rozrzut) ** 2, rozrzut ** 2 / srednia, n)',
  'wyniki = []',
  'for _ in range(100):                                   # 100 powtórzeń planu',
  '    wstrzymana, testowa = gracze(srednia_16), gracze(srednia_16 + prawda)',
  '    ci = stats.ttest_ind(testowa, wstrzymana, equal_var=False).confidence_interval(0.95)',
  '    wyniki.append(decyzja(ci.low, ci.high))',
  'print({d: wyniki.count(d) for d in sorted(set(wyniki))})',
].join('\n');

const SQL_PLAN = [
  '-- plan jako dane: jeden wiersz = jedno pole planu, zapisane przed startem',
  'CREATE TABLE `projekt.stacja.plany_analiz` (',
  '  plan_id STRING,',
  '  pole STRING,        -- np. \'metryka główna\', \'reguła decyzji\'',
  '  wartosc STRING,',
  '  zapisano TIMESTAMP',
  ');',
].join('\n');

const SQL_COUNT = [
  '-- liczba graczy na grupę w oknie testu (grupa ze skrótu identyfikatora gracza)',
  'SELECT',
  "  IF(MOD(ABS(FARM_FINGERPRINT(uzytkownik)), 2) = 0, 'wstrzymana', 'testowa') AS grupa,",
  '  COUNT(DISTINCT uzytkownik) AS gracze',
  'FROM `projekt.stacja.sesje`',
  'WHERE klasa_sprzetu = 0  -- 0 słaby, 1 średni, 2 mocny',
  "  AND dzien BETWEEN @start AND @koniec",
  'GROUP BY grupa;',
].join('\n');

export const sheet: Sheet = {
  words: [
    { name: 'błąd różnicy', formula: 'rozrzut × √(2 / liczba jednostek w grupie)' },
    { name: 'najmniejszy wykrywalny efekt', formula: '(1,96 + 0,84) × błąd różnicy', note: '1,96 — dwustronnie 5%; 0,84 — moc 80%.' },
    { name: 'pełna szerokość przedziału', formula: '2 × 1,96 × błąd różnicy', note: 'Gdy szerokość < próg ważności, wynik nierozstrzygnięty jest niemożliwy; gdy szerokość > próg — niemożliwy jest wynik „za mała”.' },
    { name: 'reguła decyzji', formula: 'dwa pytania: górna granica < 0? dolna granica < −próg?', note: 'tak i tak → wydajemy; tylko pierwsze → za mała; tylko drugie → nierozstrzygnięty (jedno zapisane przedłużenie o tydzień; jeśli po nim przedział dalej obejmuje i 0, i −próg, nie wydajemy i więcej nie przedłużamy); żadne → brak ważnej poprawy.' },
    { name: 'osiem pól planu', formula: 'pytanie decyzyjne · metryka główna · jednostka · porównanie i test · okno i liczebność · reguła decyzji z progiem · zabezpieczenia · sprawdziany z kryterium porażki', note: 'Do tego dziennik odstępstw od planu: data, co zmieniono, dlaczego.' },
  ],
  symbols: [
    { tex: '\\text{MDE} = (z_{1-\\alpha/2} + z_{1-\\beta})\\,\\sigma\\sqrt{2/n}', words: 'najmniejszy wykrywalny efekt = (1,96 + 0,84) × rozrzut × pierwiastek z (2 / liczba jednostek w grupie)' },
    { tex: '\\text{wydajemy} \\iff U < 0 \\wedge L < -\\delta', words: 'wydajemy, gdy górna granica jest poniżej zera i dolna poniżej minus progu' },
  ],
  english: [
    { pl: 'plan analizy ustalony z góry', en: 'pre-registration / analysis plan' },
    { pl: 'reguła decyzji', en: 'decision rule' },
    { pl: 'wynik nierozstrzygnięty', en: 'inconclusive result' },
    { pl: 'próg ważności', en: 'smallest effect size of interest' },
    { pl: 'najmniejszy wykrywalny efekt', en: 'minimum detectable effect (MDE)' },
    { pl: 'metryka zabezpieczająca', en: 'guardrail metric' },
    { pl: 'dziennik odstępstw', en: 'deviation log' },
  ],
  python: [
    { title: 'Błąd, MDE, szerokość i szanse czterech decyzji', code: PY_PLAN, note: 'Wydruk: `0.224 0.63 0.88`, potem trzy wiersze szans: przy prawdzie `0.0` — `wydajemy 0.6%`, `za mała 1.9%`, `brak ważnej 97.5%`; przy `-0.5` — `39.1%`, `21.8%`, `39.1%`; przy `-1.0` — `97.5%`, `1.9%`, `0.6%`.' },
    { title: 'Reguła decyzji i 100 powtórzeń planu (Welch)', code: PY_RULE, note: "Wydruk przy ziarnie 7: {'wydajemy': 98, 'za mała': 2}." },
  ],
  sql: [
    { title: 'Tabela planu', code: SQL_PLAN, note: 'Plan zapisany w tabeli ma datę; zmiana po starcie trafia do dziennika odstępstw jako nowy wiersz, nie nadpisuje starego.' },
    { title: 'Gracze na grupę w oknie', code: SQL_COUNT, note: 'Liczba graczy, nie sesji: COUNT(DISTINCT uzytkownik). Proporcję grup sprawdź testem chi-kwadrat (zob. 5.23).' },
  ],
  links: [
    { label: 'Czy próba jest reprezentatywna', lessonId: '5.23' },
    { label: 'Wielkość efektu', lessonId: '7.5' },
    { label: 'Planowanie: moc, liczebność, najmniejszy wykrywalny efekt', lessonId: '7.7' },
    { label: 'Ogród rozwidlających się ścieżek', lessonId: '7.9' },
    { label: 'Podglądanie wyników', lessonId: '7.10' },
    { label: 'Testy równoważności i „nie gorzej niż”', lessonId: '7.12' },
    { label: 'Naiwny test przed/po i jego fałszywe alarmy', lessonId: '11.6' },
    { label: 'Sprawdziany wiarygodności', lessonId: '11.14' },
    { label: 'Jak wdrażać, żeby dało się wnioskować', lessonId: '11.15' },
    { label: 'Od pytania do metryki', lessonId: '13.1' },
    { label: 'Raportowanie', lessonId: '13.3' },
  ],
};
