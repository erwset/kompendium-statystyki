/** Hasła słownika z lekcji 9.6 (scalane w src/content/glossary.ts); żadne nie istnieje w innej lekcji. */
import type { GlossaryEntry } from '../../engine/types';

const L = ['9.6'];

const entries: GlossaryEntry[] = [
  { id: 'zmienna zero-jedynkowa', pl: 'zmienna zero-jedynkowa', en: 'dummy variable', definition: 'Kolumna z 1 dla wierszy z daną kategorią i 0 dla pozostałych; pozwala wpisać kategorię do modelu liczbowego.', lessons: L },
  { id: 'kategoria odniesienia', pl: 'kategoria odniesienia', en: 'reference category', definition: 'Kategoria bez własnej kolumny 0/1; współczynniki pozostałych kategorii mówią, o ile różnią się od niej.', lessons: L },
  { id: 'kolumna interakcji', pl: 'kolumna interakcji', en: 'interaction term', definition: 'Iloczyn dwóch kolumn w modelu; jej współczynnik mówi, o ile wpływ jednej kolumny zmienia się z drugą, na przykład o różnicę nachyleń grup.', lessons: L,
    symbol: { tex: 'x \\cdot d', words: 'obiekty razy kolumna 0/1: dla grupy odniesienia zawsze 0, dla drugiej grupy równa liczbie obiektów' } },
];

export default entries;
