/**
 * Hasła słownika z lekcji 4.7 (scalane w src/content/glossary.ts). Modulo i przepełnienie — 4.3; niskie i wysokie bity — 4.6.
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  { id: 'bit', pl: 'bit', en: 'bit', definition: 'Jedna cyfra zapisu dwójkowego: 0 albo 1, jedna „lampka”.', lessons: ['4.7'] },
  {
    id: 'zapis dwójkowy', pl: 'zapis dwójkowy', en: 'binary notation',
    definition: 'Zapis liczby samymi zerami i jedynkami, w którym kolejne miejsca od prawej ważą 1, 2, 4, 8, …', lessons: ['4.7'],
  },
  {
    id: 'słowo', pl: 'słowo', en: 'word',
    definition: 'Ustalona liczba bitów (8, 32, 64) liczona przez procesor naraz; co nie mieści się w słowie, wypada.', lessons: ['4.7'],
  },
  {
    id: 'zapis szesnastkowy', pl: 'zapis szesnastkowy', en: 'hexadecimal',
    definition: 'Zapis, w którym każde cztery bity to jeden znak od 0 do 9 lub od A do F (na przykład `0xB2`).', lessons: ['4.7'],
  },
  {
    id: 'and', pl: 'AND', en: 'bitwise AND',
    definition: 'Działanie zostawiające zapalone tylko te lampki, które świecą w obu liczbach.', lessons: ['4.7'],
    symbol: { tex: 'x \\,\\&\\, m', words: 'x AND m' },
  },
  {
    id: 'maska bitowa', pl: 'maska bitowa', en: 'bit mask',
    definition: 'Liczba, której zapalone lampki wskazują, które lampki innej liczby nas interesują.', lessons: ['4.7'],
  },
  {
    id: 'przesunięcie bitowe', pl: 'przesunięcie bitowe', en: 'bit shift',
    definition: 'Przesunięcie wszystkich lampek o k miejsc, z wypadaniem lampek za brzeg słowa i dopisaniem zer z drugiej strony.', lessons: ['4.7'],
    symbol: { tex: 'x \\ll k,\\; x \\gg k', words: 'x przesunięte w lewo / w prawo o k' },
  },
  {
    id: 'obrót bitowy', pl: 'obrót bitowy', en: 'bit rotation',
    definition: 'Przesunięcie, w którym lampki wypadające z jednego końca słowa wracają z drugiego.', lessons: ['4.7'],
    symbol: { tex: '\\mathrm{rotl}(x, k)', words: 'x obrócone w lewo o k' },
  },
  {
    id: 'xor', pl: 'XOR (alternatywa wykluczająca)', en: 'exclusive or',
    definition: 'Działanie zapalające lampkę tam, gdzie dwie liczby się różnią; drugi XOR z tą samą liczbą przywraca stan.', lessons: ['4.7'],
    symbol: { tex: 'x \\oplus m', words: 'x XOR m' },
  },
  {
    id: 'odległość hamminga', pl: 'odległość Hamminga', en: 'Hamming distance',
    definition: 'Liczba lampek, na których dwa słowa się różnią, czyli liczba zapalonych lampek w ich XOR.', lessons: ['4.7'],
  },
];

export default entries;
