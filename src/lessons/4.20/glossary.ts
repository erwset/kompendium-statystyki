/**
 * Hasła słownika z lekcji 4.20 (scalane w src/content/glossary.ts). Ziarno, kolizja, paradoks urodzin,
 * Mersenne Twister, PCG, skrót i sól są w słownikach wcześniejszych lekcji.
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'generator kryptograficzny',
    pl: 'generator kryptograficzny',
    en: 'cryptographically secure PRNG (CSPRNG)',
    definition: 'Generator, którego kolejnych ani wcześniejszych liczb nie da się praktycznie wyliczyć nawet ze wszystkich zaobserwowanych wyników.',
    lessons: ['4.20'],
  },
  {
    id: 'entropia',
    pl: 'entropia',
    en: 'entropy',
    definition: 'Miara niepewności wartości w bitach: logarytm o podstawie 2 z liczby równie możliwych wartości (ziarno z sekundy w dobie ma około 16,4 bitu).',
    lessons: ['4.20'],
    symbol: { tex: 'H = \\log_2 N', words: 'entropia N równie możliwych wartości' },
  },
];

export default entries;
