/**
 * Hasła słownika wprowadzane przez lekcję 4.9 (scalane w src/content/glossary.ts). „Okres” (4.1), „skala logarytmiczna” (2.1, 0.5)
 * i „paradoks urodzin” (2.15) już są — tu tylko dopisujemy tę lekcję do ich list, z identyczną definicją.
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'xoshiro',
    pl: 'xoshiro (xoshiro / xoroshiro)',
    en: 'xoshiro/xoroshiro',
    definition: 'Rodzina generatorów z przesunięć, XOR i obrotów na stanie z kilku słów (128 albo 256 lampek), z dodatkowym mieszaniem wyjścia.',
    lessons: ['4.9'],
  },
  {
    id: 'mieszanie wyjścia',
    pl: 'mieszanie wyjścia',
    en: 'output scrambler',
    definition: 'Rachunek wykonany na liczbie oddawanej użytkownikowi (na przykład mnożenie i obrót), który ukrywa prostą budowę stanu.',
    lessons: ['4.9'],
  },
  {
    id: 'nakładanie się strumieni',
    pl: 'nakładanie się strumieni',
    en: 'stream overlap',
    definition: 'Sytuacja, gdy dwa przebiegi z różnymi ziarnami liczą na wspólnym kawałku tego samego ciągu, więc ich liczby nie są niezależne.',
    lessons: ['4.9'],
  },
  {
    id: 'okres',
    pl: 'okres',
    en: 'period',
    definition: 'Długość kawałka ciągu, który generator powtarza bez końca.',
    lessons: ['4.9'],
  },
  {
    id: 'skala logarytmiczna',
    pl: 'skala logarytmiczna',
    en: 'logarithmic scale',
    definition: 'Oś, na której równe odstępy oznaczają równe krotności (1, 10, 100, 1 000), a nie równe różnice; mieści na jednym wykresie wartości małe i bardzo duże.',
    lessons: ['4.9'],
  },
  {
    id: 'paradoks urodzin',
    pl: 'paradoks urodzin',
    en: 'birthday paradox',
    definition: 'Kolizja staje się prawdopodobna znacznie wcześniej, niż sugeruje intuicja, bo liczba par rośnie jak kwadrat liczby przypadków.',
    lessons: ['4.9'],
  },
];

export default entries;
