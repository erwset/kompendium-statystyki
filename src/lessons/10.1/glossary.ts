/**
 * Hasła słownika z lekcji 10.1. Rytmy, średnia krocząca i okno należą do 1.16; szum do 0.4; wariancja do 1.4.
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'rozkład szeregu na składniki',
    pl: 'rozkład szeregu na składniki',
    en: 'time series decomposition',
    definition: 'Rozpisanie szeregu czasowego na trend, rytmy i resztę, które dodane do siebie dają z powrotem ten sam szereg.',
    lessons: ['10.1'],
  },
  {
    id: 'trend',
    pl: 'trend',
    en: 'trend',
    definition: 'Powolna, długotrwała zmiana poziomu szeregu czasowego, która zostaje po usunięciu rytmów i szumu.',
    lessons: ['10.1'],
  },
  {
    id: 'rozkład multiplikatywny',
    pl: 'rozkład multiplikatywny',
    en: 'multiplicative decomposition',
    definition: 'Rozkład szeregu, w którym składniki się mnożą (rytm jako „razy 1,7”), liczony jako zwykły rozkład logarytmu szeregu.',
    lessons: ['10.1'],
  },
];
export default entries;
