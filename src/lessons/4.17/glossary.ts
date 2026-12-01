/** Hasła słownika z lekcji 4.17: losowy kierunek i kąt bryłowy. */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'losowy kierunek',
    pl: 'losowy kierunek',
    en: 'random direction',
    definition: 'Kierunek wylosowany tak, że każda równej wielkości część sfery kierunków ma tę samą szansę, czyli punkt jednostajnie losowy na sferze.',
    lessons: ['4.17'],
  },
  {
    id: 'kąt bryłowy',
    pl: 'kąt bryłowy',
    en: 'solid angle',
    definition: 'Miara tego, jaką część wszystkich kierunków zajmuje obiekt widziany z danego punktu, tu wyrażana jako część pełnej sfery.',
    lessons: ['4.17'],
    symbol: { tex: '\\Omega', words: 'omega — kąt bryłowy; pełna sfera to 4π' },
  },
];

export default entries;
