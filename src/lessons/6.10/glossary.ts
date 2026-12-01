/**
 * Hasła słownika z lekcji 6.10: wiarygodność, log-wiarygodność, estymator największej wiarygodności
 * (scalane w src/content/glossary.ts).
 */
import type { GlossaryEntry } from '../../engine/types';

const L = ['6.10'];

const entries: GlossaryEntry[] = [
  {
    id: 'wiarygodność',
    pl: 'wiarygodność',
    en: 'likelihood',
    definition:
      'Dla wybranych parametrów: jak prawdopodobne są nasze dane, gdyby to były prawdziwe parametry (iloczyn wysokości krzywej nad pomiarami) — ocena kandydata, a nie szansa, że kandydat jest prawdą, a „przedział wiarygodności” z podejścia bayesowskiego (credible interval) to osobny termin, mimo podobnej nazwy niezbudowany z samej wiarygodności.',
    lessons: L,
    symbol: { tex: 'L(\\theta)', words: 'wiarygodność kandydata θ' },
  },
  {
    id: 'log-wiarygodność',
    pl: 'log-wiarygodność',
    en: 'log-likelihood',
    definition: 'Logarytm wiarygodności, czyli suma logarytmów wysokości krzywej nad pomiarami; wygodniejsza, bo nie robi się maleńka, a kolejność kandydatów zostaje ta sama.',
    lessons: L,
    symbol: { tex: '\\ell(\\theta) = \\sum_i \\ln f(x_i;\\theta)', words: 'suma logarytmów wysokości krzywej o parametrze θ nad pomiarami' },
  },
  {
    id: 'estymator największej wiarygodności',
    pl: 'estymator największej wiarygodności',
    en: 'maximum likelihood estimator',
    definition: 'Przepis „wybierz parametry, przy których dane są najbardziej prawdopodobne” — szczyt wiarygodności; dla dzwonu daje średnią danych i odchylenie z dzieleniem przez n.',
    lessons: L,
    symbol: { tex: '\\hat{\\theta} = \\operatorname{argmax}_\\theta\\, \\ell(\\theta)', words: 'θ, przy którym log-wiarygodność jest największa' },
  },
];

export default entries;
