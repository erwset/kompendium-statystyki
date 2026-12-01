/**
 * Hasła słownika z lekcji 14.25. Osiem nowych haseł na początku; dalej hasła z wcześniejszych lekcji przepisane co do znaku,
 * żeby 14.25 trafiła na ich listy.
 */
import type { GlossaryEntry } from '../../engine/types';

const L = ['14.25'];

const entries: GlossaryEntry[] = [
  { id: 'metaanaliza', pl: 'metaanaliza', en: 'meta-analysis', definition: 'Łączenie wyników wielu badań tego samego pytania w jedno oszacowanie z niepewnością.', lessons: L },
  { id: 'wykres lasu', pl: 'wykres lasu', en: 'forest plot', definition: 'Wykres, w którym każdy test to wiersz z efektem i przedziałem, a na dole stoi romb wyniku łącznego.', lessons: L },
  { id: 'średnia ważona odwrotnością wariancji', pl: 'średnia ważona odwrotnością wariancji', en: 'inverse-variance weighted mean', definition: 'Średnia efektów, w której test waży 1 / błąd², więc dokładniejsze testy mają większy głos.', lessons: L },
  { id: 'model efektu stałego', pl: 'model efektu stałego', en: 'fixed-effect model', definition: 'Założenie, że wszystkie testy mierzą ten sam prawdziwy efekt, a różnią się tylko szumem.', lessons: L },
  { id: 'model efektów losowych', pl: 'model efektów losowych', en: 'random-effects model', definition: 'Założenie, że każdy test (build) ma własny prawdziwy efekt, rozrzucony wokół średniej (rozrzut oznaczamy τ, „tau”).', lessons: L },
  { id: 'q cochrana', pl: 'Q Cochrana', en: "Cochran's Q", definition: 'Ważona suma kwadratów odchyleń wyników testów od efektu łącznego; przy spójnych testach wynosi średnio tyle, ile liczba testów minus jeden.', lessons: L },
  { id: 'i²', pl: 'I²', en: 'I-squared', definition: 'Jaka część widocznego rozrzutu wyników to prawdziwe różnice między testami, a nie szum.', lessons: L },
  { id: 'efekt szuflady', pl: 'efekt szuflady', en: 'file-drawer effect', definition: 'Zawyżenie łącznego efektu, gdy nieudane testy nie trafiają do raportów.', lessons: L },
  { id: 'przedział ufności', pl: 'przedział ufności', en: 'confidence interval', definition: 'Zakres wartości zgodnych z danymi, policzony metodą, która w powtarzanych badaniach obejmuje prawdziwą wartość w podanym odsetku przypadków (np. 95%).', lessons: L },
  { id: 'średnia ważona', pl: 'średnia ważona', en: 'weighted mean', definition: 'Średnia, w której każda wartość liczy się tyle razy, ile wynosi jej waga: suma (waga × wartość) / suma wag.', lessons: L },
  { id: 'moc testu', pl: 'moc testu', en: 'statistical power', definition: 'Szansa, że test wykryje efekt danej wielkości przy danej liczbie obserwacji; zależy od wielkości efektu, rozrzutu i liczebności.', lessons: L },
  { id: 'rozkład chi-kwadrat', pl: 'rozkład chi-kwadrat', en: 'chi-squared distribution', definition: 'Rozkład sumy kwadratów kilku niezależnych wyników z; jego średnia to liczba stopni swobody.', lessons: L },
  { id: 'ściąganie do średniej', pl: 'ściąganie do średniej', en: 'shrinkage', definition: 'Przesunięcie wyniku grupy w stronę średniej wszystkich, tym mocniejsze, im mniej danych ma grupa.', lessons: L },
  { id: 'przedział predykcji', pl: 'przedział predykcji', en: 'prediction interval', definition: 'Zakres, w który z podaną szansą wpadnie następna pojedyncza obserwacja (np. następna sesja); szerszy od przedziału ufności, bo dolicza rozrzut samej sesji.', lessons: L },
  { id: 'klątwa zwycięzcy', pl: 'klątwa zwycięzcy', en: "winner's curse", definition: 'Wynik wybrany dlatego, że był najlepszy z wielu, jest średnio zawyżony względem prawdy.', lessons: L },
];

export default entries;
