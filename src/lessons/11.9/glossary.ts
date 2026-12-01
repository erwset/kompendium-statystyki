import type { GlossaryEntry } from '../../engine/types';

const entries: GlossaryEntry[] = [
  {
    id: 'syntetyczna grupa kontrolna', pl: 'syntetyczna grupa kontrolna (sobowtór)', en: 'synthetic control',
    definition: 'Sobowtór metryki złożony jako średnia ważona innych jednostek, dobrana tak, by jak najlepiej odtwarzał okres przed zmianą.',
    lessons: ['11.9'], symbol: { tex: '\\hat y^{(0)}_t = \\sum_j w_j y_{jt}, \\quad w_j \\ge 0, \\quad \\sum_j w_j = 1', words: 'średnia ważona dawców: waga dawcy razy jego wartość tego dnia, zsumowane po dawcach; wagi nieujemne, suma 1' },
  },
  {
    id: 'dawca', pl: 'dawca', en: 'donor',
    definition: 'Jednostka bez zmiany (strefa, platforma, region), która może wejść do sobowtóra z pewną wagą.',
    lessons: ['11.9'],
  },
  {
    id: 'błąd dopasowania', pl: 'błąd dopasowania', en: 'pre-period fit error',
    definition: 'Typowa odległość sobowtóra od obserwacji przed zmianą, czyli pierwiastek ze średniego kwadratu różnicy.',
    lessons: ['11.9'], symbol: { tex: '\\sqrt{\\tfrac{1}{t_0} \\sum_{t < t_0} (y_t - \\hat y^{(0)}_t)^2}', words: 'pierwiastek ze średniej kwadratów różnicy między obserwacją a sobowtórem w dniach przed zmianą' },
  },
  {
    id: 'placebo w przestrzeni', pl: 'placebo w przestrzeni', en: 'in-space placebo',
    definition: 'Ta sama metoda zastosowana po kolei do każdego dawcy, jakby to on dostał zmianę; pokazuje, jak duże luki powstają bez żadnego wdrożenia.',
    lessons: ['11.9'],
  },
];
export default entries;
