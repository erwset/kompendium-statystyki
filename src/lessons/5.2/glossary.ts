/**
 * Hasła słownika z lekcji 5.2. „Błąd losowy” — nowe hasło. „Obciążenie” jest już w słowniku (lekcja 1.5):
 * definicja przepisana co do znaku, lekcja tylko dopisuje się do listy `lessons`.
 */
import type { GlossaryEntry } from '../../engine/types';

const L = ['5.2'];

const entries: GlossaryEntry[] = [
  {
    id: 'błąd losowy',
    pl: 'błąd losowy',
    en: 'random error, sampling error',
    definition: 'Część błędu oszacowania, która bierze się z tego, które jednostki trafiły do próby; maleje, gdy próba rośnie.',
    lessons: L,
  },
  {
    id: 'obciążenie',
    pl: 'obciążenie',
    en: 'bias',
    definition: 'Błąd, który nie znika po uśrednieniu wielu powtórzeń: wynik jest przeciętnie przesunięty w jedną stronę względem prawdy.',
    lessons: L,
    symbol: { tex: '\\mathbb{E}[\\hat{\\theta}] - \\theta', words: 'średni wynik w wielu powtórzeniach minus prawda' },
  },
];

export default entries;
