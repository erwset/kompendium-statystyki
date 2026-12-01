/**
 * Hasła słownika lekcji 3.18. Nowe: „rozkład normalny wielowymiarowy”, „odległość Mahalanobisa”.
 * Pozostałe wpisy mają definicje identyczne co do znaku z lekcjami, które je wprowadzają (scalanie dopisuje lekcję 3.18 do listy hasła).
 */
import type { GlossaryEntry } from '../../engine/types';

const L = ['3.18'];

const entries: GlossaryEntry[] = [
  {
    id: 'rozkład normalny wielowymiarowy',
    pl: 'rozkład normalny wielowymiarowy',
    en: 'multivariate normal distribution',
    definition: 'Kilka wielkości, z których każda ma rozkład normalny, powiązanych korelacjami; chmura punktów ma kształt (może pochylonej) elipsoidy.',
    lessons: L,
    symbol: { tex: '\\mathbf{X} \\sim N(\\boldsymbol\\mu, \\Sigma)', words: 'wektor X ma rozkład normalny o środku μ i macierzy kowariancji Σ' },
  },
  {
    id: 'odległość Mahalanobisa',
    pl: 'odległość Mahalanobisa',
    en: 'Mahalanobis distance',
    definition: 'Odległość punktu od środka chmury liczona w „odchyleniach” wzdłuż jej kształtu, czyli z uwzględnieniem pochylenia i różnych rozrzutów osi.',
    lessons: L,
    symbol: { tex: 'd^2 = (\\mathbf{x}-\\boldsymbol\\mu)^\\top \\Sigma^{-1} (\\mathbf{x}-\\boldsymbol\\mu)', words: 'kwadrat odległości po wyprostowaniu chmury' },
  },
  {
    id: 'elipsoida rozrzutu',
    pl: 'elipsoida rozrzutu',
    en: 'covariance ellipsoid',
    definition: 'Bryła wokół środka ciężkości, która pokazuje, jak daleko i w jakich kierunkach rozchodzą się punkty: jej osie biegną tam, gdzie rozrzut jest największy i najmniejszy.',
    lessons: L,
  },
  {
    id: 'macierz kowariancji',
    pl: 'macierz kowariancji',
    en: 'covariance matrix',
    definition: 'Tabela rozrzutów każdej osi (na przekątnej) i kowariancji każdej pary osi (poza przekątną).',
    lessons: L,
  },
  {
    id: 'środek ciężkości',
    pl: 'środek ciężkości',
    en: 'centroid',
    definition: 'Punkt o współrzędnych równych średnim współrzędnym wszystkich próbek: średnia x, średnia y i średnia z.',
    lessons: L,
  },
  {
    id: 'maskowanie',
    pl: 'maskowanie',
    en: 'masking',
    definition: 'Kilka wartości odstających podnosi średnią i odchylenie tak, że reguła na wyniku z przestaje je wskazywać.',
    lessons: L,
  },
  {
    id: 'wynik z',
    pl: 'wynik z',
    en: 'z-score',
    definition: 'O ile odchyleń standardowych wartość leży od średniej: (wartość − średnia) / odchylenie.',
    lessons: L,
  },
  {
    id: 'rozkład chi-kwadrat',
    pl: 'rozkład chi-kwadrat',
    en: 'chi-squared distribution',
    definition: 'Rozkład sumy kwadratów kilku niezależnych wyników z; jego średnia to liczba stopni swobody.',
    lessons: L,
  },
  {
    id: 'korelacja',
    pl: 'korelacja (Pearsona)',
    en: 'Pearson correlation coefficient',
    definition: 'Kowariancja przeliczona na wyniki z: liczba od −1 do 1 mówiąca, jak blisko jednej pochyłej prostej leżą punkty; znak mówi o kierunku, wartość bez znaku — o sile.',
    lessons: L,
  },
  {
    id: 'kowariancja',
    pl: 'kowariancja',
    en: 'covariance',
    definition: 'Średni iloczyn odchyleń dwóch kolumn od ich średnich (średnie pole prostokąta od środka chmury); dodatnia, gdy kolumny rosną razem; ma jednostkę obu kolumn, więc jej wielkość nie mówi o sile związku.',
    lessons: L,
  },
  {
    id: 'rozkład normalny',
    pl: 'rozkład normalny',
    en: 'normal (Gaussian) distribution',
    definition: 'Symetryczny „dzwon” opisany średnią i odchyleniem, który powstaje, gdy wynik jest sumą wielu drobnych, niezależnych wpływów.',
    lessons: L,
  },
];

export default entries;
