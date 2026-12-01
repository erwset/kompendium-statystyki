/**
 * Hasło słownika z lekcji 6.13: metoda delta.
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'metoda delta',
    pl: 'metoda delta',
    en: 'delta method',
    definition: 'Przybliżony wzór na błąd standardowy liczby policzonej z innych oszacowań, np. ilorazu dwóch sum; dla ilorazu sprowadza się do odchylenia reszt „licznik − iloraz × mianownik” po jednostkach.',
    lessons: ['6.13'],
    symbol: { tex: '\\mathrm{SE}(\\hat R) \\approx s_e / (\\bar y \\sqrt{n})', words: 'błąd standardowy ilorazu ≈ odchylenie reszt / (średni mianownik × pierwiastek z liczby jednostek)' },
  },
];

export default entries;
