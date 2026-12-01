/**
 * Hasła słownika z lekcji 14.1 (scalane w src/content/glossary.ts): cecha, odległość euklidesowa, skupisko,
 * k-średnich, suma kwadratów wewnątrz skupisk, łokieć, sylwetka. Żadne nie ma hasła w innej lekcji.
 */
import type { GlossaryEntry } from '../../engine/types';

const L = ['14.1'];

const entries: GlossaryEntry[] = [
  { id: 'cecha', pl: 'cecha', en: 'feature', definition: 'Jedna liczba opisująca gracza, na przykład minuty w Arenie na sesję.', lessons: L },
  {
    id: 'odległość euklidesowa', pl: 'odległość euklidesowa', en: 'Euclidean distance',
    definition: 'Pierwiastek z sumy kwadratów różnic cech dwóch graczy, czyli odległość „w linii prostej” w przestrzeni cech.', lessons: L,
    symbol: { tex: 'd(x, y) = \\sqrt{\\sum_j (x_j - y_j)^2}', words: 'odległość = pierwiastek z sumy po cechach (różnica cechy)²' },
  },
  { id: 'skupisko', pl: 'skupisko', en: 'cluster', definition: 'Grupa graczy bliższych sobie nawzajem niż innym graczom.', lessons: L },
  { id: 'k-średnich', pl: 'k-średnich', en: 'k-means', definition: 'Algorytm, który na zmianę przypisuje graczy do najbliższego z k środków i przesuwa każdy środek do średniej jego graczy, aż przypisania przestaną się zmieniać.', lessons: L },
  {
    id: 'suma kwadratów wewnątrz skupisk', pl: 'suma kwadratów wewnątrz skupisk', en: 'within-cluster sum of squares',
    definition: 'Suma kwadratów odległości graczy od środków ich skupisk; mniejsza oznacza ciaśniejsze skupiska.', lessons: L,
    symbol: { tex: 'W = \\sum_k \\sum_{i \\in k} \\lVert x_i - \\mu_k \\rVert^2', words: 'suma po skupiskach i ich graczach (odległość gracza od środka)²' },
  },
  { id: 'łokieć', pl: 'łokieć', en: 'elbow method', definition: 'Liczba skupisk, przy której dalsze dzielenie przestaje wyraźnie zmniejszać sumę kwadratów wewnątrz skupisk.', lessons: L },
  {
    id: 'sylwetka', pl: 'sylwetka', en: 'silhouette',
    definition: 'Liczba od −1 do 1 mówiąca, o ile gracz jest bliżej graczy swojego skupiska niż graczy najbliższego obcego skupiska.', lessons: L,
    symbol: { tex: 's_i = \\frac{b_i - a_i}{\\max(a_i, b_i)}', words: 'sylwetka = (b − a) / większe z (a, b); a — średnia odległość do swoich, b — do najbliższego obcego skupiska' },
  },
];

export default entries;
