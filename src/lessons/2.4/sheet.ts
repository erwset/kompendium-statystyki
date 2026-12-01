/**
 * Lekcja 2.4 — ściąga: wzory słowne, te same wzory w symbolach, terminy PL–EN, kod, odnośniki.
 *
 * Fragmenty kodu to krótkie, kompletne programy. Liczby sesji w kodzie Pythona i C# pochodzą ze świata
 * lekcji (ta sama tabela co w krokach) — wstawiane przy budowie ściągi, nie przepisane ręcznie.
 * Python i C# zostały uruchomione w tej postaci; SQL jest sprawdzony pod składnię BigQuery, ale
 * lokalnie nie da się go uruchomić (nazwy tabel i dat to przykład).
 */
import type { Sheet } from '../../engine/types';
import { BASE } from './model';

const B = BASE;
/** Liczba w kodzie: zwykłe cyfry, bez separatora tysięcy. */
const n = (x: number): string => String(x);

const PY_CROSSTAB = `import pandas as pd

# tabela sesji: jeden wiersz = jedna sesja (w praktyce: pd.read_csv albo zapytanie do bazy)
sesje = pd.DataFrame({
    "sprzet": ["słaby"] * ${n(B.weak)} + ["mocny"] * ${n(B.strong)},
    "awaria": [True] * ${n(B.crashWeak)} + [False] * ${n(B.weak - B.crashWeak)} + [True] * ${n(B.crashStrong)} + [False] * ${n(B.strong - B.crashStrong)},
})

# tabela 2×2 z sumami wierszy i kolumn
print(pd.crosstab(sesje["sprzet"], sesje["awaria"], margins=True, margins_name="razem"))

# szansa awarii pod warunkiem sprzętu: każdy WIERSZ dzielimy przez jego sumę
print(pd.crosstab(sesje["sprzet"], sesje["awaria"], normalize="index").round(3))

# szansa sprzętu pod warunkiem awarii: każdą KOLUMNĘ dzielimy przez jej sumę
print(pd.crosstab(sesje["sprzet"], sesje["awaria"], normalize="columns").round(3))`;

const PY_INDEPENDENCE = `import pandas as pd

sesje = pd.DataFrame({
    "sprzet": ["słaby"] * ${n(B.weak)} + ["mocny"] * ${n(B.strong)},
    "awaria": [True] * ${n(B.crashWeak)} + [False] * ${n(B.weak - B.crashWeak)} + [True] * ${n(B.crashStrong)} + [False] * ${n(B.strong - B.crashStrong)},
})
slaby = sesje["sprzet"] == "słaby"

p_awaria = sesje["awaria"].mean()                 # średnia z prawda/fałsz = częstość
p_slaby = slaby.mean()
p_oba = (sesje["awaria"] & slaby).mean()          # „i”: oba warunki naraz
p_lub = (sesje["awaria"] | slaby).mean()          # „lub”: co najmniej jeden
p_awaria_gdy_slaby = sesje.loc[slaby, "awaria"].mean()   # świat zawężony do słabego sprzętu

print(f"i: {p_oba:.3f}   lub: {p_lub:.3f} = {p_awaria:.3f} + {p_slaby:.3f} - {p_oba:.3f}")
print(f"awaria pod warunkiem słabego: {p_awaria_gdy_slaby:.3f}, awaria ogółem: {p_awaria:.3f}")
print(f"iloczyn {p_awaria:.3f} × {p_slaby:.3f} = {p_awaria * p_slaby:.4f}, w danych: {p_oba:.4f}")
print(f"„i” / iloczyn = {p_oba / (p_awaria * p_slaby):.2f}   (1 = brak związku; im dalej od 1, tym silniejsza zależność)")
print(f"awaria wśród słabych {p_awaria_gdy_slaby:.3f} wobec {p_awaria:.3f} ogółem — porównaj te dwie liczby, nie szukaj równości co do ostatniej cyfry")`;

