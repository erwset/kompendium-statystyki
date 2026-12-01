/**
 * Hasła słownika wprowadzane przez lekcję 5.11. „Szansa wylosowania” i „waga” mają hasła z 5.9 — tu ich definicje
 * co do znaku (scalenie dopisuje 5.11 do listy lekcji).
 */
import type { GlossaryEntry } from '../../engine/types';

const L = ['5.11'];
const entries: GlossaryEntry[] = [
  {
    id: 'próbkowanie adaptacyjne',
    pl: 'próbkowanie adaptacyjne',
    en: 'adaptive sampling',
    definition: 'Schemat, w którym szansa zapisu zmienia się w czasie albo zależnie od ruchu czy wyniku.',
    lessons: L,
    symbol: { tex: '\\pi_i(t)', words: 'szansa wylosowania rekordu i w chwili t' },
  },
  {
    id: 'limit zapisu',
    pl: 'limit zapisu',
    en: 'rate limiting',
    definition: 'Górna granica liczby rekordów zapisywanych w oknie czasu; przy dużym ruchu obniża szansę zapisu.',
    lessons: L,
  },
  {
    id: 'ślad',
    pl: 'ślad',
    en: 'trace',
    definition: 'Wszystkie rekordy jednej sesji (albo jednej operacji), które chcemy zachować razem.',
    lessons: L,
  },
  {
    id: 'decyzja na początku śladu',
    pl: 'decyzja na początku śladu',
    en: 'head-based sampling',
    definition: 'Sesja trafia do próby albo nie w chwili startu, zanim wiadomo, jak się skończy.',
    lessons: L,
  },
  {
    id: 'decyzja na końcu śladu',
    pl: 'decyzja na końcu śladu',
    en: 'tail-based sampling',
    definition: 'O zachowaniu sesji decydujemy po jej zakończeniu, np. zostawiając wszystkie z awarią.',
    lessons: L,
  },
  {
    id: 'szansa wylosowania',
    pl: 'szansa wylosowania',
    en: 'inclusion probability',
    definition: 'Szansa, z jaką dany wiersz trafił do próby; zapisana przy wierszu pozwala odwrócić próbkowanie.',
    lessons: L,
    symbol: { tex: '\\pi_i', words: 'szansa wylosowania wiersza numer i' },
  },
  {
    id: 'waga',
    pl: 'waga',
    en: 'weight',
    definition: 'Liczba mówiąca, jak mocno wartość wpływa na średnią, np. liczba próbek sesji.',
    lessons: L,
    symbol: { tex: 'w_i', words: 'waga wartości numer i' },
  },
];

export default entries;
