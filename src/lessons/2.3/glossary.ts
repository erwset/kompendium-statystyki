/**
 * Hasła słownika lekcji 2.3 (scalane w src/content/glossary.ts w kolejności spisu, więc 2.3 stoi przed 2.4).
 * Cztery hasła istniały już w glossary lekcji 2.4 (kwadrat jednostkowy, zdarzenie przeciwne, część wspólna,
 * suma zdarzeń): przepisane co do znaku, żeby po scaleniu nie było dwóch różnych definicji — lekcja 2.4
 * dopisuje się do nich przez własny plik. Trzy hasła są nowe.
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'kwadrat jednostkowy',
    pl: 'kwadrat jednostkowy',
    en: 'unit square',
    definition: 'Kwadrat, który przedstawia cały świat (całe jego pole to wszystkie przypadki): szerokość pasa to udział grupy, wysokość w pasie to szansa w tej grupie, a pole prostokąta — jaka część całości to przypadki „i”.',
    lessons: ['2.3'],
  },
  {
    id: 'zdarzenie przeciwne',
    pl: 'zdarzenie przeciwne (zdarzenie „nie”)',
    en: 'complement',
    definition: 'Wszystkie przypadki, w których zdarzenie nie zaszło; jego szansa to 1 minus szansa zdarzenia.',
    lessons: ['2.3'],
    symbol: { tex: 'A^{c}', words: 'nie A' },
  },
  {
    id: 'część wspólna',
    pl: 'część wspólna (zdarzenie „i”)',
    en: 'intersection',
    definition: 'Przypadki, które spełniają oba warunki naraz — na przykład sesje z awarią na słabym sprzęcie.',
    lessons: ['2.3'],
    symbol: { tex: 'A \\cap B', words: 'A i B' },
  },
  {
    id: 'suma zdarzeń',
    pl: 'suma zdarzeń (zdarzenie „lub”)',
    en: 'union',
    definition: 'Przypadki, które spełniają co najmniej jeden z warunków; licząc ich szansę, część wspólną bierze się tylko raz.',
    lessons: ['2.3'],
    symbol: { tex: 'A \\cup B', words: 'A lub B' },
  },
  {
    id: 'zdarzenia rozłączne',
    pl: 'zdarzenia rozłączne',
    en: 'disjoint events',
    definition: 'Zdarzenia bez wspólnych przypadków, na przykład „start w Holu” i „start w Galerii”; szansa, że zajdą razem, wynosi 0.',
    lessons: ['2.3'],
    symbol: { tex: 'A \\cap B = \\varnothing', words: 'A i B nie mają wspólnych przypadków' },
  },
  {
    id: 'reguła dodawania',
    pl: 'reguła dodawania',
    en: 'addition rule',
    definition: 'Szansa „lub” to suma szans obu zdarzeń minus szansa ich części wspólnej, bo samo dodawanie liczy część wspólną dwa razy.',
    lessons: ['2.3'],
    symbol: { tex: 'P(A \\cup B) = P(A) + P(B) - P(A \\cap B)', words: 'szansa A lub B = szansa A + szansa B − szansa A i B' },
  },
  {
    id: 'granica sumy',
    pl: 'granica sumy',
    en: 'union bound',
    definition: 'Szansa „lub” nigdy nie przekracza sumy szans poszczególnych zdarzeń; to bezpieczne „najwyżej”, gdy części wspólnej nie znamy.',
    lessons: ['2.3'],
    symbol: { tex: 'P(A \\cup B) \\le P(A) + P(B)', words: 'szansa A lub B jest najwyżej sumą szans A i B' },
  },
];

export default entries;