const PY_FUNNEL = `import pandas as pd

# lejek: sesja może dotrzeć do Warsztatu tylko z Galerii, a ukończyć zadanie tylko w Warsztacie
lejek = pd.DataFrame({
    "galeria":  [True] * ${n(B.gallery)} + [False] * ${n(B.n - B.gallery)},
    "warsztat": [True] * ${n(B.workshop)} + [False] * ${n(B.n - B.workshop)},
    "zadanie":  [True] * ${n(B.task)} + [False] * ${n(B.n - B.task)},
})

p_galeria = lejek["galeria"].mean()
p_warsztat = lejek.loc[lejek["galeria"], "warsztat"].mean()    # wśród sesji z Galerii
p_zadanie = lejek.loc[lejek["warsztat"], "zadanie"].mean()     # wśród sesji z Warsztatu

print(f"cały lejek = {p_galeria:.2f} × {p_warsztat:.2f} × {p_zadanie:.2f} = {p_galeria * p_warsztat * p_zadanie:.2f}")
print(f"sprawdzenie wprost: {lejek['zadanie'].mean():.2f}")`;

const SQL_GIVEN_HW = `-- szansa awarii pod warunkiem sprzętu: mianownik = sesje w grupie
SELECT
  sprzet,
  COUNT(*) AS sesje,
  COUNTIF(awaria) AS z_awaria,
  SAFE_DIVIDE(COUNTIF(awaria), COUNT(*)) AS szansa_awarii_w_grupie
FROM \`projekt.stacja.sesje\`
WHERE DATE(start_sesji) = DATE '2026-11-10'
GROUP BY sprzet
ORDER BY sprzet;`;

const SQL_GIVEN_CRASH = `-- szansa sprzętu pod warunkiem awarii: mianownik = wszystkie awarie
SELECT
  sprzet,
  COUNTIF(awaria) AS z_awaria,
  SAFE_DIVIDE(COUNTIF(awaria), SUM(COUNTIF(awaria)) OVER ()) AS udzial_wsrod_awarii
FROM \`projekt.stacja.sesje\`
WHERE DATE(start_sesji) = DATE '2026-11-10'
GROUP BY sprzet
ORDER BY sprzet;`;

const SQL_INDEPENDENCE = `-- niezależność: czy szansa „i” równa się iloczynowi szans?
SELECT
  SAFE_DIVIDE(COUNTIF(awaria AND sprzet = 'słaby'), COUNT(*)) AS szansa_i,
  SAFE_DIVIDE(COUNTIF(awaria), COUNT(*)) * SAFE_DIVIDE(COUNTIF(sprzet = 'słaby'), COUNT(*)) AS iloczyn,
  SAFE_DIVIDE(COUNTIF(awaria AND sprzet = 'słaby'), COUNTIF(sprzet = 'słaby')) AS awaria_pod_warunkiem_slabego,
  SAFE_DIVIDE(COUNTIF(awaria), COUNT(*)) AS awaria_ogolem
FROM \`projekt.stacja.sesje\`
WHERE DATE(start_sesji) = DATE '2026-11-10';`;

const SQL_FUNNEL = `-- lejek jako łańcuch szans warunkowych
SELECT
  SAFE_DIVIDE(COUNTIF(galeria), COUNT(*)) AS galeria,
  SAFE_DIVIDE(COUNTIF(galeria AND warsztat), COUNTIF(galeria)) AS warsztat_pod_warunkiem_galerii,
  SAFE_DIVIDE(COUNTIF(galeria AND warsztat AND zadanie), COUNTIF(galeria AND warsztat)) AS zadanie_pod_warunkiem_warsztatu,
  SAFE_DIVIDE(COUNTIF(galeria AND warsztat AND zadanie), COUNT(*)) AS caly_lejek
FROM \`projekt.stacja.sesje\`
WHERE DATE(start_sesji) = DATE '2026-11-10';`;

