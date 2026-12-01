/**
 * Lekcja 8.I2 — ściąga (część autora; szablon dopisuje świat bez efektu, założenia i odpowiednik symulacyjny).
 * Python uruchomiony (scipy.stats.logrank); wydruk w `note` liczony z tych samych stałych.
 */
import type { CardSheetSpec } from '../../engine/testCard';
import { lrPair, twoSidedP, E_A, E_B, S_A, S_B, T_A, T_B } from './model';

const LR = lrPair(S_A, S_B);
const py = (x: number, d: number): string => String(Number(x.toFixed(d)));

export const sheet: CardSheetSpec = {
  words: [
    { name: 'oczekiwane w A (w każdej chwili z odejściem)', formula: 'odeszli razem × narażeni w A / narażeni razem' },
    { name: 'wariancja (w każdej chwili z odejściem)', formula: 'odeszli razem × (narażeni w A / narażeni razem) × (narażeni w B / narażeni razem) × (narażeni razem − odeszli razem) / (narażeni razem − 1)' },
    { name: 'z', formula: '(zaobserwowane w A − oczekiwane w A) / pierwiastek z (suma wariancji)', note: 'Sumy po wszystkich chwilach z odejściem. Chi-kwadrat = z do kwadratu, przy 1 stopniu swobody.' },
    { name: 'stosunek O/E w grupie', formula: 'zaobserwowane odejścia w grupie / oczekiwane odejścia w grupie', note: 'Wielkość efektu obok p; do tego odsetki z krzywych Kaplana–Meiera w ustalonym dniu.' },
  ],
  symbols: [
    { tex: 'E_{A,j} = d_j \\cdot \\frac{n_{A,j}}{n_j}', words: 'j — numer chwili z odejściem; d_j — odeszli razem; n_{A,j} — narażeni w A; n_j — narażeni razem' },
    { tex: 'Z = \\frac{\\sum_j (d_{A,j} - E_{A,j})}{\\sqrt{\\sum_j V_j}}', words: 'Σ — „dodaj po wszystkich chwilach j”; d_{A,j} — odeszli z A w chwili j; V_j — wariancja z tej chwili' },
  ],
  english: [
    { pl: 'test log-rank', en: 'log-rank test' },
    { pl: 'oczekiwane odejścia', en: 'expected events' },
    { pl: 'proporcjonalne ryzyka', en: 'proportional hazards' },
    { pl: 'stosunek zaobserwowanych do oczekiwanych', en: 'observed/expected ratio' },
  ],
  python: [
    {
      title: 'Log-rank w scipy i ta sama tabela ręcznie (8 + 8 graczy)',
      code: [
        'import numpy as np',
        'from scipy.stats import logrank, CensoredData',
        '',
        `dni_a = np.array([${T_A.join(', ')}])`,
        `odszedl_a = np.array([${E_A.join(', ')}], dtype=bool)`,
        `dni_b = np.array([${T_B.join(', ')}])`,
        `odszedl_b = np.array([${E_B.join(', ')}], dtype=bool)`,
        '',
        'res = logrank(CensoredData(uncensored=dni_a[odszedl_a], right=dni_a[~odszedl_a]),',
        '              CensoredData(uncensored=dni_b[odszedl_b], right=dni_b[~odszedl_b]))',
        'print(round(res.statistic, 3), round(res.pvalue, 3))  # z i p dwustronne',
        '',
        '# ta sama tabela ręcznie: oczekiwane i wariancja w każdym dniu z odejściem',
        'O = E = V = 0.0',
        'for t in np.unique(np.r_[dni_a[odszedl_a], dni_b[odszedl_b]]):',
        '    na, nb = (dni_a >= t).sum(), (dni_b >= t).sum()',
        '    da = ((dni_a == t) & odszedl_a).sum()',
        '    d = da + ((dni_b == t) & odszedl_b).sum()',
        '    n = na + nb',
        '    O += da',
        '    E += d * na / n',
        '    V += d * (na / n) * (nb / n) * (n - d) / (n - 1) if n > 1 else 0',
        'print(O, round(E, 3), round(V, 3), round((O - E) / np.sqrt(V), 3))',
      ].join('\n'),
      note: `Wydruk: \`${py(LR.z, 3)} ${py(twoSidedP(LR.z), 3)}\` i \`${LR.O.toFixed(1)} ${py(LR.E, 3)} ${py(LR.V, 3)} ${py(LR.z, 3)}\`. Statystyka scipy to z; \`lifelines.statistics.logrank_test(dni_a, dni_b, odszedl_a, odszedl_b)\` podaje chi-kwadrat (z do kwadratu) i to samo p.`,
    },
  ],
  sql: [
    {
      title: 'Zaobserwowane, oczekiwane i wariancja log-rank w BigQuery',
      code: [
        'WITH g AS (',
        '  SELECT uzytkownik,',
        '         ARRAY_AGG(build ORDER BY czas_startu LIMIT 1)[OFFSET(0)] AS build,   -- build pierwszej sesji = kohorta',
        '         MIN(dzien) AS start, MAX(dzien) AS ostatni                            -- ostatnia sesja w dowolnym buildzie',
        '  FROM `projekt.stacja.sesje`',
        '  GROUP BY uzytkownik',
        '),',
        'd AS (   -- 7 dni bez powrotu przed eksportem = odejście; urwanego liczymy do ostatniej sesji',
        '  SELECT build,',
        "         ostatni < DATE_SUB(DATE '2026-11-18', INTERVAL 7 DAY) AS odszedl,",
        '         DATE_DIFF(ostatni, start, DAY) AS dni',
        '  FROM g',
        "  WHERE build IN ('1.5', '1.6')",
        '),',
        't AS (SELECT DISTINCT dni FROM d WHERE odszedl),',
        'r AS (',
        '  SELECT t.dni,',
        "         COUNTIF(d.build = '1.5' AND d.dni >= t.dni) AS na,",
        "         COUNTIF(d.build = '1.6' AND d.dni >= t.dni) AS nb,",
        "         COUNTIF(d.build = '1.5' AND d.dni = t.dni AND d.odszedl) AS da,",
        '         COUNTIF(d.dni = t.dni AND d.odszedl) AS dd',
        '  FROM t CROSS JOIN d',
        '  GROUP BY t.dni',
        '),',
        's AS (',
        '  SELECT SUM(da) AS o, SUM(dd * na / (na + nb)) AS e,',
        '         SUM(IF(na + nb > 1, dd * na * nb * (na + nb - dd) / (POW(na + nb, 2) * (na + nb - 1)), 0)) AS v',
        '  FROM r',
        ')',
        'SELECT o AS zaobserwowane_15, e AS oczekiwane_15, o / e AS stosunek_oe_15, (o - e) / SQRT(v) AS z',
        'FROM s;',
      ].join('\n'),
      note: 'Gracz to `uzytkownik`, nie sesja. Kohortę wyznacza build pierwszej sesji gracza, a ostatnią sesję bierzemy z dowolnego buildu — gracz, który przeszedł na nowszy build, nie „odchodzi” ze starszego. Urwanego liczymy do ostatniej sesji, nie do dnia eksportu. Złączenie krzyżowe dni z graczami jest dobre do kilkudziesięciu tysięcy graczy. Wartość p z z — w Pythonie (`2 * norm.sf(abs(z))`).',
    },
  ],
  links: [
    { label: 'Krzywa Kaplana–Meiera', lessonId: '8.I1' },
    { label: 'Model Coxa', lessonId: '8.I3' },
    { label: 'Porównanie dwóch odsetków', lessonId: '8.B10' },
    { label: 'Chi-kwadrat 2 × 2 i liczebność oczekiwana', lessonId: '8.B11' },
    { label: 'Brak dowodu to nie dowód braku', lessonId: '7.12' },
    { label: 'Planowanie liczebności', lessonId: '7.7' },
    { label: 'Porównania przed/po', lessonId: '11.4' },
    { label: 'Powroty i krzywe przetrwania', lessonId: '12.10' },
  ],
};
