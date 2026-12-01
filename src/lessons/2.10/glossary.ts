/**
 * Hasło słownika wprowadzane przez lekcję 2.10 (scalane w src/content/glossary.ts).
 * Wariancja, odchylenie standardowe (1.4), kowariancja, korelacja (1.10), zmienna losowa i wartość oczekiwana (2.9)
 * są tylko używane — ich hasła należą do tamtych lekcji.
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'wariancja sumy',
    pl: 'wariancja sumy',
    en: 'variance of a sum',
    definition: 'Rozrzut sumy dwóch wielkości mierzony wariancją: dla niezależnych to suma ich wariancji (także przy odejmowaniu), zależność dodatnia go zwiększa, a ujemna zmniejsza.',
    lessons: ['2.10'],
    symbol: { tex: '\\operatorname{Var}(X + Y) = \\operatorname{Var}(X) + \\operatorname{Var}(Y) + 2\\operatorname{Cov}(X, Y)', words: 'wariancja sumy = wariancja X + wariancja Y + 2 × kowariancja X i Y' },
  },
];

export default entries;
