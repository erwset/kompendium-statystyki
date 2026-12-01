/**
 * Hasła słownika z lekcji 1.9 (scalane w src/content/glossary.ts): standaryzacja, grupa odniesienia.
 * Żadne z nich nie ma hasła w innej lekcji ani na liście bazowej („wynik z” wprowadza lekcja 1.6).
 */
import type { GlossaryEntry } from '../../engine/types';

const L = ['1.9'];

const entries: GlossaryEntry[] = [
  {
    id: 'standaryzacja',
    pl: 'standaryzacja',
    en: 'standardization',
    definition: 'Przeliczenie wszystkich wartości kolumny na wyniki z: odjęcie średniej i podzielenie przez odchylenie, żeby kolumny w różnych jednostkach dało się zestawić; kształtu rozkładu nie zmienia.',
    lessons: L,
    symbol: { tex: 'z_i = \\frac{x_i - \\bar{x}}{s}', words: 'wynik z wartości numer i = (wartość − średnia) / odchylenie' },
  },
  {
    id: 'grupa odniesienia',
    pl: 'grupa odniesienia',
    en: 'reference group',
    definition: 'Zbiór sesji, z którego bierzemy średnią i odchylenie do wyniku z; ta sama sesja względem innej grupy ma inny wynik z.',
    lessons: L,
  },
];

export default entries;
