/**
 * Lekcja 2.3 — ściąga: wzory słowne, te same wzory w symbolach, terminy PL–EN, kod Python i SQL, odnośniki.
 *
 * Python uruchomiony w tej postaci (wyniki w uwagach liczone z tych samych stałych). SQL sprawdzony pod
 * składnię BigQuery, nie uruchamiany. Tabela `projekt.stacja.sesje`: jeden wiersz na sesję, kolumny
 * `czas_startu` (TIMESTAMP), `przyciecie` i `blad` (BOOL, bywa NULL, gdy sesja nie ma wpisu).
 */
import { fmtFixed } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { DAY, OVERLAP_EXAMPLE, bounds } from './model';
import { sz } from './scene';

const OVER_A = OVERLAP_EXAMPLE.a;
const OVER_B = OVERLAP_EXAMPLE.b;
const A = DAY.clips / DAY.sessions;
const B = DAY.errors / DAY.sessions;
const AB = DAY.both / DAY.sessions;
const U = A + B - AB;
const BD = bounds(A, B);
/** Liczba w kodzie: kropka dziesiętna, dwa miejsca. */
const code2 = (x: number): string => x.toFixed(2);

const PY_FLAGS = `import pandas as pd

# ${DAY.sessions} sesji jednego dnia: ${DAY.clips} z przycięciem, ${DAY.errors} z błędem, ${DAY.both} z oboma
n, przyciecia, bledy, oba = ${DAY.sessions}, ${DAY.clips}, ${DAY.errors}, ${DAY.both}
start = przyciecia - oba  # błędy zaczynają się tak, żeby "oba" z nich trafiło w przycięcia
df = pd.DataFrame({
    "przyciecie": [i < przyciecia for i in range(n)],
    "blad": [start <= i < start + bledy for i in range(n)],
})

lub = (df.blad | df.przyciecie).mean()
i_oba = (df.blad & df.przyciecie).mean()
czyste = (~(df.blad | df.przyciecie)).mean()
print(f"lub = {lub:.2f}, oba = {i_oba:.2f}, czyste = {czyste:.2f}")

# reguła dodawania na tych samych danych
a, b = df.przyciecie.mean(), df.blad.mean()
print(f"reguła dodawania: {a:.2f} + {b:.2f} - {i_oba:.2f} = {a + b - i_oba:.2f}")`;

const PY_BOUNDS = `a, b = ${code2(A)}, ${code2(B)}   # szansa przycięcia i szansa błędu, bez części wspólnej

print(f"oba:    od {max(0, a + b - 1):.2f} do {min(a, b):.2f}")
print(f"lub:    od {max(a, b):.2f} do {min(1, a + b):.2f}")
print(f"czyste: od {1 - min(1, a + b):.2f} do {1 - max(a, b):.2f}")
print(f"gdyby niezależne: oba = {a * b:.3f}")`;

const SQL_DAY = `SELECT
  COUNT(*) AS sesje,
  COUNTIF(przyciecie) AS z_przycieciem,
  COUNTIF(blad) AS z_bledem,
  COUNTIF(blad AND przyciecie) AS oba,
  SAFE_DIVIDE(COUNTIF(blad OR przyciecie), COUNT(*)) AS szansa_lub,
  SAFE_DIVIDE(COUNTIF(NOT blad AND NOT przyciecie), COUNT(*)) AS szansa_czyste
FROM \`projekt.stacja.sesje\`
WHERE DATE(czas_startu) = DATE '2026-11-10';`;

const SQL_RULE = `WITH s AS (
  SELECT
    IFNULL(blad, FALSE) AS blad,              -- sesja bez wpisu = bez błędu
    IFNULL(przyciecie, FALSE) AS przyciecie
  FROM \`projekt.stacja.sesje\`
  WHERE DATE(czas_startu) = DATE '2026-11-10'
)
SELECT
  SAFE_DIVIDE(COUNTIF(blad OR przyciecie), COUNT(*)) AS lub_wprost,
  SAFE_DIVIDE(COUNTIF(przyciecie) + COUNTIF(blad) - COUNTIF(blad AND przyciecie), COUNT(*)) AS lub_z_reguly,
  SAFE_DIVIDE(COUNTIF(blad AND przyciecie), COUNT(*)) AS oba_zmierzone,
  SAFE_DIVIDE(COUNTIF(przyciecie), COUNT(*)) * SAFE_DIVIDE(COUNTIF(blad), COUNT(*)) AS iloczyn
FROM s;`;

