/**
 * Lekcja 8.H2 — ściąga (część autora; szablon dopisuje świat bez efektu, założenia i odpowiednik symulacyjny).
 * Kod Python i SQL to przykłady do skopiowania (Python uruchomiony: wydruk w `note`).
 */
import { fmtFixed, fmtNum } from '../../engine/format';
import type { CardSheetSpec } from '../../engine/testCard';
import { C3, SD_RATIO } from './model';

const c3 = fmtFixed(C3, 3);
const sdr = fmtFixed(SD_RATIO, 3);
const tex = (s: string): string => s.replace(',', '{,}');

export const sheet: CardSheetSpec = {
  words: [
    { name: 'odległość do najbliższego sąsiada', formula: 'dla każdego zdarzenia: odległość w 3D do najbliższego innego zdarzenia', note: 'Odległość = pierwiastek z (różnica x² + różnica y² + różnica z²).' },
    { name: 'gęstość', formula: 'liczba zdarzeń / objętość' },
    { name: 'oczekiwana średnia odległość (3D)', formula: `${c3} / pierwiastek sześcienny z gęstości`, note: `W 2D (rzut na podłogę): ${fmtNum(0.5, 1)} / pierwiastek z gęstości. Wzór zakłada przestrzeń bez ścian.` },
    { name: 'R (indeks Clarka–Evansa)', formula: 'średnia zaobserwowana / oczekiwana', note: 'Poniżej 1 — skupienie, około 1 — przypadek, powyżej 1 — odstępy (ale ściany same podnoszą R).' },
    { name: 'błąd', formula: `${sdr} × oczekiwana / pierwiastek z liczby zdarzeń` },
    { name: 'z', formula: '(zaobserwowana − oczekiwana) / błąd' },
    { name: 'wartość p z symulacji', formula: '(rozsiania co najmniej tak skrajne + 1) / (rozsiania + 1)', note: 'Rozsiania w tej samej bryle — zawierają ściany, których wzór nie zna.' },
    { name: 'R względem symulacji', formula: 'średnia zaobserwowana / średnia z rozsiań w tej samej bryle' },
  ],
  symbols: [
    { tex: 'd_i', words: 'odległość zdarzenia i do jego najbliższego sąsiada' },
    { tex: '\\bar d = \\tfrac{1}{n}\\sum_{i=1}^{n} d_i', words: 'd̄ — średnia tych odległości z n zdarzeń' },
    { tex: '\\lambda = n / V', words: 'λ (lambda) — gęstość: liczba zdarzeń n na objętość V' },
    { tex: 'E[d] = \\Gamma(4/3)\\,\\left(\\tfrac{4\\pi\\lambda}{3}\\right)^{-1/3} \\approx ' + tex(c3) + '\\,\\lambda^{-1/3}', words: `oczekiwana odległość przy przypadku: „gamma z czterech trzecich” razy (4πλ/3) do potęgi −1/3 — to właśnie ${c3} / pierwiastek sześcienny z gęstości` },
    { tex: 'R = \\bar d / E[d]', words: 'indeks Clarka–Evansa: średnia zaobserwowana przez oczekiwaną' },
    { tex: '\\mathrm{SE} = \\dfrac{\\sqrt{\\Gamma(5/3) - \\Gamma(4/3)^2}}{\\Gamma(4/3)}\\cdot\\dfrac{E[d]}{\\sqrt n} \\approx ' + tex(sdr) + '\\,\\dfrac{E[d]}{\\sqrt n}', words: `błąd średniej: stała ${sdr} (odchylenie / średnia odległości przy przypadku w 3D) razy oczekiwana przez pierwiastek z n` },
  ],
  english: [
    { pl: 'odległość do najbliższego sąsiada', en: 'nearest-neighbour distance' },
    { pl: 'indeks Clarka–Evansa', en: 'Clark–Evans index (aggregation index)' },
    { pl: 'test najbliższego sąsiada', en: 'nearest-neighbour test' },
    { pl: 'efekt brzegu', en: 'edge effect' },
    { pl: 'poprawka pasa brzegowego', en: 'border (buffer zone) edge correction' },
  ],
  python: [
    {
      title: 'R, z i p ze wzoru (30 przenikań w Warsztacie)',
      code: [
        'import numpy as np',
        'from scipy.spatial import cKDTree',
        'from scipy.special import gamma',
        'from scipy import stats',
        '',
        'pts = np.array([',
        '    (-7.5, 2.0, -5.6), (-7.7, 2.3, -5.4), (-6.6, 1.4, -6.7), (-6.9, 1.7, -6.6), (-4.7, 0.5, -2.3),',
        '    (-4.9, 0.5, -2.1), (-6.3, 2.1, -7.5), (-6.0, 2.0, -7.6), (-6.4, 1.6, -4.8), (-6.4, 1.5, -4.5),',
        '    (-6.3, 2.3, -6.7), (-6.2, 2.0, -6.7), (-8.6, 1.3, -2.5), (-8.5, 1.1, -2.7), (-9.9, 0.4, -2.0),',
        '    (-8.0, 1.0, -5.2), (-8.6, 2.8, -0.5), (-4.4, 2.2, -2.8), (-6.6, 1.2, -2.4), (-6.8, 2.3, -2.1),',
        '    (-6.3, 1.5, -2.2), (-5.5, 2.1, -6.8), (-8.5, 2.0, -2.5), (-6.4, 2.0, -0.6), (-9.6, 1.5, -5.3),',
        '    (-9.9, 2.0, -7.6), (-9.8, 0.8, -7.3), (-5.6, 0.0, -2.8), (-8.0, 2.9, -3.4), (-6.0, 2.6, -6.2)])',
        'V = 6 * 3 * 8                                   # objętość Warsztatu [m³]',
        'd, _ = cKDTree(pts).query(pts, k=2)             # k=2: najbliższy to sam punkt',
        'nn = d[:, 1]                                    # odległość do najbliższego sąsiada',
        'lam = len(pts) / V                              # gęstość',
        'e = gamma(4/3) * (4 * np.pi * lam / 3) ** (-1/3)   # oczekiwana średnia (3D, bez ścian)',
        'se = np.sqrt(gamma(5/3) - gamma(4/3)**2) / gamma(4/3) * e / np.sqrt(len(pts))',
        'R = nn.mean() / e',
        'z = (nn.mean() - e) / se',
        'print(round(nn.mean(), 3), round(e, 3), round(R, 2), round(z, 2), round(stats.norm.cdf(z), 3))',
      ].join('\n'),
      note: 'Wydruk: `0.792 0.934 0.85 -2.29 0.011` (p jednostronnie, strona „skupione”).',
    },
    {
      title: 'Symulacja w tej samej bryle (999 rozsiań)',
      code: [
        'import numpy as np',
        'from scipy.spatial import cKDTree',
        '',
        'rng = np.random.default_rng(1)',
        'lo, hi = np.array([-10, 0, -8]), np.array([-4, 3, 0])   # bryła Warsztatu',
        'obs = 0.792                                             # średnia z danych',
        'sims = np.array([cKDTree(q).query(q, k=2)[0][:, 1].mean()',
        '                 for q in (rng.uniform(lo, hi, (30, 3)) for _ in range(999))])',
        'p = (np.sum(sims <= obs) + 1) / (len(sims) + 1)          # strona „skupione”',
        'print(round(sims.mean(), 3), round(obs / sims.mean(), 2), p)',
      ].join('\n'),
      note: 'Wydruk przy tym ziarnie: `1.065 0.74 0.002` — średnia z rozsiań wyraźnie powyżej wzoru (ściany), R względem symulacji 0,74.',
    },
  ],
  sql: [
    {
      title: 'Najbliższy sąsiad przez złączenie tabeli z samą sobą (setki zdarzeń)',
      code: [
        'WITH e AS (',
        '  SELECT ROW_NUMBER() OVER (ORDER BY czas, sesja_id) AS nr, x, y, z',
        '  FROM `projekt.stacja.zdarzenia`',
        "  WHERE typ = 'przenikanie'",
        '    AND x BETWEEN -10 AND -4 AND y BETWEEN 0 AND 3 AND z BETWEEN -8 AND 0   -- bryła Warsztatu',
        "    AND DATE(czas) = '2026-11-17'",
        '),',
        'nn AS (',
        '  SELECT a.nr, MIN(SQRT(POW(a.x - b.x, 2) + POW(a.y - b.y, 2) + POW(a.z - b.z, 2))) AS d',
        '  FROM e AS a JOIN e AS b ON a.nr != b.nr',
        '  GROUP BY a.nr',
        ')',
        'SELECT AVG(d) AS srednia, COUNT(*) AS n,',
        '       AVG(d) / (0.554 * POW(COUNT(*) / 144, -1 / 3)) AS R   -- 144 m³ = objętość Warsztatu',
        'FROM nn;',
      ].join('\n'),
      note: 'Złączenie wszystkich par rośnie z kwadratem liczby zdarzeń — dla tysięcy zdarzeń najpierw siatka pomocnicza (sąsiadów szukamy w sąsiednich komórkach). Duplikaty usuń przed złączeniem (np. `SELECT DISTINCT sesja_id, czas, x, y, z`). Symulacja i wartość p — w Pythonie.',
    },
  ],
  links: [
    { label: 'Proces Poissona i pełna losowość przestrzenna', lessonId: '3.6' },
    { label: 'Efekt brzegu', lessonId: '5.18' },
    { label: 'Test zliczeń w komórkach', lessonId: '8.H1' },
    { label: 'Funkcja K i poprawka brzegowa', lessonId: '8.H3' },
    { label: 'Intensywność na jednostkę ekspozycji', lessonId: '12.7' },
    { label: 'Jednostka analizy', lessonId: '0.3' },
  ],
};
