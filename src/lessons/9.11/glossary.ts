/** Hasła słownika wprowadzane przez lekcję 9.11. „Ściąganie do średniej” należy do 14.9, tu tylko opisowo. */
import type { GlossaryEntry } from '../../engine/types';

const L = ['9.11'];

const entries: GlossaryEntry[] = [
  {
    id: 'model wielopoziomowy', pl: 'model wielopoziomowy', en: 'multilevel model', lessons: L,
    definition: 'Model, w którym pomiary należą do grup (sesje do graczy), a rozrzut dzieli się na część między grupami i część wewnątrz grup.',
  },
  {
    id: 'losowy poziom grupy', pl: 'losowy poziom grupy', en: 'random intercept', lessons: L,
    definition: 'Własne przesunięcie każdej grupy, traktowane tak, jakby zostało wylosowane z rozkładu poziomów wszystkich grup.',
    symbol: { tex: 'u_j', words: 'poziom grupy j (na przykład gracza j)' },
  },
  {
    id: 'błąd standardowy grupowy', pl: 'błąd standardowy grupowy', en: 'cluster-robust standard error', lessons: L,
    definition: 'Błąd standardowy współczynnika liczony z sum reszt całych grup, a nie pojedynczych wierszy, więc nie zaniża niepewności, gdy wiersze jednej grupy są podobne.',
  },
];

export default entries;