const CS_CONDITIONAL = `using System;
using System.Collections.Generic;
using System.Linq;

class SzanseWarunkowe
{
    static void Main()
    {
        // tabela sesji: (sprzęt, czy była awaria) — w praktyce rekordy wczytane z logów
        var sesje = new List<(string Sprzet, bool Awaria)>();
        void Dodaj(string sprzet, int zAwaria, int bezAwarii)
        {
            for (int i = 0; i < zAwaria; i++) sesje.Add((sprzet, true));
            for (int i = 0; i < bezAwarii; i++) sesje.Add((sprzet, false));
        }
        Dodaj("słaby", ${n(B.crashWeak)}, ${n(B.weak - B.crashWeak)});
        Dodaj("mocny", ${n(B.crashStrong)}, ${n(B.strong - B.crashStrong)});

        int wszystkieAwarie = sesje.Count(s => s.Awaria);
        foreach (var grupa in sesje.GroupBy(s => s.Sprzet))
        {
            int wGrupie = grupa.Count();
            int zAwaria = grupa.Count(s => s.Awaria);
            double awariaGdySprzet = (double)zAwaria / wGrupie;          // mianownik: sesje w grupie
            double sprzetGdyAwaria = (double)zAwaria / wszystkieAwarie;  // mianownik: wszystkie awarie
            Console.WriteLine($"{grupa.Key}: awaria pod warunkiem sprzętu = {zAwaria}/{wGrupie} = {awariaGdySprzet:F3}");
            Console.WriteLine($"{grupa.Key}: sprzęt pod warunkiem awarii = {zAwaria}/{wszystkieAwarie} = {sprzetGdyAwaria:F3}");
        }
    }
}`;

const CS_FUNNEL = `using System;
using System.Collections.Generic;
using System.Linq;

class Lejek
{
    static void Main()
    {
        // (Galeria, Warsztat, zadanie) dla każdej sesji — w praktyce z logów
        var sesje = new List<(bool Galeria, bool Warsztat, bool Zadanie)>();
        void Dodaj(bool g, bool w, bool z, int ile) { for (int i = 0; i < ile; i++) sesje.Add((g, w, z)); }
        Dodaj(true, true, true, ${n(B.task)});
        Dodaj(true, true, false, ${n(B.workshop - B.task)});
        Dodaj(true, false, false, ${n(B.gallery - B.workshop)});
        Dodaj(false, false, false, ${n(B.n - B.gallery)});

        var wGalerii = sesje.Where(s => s.Galeria).ToList();
        var wWarsztacie = wGalerii.Where(s => s.Warsztat).ToList();
        double galeria = (double)wGalerii.Count / sesje.Count;
        double warsztat = (double)wWarsztacie.Count / wGalerii.Count;            // pod warunkiem Galerii
        double zadanie = (double)wWarsztacie.Count(s => s.Zadanie) / wWarsztacie.Count; // pod warunkiem Warsztatu
        Console.WriteLine($"cały lejek = {galeria:F2} × {warsztat:F2} × {zadanie:F2} = {galeria * warsztat * zadanie:F2}");
        Console.WriteLine($"sprawdzenie wprost: {(double)sesje.Count(s => s.Zadanie) / sesje.Count:F2}");
    }
}`;

