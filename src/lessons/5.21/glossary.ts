/**
 * Hasła słownika wprowadzane przez lekcję 5.21. Pozostałe terminy (próbkowanie procentowe, przez skrót, spójne,
 * prosta próba losowa, próbkowanie grupowe, efekt schematu, waga, reguła trzech, percentyl) należą do wcześniejszych lekcji.
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'podpróbka',
    pl: 'podpróbka',
    en: 'subsample',
    definition: 'Próba wzięta z tabeli, którą mamy w całości, po to, żeby liczyć taniej i szybciej.',
    lessons: ['5.21'],
  },
  {
    id: 'próbkowanie bloków',
    pl: 'próbkowanie bloków',
    en: 'block sampling',
    definition: 'Losowanie całych bloków danych zapisanych razem (jak TABLESAMPLE SYSTEM w BigQuery), czyli w praktyce próbkowanie grupowe.',
    lessons: ['5.21'],
  },
];

export default entries;
