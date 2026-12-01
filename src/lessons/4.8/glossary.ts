/**
 * Hasła słownika z lekcji 4.8 (scalane w src/content/glossary.ts). Bit, słowo, przesunięcie bitowe, XOR i odległość Hamminga — 4.7;
 * okres — 4.1; pełny okres — 4.4.
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'rejestr przesuwny', pl: 'rejestr przesuwny', en: 'linear feedback shift register',
    definition: 'Rząd lampek, które co krok przesuwają się o jedno miejsce, a nowa lampka powstaje z XOR kilku lampek.', lessons: ['4.8'],
  },
  {
    id: 'xorshift', pl: 'xorshift', en: 'xorshift',
    definition: 'Generator, którego przepis to kilka razy „stan XOR przesunięta kopia stanu” na całym słowie.', lessons: ['4.8'],
    symbol: { tex: 'x \\leftarrow x \\oplus (x \\ll 13)', words: 'x staje się x XOR x przesunięte w lewo o 13' },
  },
  {
    id: 'lawina', pl: 'lawina', en: 'avalanche effect',
    definition: 'Własność dobrego mieszania: zmiana jednej lampki na wejściu zmienia średnio połowę lampek na wyjściu.', lessons: ['4.8'],
  },
];

export default entries;
