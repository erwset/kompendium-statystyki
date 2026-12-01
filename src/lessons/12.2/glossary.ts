/**
 * Hasła słownika lekcji 12.2. „Mapa gęstości” należy do 1.15, ale jej plik słownika go nie ma — dodajemy je tu z 1.15 jako pierwszą lekcją.
 * „Czas obserwacji” (1.12) — ta sama definicja co do znaku, tylko dopisanie lekcji 12.2 (w tekstach: „czas obecności”).
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'mapa gęstości',
    pl: 'mapa gęstości',
    en: 'density map / heatmap',
    definition: 'Mapa, która dla każdej komórki przestrzeni mówi, ile próbek albo zdarzeń w niej leży.',
    lessons: ['1.15', '12.2'],
  },
  {
    id: 'dominacja sesji',
    pl: 'dominacja sesji',
    en: 'session dominance',
    definition: 'Jaka część wartości komórki mapy pochodzi od jednej, największej sesji.',
    lessons: ['12.2'],
  },
  {
    id: 'mapa obecności',
    pl: 'mapa obecności',
    en: 'presence map',
    definition: 'Mapa, która dla każdej komórki podaje odsetek sesji, które choć raz do niej zajrzały.',
    lessons: ['12.2'],
  },
  {
    id: 'limit na sesję',
    pl: 'limit na sesję',
    en: 'per-session cap',
    definition: 'Z każdej sesji bierzemy najwyżej ustaloną liczbę próbek, żeby długie sesje nie przeważały mapy.',
    lessons: ['12.2'],
  },
  {
    id: 'mapa tempa',
    pl: 'mapa tempa',
    en: 'rate map',
    definition: 'Mapa, w której każda komórka ma liczbę zdarzeń podzieloną przez czas, jaki gracze w niej spędzili.',
    lessons: ['12.2'],
    symbol: { tex: 'r_c = k_c / T_c', words: 'tempo w komórce c: zdarzenia k podzielone przez czas obecności T' },
  },
  {
    id: 'próg obecności',
    pl: 'próg obecności',
    en: 'minimum exposure',
    definition: 'Najmniejszy czas obecności w komórce, od którego pokazujemy liczony z niego wskaźnik (tempo, iloraz), bo przy krótszym wynik jest szumem.',
    lessons: ['12.2'],
  },
  {
    id: 'czas obserwacji',
    pl: 'czas obserwacji',
    en: 'exposure',
    definition: 'Ile czasu (albo okazji) mieli obserwowani, żeby zdarzenie mogło wystąpić, np. łączne godziny gry; mianownik tempa.',
    lessons: ['12.2'],
  },
];

export default entries;
