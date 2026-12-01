/** Hasła słownika z lekcji 12.8. Wprowadza: średni FPS, chwilowy FPS, średnia harmoniczna, 1% najgorszych klatek, przycięcie. */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  { id: 'średni fps', pl: 'średni FPS', en: 'average FPS', definition: 'Liczba klatek podzielona przez łączny czas w sekundach; to samo co 1000 podzielone przez średni czas klatki w milisekundach.', lessons: ['12.8'] },
  { id: 'chwilowy fps', pl: 'chwilowy FPS', en: 'instantaneous FPS', definition: '1000 podzielone przez czas jednej klatki w milisekundach; ich zwykła średnia zawyża średni FPS, bo szybkie klatki są liczniejsze.', lessons: ['12.8'] },
  { id: 'średnia harmoniczna', pl: 'średnia harmoniczna', en: 'harmonic mean', definition: 'Liczba wartości podzielona przez sumę ich odwrotności; właściwa średnia dla wielkości typu „ile na sekundę”, gdy każda wartość opisuje tyle samo pracy (jedną klatkę).', lessons: ['12.8'], symbol: { tex: 'H = n / \\sum_i (1 / x_i)', words: 'n wartości podzielone przez sumę ich odwrotności' } },
  { id: '1% najgorszych klatek', pl: '1% najgorszych klatek', en: '1% low', definition: 'FPS policzony z najdłuższego 1% czasów klatek (1000 przez ich średnią); mówi o szarpaniu, którego średnia nie widzi.', lessons: ['12.8'] },
  { id: 'przycięcie', pl: 'przycięcie', en: 'stutter', definition: 'Klatka dłuższa niż ustalony próg (w kompendium 50 ms), liczona jako zdarzenie i porównywana tempem na minutę gry albo na 1000 klatek.', lessons: ['12.8'] },
];
export default entries;