export const sheet: Sheet = {
  words: [
    { name: 'A, B, C we wzorach', formula: 'dowolne zdarzenia, czyli cechy sesji, które zaszły albo nie', note: 'Na przykład A — awaria, B — słaby sprzęt, C — ukończone zadanie.' },
    { name: 'szansa (bez warunku)', formula: 'liczba pasujących sesji / liczba wszystkich sesji', note: 'Działa, gdy losujemy jedną sesję i każda ma tę samą szansę trafienia.' },
    { name: 'szansa „i” (część wspólna)', formula: 'sesje spełniające oba warunki / wszystkie sesje', note: 'Nigdy nie jest większa od szansy żadnego z warunków osobno.' },
    { name: 'szansa „lub” (suma zdarzeń)', formula: 'szansa A + szansa B − szansa (A i B)', note: 'Część wspólną odejmujemy raz, bo dodając obie szanse liczymy ją dwa razy.' },
    { name: 'szansa „nie” (zdarzenie przeciwne)', formula: '1 − szansa zdarzenia' },
    {
      name: 'szansa A pod warunkiem B',
      formula: 'sesje (A i B) / sesje z B',
      note: 'Warunek zawęża świat: w mianowniku stoją tylko sesje z B. „A pod warunkiem B” i „B pod warunkiem A” mają ten sam licznik i różne mianowniki.',
    },
    {
      name: 'niezależność',
      formula: 'szansa A pod warunkiem B = szansa A',
      note: 'Tylko wtedy szansa (A i B) = szansa A × szansa B. Na kwadracie jednostkowym: pomarańczowe sięga tej samej wysokości w każdym pasie.',
    },
    {
      name: 'łańcuch warunków (reguła łańcuchowa)',
      formula: 'szansa (A i B i C) = szansa A × szansa B pod warunkiem A × szansa C pod warunkiem (A i B)',
      note: 'Działa zawsze, także dla zdarzeń zależnych — każdy czynnik liczymy w świecie zawężonym przez poprzednie.',
    },
    { name: 'pole na kwadracie jednostkowym', formula: 'szerokość pasa (udział grupy) × wysokość (szansa w grupie) = szansa „i”' },
  ],
  symbols: [
    { tex: 'P(A \\cap B) = \\frac{|A \\cap B|}{|\\Omega|}', words: 'szansa „A i B” (P od angielskiego probability — szansa; znak ∩ czytaj „i”, „część wspólna”) =liczba sesji spełniających oba warunki podzielona przez liczbę wszystkich sesji (Ω, omega — cały świat; pionowe kreski — „ile elementów”)' },
    { tex: 'P(A \\cup B) = P(A) + P(B) - P(A \\cap B)', words: 'szansa „A lub B” (znak ∪ czytaj „lub”, „suma zdarzeń”) = szansa A plus szansa B minus szansa części wspólnej' },
    { tex: 'P(A^{c}) = 1 - P(A)', words: 'szansa „nie A” (małe c u góry od angielskiego complement — dopełnienie) = 1 minus szansa A' },
    { tex: 'P(A \\mid B) = \\frac{P(A \\cap B)}{P(B)}', words: 'szansa A pod warunkiem B (pionowa kreska czytaj „pod warunkiem”) = szansa „A i B” podzielona przez szansę B — to samo co sesje (A i B) / sesje z B' },
    { tex: 'P(A \\cap B) = P(A)\\,P(B) \\iff P(A \\mid B) = P(A)', words: 'niezależność: szansa „A i B” równa się iloczynowi szans wtedy i tylko wtedy (podwójna strzałka), gdy warunek B nie zmienia szansy A' },
    { tex: 'P(A \\cap B \\cap C) = P(A)\\,P(B \\mid A)\\,P(C \\mid A \\cap B)', words: 'łańcuch warunków: szansa A razy szansa B pod warunkiem A razy szansa C pod warunkiem „A i B” (lejek: Galeria, Warsztat, zadanie)' },
  ],
  english: [
    { pl: 'zdarzenie', en: 'event' },
    { pl: 'część wspólna („i”)', en: 'intersection (and)' },
    { pl: 'suma zdarzeń („lub”)', en: 'union (or)' },
    { pl: 'zdarzenie przeciwne („nie”)', en: 'complement (not)' },
    { pl: 'prawdopodobieństwo warunkowe', en: 'conditional probability' },
    { pl: 'pod warunkiem', en: 'given' },
    { pl: 'niezależność, zdarzenia niezależne', en: 'independence, independent events' },
    { pl: 'kwadrat jednostkowy', en: 'unit square' },
    { pl: 'tabela 2×2, tabela krzyżowa', en: 'contingency table, crosstab' },
    { pl: 'drzewo prawdopodobieństwa', en: 'probability tree' },
    { pl: 'reguła łańcuchowa', en: 'chain rule' },
    { pl: 'lejek', en: 'funnel' },
    { pl: 'mylenie kierunku warunku', en: 'confusion of the inverse' },
    { pl: 'obciążenie doboru', en: 'selection bias' },
  ],
  python: [
    {
      title: 'Tabela 2×2 i obie szanse warunkowe (pandas)',
      code: PY_CROSSTAB,
      note: '`normalize="index"` dzieli każdy wiersz przez jego sumę — to szansa kolumny pod warunkiem wiersza (awaria pod warunkiem sprzętu). `normalize="columns"` dzieli przez sumę kolumny — warunek w drugą stronę.',
    },
    {
      title: '„I”, „lub”, warunek i sprawdzenie niezależności',
      code: PY_INDEPENDENCE,
      note: 'Średnia z kolumny prawda/fałsz to częstość. `sesje.loc[slaby, "awaria"]` zawęża świat do słabego sprzętu, zanim policzymy średnią.',
    },
    { title: 'Lejek jako łańcuch szans warunkowych', code: PY_FUNNEL, note: 'Każda szansa jest liczona wśród sesji, które przeszły poprzedni etap (`lejek.loc[warunek, kolumna]`).' },
  ],
  sql: [
    {
      title: 'Szansa awarii pod warunkiem sprzętu',
      code: SQL_GIVEN_HW,
      note: 'Założenia: tabela ma jeden wiersz na sesję, kolumny `sprzet` (STRING), `awaria` (BOOL), `start_sesji` (TIMESTAMP). `GROUP BY` zawęża świat do grupy, więc `COUNT(*)` jest mianownikiem warunku. `SAFE_DIVIDE` zwraca NULL zamiast błędu przy pustej grupie.',
    },
    {
      title: 'Szansa sprzętu pod warunkiem awarii',
      code: SQL_GIVEN_CRASH,
      note: '`SUM(COUNTIF(awaria)) OVER ()` to suma awarii ze wszystkich grup (funkcja okna liczona po grupowaniu) — mianownik warunku „pod warunkiem awarii”.',
    },
    { title: 'Iloczyn kontra szansa „i”', code: SQL_INDEPENDENCE, note: 'Gdy `szansa_i` wyraźnie różni się od `iloczyn`, zdarzenia są zależne i mnożyć samych szans nie wolno.' },
    {
      title: 'Lejek: Galeria → Warsztat → zadanie',
      code: SQL_FUNNEL,
      note: 'Kolumny `galeria`, `warsztat`, `zadanie` typu BOOL. Warunki z `AND` pilnują, żeby mianownikiem zawsze byli ci, którzy przeszli poprzedni etap — nawet gdy w danych zdarzy się sesja z Warsztatem, ale bez Galerii.',
    },
  ],
  csharp: [
    {
      title: 'Obie szanse warunkowe z tabeli sesji (LINQ)',
      code: CS_CONDITIONAL,
      note: '`GroupBy` zawęża świat do grupy sprzętu. Rzutowanie `(double)` jest konieczne: dzielenie dwóch liczb całkowitych obcina wynik do zera.',
    },
    { title: 'Lejek jako łańcuch warunków (LINQ)', code: CS_FUNNEL },
  ],
  links: [
    { label: 'Częstość i prawdopodobieństwo', lessonId: '2.1' },
    { label: 'Reguły „nie”, „lub”, „i” na kwadracie jednostkowym', lessonId: '2.3' },
    { label: 'Prawdopodobieństwo całkowite: drzewo grup i szans w grupach', lessonId: '2.5' },
    { label: 'Wzór Bayesa: odwracanie warunku', lessonId: '2.7' },
    { label: 'Rozkład łączny, brzegowy i warunkowy', lessonId: '2.13' },
    { label: 'Paradoks Simpsona: skład grup odwraca wniosek', lessonId: '1.14' },
    { label: 'Obciążenia doboru: ukryte warunki w danych', lessonId: '5.12' },
    { label: 'Pięć wyjaśnień zależności — zależność to nie przyczyna', lessonId: '11.1' },
  ],
};
