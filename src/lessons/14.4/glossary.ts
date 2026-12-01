/**
 * Hasła słownika z lekcji 14.4 (scalane w src/content/glossary.ts): analiza pełnych wierszy, mechanizm braków
 * i trzy mechanizmy braków. Żadne nie ma hasła w innej lekcji.
 */
import type { GlossaryEntry } from '../../engine/types';

const L = ['14.4'];

const entries: GlossaryEntry[] = [
  { id: 'analiza pełnych wierszy', pl: 'analiza pełnych wierszy', en: 'complete-case analysis', definition: 'Liczenie tylko z wierszy, w których potrzebna wartość jest; tak domyślnie liczą średnią SQL i pandas.', lessons: L },
  { id: 'mechanizm braków', pl: 'mechanizm braków', en: 'missingness mechanism', definition: 'Reguła, według której wartości znikają z danych.', lessons: L },
  {
    id: 'braki zupełnie losowe', pl: 'braki zupełnie losowe', en: 'missing completely at random',
    definition: 'Braki, w których szansa zniknięcia wartości jest taka sama dla każdego wiersza, więc pełne wiersze są losową próbą.', lessons: L,
    symbol: { tex: 'P(R = 1 \\mid Y, X) = P(R = 1)', words: 'szansa, że wartość jest widoczna, nie zależy od niczego' },
  },
  {
    id: 'braki zależne od widocznych danych', pl: 'braki zależne od widocznych danych', en: 'missing at random',
    definition: 'Braki, w których szansa zniknięcia wartości zależy tylko od kolumny, którą widzimy (na przykład sprzętu), a w każdej jej grupie braki są losowe.', lessons: L,
    symbol: { tex: 'P(R = 1 \\mid Y, X) = P(R = 1 \\mid X)', words: 'szansa, że wartość jest widoczna, zależy tylko od widocznej kolumny X' },
  },
  {
    id: 'braki zależne od brakującej wartości', pl: 'braki zależne od brakującej wartości', en: 'missing not at random',
    definition: 'Braki, w których szansa zniknięcia zależy od samej nieznanej wartości (na przykład sesja z awarią nie wysyła logu), więc danych nie da się naprawić bez dodatkowej wiedzy.', lessons: L,
  },
];

export default entries;
