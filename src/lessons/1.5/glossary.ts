/**
 * Hasła słownika z lekcji 1.5 (scalane w src/content/glossary.ts): obciążenie, stopnie swobody.
 * „Obciążenie” pada tu pierwszy raz w kolejności czytania; 5.2 i 6.4 je rozwijają, „obciążenie doboru” (2.4)
 * to jego szczególny przypadek.
 */
import type { GlossaryEntry } from '../../engine/types';

const L = ['1.5'];

const entries: GlossaryEntry[] = [
  {
    id: 'obciążenie',
    pl: 'obciążenie',
    en: 'bias',
    definition: 'Błąd, który nie znika po uśrednieniu wielu powtórzeń: wynik jest przeciętnie przesunięty w jedną stronę względem prawdy.',
    lessons: L,
    symbol: { tex: '\\mathbb{E}[\\hat{\\theta}] - \\theta', words: 'średni wynik w wielu powtórzeniach minus prawda' },
  },
  {
    id: 'stopnie swobody',
    pl: 'stopnie swobody',
    en: 'degrees of freedom',
    definition: 'Ile liczb w rachunku może się zmieniać swobodnie; dla wariancji z próby to liczba − 1, bo odchylenia od średniej sumują się do zera.',
    lessons: L,
    symbol: { tex: 'n - 1', words: 'liczba wartości minus jeden' },
  },
];

export default entries;
