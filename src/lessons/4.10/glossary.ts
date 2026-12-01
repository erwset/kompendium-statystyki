/**
 * Hasła słownika z lekcji 4.10 (scalane w src/content/glossary.ts). Stan, okres — 4.1; słowo, XOR, przesunięcie bitowe,
 * maska bitowa — 4.7; rejestr przesuwny, lawina — 4.8.
 */
import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'mersenne twister', pl: 'Mersenne Twister', en: 'Mersenne Twister (MT19937)',
    definition: 'Generator z 624 słowami stanu i okresem 2^19 937 − 1, który liczy wyniki paczkami; domyślny w Pythonie i w starym numpy.', lessons: ['4.10'],
  },
  {
    id: 'przekręcenie', pl: 'przekręcenie', en: 'twist',
    definition: 'Krok Mersenne Twistera, który przesunięciami i XOR odnawia naraz wszystkie 624 słowa stanu.', lessons: ['4.10'],
    symbol: { tex: 'x_{k+n} = x_{k+m} \\oplus \\left( (x_k^{u} \\mid x_{k+1}^{l})\\, A \\right)', words: 'nowe słowo z trzech starych: słowa o 397 dalej oraz górnej lampki słowa i dolnych lampek następnego, przesuniętych i z XOR' },
  },
  {
    id: 'wygładzanie wyjścia', pl: 'wygładzanie wyjścia', en: 'tempering',
    definition: 'Odwracalne mieszanie słowa stanu przed oddaniem go jako liczby, które poprawia równomierność lampek.', lessons: ['4.10'],
  },
  {
    id: 'przewidywalność', pl: 'przewidywalność', en: 'predictability',
    definition: 'Możliwość wyliczenia przyszłych liczb generatora z liczb już zaobserwowanych.', lessons: ['4.10'],
  },
];

export default entries;
