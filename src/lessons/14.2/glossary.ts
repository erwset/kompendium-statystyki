/**
 * Hasła słownika z lekcji 14.2 (scalane w src/content/glossary.ts): składowa główna, analiza składowych głównych,
 * osypisko, ładunek. Żadne nie ma hasła w innej lekcji.
 */
import type { GlossaryEntry } from '../../engine/types';

const L = ['14.2'];

const entries: GlossaryEntry[] = [
  {
    id: 'składowa główna', pl: 'składowa główna', en: 'principal component',
    definition: 'Nowy kierunek w chmurze cech: pierwsza biegnie wzdłuż największego rozrzutu, każda następna prostopadle do poprzednich.', lessons: L,
    symbol: { tex: 'z_i \\cdot v_k = \\sum_j z_{ij}\\, v_{kj}', words: 'wynik gracza na składowej = suma po cechach (wynik z cechy × waga cechy w przepisie)' },
  },
  {
    id: 'analiza składowych głównych', pl: 'analiza składowych głównych (PCA)', en: 'principal component analysis',
    definition: 'Obrót chmury cech do osi składowych głównych, żeby opisać ją mniejszą liczbą liczb.', lessons: L,
  },
  {
    id: 'osypisko', pl: 'osypisko', en: 'scree plot',
    definition: 'Wykres słupkowy udziału rozrzutu kolejnych składowych, od największej do najmniejszej.', lessons: L,
    symbol: { tex: '\\frac{\\lambda_k}{\\sum_j \\lambda_j}', words: 'udział składowej = jej rozrzut / suma rozrzutów wszystkich składowych' },
  },
  {
    id: 'ładunek', pl: 'ładunek', en: 'loading',
    definition: 'Korelacja cechy ze składową, czyli to, jak mocno cecha „siedzi” w składowej.', lessons: L,
    symbol: { tex: 'r_{jk} = v_{kj}\\sqrt{\\lambda_k}', words: 'ładunek cechy j w składowej k = waga cechy w przepisie × pierwiastek z rozrzutu składowej' },
  },
];

export default entries;
