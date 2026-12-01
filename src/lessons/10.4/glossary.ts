// Hasła słownika z lekcji 10.4 (scalane w src/content/glossary.ts).
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'różnicowanie',
    pl: 'różnicowanie',
    en: 'differencing',
    definition: 'Zamiana szeregu poziomów na szereg zmian: od każdej wartości odejmujemy poprzednią albo tę sprzed pełnego okresu, na przykład sprzed 7 dni.',
    lessons: ['10.4'],
    symbol: { tex: '\\Delta y_t = y_t - y_{t-1}', words: 'zmiana dziś = wartość dziś − wartość wczoraj' },
  },
  {
    id: 'pozorna korelacja',
    pl: 'pozorna korelacja',
    en: 'spurious correlation',
    definition: 'Wysoka korelacja dwóch szeregów, które nie mają ze sobą związku, wywołana tym, że oba błądzą albo mają wspólny rytm czy trend.',
    lessons: ['10.4'],
  },
];

export default entries;