export const sheet: Sheet = {
  words: [
    { name: 'szansa zdarzenia', formula: 'sesje, w których zaszło / wszystkie sesje = pole zdarzenia na kwadracie' },
    { name: 'nie A', formula: '1 − szansa A', note: `Brak przycięcia: 1 − ${sz(A)} = ${sz(1 - A)}.` },
    {
      name: 'A lub B',
      formula: 'szansa A + szansa B − szansa (A i B)',
      note: `Przycięcie lub błąd: ${sz(A)} + ${sz(B)} − ${sz(AB)} = ${sz(U)}. Część wspólną odejmujemy raz, bo dodawanie liczy ją dwa razy.`,
    },
    { name: 'A lub B, gdy A i B są rozłączne', formula: 'szansa A + szansa B', note: 'Tylko wtedy, gdy żaden przypadek nie spełnia obu warunków naraz.' },
    {
      name: 'szansa (A i B), gdy jej nie zmierzono',
      formula: 'od większej z liczb: 0 i (szansa A + szansa B − 1), do mniejszej z szans A, B',
      note: `Z samych odsetków wynika tylko przedział: tu ${sz(BD.andLo)}…${sz(BD.andHi)}. Dolny koniec to 0, dopóki szansa A + szansa B nie przekracza 1. Gdy przekracza, zdarzenia muszą się nakładać, np. ${sz(OVER_A)} i ${sz(OVER_B)} dają co najmniej ${sz(bounds(OVER_A, OVER_B).andLo)} — stąd \`max(0, a + b - 1)\` w kodzie niżej. Konkretną wartość trzeba zmierzyć w danych; iloczyn szans to tylko świat bez związku między zdarzeniami.`,
    },
    { name: 'szansa (A lub B) — granica sumy', formula: 'szansa (A lub B) ≤ szansa A + szansa B', note: `Zawsze prawdziwe; tu ${sz(U)} ≤ ${sz(A + B)}.` },
    { name: 'żadne (ani A, ani B)', formula: '1 − szansa (A lub B)', note: `Sesje czyste: 1 − ${sz(U)} = ${sz(1 - U)}.` },
  ],
  symbols: [
    { tex: 'A^{c}', words: '„nie A”: zdarzenie przeciwne, wszystko poza A; litera c od angielskiego complement' },
    { tex: 'A \\cup B', words: '„A lub B”: suma zdarzeń, przypadki spełniające co najmniej jeden warunek; znak ∪ czytaj „lub”' },
    { tex: 'A \\cap B', words: '„A i B”: część wspólna, przypadki spełniające oba warunki; znak ∩ czytaj „i”' },
    { tex: 'P(A \\cup B) = P(A) + P(B) - P(A \\cap B)', words: 'P(…) to szansa zdarzenia w nawiasie: szansa „A lub B” = szansa A + szansa B − szansa „A i B”' },
    { tex: 'A \\cap B = \\varnothing', words: '„A i B nie mają wspólnych wyników” (zdarzenia rozłączne); znak ∅ to zbiór pusty' },
    { tex: 'P(A \\cup B) \\le P(A) + P(B)', words: 'granica sumy: szansa „A lub B” jest najwyżej sumą szans; znak ≤ czytaj „mniejsze lub równe”' },
  ],
  english: [
    { pl: 'zdarzenie przeciwne', en: 'complement' },
    { pl: 'suma zdarzeń', en: 'union' },
    { pl: 'część wspólna', en: 'intersection' },
    { pl: 'zdarzenia rozłączne', en: 'disjoint events (mutually exclusive)' },
    { pl: 'reguła dodawania', en: 'addition rule (inclusion–exclusion)' },
    { pl: 'granica sumy', en: "union bound (Boole's inequality)" },
    { pl: 'kwadrat jednostkowy', en: 'unit square' },
  ],
  python: [
    {
      title: '„Lub”, „i”, „żadne” z kolumn tak/nie (pandas)',
      code: PY_FLAGS,
      note: `Wynik (program pisze kropkę dziesiętną): lub = ${sz(U)}, oba = ${sz(AB)}, czyste = ${sz(1 - U)}; reguła dodawania daje to samo. Operator \`|\` to „lub”, \`&\` — „i”, \`~\` — „nie” (na kolumnach pandas, nie \`or\`/\`and\`/\`not\`). Puste wartości zamień najpierw na \`False\`: \`df[["blad", "przyciecie"]].fillna(False)\`.`,
    },
    {
      title: 'Granice z samych odsetków',
      code: PY_BOUNDS,
      note: `Wynik: oba od ${sz(BD.andLo)} do ${sz(BD.andHi)}, lub od ${sz(BD.orLo)} do ${sz(BD.orHi)}, czyste od ${sz(BD.noneLo)} do ${sz(BD.noneHi)}; iloczyn ${fmtFixed(A * B, 3)} to jeden punkt w przedziale „oba”.`,
    },
  ],
  sql: [
    {
      title: 'Jeden dzień: przycięcie, błąd, oba, „lub”, czyste',
      code: SQL_DAY,
      note: 'Uwaga na NULL: dla sesji bez wpisu `blad` jest NULL, a wtedy `NOT blad` też jest NULL i `COUNTIF` takiej sesji nie liczy — czystych wyjdzie za mało. Rozwiązanie w następnym zapytaniu: `IFNULL(blad, FALSE)`.',
    },
    {
      title: 'Reguła dodawania i iloczyn na tych samych danych',
      code: SQL_RULE,
      note: '`lub_wprost` i `lub_z_reguly` muszą wyjść równe. `iloczyn` porównaj z `oba_zmierzone`: gdy się wyraźnie różnią, problemy są powiązane i mnożyć szans nie wolno (lekcja 2.4).',
    },
  ],
  links: [
    { label: 'Wszystkie możliwe wyniki: zdarzenie jako zbiór wyników', lessonId: '2.2' },
    { label: 'Prawdopodobieństwo warunkowe i niezależność', lessonId: '2.4' },
    { label: 'Co najmniej raz: szansa „nie” w wielu powtórzeniach', lessonId: '2.6' },
    { label: 'Wiele porównań naraz: poprawka Bonferroniego stoi na granicy sumy', lessonId: '7.8' },
  ],
};
