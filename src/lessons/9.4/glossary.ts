/** Hasła słownika z lekcji 9.4 (scalane w src/content/glossary.ts); żadne nie istnieje w innej lekcji. */
import type { GlossaryEntry } from '../../engine/types';

const L = ['9.4'];

const entries: GlossaryEntry[] = [
  { id: 'regresja wieloraka', pl: 'regresja wieloraka', en: 'multiple regression', definition: 'Model przewidujący jedną kolumnę z kilku kolumn naraz; dla dwóch kolumn to płaszczyzna w trzech wymiarach.', lessons: L,
    symbol: { tex: '\\hat y = b_0 + b_1 x_1 + b_2 x_2', words: 'przewidywanie = przesunięcie + współczynnik 1 × kolumna 1 + współczynnik 2 × kolumna 2' } },
  { id: 'współczynnik', pl: 'współczynnik', en: 'coefficient', definition: 'Liczba stojąca w modelu przy kolumnie: o ile zmienia się przewidywanie, gdy ta kolumna rośnie o jednostkę, a pozostałe kolumny modelu stoją w miejscu.', lessons: L,
    symbol: { tex: 'b_j', words: 'b z indeksem j: współczynnik przy kolumnie numer j' } },
  { id: 'przy ustalonych pozostałych', pl: 'przy ustalonych pozostałych', en: 'holding other variables constant', definition: 'Sposób czytania współczynnika: zmienia się tylko ta kolumna, wszystkie inne kolumny w modelu stoją w miejscu.', lessons: L },
];

export default entries;
