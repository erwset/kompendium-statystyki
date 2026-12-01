/**
 * Hasła słownika z lekcji 14.6 (scalane w src/content/glossary.ts). Żadne nie ma hasła w innej lekcji.
 */
import type { GlossaryEntry } from '../../engine/types';

const L = ['14.6'];

const entries: GlossaryEntry[] = [
  { id: 'metryka z mnóstwem zer', pl: 'metryka z mnóstwem zer', en: 'zero-inflated metric', definition: 'Metryka, w której większość graczy ma zero, a nieliczni duże wartości, na przykład zakupy albo zgłoszenia błędów.', lessons: L },
  { id: 'odsetek płacących', pl: 'odsetek płacących', en: 'conversion rate', definition: 'Część graczy, którzy wydali cokolwiek: liczba płacących podzielona przez liczbę wszystkich graczy.', lessons: L },
  { id: 'średnia na płacącego', pl: 'średnia na płacącego', en: 'ARPPU', definition: 'Suma wpłat podzielona przez liczbę płacących, a nie wszystkich graczy.', lessons: L },
  {
    id: 'model dwuczęściowy', pl: 'model dwuczęściowy', en: 'two-part model', definition: 'Osobny opis dwóch decyzji gracza: czy w ogóle płaci i ile płaci, jeśli płaci.', lessons: L,
    symbol: { tex: 'E[Y] = P(Y > 0) \\cdot E[Y \\mid Y > 0]', words: 'średnia = szansa zakupu × średnia kwota wśród płacących' },
  },
  { id: 'wieloryb', pl: 'wieloryb', en: 'whale', definition: 'Gracz o wydatkach wielokrotnie większych od reszty, który sam przesuwa średnią.', lessons: L },
];

export default entries;
