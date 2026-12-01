/**
 * Hasła słownika wprowadzane w lekcji 1.15 (scalane w src/content/glossary.ts). Klucz `id` to tekst w znakowaniu [[termin]].
 * Średnia, odchylenie standardowe, kowariancja, histogram, koszyk, szum i próbka mają hasła z wcześniejszych lekcji.
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'środek ciężkości',
    pl: 'środek ciężkości',
    en: 'centroid',
    definition: 'Punkt o współrzędnych równych średnim współrzędnym wszystkich próbek: średnia x, średnia y i średnia z.',
    lessons: ['1.15'],
    symbol: { tex: '\\bar{\\mathbf{p}} = \\frac{1}{n}\\sum \\mathbf{p}_i', words: 'środek ciężkości: suma pozycji wszystkich próbek podzielona przez ich liczbę' },
  },
  {
    id: 'elipsoida rozrzutu',
    pl: 'elipsoida rozrzutu',
    en: 'covariance ellipsoid',
    definition: 'Bryła wokół środka ciężkości, która pokazuje, jak daleko i w jakich kierunkach rozchodzą się punkty: jej osie biegną tam, gdzie rozrzut jest największy i najmniejszy.',
    lessons: ['1.15'],
  },
  {
    id: 'macierz kowariancji',
    pl: 'macierz kowariancji',
    en: 'covariance matrix',
    definition: 'Tabela rozrzutów każdej osi (na przekątnej) i kowariancji każdej pary osi (poza przekątną).',
    lessons: ['1.15'],
    symbol: { tex: '\\Sigma', words: 'macierz kowariancji (ta sama litera co znak sumy, ale inne znaczenie)' },
  },
  {
    id: 'woksel',
    pl: 'woksel',
    en: 'voxel',
    definition: 'Sześcienny koszyk, w którym liczymy próbki — histogram w trzech wymiarach.',
    lessons: ['1.15'],
  },
  {
    id: 'gęstość jądrowa',
    pl: 'gęstość jądrowa',
    en: 'kernel density estimate (KDE)',
    definition: 'Gładka mapa gęstości z sumy małych dzwonków postawionych na każdej próbce, podzielonej przez liczbę próbek.',
    lessons: ['1.15'],
  },
  {
    id: 'szerokość wygładzania',
    pl: 'szerokość wygładzania',
    en: 'bandwidth',
    definition: 'Jak szeroki jest każdy dzwonek w gęstości jądrowej: im szerszy, tym gładsza mapa.',
    lessons: ['1.15'],
  },
];

export default entries;
