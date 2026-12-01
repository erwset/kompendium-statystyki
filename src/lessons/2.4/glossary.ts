/**
 * Hasła słownika lekcji 2.4. Scalane automatycznie przez src/content/glossary.ts
 * (hasła „prawdopodobieństwo warunkowe” i „niezależność” są już w liście bazowej — z lekcją 2.4).
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'zdarzenie',
    pl: 'zdarzenie',
    en: 'event',
    definition: 'Coś, co w jednym przypadku zachodzi albo nie — na przykład „w sesji była awaria”; szansa zdarzenia to część przypadków, w których zaszło.',
    lessons: ['2.4'],
    symbol: { tex: 'A', words: 'zdarzenie A' },
  },
  {
    id: 'część wspólna',
    pl: 'część wspólna (zdarzenie „i”)',
    en: 'intersection',
    definition: 'Przypadki, które spełniają oba warunki naraz — na przykład sesje z awarią na słabym sprzęcie.',
    lessons: ['2.4'],
    symbol: { tex: 'A \\cap B', words: 'A i B' },
  },
  {
    id: 'suma zdarzeń',
    pl: 'suma zdarzeń (zdarzenie „lub”)',
    en: 'union',
    definition: 'Przypadki, które spełniają co najmniej jeden z warunków; licząc ich szansę, część wspólną bierze się tylko raz.',
    lessons: ['2.4'],
    symbol: { tex: 'A \\cup B', words: 'A lub B' },
  },
  {
    id: 'zdarzenie przeciwne',
    pl: 'zdarzenie przeciwne (zdarzenie „nie”)',
    en: 'complement',
    definition: 'Wszystkie przypadki, w których zdarzenie nie zaszło; jego szansa to 1 minus szansa zdarzenia.',
    lessons: ['2.4'],
    symbol: { tex: 'A^{c}', words: 'nie A' },
  },
  {
    id: 'kwadrat jednostkowy',
    pl: 'kwadrat jednostkowy',
    en: 'unit square',
    definition: 'Kwadrat, który przedstawia cały świat (całe jego pole to wszystkie przypadki): szerokość pasa to udział grupy, wysokość w pasie to szansa w tej grupie, a pole prostokąta — jaka część całości to przypadki „i”.',
    lessons: ['2.4'],
  },
  {
    id: 'tabela 2×2',
    pl: 'tabela 2×2 (tabela krzyżowa)',
    en: 'contingency table',
    definition: 'Tabela liczebności dwóch cech tak/nie: w każdej z czterech komórek liczba przypadków z daną parą wartości, a na brzegach sumy wierszy i kolumn.',
    lessons: ['2.4', '2.7'],
  },
  {
    id: 'drzewo prawdopodobieństwa',
    pl: 'drzewo prawdopodobieństwa',
    en: 'probability tree',
    definition: 'Rysunek, w którym świat dzieli się najpierw według jednej cechy, potem według drugiej; na gałęziach stoją szanse warunkowe, a iloczyn szans wzdłuż ścieżki to szansa „i”.',
    lessons: ['2.4'],
  },
  {
    id: 'reguła łańcuchowa',
    pl: 'reguła łańcuchowa (łańcuch warunków)',
    en: 'chain rule',
    definition: 'Szansa przejścia kilku kroków po kolei to iloczyn szans każdego kroku, liczonych tylko wśród tych, którzy przeszli poprzednie; działa także dla zdarzeń zależnych.',
    lessons: ['2.4'],
    symbol: { tex: 'P(A \\cap B) = P(A)\\,P(B \\mid A)', words: 'szansa A i B = szansa A razy szansa B pod warunkiem A' },
  },
  {
    id: 'obciążenie doboru',
    pl: 'obciążenie doboru',
    en: 'selection bias',
    definition: 'Przesunięcie wyniku, które bierze się z tego, że do danych trafiają tylko niektóre przypadki — na przykład tylko sesje, które dotarły do Warsztatu.',
    lessons: ['2.4'],
  },
];

export default entries;
