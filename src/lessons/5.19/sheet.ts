/**
 * Lekcja 5.19 — ściąga. Kod Python uruchomiono w tej postaci (numpy 2, scipy, ziarno 7); wydruk w PY_RUN.
 * SQL przejrzany pod składnię BigQuery, nieuruchamiany. Tabele z ustaleń karty autora: `probki_pozycji`
 * (`sesja_id`, `czas`, `x`, `y`, `z`, `strefa`) i `klatki` (`sesja_id`, `czas`, `strefa`, `czas_klatki_ms`).
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { CLUSTERS, CLUSTER_LAYOUT, N_CLUSTERED, PER_CLUSTER, RADIUS, RANGE_M, SD_MS, VAR_SHOWN, clusterIccShown, corr, routeFromIcc, spreadTheory } from './model';

const PY_THIN = { before: 1000, after: 8 };
const PY_ICC = { icc: 0.63, deff: 62.9, neff: 15.9 };
const ICC = clusterIccShown(RANGE_M, RADIUS), M = routeFromIcc(CLUSTERS, PER_CLUSTER, ICC);

const PY_THINNING = [
  'import numpy as np',
  'from scipy.spatial import cKDTree',
  '',
  'rng = np.random.default_rng(7)',
  'srodki = rng.uniform([-4, -10], [10, -4], size=(10, 2))',
  'xy = np.vstack([s + rng.normal(0, 0.25, size=(100, 2)) for s in srodki])  # 10 grupek po 100 punktów',
  '',
  '',
  'def przerzedz(xy, odstep):',
  '    """Zachłannie: zostaw punkt, wyrzuć wszystkie bliższe niż `odstep`."""',
  '    drzewo = cKDTree(xy)',
  '    zostaw = np.ones(len(xy), dtype=bool)',
  '    for i in range(len(xy)):',
  '        if zostaw[i]:',
  '            for j in drzewo.query_ball_point(xy[i], odstep):',
  '                if j != i:',
  '                    zostaw[j] = False',
  '    return xy[zostaw]',
  '',
  '',
  'rzadkie = przerzedz(xy, 2.0)  # odstęp = jeden zasięg: korelacja wciąż ok. 0,37',
  'print(len(xy), len(rzadkie))',
].join('\n');

const PY_ICC_CODE = [
  'import numpy as np',
  '',
  'rng = np.random.default_rng(7)',
  'grupy, w_grupie = 10, 100',
  'grupa = np.repeat(np.arange(grupy), w_grupie)',
  '# czas klatki [ms]: wspólna część grupki (miejsce na podłodze) plus szum pojedynczego pomiaru',
  'wartosc = 20 + rng.normal(0, 3.2, grupy)[grupa] + rng.normal(0, 1.8, grupy * w_grupie)',
  '',
  '',
  'def icc_z_grup(wartosc, grupa):',
  '    """Korelacja wewnątrzgrupowa z jednoczynnikowej analizy wariancji (jak w lekcji 5.8)."""',
  '    k, n = len(np.unique(grupa)), len(wartosc)',
  '    srednia = wartosc.mean()',
  '    srednie_grup = np.array([wartosc[grupa == g].mean() for g in range(k)])',
  '    rozmiary = np.array([(grupa == g).sum() for g in range(k)])',
  '    msb = (rozmiary * (srednie_grup - srednia) ** 2).sum() / (k - 1)',
  '    msw = ((wartosc - srednie_grup[grupa]) ** 2).sum() / (n - k)',
  '    m = (n - (rozmiary ** 2).sum() / n) / (k - 1)',
  '    return (msb - msw) / (msb + (m - 1) * msw)',
  '',
  '',
  'icc = icc_z_grup(wartosc, grupa)',
  'efekt = 1 + (w_grupie - 1) * icc',
  'print(round(icc, 2), round(efekt, 1), round(len(wartosc) / efekt, 1))',
].join('\n');

const SQL_CELLS = [
  '-- komórki o boku trzech zasięgów korelacji (3 × 2 m = 6 m): przy jednym zasięgu sąsiednie',
  '-- komórki byłyby wciąż skorelowane (ok. 0,37) i błąd wyszedłby za mały',
  '-- najpierw średnia w komórce, potem średnia z komórek',
  '-- pozycja i klatka rzadko mają ten sam znacznik czasu:',
  '-- pozycję bierzemy z najbliższej wcześniejszej próbki tej sesji',
  'WITH pomiary AS (',
  '  SELECT p.x, p.z, p.strefa, k.czas_klatki_ms',
  '  FROM `projekt.stacja.klatki` AS k',
  '  JOIN `projekt.stacja.probki_pozycji` AS p',
  '    ON p.sesja_id = k.sesja_id AND p.czas <= k.czas',
  '  QUALIFY ROW_NUMBER() OVER (PARTITION BY k.sesja_id, k.czas ORDER BY p.czas DESC) = 1',
  '),',
  'komorki AS (',
  '  SELECT',
  '    CAST(FLOOR(x / 6) AS INT64) AS i,',
  '    CAST(FLOOR(z / 6) AS INT64) AS k,',
  '    AVG(czas_klatki_ms) AS srednia_komorki',
  '  FROM pomiary',
  "  WHERE strefa = 'arena'",
  '  GROUP BY i, k',
  ')',
  'SELECT',
  '  COUNT(*) AS komorki,',
  '  AVG(srednia_komorki) AS srednia,',
  '  STDDEV_SAMP(srednia_komorki) / SQRT(COUNT(*)) AS blad_standardowy',
  'FROM komorki;',
].join('\n');

export const sheet: Sheet = {
  words: [
    { name: 'korelacja w danej odległości', formula: 'e do potęgi (−odległość / zasięg korelacji)', note: `Model wykładniczy. W lekcji: e do potęgi (−1 / ${fmtNum(RANGE_M)}) = ${fmtFixed(corr(1, RANGE_M), 2)}; e ≈ 2,718.` },
    { name: 'efektywna liczebność', formula: 'zmienność wartości w obszarze / rozrzut błędu oszacowania²', note: `W lekcji dla grupek: ${fmtFixed(VAR_SHOWN, 1)} ms² / (${fmtFixed(spreadTheory(CLUSTER_LAYOUT, RANGE_M, SD_MS), 2)} ms)², czyli ok. ${fmtFixed(M.neff, 0)}.` },
    { name: 'efekt schematu', formula: '1 + (punktów w grupce − 1) × korelacja wewnątrz grupki', note: `W lekcji: 1 + ${fmtInt(PER_CLUSTER - 1)} × ${fmtFixed(ICC, 2)} = ${fmtFixed(M.deff, 1)}.` },
    { name: 'efektywna liczebność z grupek', formula: 'liczba punktów / efekt schematu', note: `W lekcji: ${fmtInt(N_CLUSTERED)} / ${fmtFixed(M.deffShown, 1)} = ${fmtFixed(M.neff, 1)}.` },
    { name: 'granica efektywnej liczebności przy stałej liczbie grupek', formula: 'liczba grupek / korelacja wewnątrz grupki', note: `W lekcji: ${fmtInt(CLUSTERS)} / ${fmtFixed(ICC, 2)} = ${fmtFixed(M.limit, 1)}. Więcej punktów w tych samych grupkach tego nie przeskoczy.` },
  ],
  symbols: [
    { tex: '\\rho(d) = e^{-d/L}', words: 'korelacja wartości w dwóch miejscach odległych o d = e do potęgi (−odległość / zasięg korelacji L)' },
    { tex: 'n_{\\mathrm{eff}} = S^2 / \\mathrm{Var}(\\text{błąd})', words: 'efektywna liczebność = zmienność pola S² / rozrzut błędu oszacowania²' },
  ],
  english: [
    { pl: 'autokorelacja przestrzenna', en: 'spatial autocorrelation' },
    { pl: 'zasięg korelacji', en: 'correlation range' },
    { pl: 'efektywna liczebność', en: 'effective sample size' },
    { pl: 'korelacja wewnątrzgrupowa', en: 'intraclass correlation (ICC)' },
    { pl: 'efekt schematu', en: 'design effect' },
    { pl: 'wariogram (tylko nazwa)', en: 'variogram' },
  ],
  python: [
    {
      title: 'Przerzedzanie punktów do minimalnego odstępu',
      code: PY_THINNING,
      note: `Wydruk: ${fmtInt(PY_THIN.before)} ${fmtInt(PY_THIN.after)}. Z ${fmtInt(PY_THIN.before)} punktów w ${fmtInt(CLUSTERS)} grupkach zostało ${fmtInt(PY_THIN.after)}: z każdej grupki najwyżej jeden, a grupki leżące bliżej niż 2 m od siebie często dają jeden punkt na dwie. Zachłanny wybór zależy od kolejności punktów, ale odstęp między zostawionymi punktami jest zawsze co najmniej 2 m. Uwaga: odstęp równy jednemu zasięgowi nie daje niezależności, bo korelacja przy ${fmtNum(RANGE_M)} m to wciąż ${fmtFixed(corr(RANGE_M, RANGE_M), 2)}; błąd policzony z tych punktów jak z niezależnych dalej wyjdzie za mały. Prawie niezależne są dopiero miejsca odległe o ok. trzy zasięgi (${fmtNum(3 * RANGE_M)} m: korelacja ${fmtFixed(corr(3 * RANGE_M, RANGE_M), 2)}); albo zamiast przerzedzać, licz błąd bootstrapem blokowym (lekcja 6.9).`,
    },
    {
      title: 'Korelacja wewnątrzgrupowa i efektywna liczebność z grupek',
      code: PY_ICC_CODE,
      note: `Wydruk: ${fmtFixed(PY_ICC.icc, 2)} ${fmtFixed(PY_ICC.deff, 1)} ${fmtFixed(PY_ICC.neff, 1)}. Dane są wymyślone (prawdziwa korelacja 0,76); z ${fmtInt(CLUSTERS)} grupek korelację widać z dużym rozrzutem. Ten sam rachunek co w lekcji 5.8; gotowa funkcja: \`pingouin.intraclass_corr\` (biblioteka dodatkowa).`,
    },
  ],
  sql: [
    { title: 'Średnia po komórkach o boku trzech zasięgów (BigQuery)', code: SQL_CELLS, note: `Komórka jest jednostką, więc błąd liczy się na komórkach, a nie na punktach. Bok to trzy zasięgi, bo przy jednym zasięgu (${fmtNum(RANGE_M)} m) korelacja wynosi jeszcze ${fmtFixed(corr(RANGE_M, RANGE_M), 2)}, a dopiero przy ${fmtNum(3 * RANGE_M)} m spada do ${fmtFixed(corr(3 * RANGE_M, RANGE_M), 2)}. To wciąż przybliżenie: punkty przy wspólnej krawędzi dwóch komórek są blisko siebie; komórki o bardzo różnej liczbie pomiarów warto ważyć (lekcja 5.15), a pewniejszy jest bootstrap blokowy (lekcja 6.9). Uwaga na nazwy: programy do wariogramów jako „zasięg” (range) modelu wykładniczego często podają zasięg praktyczny, ok. trzy razy większy niż zasięg korelacji z tej lekcji. Użyto FLOOR, bo DIV zaokrągla do zera i przy ujemnych współrzędnych skleiłby dwie komórki w jedną.` },
  ],
  links: [
    { label: 'Próbkowanie grupowe i wielostopniowe', lessonId: '5.8' },
    { label: 'Próbkowanie w przestrzeni 3D', lessonId: '5.17' },
    { label: 'Rozmiar woksela i problem zmiennej jednostki', lessonId: '5.18' },
    { label: 'Bootstrap dla danych zależnych', lessonId: '6.9' },
    { label: 'Założenia i ich sprawdzanie', lessonId: '7.11' },
    { label: 'Skupiska zdarzeń', lessonId: '12.7' },
  ],
};
